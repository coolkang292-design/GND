-- 0153 — 운동 중 응원한 크루원은 운동이 끝나면 "좋아요한 사람"이 된다 (사용자 결정 2026-11-29)
--
-- 계획서: docs/superpowers/plans/2026-11-29-notification-deeplink-cheer-like.md §3-2
--
-- 무엇을 하나
--   workout_sessions.status 가 active → completed 로 바뀌는 순간 **한 번만**,
--   그 세션에 응원(cheer_type <> 'comment')을 보낸 사람 중 **지금 크루인 사람**마다
--   reactions 에 like 1건을 넣는다. 이미 있으면 아무것도 안 한다.
--
-- ⚠️ 왜 트리거인가 — 운동을 끝내는 함수가 complete_workout · complete_workout_v2 둘이다.
--    한쪽에만 넣으면 형제를 놓친다(0045~0047 사고와 같은 꼴). 상태가 바뀌는 순간에 건다.
--
-- ⚠️ 왜 크루만인가 — send_cheer 는 크루 **또는 같은 active 챌린지 참가자**(0095)를 허용하지만
--    좋아요는 workout_session_crew_visible(크루만)이다. 챌린지로만 엮인 사람에게 만들어 주면
--    본인은 볼 수도 없는 게시물에 좋아요가 박힌다.
--
-- ⚠️ 왜 is_crew_with 를 안 쓰나 — 그 함수는 auth.uid() 기준이다. 트리거는 누가 완료를
--    일으켰는지에 따라 auth.uid() 가 다를 수 있다(관리자·스크립트 경로면 null). 두 사람 기준으로
--    crew_links + is_blocked_between 을 직접 본다. 판정은 is_crew_with 와 같다.
--
-- ⚠️ 알림 — reactions 에는 reactions_notify(notify_reaction) 트리거가 있다. 자동 좋아요가
--    알림을 내면 운동을 끝낸 사람에게 "반응했어요"가 응원자 수만큼 쏟아진다(이미 응원 알림을
--    받은 사람이다). source='cheer' 면 알림을 건너뛴다.
--
-- ⚠️ source 위조 방지 — 클라이언트가 source='cheer' 로 넣어 알림을 끄지 못하게,
--    BEFORE INSERT 트리거가 트랜잭션 지역 설정 gnd.cheer_like='on' 일 때만 'cheer' 를 남긴다.
--    그 설정은 아래 정의자 함수만 켠다(PostgREST 로는 set_config 를 부를 수 없다).
--
-- 한 번만 일어나므로, 나중에 사람이 지운 좋아요는 다시 생기지 않는다.
-- 포인트·챌린지·배지는 reactions 를 읽지 않는다(get_session_actor_profiles 만 읽는다).

-- 1) 출처 칸. 상수 기본값이라 기존 행은 다시 쓰지 않고 'manual' 로 읽힌다.
alter table public.reactions
  add column if not exists source text not null default 'manual';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'reactions_source_check'
       and conrelid = 'public.reactions'::regclass
  ) then
    alter table public.reactions
      add constraint reactions_source_check check (source in ('manual', 'cheer'));
  end if;
end $$;

-- 2) 출처 지키기 — 정의자 함수가 켠 설정이 없으면 언제나 'manual'
create or replace function public.reactions_guard_source()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if coalesce(current_setting('gnd.cheer_like', true), '') <> 'on' then
    new.source := 'manual';
  end if;
  return new;
end $function$;

drop trigger if exists reactions_guard_source on public.reactions;
create trigger reactions_guard_source
  before insert on public.reactions
  for each row execute function public.reactions_guard_source();

-- 3) 자동 좋아요는 알림을 만들지 않는다 (현행 notify_reaction 본문 + 맨 앞 한 줄)
create or replace function public.notify_reaction()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_owner uuid;
  v_nick text;
begin
  -- 0153: 응원에서 바뀐 좋아요는 알리지 않는다. 그 사람은 이미 응원 알림을 받았다.
  if new.source = 'cheer' then
    return new;
  end if;

  select user_id into v_owner from workout_sessions where id = new.session_id;
  if v_owner is not null and v_owner <> new.user_id then
    select nickname into v_nick from profiles where id = new.user_id;
    perform notify(
      v_owner, new.user_id, 'reaction_received', new.session_id,
      coalesce(v_nick, '크루원') || '님이 내 운동에 반응했어요',
      new.reaction_type
    );
  end if;
  return new;
end $function$;

-- 4) 응원 → 좋아요. 한 세션의 응원자를 좋아요로 바꾼다 (트리거와 과거 보정이 같이 쓴다)
create or replace function public.convert_session_cheers_to_likes(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inserted integer := 0;
begin
  perform set_config('gnd.cheer_like', 'on', true);

  insert into public.reactions (session_id, user_id, reaction_type, source)
  select distinct s.id, c.sender_id, 'like', 'cheer'
    from public.workout_sessions s
    join public.cheers c on c.session_id = s.id
   where s.id = p_session_id
     and s.status = 'completed'
     and s.visibility = 'group'
     and s.deleted_at is null
     and c.cheer_type <> 'comment'
     and c.sender_id <> s.user_id
     and exists (
       select 1 from public.crew_links l
        where l.user_a = least(s.user_id, c.sender_id)
          and l.user_b = greatest(s.user_id, c.sender_id)
     )
     and not public.is_blocked_between(s.user_id, c.sender_id)
     -- ⚠️ 종류와 상관없이 이미 반응이 있으면 건너뛴다. 옛 🔥·👏를 남긴 사람에게 like를
     --    더 넣으면 하트 숫자(foldReactions = 종류별 합)가 한 사람을 2로 센다.
     --    리허설에서 실제로 3건이 그랬다(55 → 52).
     and not exists (
       select 1 from public.reactions r
        where r.session_id = s.id and r.user_id = c.sender_id
     )
  on conflict (session_id, user_id, reaction_type) do nothing;

  get diagnostics v_inserted = row_count;
  perform set_config('gnd.cheer_like', 'off', true);
  return v_inserted;
end $function$;

-- 클라이언트가 부르지 못하게 한다 (트리거·관리자 보정 전용)
revoke all on function public.convert_session_cheers_to_likes(uuid) from public, anon, authenticated;

create or replace function public.workout_sessions_cheer_likes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- 실패해도 운동 완료는 성공해야 한다 (send_cheer 포인트 블록과 같은 원칙)
  begin
    perform public.convert_session_cheers_to_likes(new.id);
  exception when others then
    perform set_config('gnd.cheer_like', 'off', true);
    raise warning 'cheer_likes_failed: session=% sqlstate=% msg=%',
      new.id, sqlstate, sqlerrm;
  end;
  return new;
end $function$;

drop trigger if exists workout_sessions_cheer_likes on public.workout_sessions;
create trigger workout_sessions_cheer_likes
  after update of status on public.workout_sessions
  for each row
  when (old.status = 'active' and new.status = 'completed')
  execute function public.workout_sessions_cheer_likes();
