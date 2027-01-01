-- 0184: 챌린지 동안은 참가자끼리 땀짝처럼 본다 + 끝나면 땀짝 신청을 안내한다
--       (사용자 지시 2027-01-01)
--
-- 왜: 운동 글·사진·좋아요·댓글이 모두 `is_crew_with`(땀짝)만 통과했다. 땀짝이 한 쌍도 없는 사진 필수 방에서는
--     올린 사람 말고 아무도 인증사진을 못 봤다.
--
-- 무엇이 열리나: **둘 다 참가자 · 그 챌린지 기간에 한 공개 운동**만. 글·사진·종목과 세트·좋아요·댓글·응원이
--   땀짝과 똑같이 열린다. 나가거나 차단하면 저절로 닫힌다.
-- 끝나면: 기간에 올린 글은 **그대로 남고**, 끝난 뒤의 새 운동과 알림만 안 간다 (사용자 지시 2027-01-01 정정).
--   운동 알림은 `workout_notice_recipients`(0176)가 이미 기간을 보고 멈춘다.
--   2027-01-01보다 먼저 끝난 방은 열지 않는다 — 이 기능이 없던 때의 글이 뒤늦게 공개되면 안 된다.
-- 무엇이 안 열리나: 기간 밖 기록, 비공개 운동, 프로필 표(`profiles`), 콕 찌르기, 기록 열람 — `is_crew_with`는 그대로다.
--   운영만 하는 방장(0180 `host_manages_only`)의 운동도 뺀다.
--
-- 바꾸는 함수는 운영 DB의 현행 본문(2027-01-01 `pg_get_functiondef`)에서 시작했다.
-- 행·표·기존 정책은 바꾸지 않는다. 옛 앱과도 맞는다(옛 앱은 땀짝의 글만 물어본다).
-- 되돌리기: `workout_session_crew_visible`·`session_crew_shared`에서 `challenge_session_shared` 줄을 빼고
--   정책 `sessions_select_challenge`를 지운다.

begin;

-- ── 1. 챌린지 동안 보이는 운동인가 ─────────────────────────────
create or replace function public.challenge_session_shared(p_session_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1
    from public.workout_sessions s
    join public.challenge_participants theirs
      on theirs.user_id = s.user_id and theirs.status = 'joined'
    join public.challenges c
      on c.id = theirs.challenge_id
     and (c.status = 'active' or (c.status = 'ended' and c.end_date >= date '2027-01-01'))
    join public.challenge_participants mine
      on mine.challenge_id = c.id and mine.status = 'joined'
     and mine.user_id = (select auth.uid())
    where s.id = p_session_id
      and s.user_id <> (select auth.uid())
      -- 운동 중 표시와 응원은 챌린지가 진행 중일 때만
      and (s.status = 'completed' or (s.status = 'active' and c.status = 'active'))
      and s.visibility = 'group'
      and s.deleted_at is null
      and not (c.host_manages_only and s.user_id = c.created_by)
      -- 시작 쪽은 시간대 차이를 덮으려고 하루 넉넉하다(0183). 끝 쪽은 챌린지가 끝나는 한국 자정에 딱 맞춘다 —
      -- 넉넉하면 끝난 다음 날의 새 운동이 보인다. 마지막 날 시작해 자정을 넘긴 운동은 챌린지 운동이다
      and coalesce(s.completed_at, s.started_at) >= (c.start_date - 1)::timestamptz
      and coalesce(s.started_at, s.completed_at) < ((c.end_date + 1)::timestamp at time zone 'Asia/Seoul')
      and not public.is_blocked_between((select auth.uid()), s.user_id)
  );
$$;

revoke all on function public.challenge_session_shared(uuid) from public, anon;
grant execute on function public.challenge_session_shared(uuid) to authenticated;

-- 사진·사진 파일·종목·세트·좋아요·댓글이 모두 이 함수에 기댄다
create or replace function public.workout_session_crew_visible(sid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from workout_sessions s
    where s.id = sid
      and s.visibility = 'group'
      and s.status = 'completed'
      and s.deleted_at is null
      and (s.user_id = (select auth.uid())           -- 0039: 자기접근
           or public.is_crew_with(s.user_id)         -- 0039
           or public.challenge_session_shared(s.id)) -- 0184
  )
$$;

-- 운동 시작·끝 신호(`workout_events`)와 응원·댓글 읽기
create or replace function public.session_crew_shared(sid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from workout_sessions s
    where s.id = sid
      and s.visibility = 'group'
      and (s.user_id = (select auth.uid())           -- 0039: 자기접근
           or public.is_crew_with(s.user_id)         -- 0039
           or public.challenge_session_shared(s.id)) -- 0184
  )
$$;

-- 글 자체. 기존 정책은 `is_crew_with`를 직접 적어 두어서 새 정책을 더한다
create policy sessions_select_challenge on public.workout_sessions
  for select to authenticated
  using (
    visibility = 'group' and status = 'completed' and deleted_at is null
    and public.challenge_session_shared(id)
  );

-- ── 2. 피드가 누구 글까지 물어볼까 ─────────────────────────────
-- 땀짝은 이미 알고 있으므로 뺀다. 끝난 방의 사람도 준다 — 어느 글이 보이는지는 위 1번이 정한다.
-- 방을 둘 이상 같이 했으면 진행 중인 방, 그다음 먼저 시작한 방 이름 하나.
-- `profiles` 정책을 넓히지 않고 닉네임·사진 두 칸만 준다.
create or replace function public.get_challenge_peers()
returns table (
  user_id uuid, nickname text, avatar_url text, challenge_id uuid, challenge_name text,
  challenge_active boolean
)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select distinct on (theirs.user_id)
         theirs.user_id, p.nickname, p.avatar_url, c.id, c.name, c.status = 'active'
  from public.challenge_participants mine
  join public.challenges c on c.id = mine.challenge_id
   and (c.status = 'active' or (c.status = 'ended' and c.end_date >= date '2027-01-01'))
  join public.challenge_participants theirs
    on theirs.challenge_id = c.id and theirs.status = 'joined'
  join public.profiles p on p.id = theirs.user_id
  where mine.user_id = (select auth.uid())
    and mine.status = 'joined'
    and theirs.user_id <> (select auth.uid())
    and not (c.host_manages_only and theirs.user_id = c.created_by)
    and not public.is_crew_with(theirs.user_id)
    and not public.is_blocked_between((select auth.uid()), theirs.user_id)
  order by theirs.user_id, (c.status = 'active') desc, c.start_date, c.id;
$$;

revoke all on function public.get_challenge_peers() from public, anon;
grant execute on function public.get_challenge_peers() to authenticated;

-- ── 3. 운동 중 응원 → 좋아요 (0153) ────────────────────────────
-- 땀짝만 바꾸던 것을 같은 챌린지 참가자까지. 그래야 피드에 누가 응원했는지 닉네임이 남는다.
create or replace function public.convert_session_cheers_to_likes(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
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
     and (
       exists (
         select 1 from public.crew_links l
          where l.user_a = least(s.user_id, c.sender_id)
            and l.user_b = greatest(s.user_id, c.sender_id)
       )
       or exists (  -- 0184
         select 1
           from public.challenges ch
           join public.challenge_participants a
             on a.challenge_id = ch.id and a.status = 'joined' and a.user_id = s.user_id
           join public.challenge_participants b
             on b.challenge_id = ch.id and b.status = 'joined' and b.user_id = c.sender_id
          where ch.status = 'active'
            and not (ch.host_manages_only and ch.created_by = s.user_id)
       )
     )
     and not public.is_blocked_between(s.user_id, c.sender_id)
     and not exists (
       select 1 from public.reactions r
        where r.session_id = s.id and r.user_id = c.sender_id
     )
  on conflict (session_id, user_id, reaction_type) do nothing;

  get diagnostics v_inserted = row_count;
  perform set_config('gnd.cheer_like', 'off', true);
  return v_inserted;
end $$;

-- ── 4. 끝난 뒤 땀짝 신청 안내 ──────────────────────────────────
-- 함께한 사람 중 아직 땀짝이 아닌 사람. 알림의 인원수와 결과 화면의 명단이 이 하나를 같이 쓴다.
-- ⚠️ 사람을 인자로 받으므로 앱에서는 못 부른다.
create or replace function public.challenge_crew_candidates(p_challenge_id uuid, p_user_id uuid)
returns table (user_id uuid)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select theirs.user_id
  from public.challenge_participants mine
  join public.challenges c on c.id = mine.challenge_id and c.status = 'ended'
  join public.challenge_participants theirs
    on theirs.challenge_id = c.id and theirs.status = 'joined' and theirs.user_id <> p_user_id
  where mine.challenge_id = p_challenge_id
    and mine.user_id = p_user_id
    and mine.status = 'joined'
    and not exists (
      select 1 from public.crew_links l
       where l.user_a = least(p_user_id, theirs.user_id)
         and l.user_b = greatest(p_user_id, theirs.user_id)
    )
    and not public.is_blocked_between(p_user_id, theirs.user_id);
$$;

revoke all on function public.challenge_crew_candidates(uuid, uuid) from public, anon, authenticated;

create or replace function public.get_challenge_crew_candidates(p_challenge_id uuid)
returns table (user_id uuid, nickname text, avatar_url text, requested boolean)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select p.id, p.nickname, p.avatar_url,
         exists (
           select 1 from public.crew_requests r
            where r.requester_id = (select auth.uid())
              and r.addressee_id = p.id and r.status = 'pending'
         )
  from public.challenge_crew_candidates(p_challenge_id, (select auth.uid())) t
  join public.profiles p on p.id = t.user_id
  order by p.nickname, p.id;
$$;

revoke all on function public.get_challenge_crew_candidates(uuid) from public, anon;
grant execute on function public.get_challenge_crew_candidates(uuid) to authenticated;

-- 알림은 하나만 보낸다(결과 + 땀짝 안내). 둘로 나누면 같은 순간에 폰이 두 번 울린다.
create or replace function public.notify_challenge_ended(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  perform public.notify(
    t.user_id, null, 'challenge_ended', p_challenge_id,
    '🏆 챌린지 결과가 나왔어요',
    case when t.others > 0
      then '이제 새 운동과 알림은 서로에게 안 가요. 계속 보려면 함께한 '
           || t.others || '명에게 땀짝을 신청해 보세요 🤝'
      else '챌린지 탭에서 최종 순위를 확인하세요'
    end
  )
  from (
    select cp.user_id,
           (select count(*) from public.challenge_crew_candidates(p_challenge_id, cp.user_id)) as others
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id and cp.status = 'joined'
  ) t;
exception when others then
  -- 알림이 실패해도 챌린지는 끝나야 한다
  raise warning 'notify_challenge_ended failed: % %', sqlstate, sqlerrm;
end $$;

revoke all on function public.notify_challenge_ended(uuid) from public, anon, authenticated;

create or replace function public.autofinalize_due_challenges()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_ended int := 0;
  c record;
begin
  for c in
    select ch.id from challenges ch
    where ch.status = 'active' and ch.end_date < v_today
    order by ch.end_date
    for update
  loop
    update challenges set status = 'ended' where id = c.id;
    v_ended := v_ended + 1;
    perform public.notify_challenge_ended(c.id);  -- 0184
  end loop;

  return jsonb_build_object('ended', v_ended);
end $$;

-- 참가자가 직접 결과를 연 경우. 예전엔 여기서 끝나면 **아무에게도 알림이 안 갔다**
create or replace function public.finalize_challenge(p_challenge_id uuid)
returns challenges
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c challenges;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into c from challenges
  where id = p_challenge_id
  for update;

  -- 0046: is_group_member → is_challenge_participant
  if not found or not public.is_challenge_participant(p_challenge_id, auth.uid()) then
    raise exception 'challenge_not_found';
  end if;
  if c.status <> 'active' then
    raise exception 'invalid_status:%', c.status;
  end if;
  if c.end_date >= (now() at time zone 'Asia/Seoul')::date then
    raise exception 'not_ended_yet';
  end if;

  update challenges set status = 'ended'
  where id = p_challenge_id
  returning * into c;
  perform public.notify_challenge_ended(c.id);  -- 0184
  return c;
end $$;

commit;
