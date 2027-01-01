-- 0185 · 종료를 안 누른 운동 닫기 (2027-01-02)
--
-- 설계: docs/superpowers/specs/2027-01-02-workout-auto-close-design.md
-- 추가만 한다. 예약 작업(0188)이 켜지기 전에는 아무 운동도 닫히지 않는다.
--
-- ⚠️ `workout_sessions`의 읽기 권한은 **칸 단위**이고 앱은 `select("*")`를 쓴다. 새 칸의 grant를
--    같은 트랜잭션에 넣지 않으면 그 순간 운영 앱의 운동 조회가 전부 실패한다.
-- ⚠️ 묻는/닫는 시간의 숫자는 `src/lib/domain/auto-close.ts`와 같아야 한다.
begin;

alter table public.workout_sessions
  add column last_activity_at timestamptz,
  add column auto_close_ask_at timestamptz,
  add column auto_close_at timestamptz,
  add column auto_close_asked_at timestamptz,
  add column auto_closed_at timestamptz,
  add column auto_close_confirmed_at timestamptz;

grant select (last_activity_at, auto_close_ask_at, auto_close_at,
              auto_close_asked_at, auto_closed_at, auto_close_confirmed_at)
  on public.workout_sessions to authenticated;

create index workout_sessions_auto_close_due on public.workout_sessions (auto_close_at)
  where status = 'active' and auto_close_at is not null;

-- ── 폰이 마지막 동작을 알린다 ──
create function public.report_workout_activity(
  p_session_id uuid, p_kind text, p_anchor timestamptz, p_target_seconds int default null)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  s public.workout_sessions;
  v_anchor timestamptz;
  v_target interval;
  v_ask timestamptz;
  v_close timestamptz;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_anchor is null or p_kind is null
     or p_kind not in ('strength', 'cardio', 'interval', 'extended') then
    raise exception 'invalid_activity';
  end if;
  select * into s from public.workout_sessions
   where id = p_session_id and user_id = auth.uid() for update;
  if not found then raise exception 'session_not_found'; end if;
  if s.status <> 'active' then raise exception 'invalid_status:%', s.status; end if;

  -- 근력의 기준은 아직 안 끝난 휴식의 끝일 수 있어 30분 뒤까지 받는다
  v_anchor := greatest(s.started_at, least(p_anchor,
    now() + case when p_kind = 'strength' then interval '30 minutes' else interval '0' end));
  v_target := make_interval(secs => least(greatest(coalesce(p_target_seconds, 0), 0), 21600));

  if p_kind = 'strength' then
    v_close := v_anchor + interval '60 minutes';
  elsif p_kind = 'extended' then
    v_ask := v_anchor + interval '60 minutes';
    v_close := v_anchor + interval '90 minutes';
  elsif v_target = interval '0' then
    v_ask := v_anchor + interval '120 minutes';
    v_close := v_anchor + interval '180 minutes';
  else
    v_ask := v_anchor + v_target + interval '30 minutes';
    v_close := v_anchor + v_target + interval '60 minutes';
  end if;

  update public.workout_sessions
     set last_activity_at = v_anchor,
         auto_close_ask_at = v_ask,
         auto_close_at = v_close,
         auto_close_asked_at = case when auto_close_ask_at is distinct from v_ask
                                    then null else auto_close_asked_at end
   where id = s.id;
end $function$;

-- ── 예약 작업이 부른다: 먼저 닫고, 남은 것에 묻는다 ──
create function public.close_stale_workouts()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  r record;
  v_closed int := 0;
  v_asked int := 0;
begin
  for r in
    select id, user_id from public.workout_sessions
     where status = 'active' and auto_close_at <= now()
     for update skip locked
  loop
    update public.workout_sessions
       set status = 'cancelled', auto_closed_at = now() where id = r.id;
    insert into public.workout_events (session_id, user_id, event_type)
    values (r.id, r.user_id, 'workout_cancelled');
    v_closed := v_closed + 1;
  end loop;

  for r in
    select id, user_id, auto_close_ask_at from public.workout_sessions
     where status = 'active' and auto_close_at > now()
       and auto_close_ask_at <= now() and auto_close_asked_at is null
     for update skip locked
  loop
    update public.workout_sessions set auto_close_asked_at = now() where id = r.id;
    insert into public.notifications (user_id, actor_id, type, reference_id, title, body, dedupe_key)
    values (r.user_id, null, 'workout_check', r.id,
            '아직 운동 중이에요?', '종료를 안 눌렀다면 여기서 끝낼 수 있어요',
            'workout_check:' || r.id || ':' || floor(extract(epoch from r.auto_close_ask_at))::bigint)
    on conflict (dedupe_key) do nothing;
    v_asked := v_asked + 1;
  end loop;

  return jsonb_build_object('asked', v_asked, 'closed', v_closed);
end $function$;

-- ── "아직 운동 중이에요" ──
create function public.reopen_auto_closed_workout(p_session_id uuid)
 returns public.workout_sessions
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  s public.workout_sessions;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into s from public.workout_sessions
   where id = p_session_id and user_id = auth.uid() for update;
  if not found then raise exception 'session_not_found'; end if;
  if s.status <> 'cancelled' or s.auto_closed_at is null or s.auto_close_confirmed_at is not null then
    raise exception 'not_auto_closed';
  end if;
  if exists (select 1 from public.workout_sessions
              where user_id = s.user_id and status = 'active') then
    raise exception 'active_session_exists';
  end if;

  -- 친구 화면은 취소 이벤트를 보고 "운동 중"을 내린다 — 자동으로 남긴 그 줄만 지운다
  delete from public.workout_events
   where session_id = s.id and event_type = 'workout_cancelled';
  update public.workout_sessions
     set status = 'active', auto_closed_at = null, auto_close_asked_at = null,
         auto_close_ask_at = now() + interval '60 minutes',
         auto_close_at = now() + interval '90 minutes'
   where id = s.id
  returning * into s;
  return s;
end $function$;

-- ── 종료 계산 — `complete_workout_v2`와 같은 계산을 정해진 시각으로 한다 ──
create function public._finish_workout(
  p_session_id uuid, p_completed_at timestamptz, p_duration_minutes int, p_paused_seconds int)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  s workout_sessions;
  v_dur int; v_valid boolean; v_tabata boolean;
  v_eff date; v_has_daily boolean;
  v_base int := 0; v_time int := 0; v_plan int := 0; v_rec int := 0; v_photo int := 0;
  v_total int := 0;
  v_prog jsonb; v_gate jsonb; v_before_stage int; v_level int; v_new_level int;
  v_streak int; v_mult numeric; v_points int := 0; v_badges jsonb := '[]'::jsonb;
begin
  update workout_sessions
  set status = 'completed', completed_at = p_completed_at,
      paused_seconds = p_paused_seconds,
      duration_minutes = p_duration_minutes
  where id = p_session_id
  returning * into s;

  insert into workout_events (session_id, user_id, event_type)
  values (s.id, s.user_id, 'workout_completed');

  v_dur := s.duration_minutes;
  v_tabata := s.tabata_minutes is not null;
  v_valid := public.is_valid_workout(p_session_id)
             and s.started_at is not null and s.completed_at is not null
             and v_dur >= 0 and v_dur < 360;

  v_eff := (p_completed_at at time zone 'Asia/Seoul')::date;
  select exists (
    select 1 from xp_transactions
    where user_id = s.user_id and transaction_type = 'earn'
      and reward_group = 'daily_workout' and effective_date = v_eff
  ) into v_has_daily;

  if v_valid and not v_has_daily then
    v_base := 100;
    v_time := case when v_dur >= 90 then 40 when v_dur >= 60 then 30
                   when v_dur >= 40 then 20 when v_dur >= 20 then 10 else 0 end;
    if not v_tabata then
      v_plan := 0;
      v_rec := case when exists (
          select 1 from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id
          where we.session_id = p_session_id and ws.is_completed
        ) and not exists (
          select 1 from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id
          where we.session_id = p_session_id and ws.is_completed
            and ws.reps is null
            and coalesce(ws.duration_seconds, 0) <= 0
            and coalesce(ws.distance_meters, 0) <= 0
        ) then 10 else 0 end;
    end if;
    v_photo := case when exists (
      select 1 from workout_images wi
      where wi.session_id = p_session_id and wi.user_id = s.user_id and wi.image_path is not null
    ) then 10 else 0 end;
    v_total := v_base + v_time + v_plan + v_rec + v_photo;
  end if;

  if v_total > 0 then
    v_prog := public.apply_xp_and_progress(
      s.user_id, v_total, 'workout_completed', 'daily_workout',
      'workout', p_session_id::text, v_eff,
      jsonb_build_object('base_xp', v_base, 'duration_xp', v_time, 'plan_xp', v_plan,
        'record_xp', v_rec, 'photo_xp', v_photo, 'duration_minutes', v_dur,
        'duration_source', 'server_elapsed', 'is_tabata', v_tabata,
        'paused_seconds', p_paused_seconds));
    if not (v_prog->>'inserted')::boolean then v_total := 0; end if;
  else
    insert into user_progress (user_id) values (s.user_id) on conflict (user_id) do nothing;
    select jsonb_build_object('newTotalXp', total_xp, 'previousLevel', current_level,
      'newLevel', current_level, 'previousStage', current_stage, 'newStage', current_stage,
      'levelUp', false, 'stageUp', false, 'unlockedRewards', '[]'::jsonb)
    into v_prog from user_progress where user_id = s.user_id;
  end if;

  if v_total = 0 and v_valid and (select enabled from public.stage_evolution_settings where singleton) then
    select current_stage,current_level into v_before_stage,v_level from public.user_progress
      where user_id=s.user_id for update;
    v_gate := gnd_evolution.safe_evaluate(s.user_id);
    v_new_level := coalesce((v_gate->>'newLevel')::int, v_level);
    v_prog := v_prog || jsonb_build_object('previousStage',v_before_stage,'newStage',v_gate->'currentStage',
      'stageUp',v_gate->'stageUp','newLevel',v_new_level,'levelUp',v_new_level > v_level,
      'unlockedRewards',coalesce(v_gate->'unlockedRewards','[]'::jsonb));
    perform gnd_evolution.notify_progress(s.user_id,v_level,v_new_level,v_before_stage,(v_gate->>'currentStage')::int);
  end if;

  v_streak := public.current_streak_days(s.user_id);
  v_mult := public.point_multiplier(v_streak);
  if v_total > 0 then
    v_points := public.award_points(
      s.user_id, floor(100 * v_mult)::int, 'workout_completed',
      'workout', p_session_id::text, v_mult,
      jsonb_build_object('base', 100, 'streak_days', v_streak));
  end if;

  v_badges := public.evaluate_badges(s.user_id);

  perform public.notify_challenge_peek_unlock(s.user_id);

  return jsonb_build_object(
    'idempotentReplay', false,
    'awarded', v_total > 0, 'xpAwarded', v_total,
    'breakdown', jsonb_build_object('baseXp', v_base, 'durationXp', v_time,
      'planXp', v_plan, 'recordXp', v_rec, 'photoXp', v_photo),
    'newTotalXp', v_prog->'newTotalXp',
    'previousLevel', v_prog->'previousLevel', 'newLevel', v_prog->'newLevel',
    'previousStage', v_prog->'previousStage', 'newStage', v_prog->'newStage',
    'levelUp', v_prog->'levelUp', 'stageUp', v_prog->'stageUp',
    'unlockedRewards', v_prog->'unlockedRewards',
    'pointsAwarded', v_points, 'pointMultiplier', v_mult, 'streakDays', v_streak,
    'newBadges', v_badges,
    'pausedSeconds', p_paused_seconds
  );
end $function$;

-- ── 확인한 기록을 운동한 날로 저장한다 ──
create function public.complete_auto_closed_workout(
  p_session_id uuid, p_ended_at timestamptz, p_duration_seconds int)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  s public.workout_sessions;
  v_span int;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into s from public.workout_sessions
   where id = p_session_id and user_id = auth.uid() for update;
  if not found then raise exception 'session_not_found'; end if;

  -- 저장은 됐는데 답을 못 받고 다시 누른 경우
  if s.status = 'completed' and s.auto_close_confirmed_at is not null then
    return (
      select jsonb_build_object(
        'idempotentReplay', true, 'awarded', false,
        'originalXpAwarded', coalesce((
          select x.amount from public.xp_transactions x
           where x.user_id = s.user_id and x.reason = 'workout_completed'
             and x.source_type = 'workout' and x.source_id = s.id::text limit 1), 0),
        'currentTotalXp', up.total_xp, 'currentLevel', up.current_level,
        'currentStage', up.current_stage, 'rejectionReason', 'XP_ALREADY_AWARDED')
      from public.user_progress up where up.user_id = s.user_id);
  end if;
  if s.started_at is null or not (
       (s.status = 'cancelled' and s.auto_closed_at is not null and s.auto_close_confirmed_at is null)
       or (s.status = 'active' and s.auto_close_at is not null and s.auto_close_at <= now())) then
    raise exception 'not_auto_closed';
  end if;

  if p_ended_at is null or p_duration_seconds is null
     or p_ended_at < s.started_at or p_ended_at > now() then
    raise exception 'invalid_duration';
  end if;
  v_span := ceil(extract(epoch from p_ended_at - s.started_at))::int;
  if p_duration_seconds < 0 or p_duration_seconds > v_span or p_duration_seconds >= 21600 then
    raise exception 'invalid_duration';
  end if;
  -- 인터벌은 세트가 없어도 유효로 보므로(`is_valid_workout`) 여기서 따로 막는다
  if not exists (
    select 1 from public.workout_sets ws
      join public.workout_exercises we on we.id = ws.workout_exercise_id
     where we.session_id = s.id and ws.is_completed) then
    raise exception 'no_completed_sets';
  end if;

  update public.workout_sessions set auto_close_confirmed_at = now() where id = s.id;
  v_result := public._finish_workout(
    s.id, p_ended_at, floor(p_duration_seconds / 60.0)::int, v_span - p_duration_seconds);
  -- 트리거는 active → completed에서만 돈다. 이미 바뀐 응원은 함수가 건너뛴다
  perform public.convert_session_cheers_to_likes(s.id);
  return v_result;
end $function$;

-- ⚠️ 0180(방장은 관리만)의 조건이 들어 있는 **운영 DB의 현행 본문**에서 옮겼다. 0180 파일은 아직 main에 없다.
CREATE OR REPLACE FUNCTION public.get_challenge_period_sessions(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  c public.challenges;
  v_rows jsonb;
begin
  select * into c from public.challenges where id = p_challenge_id;
  if not found then raise exception 'challenge_not_found'; end if;
  if coalesce((select auth.role()), '') <> 'service_role'
     and not public.shares_challenge_with(
       p_challenge_id,
       (select auth.uid())
     ) then
    raise exception 'challenge_not_found';
  end if;

  select coalesce(jsonb_agg(row), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'session_id', s.id,
      'started_at', s.started_at,
      'user_id', s.user_id,
      'completed_at', s.completed_at,
      'duration_minutes', s.duration_minutes,
      'tabata_minutes', s.tabata_minutes,
      'workout_exercises', coalesce((
        select jsonb_agg(jsonb_build_object(
          'exercise_type', we.exercise_type,
          'exercise_name', we.exercise_name,
          'body_part', we.body_part,
          'workout_sets', coalesce((
            select jsonb_agg(jsonb_build_object(
              'weight_kg', ws.weight_kg,
              'reps', ws.reps,
              'distance_meters', ws.distance_meters,
              'duration_seconds', ws.duration_seconds,
              'is_completed', ws.is_completed
            ))
            from public.workout_sets ws where ws.workout_exercise_id = we.id
          ), '[]'::jsonb)
        ))
        from public.workout_exercises we where we.session_id = s.id
      ), '[]'::jsonb)
    ) as row
    from public.workout_sessions s
    join public.challenge_participants cp
      on cp.user_id = s.user_id
     and cp.challenge_id = p_challenge_id
     and cp.status in ('joined', 'dropped')
    where not (c.host_manages_only and s.user_id = c.created_by)  -- 0180
      and s.status = 'completed'
      and s.deleted_at is null
      and s.completed_at >= (c.start_date - 1)::timestamptz
      and s.completed_at <  (c.end_date + 2)::timestamptz
      -- 0185: 챌린지가 끝난 뒤에 확인한 기록은 이미 난 결과를 바꾸지 않는다
      and (s.auto_close_confirmed_at is null
           or s.auto_close_confirmed_at < ((c.end_date + 1)::timestamp at time zone 'Asia/Seoul'))
      and (
        not c.photo_required
        or exists (
          select 1
          from public.workout_images wi
          where wi.session_id = s.id
        )
      )
  ) t;

  return v_rows;
end $function$;

-- 새 함수의 기본 실행 권한을 좁힌다 (기존 함수는 건드리지 않는다)
revoke all on function public.report_workout_activity(uuid, text, timestamptz, int) from public, anon;
revoke all on function public.reopen_auto_closed_workout(uuid) from public, anon;
revoke all on function public.complete_auto_closed_workout(uuid, timestamptz, int) from public, anon;
revoke all on function public.close_stale_workouts() from public, anon, authenticated;
revoke all on function public._finish_workout(uuid, timestamptz, int, int) from public, anon, authenticated;
grant execute on function public.report_workout_activity(uuid, text, timestamptz, int) to authenticated;
grant execute on function public.reopen_auto_closed_workout(uuid) to authenticated;
grant execute on function public.complete_auto_closed_workout(uuid, timestamptz, int) to authenticated;

commit;

notify pgrst, 'reload schema';
