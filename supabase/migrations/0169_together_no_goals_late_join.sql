-- 0169 함께 모으는 방(공동 목표·기부) — 개인 목표 없이 시작, 시작한 뒤에도 참가 (2026-12-26)
--
-- 요청: 리부트랩 기부챌린지 — 목표 정하기 삭제, 1월 중간 참가 허용.
--   · autostart_due_challenges   목표가 없다고 dropped로 빼지 않는다
--   · remind_upcoming_challenges "목표를 안 세우면 빠져요"를 보내지 않는다
--   · join_challenge_with_code   active여도 종료일까지 참가 (신규용 join_challenge_as_newcomer도 이걸 부른다)
--   · issue_challenge_invite_code 같은 조건으로 링크 발급
-- 겨루기 방은 하나도 바뀌지 않는다. 기존 행을 고치지 않는다 — 함수 본문만 바꾼다(비파괴).
--
-- ⚠️ 일부러 안 고친 것
--   · start_challenge: 방장이 아닌 참가자도 부를 수 있고 전원 목표·동의가 그걸 막는다.
--     조건만 빼면 아무나 일찍 시작할 수 있다. 함께 모으는 방은 시작일에 자동으로 연다.
--   · invite_to_challenge·accept_challenge_invite: 앱 안 초대는 시작 전까지만. 시작 뒤에는 링크로 들어온다.

CREATE OR REPLACE FUNCTION public.autostart_due_challenges()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_started int := 0;
  v_dropped int := 0;
  v_dropped_ids uuid[];
  v_team_blocked int := 0;  -- 0157
  v_block text;             -- 0157
  c record;
begin
  for c in
    select ch.id, ch.name,
           ch.competition_mode, ch.team_size, ch.start_date,          -- 0157
           ch.created_by, ch.team_start_blocked_for,                   -- 0157
           (ch.goal_style = 'together' or ch.donation_enabled) as together  -- 0169
    from challenges ch
    where ch.status = 'setup' and ch.start_date <= v_today
    order by ch.start_date
    for update
  loop
    -- ── 0157: 단체전은 조건이 다 맞을 때만 시작 ──────────────────
    if c.competition_mode = 'team' then
      v_block := public.team_start_blocker(c.id);
      if v_block is not null then
        v_team_blocked := v_team_blocked + 1;
        if c.team_start_blocked_for is distinct from c.start_date then
          update challenges set team_start_blocked_for = c.start_date where id = c.id;
          begin
            perform notify(
              c.created_by, null, 'challenge_starting_soon', c.id,
              '⚠️ ' || c.name || ' · 아직 시작하지 못했어요',
              '단체전은 두 팀이 ' || c.team_size || '명씩 모이고 모두 목표·동의를 마쳐야 시작돼요. '
                || '대기실에서 확인하거나 일정을 다시 정해 주세요'
            );
          exception when others then null;
          end;
        end if;
        continue;
      end if;
      -- 조건 충족 = 목표 없는 사람이 없다 → 아래 dropped 처리는 0명이다
      update challenge_teams set locked_member_count = c.team_size where challenge_id = c.id;
    end if;

    -- 목표 0개인 joined는 명단에서 뺀다 (설계 §4.2). 행은 남긴다 — 지우면
    -- 수락 때 맺어진 crew_links의 근거가 사라진다.
    -- 0169: 함께 모으는 방은 개인 목표가 없다 — 목표가 없다고 빼지 않는다.
    with dropped as (
      update challenge_participants cp
         set status = 'dropped'
       where cp.challenge_id = c.id
         and cp.status = 'joined'
         and not c.together  -- 0169
         and not exists (
           select 1 from user_goals ug
           where ug.challenge_id = c.id and ug.user_id = cp.user_id
         )
      returning cp.user_id
    )
    select coalesce(array_agg(user_id), '{}'::uuid[]) into v_dropped_ids from dropped;
    v_dropped := v_dropped + coalesce(array_length(v_dropped_ids, 1), 0);

    -- 미응답 초대는 만료시킨다
    delete from challenge_participants
    where challenge_id = c.id and status = 'invited';

    update challenges set status = 'active' where id = c.id;
    v_started := v_started + 1;

    -- 남은 참가자에게 시작 알림
    begin
      perform notify(
        cp.user_id, null, 'challenge_started', c.id,
        '🏁 챌린지가 시작됐어요', '오늘부터 기록이 반영돼요'
      ) from challenge_participants cp
      where cp.challenge_id = c.id and cp.status = 'joined';
    exception when others then null;
    end;

    -- 0077: **빠진 사람에게도 말해 준다.** 조용히 사라지지 않게.
    -- ⚠ `unnest(arr) u`로 쓰면 별칭 `u`가 테이블이자 컬럼이라 모호하다.
    --   `as t(uid)`로 컬럼 이름을 못 박는다.
    begin
      perform notify(
        t.uid, null, 'challenge_dropped', c.id,
        '이번 챌린지에선 빠졌어요',
        c.name || ' · 목표를 세우지 않아 이번 회차 집계에서 빠졌어요. 다음엔 함께해요'
      ) from unnest(v_dropped_ids) as t(uid);
    exception when others then null;
    end;
  end loop;

  return jsonb_build_object(
    'started', v_started, 'dropped', v_dropped,
    'team_blocked', v_team_blocked  -- 0157
  );
end $function$;

CREATE OR REPLACE FUNCTION public.remind_upcoming_challenges()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tomorrow date := ((now() at time zone 'Asia/Seoul')::date + 1);
  v_sent int := 0;
  v_n int;
  c record;
  p record;
begin
  for c in
    select ch.id, ch.name,
           (ch.goal_style = 'together' or ch.donation_enabled) as together  -- 0169
    from challenges ch
    where ch.status = 'setup' and ch.start_date = v_tomorrow
  loop
    for p in
      select cp.user_id,
             -- 0169: 함께 모으는 방은 목표를 묻지 않으므로 "목표를 안 세우면 빠져요"를 보내지 않는다
             c.together or exists (
               select 1 from user_goals ug
               where ug.challenge_id = c.id and ug.user_id = cp.user_id
             ) as has_goal
      from challenge_participants cp
      where cp.challenge_id = c.id and cp.status = 'joined'
    loop
      insert into notifications
        (user_id, actor_id, type, reference_id, title, body, dedupe_key)
      values (
        p.user_id, null, 'challenge_starting_soon', c.id,
        case when p.has_goal
             then '내일 챌린지가 시작돼요 🏁'
             else '내일 시작! 목표를 아직 안 세웠어요 🎯' end,
        case when p.has_goal
             then c.name || ' · 내일부터 기록이 반영돼요'
             else c.name || ' · 오늘 안에 목표를 세우지 않으면 이번 챌린지에선 빠져요' end,
        'challenge_starting_soon:' || c.id::text || ':' || p.user_id::text
      )
      on conflict (dedupe_key) do nothing;
      get diagnostics v_n = row_count;
      v_sent := v_sent + v_n;
    end loop;
  end loop;

  return jsonb_build_object('sent', v_sent);
end $function$;

CREATE OR REPLACE FUNCTION public.join_challenge_with_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me uuid := auth.uid();
  c public.challenges;
  v_row public.challenge_participants;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select * into c
  from public.challenges
  where invite_code = upper(trim(p_code));

  if not found then raise exception 'invalid_invite_code'; end if;

  perform pg_advisory_xact_lock(hashtext(c.id::text));

  -- 0085: `for update` 추가. start_challenge가 advisory lock을 쓰지 않고
  --       challenges 행만 잠그기 때문에, 여기서도 같은 행을 잡아야 직렬화된다.
  select * into c from public.challenges where id = c.id for update;
  -- 0169: 함께 모으는 방(공동 목표·기부)은 겨루지 않으므로 시작한 뒤에도 종료일까지 들어올 수 있다.
  --       겨루기 방은 지금처럼 시작하면 닫힌다.
  if c.status = 'active' and (c.goal_style = 'together' or c.donation_enabled) then
    if c.end_date < (now() at time zone 'Asia/Seoul')::date then
      raise exception 'invalid_status:ended';
    end if;
  elsif c.status <> 'setup' then
    raise exception 'invalid_status:%', c.status;
  end if;

  select * into v_row
  from public.challenge_participants
  where challenge_id = c.id
    and user_id = v_me
  for update;

  if found and v_row.status = 'joined' then
    raise exception 'already_joined';
  end if;

  insert into public.challenge_participants (
    challenge_id,
    user_id,
    role,
    status,
    joined_at
  )
  values (
    c.id,
    v_me,
    'member',
    'joined',
    now()
  )
  on conflict (challenge_id, user_id)
  do update set status = 'joined', joined_at = now();

  return jsonb_build_object(
    'status', 'joined',
    'challengeId', c.id,
    'challengeName', c.name,
    'crewLinked', 0
  );
end $function$;

CREATE OR REPLACE FUNCTION public.issue_challenge_invite_code(p_challenge_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c challenges;
  v_code text;
  i int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;

  select * into c from challenges where id = p_challenge_id for update;
  if not found or not public.is_challenge_participant(p_challenge_id, auth.uid()) then
    raise exception 'challenge_not_found';
  end if;
  -- 0169: 함께 모으는 방은 시작한 뒤에도 초대 링크를 만든다 (join_challenge_with_code와 같은 조건)
  if c.status = 'active' and (c.goal_style = 'together' or c.donation_enabled) then
    if c.end_date < (now() at time zone 'Asia/Seoul')::date then
      raise exception 'invalid_status:ended';
    end if;
  elsif c.status <> 'setup' then
    raise exception 'invalid_status:%', c.status;
  end if;

  -- 0091: 방장 전용 해제. 방에 들어온 사람은 누구나 링크를 나눌 수 있다
  -- (카카오 단톡방·디스코드와 같은 방식, 사장님 결정 2026-08-31).

  if c.invite_code is not null then return c.invite_code; end if;

  -- 유니크 충돌은 32^5 = 3355만 분의 1이지만, 났을 때 조용히 실패하면 안 되므로
  -- 몇 번 다시 뽑고 그래도 안 되면 예외를 낸다.
  for i in 1..10 loop
    v_code := public.generate_invite_code();
    begin
      update challenges set invite_code = v_code where id = p_challenge_id;
      return v_code;
    exception when unique_violation then
      -- 다음 루프에서 다시 뽑는다
    end;
  end loop;
  raise exception 'code_generation_failed';
end $function$;
