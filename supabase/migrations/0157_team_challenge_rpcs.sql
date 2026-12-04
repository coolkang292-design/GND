-- 0157: 단체전(3:3) MVP — 심부름 함수(RPC) (Issue #35)
--
-- 설계: docs/superpowers/specs/2026-12-04-team-challenge-mvp-review.md §4-2
-- 전제: 0156(칼럼·팀 테이블·트리거)이 먼저 적용돼 있어야 한다. 같은 날 0156 → 0157 순서.
--
-- ⚠️ 비파괴. 새 함수 6개 + 기존 함수 2개 `create or replace`(본문 보존 + 단체전 분기만 추가).
--    개인전 RPC 시그니처 변경 0건. create_challenge_room은 **건드리지 않는다**
--    (파라미터를 늘리면 같은 이름 함수가 2개가 되어 PostgREST가 어느 쪽을 부를지 모른다 — 검토 A7).
--
-- ⚠️ start_challenge · autostart_due_challenges 본문은 **운영 DB에서 직접 읽은 현행 정의**
--    (pg_get_functiondef, 2026-12-04)를 그대로 옮기고 `-- 0157` 표시한 줄만 더했다.
--    개인전(competition_mode='individual')은 더한 줄을 하나도 지나가지 않는다.
--
-- 되돌리기(drop은 승인 후):
--   start_challenge · autostart_due_challenges → docs/db-current-schema.sql의 0157 이전 정의로 create or replace
--   drop function if exists public.create_team_challenge_room(text, date, date, boolean, integer);
--   drop function if exists public.assign_challenge_team(uuid, uuid, uuid);
--   drop function if exists public.randomize_challenge_teams(uuid);
--   drop function if exists public.rename_challenge_team(uuid, text);
--   drop function if exists public.can_create_team_challenge();
--   drop function if exists public.team_start_blocker(uuid);

begin;

-- ============================================================
-- 1) can_create_team_challenge — "나는 단체전을 만들 수 있나" (베타 스위치 D4)
-- ============================================================
-- 화면은 이걸로 "개인전/단체전" 선택지를 보일지 정한다. 진짜 관문은 2)의 생성 함수 안이다.

create or replace function public.can_create_team_challenge()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.enabled from public.team_challenge_settings s where s.singleton), false)
     and exists (
       select 1 from public.team_challenge_beta_users b
        where b.user_id = (select auth.uid())
     )
     and not public.is_anonymous_session()
$$;

revoke execute on function public.can_create_team_challenge() from public, anon;
grant execute on function public.can_create_team_challenge() to authenticated;

-- ============================================================
-- 2) create_team_challenge_room — 단체전 방 만들기
-- ============================================================
--
-- 방 만들기 절차(그룹 자동 생성·초대 코드·방장 참가)는 **베끼지 않고** create_challenge_room을
-- 그대로 부른 뒤, 같은 트랜잭션에서 단체전으로 바꾸고 팀 2개를 만든다.
-- 베낀 절차는 원본이 고쳐질 때 혼자 낡는다(0105 join_challenge_as_newcomer와 같은 이유).
--
-- 방장은 레드 팀에 먼저 넣는다. 대기실에서 방장이 직접 옮길 수 있다.

create or replace function public.create_team_challenge_room(
  p_name text,
  p_start_date date,
  p_end_date date,
  p_photo_required boolean default true,
  p_team_size integer default 3
)
returns public.challenges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me  uuid := auth.uid();
  c     challenges;
  v_red uuid;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;
  if not public.can_create_team_challenge() then raise exception 'team_beta_only'; end if;
  if p_team_size is null or p_team_size not between 2 and 5 then
    raise exception 'invalid_team_size';
  end if;

  c := public.create_challenge_room(p_name, p_start_date, p_end_date, coalesce(p_photo_required, true));

  -- 단체전은 V2 점수만(0156 check). discoverable은 기본 false 그대로 — 트리거가 true를 막는다.
  update challenges
     set competition_mode = 'team',
         team_size = p_team_size,
         scoring_version = 2
   where id = c.id
  returning * into c;

  insert into challenge_teams (challenge_id, slot, name, color)
  values (c.id, 1, '레드', 'red')
  returning id into v_red;

  insert into challenge_teams (challenge_id, slot, name, color)
  values (c.id, 2, '블루', 'blue');

  update challenge_participants
     set team_id = v_red
   where challenge_id = c.id and user_id = v_me;

  return c;
end;
$$;

revoke execute on function public.create_team_challenge_room(text, date, date, boolean, integer) from public, anon;
grant execute on function public.create_team_challenge_room(text, date, date, boolean, integer) to authenticated;

-- ============================================================
-- 3) assign_challenge_team — 방장이 한 사람을 팀에 넣기/빼기
-- ============================================================
-- p_team_id = null 이면 미배정으로 뺀다.
-- 방 행을 `for update`로 잡아 동시 배정을 한 줄로 세운다(정원 검사가 겹치지 않게).

create or replace function public.assign_challenge_team(
  p_challenge_id uuid,
  p_user_id uuid,
  p_team_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     uuid := auth.uid();
  c        challenges;
  v_status text;
  v_count  int;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select * into c from challenges where id = p_challenge_id for update;
  if not found or not public.is_challenge_participant(p_challenge_id, v_me) then
    raise exception 'challenge_not_found';
  end if;
  if c.created_by <> v_me then raise exception 'not_host'; end if;
  if c.competition_mode <> 'team' then raise exception 'not_team_challenge'; end if;
  if c.status <> 'setup' then raise exception 'invalid_status:%', c.status; end if;

  select cp.status into v_status
    from challenge_participants cp
   where cp.challenge_id = p_challenge_id and cp.user_id = p_user_id
   for update;
  if not found or v_status <> 'joined' then raise exception 'not_joined'; end if;

  if p_team_id is not null then
    -- 복합 FK가 다른 방 팀을 막지만, 알아듣기 쉬운 에러를 먼저 낸다
    if not exists (
      select 1 from challenge_teams t
       where t.id = p_team_id and t.challenge_id = p_challenge_id
    ) then
      raise exception 'team_not_found';
    end if;

    select count(*) into v_count
      from challenge_participants cp
     where cp.challenge_id = p_challenge_id
       and cp.team_id = p_team_id
       and cp.status = 'joined'
       and cp.user_id <> p_user_id;
    if v_count >= c.team_size then raise exception 'team_full:%', c.team_size; end if;
  end if;

  update challenge_participants
     set team_id = p_team_id
   where challenge_id = p_challenge_id and user_id = p_user_id;

  return jsonb_build_object('userId', p_user_id, 'teamId', p_team_id);
end;
$$;

revoke execute on function public.assign_challenge_team(uuid, uuid, uuid) from public, anon;
grant execute on function public.assign_challenge_team(uuid, uuid, uuid) to authenticated;

-- ============================================================
-- 4) randomize_challenge_teams — 방장이 무작위로 고르게 나누기
-- ============================================================
-- joined 전원을 섞어 레드·블루에 번갈아 넣는다 → 두 팀 인원 차이는 최대 1명.
-- joined는 트리거(0156)가 team_size×2를 못 넘게 막으므로 한 팀이 정원을 넘지 않는다.

create or replace function public.randomize_challenge_teams(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     uuid := auth.uid();
  c        challenges;
  v_t1     uuid;
  v_t2     uuid;
  v_joined int;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select * into c from challenges where id = p_challenge_id for update;
  if not found or not public.is_challenge_participant(p_challenge_id, v_me) then
    raise exception 'challenge_not_found';
  end if;
  if c.created_by <> v_me then raise exception 'not_host'; end if;
  if c.competition_mode <> 'team' then raise exception 'not_team_challenge'; end if;
  if c.status <> 'setup' then raise exception 'invalid_status:%', c.status; end if;

  select t.id into v_t1 from challenge_teams t where t.challenge_id = p_challenge_id and t.slot = 1;
  select t.id into v_t2 from challenge_teams t where t.challenge_id = p_challenge_id and t.slot = 2;
  if v_t1 is null or v_t2 is null then raise exception 'team_not_found'; end if;

  select count(*) into v_joined
    from challenge_participants cp
   where cp.challenge_id = p_challenge_id and cp.status = 'joined';
  if v_joined > c.team_size * 2 then raise exception 'team_full:%', c.team_size * 2; end if;

  with shuffled as (
    select cp.user_id, row_number() over (order by random()) as rn
      from challenge_participants cp
     where cp.challenge_id = p_challenge_id and cp.status = 'joined'
  )
  update challenge_participants cp
     set team_id = case when s.rn % 2 = 1 then v_t1 else v_t2 end
    from shuffled s
   where cp.challenge_id = p_challenge_id
     and cp.user_id = s.user_id;

  return jsonb_build_object('assigned', v_joined);
end;
$$;

revoke execute on function public.randomize_challenge_teams(uuid) from public, anon;
grant execute on function public.randomize_challenge_teams(uuid) to authenticated;

-- ============================================================
-- 5) rename_challenge_team — 방장이 팀 이름 바꾸기 (시작 전만)
-- ============================================================

create or replace function public.rename_challenge_team(p_team_id uuid, p_name text)
returns public.challenge_teams
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me   uuid := auth.uid();
  v_cid  uuid;
  c      challenges;
  t      challenge_teams;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_me is null then raise exception 'not_authenticated'; end if;
  if char_length(v_name) not between 1 and 20 then raise exception 'invalid_team_name'; end if;

  select ct.challenge_id into v_cid from challenge_teams ct where ct.id = p_team_id;
  if v_cid is null then raise exception 'team_not_found'; end if;

  select * into c from challenges where id = v_cid for update;
  if not public.is_challenge_participant(v_cid, v_me) then raise exception 'team_not_found'; end if;
  if c.created_by <> v_me then raise exception 'not_host'; end if;
  if c.status <> 'setup' then raise exception 'invalid_status:%', c.status; end if;

  update challenge_teams set name = v_name where id = p_team_id returning * into t;
  return t;
end;
$$;

revoke execute on function public.rename_challenge_team(uuid, text) from public, anon;
grant execute on function public.rename_challenge_team(uuid, text) to authenticated;

-- ============================================================
-- 6) team_start_blocker — 단체전이 지금 시작될 수 있나 (내부 전용)
-- ============================================================
-- null = 시작 가능. 아니면 막힌 이유 코드. start_challenge와 autostart가 **같은 함수**로 판단한다
-- — 둘이 따로 검사하면 형제 함수 한쪽만 고치는 사고(0045→0046→0047)가 난다.
--
--   team_roster_incomplete:현재/필요   joined가 team_size×2가 아니다
--   team_unassigned:명                  팀이 없는 joined가 있다
--   team_unbalanced                     두 팀 인원이 team_size씩이 아니다
--   kpi_incomplete:채움/전체            목표 안 세운 사람이 있다
--   consent_incomplete:동의/전체        동의 안 한 사람이 있다

create or replace function public.team_start_blocker(p_challenge_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c          challenges;
  v_total    int;
  v_unassign int;
  v_bad_team int;
  v_missing  int;
  v_approved int;
begin
  select * into c from challenges where id = p_challenge_id;
  if not found or c.competition_mode <> 'team' then return null; end if;

  select count(*) into v_total
    from challenge_participants cp
   where cp.challenge_id = p_challenge_id and cp.status = 'joined';
  if v_total <> c.team_size * 2 then
    return format('team_roster_incomplete:%s/%s', v_total, c.team_size * 2);
  end if;

  select count(*) into v_unassign
    from challenge_participants cp
   where cp.challenge_id = p_challenge_id and cp.status = 'joined' and cp.team_id is null;
  if v_unassign > 0 then return format('team_unassigned:%s', v_unassign); end if;

  select count(*) into v_bad_team
    from challenge_teams t
   where t.challenge_id = p_challenge_id
     and (select count(*) from challenge_participants cp
           where cp.challenge_id = p_challenge_id
             and cp.team_id = t.id
             and cp.status = 'joined') <> c.team_size;
  if v_bad_team > 0
     or (select count(*) from challenge_teams t where t.challenge_id = p_challenge_id) <> 2 then
    return 'team_unbalanced';
  end if;

  select count(*) into v_missing
    from challenge_participants cp
   where cp.challenge_id = p_challenge_id
     and cp.status = 'joined'
     and not exists (select 1 from user_goals ug
                      where ug.challenge_id = p_challenge_id and ug.user_id = cp.user_id);
  if v_missing > 0 then
    return format('kpi_incomplete:%s/%s', v_total - v_missing, v_total);
  end if;

  select count(*) into v_approved
    from challenge_goal_approvals a
   where a.challenge_id = p_challenge_id
     and exists (select 1 from challenge_participants cp
                  where cp.challenge_id = p_challenge_id
                    and cp.user_id = a.approver_id
                    and cp.status = 'joined');
  if v_approved < v_total then
    return format('consent_incomplete:%s/%s', v_approved, v_total);
  end if;

  return null;
end;
$$;

revoke execute on function public.team_start_blocker(uuid) from public, anon, authenticated;

-- ============================================================
-- 7) start_challenge — 현행 본문 + 단체전 검사 (0157 표시 줄만 추가)
-- ============================================================

create or replace function public.start_challenge(p_challenge_id uuid)
 returns challenges
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r      record;
  v_nick text; c challenges; total int; missing int; approvals int;
  v_block text;  -- 0157
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into c from challenges where id = p_challenge_id for update;
  -- 0045: is_group_member → is_challenge_participant
  if not found or not public.is_challenge_participant(p_challenge_id, auth.uid()) then
    raise exception 'challenge_not_found';
  end if;
  if c.status <> 'setup' then raise exception 'invalid_status:%', c.status; end if;

  -- 0045: group_members → challenge_participants (joined만)
  select count(*) into total from challenge_participants cp
  where cp.challenge_id = p_challenge_id and cp.status = 'joined';

  -- 참가자가 0명인 상태로 시작되면 랭킹도 집계도 빈 껍데기가 된다.
  -- create_challenge_room이 방장을 host·joined로 넣으므로 정상 경로에선 1 이상이다.
  if total = 0 then raise exception 'no_participants'; end if;

  select count(*) into missing from challenge_participants cp
  where cp.challenge_id = p_challenge_id
    and cp.status = 'joined'
    and not exists (select 1 from user_goals ug
                    where ug.challenge_id = p_challenge_id and ug.user_id = cp.user_id);
  if missing > 0 then raise exception 'kpi_incomplete:%/%', total - missing, total; end if;

  -- 전원 동의 게이트 (0025). 대상만 참가자로 바뀐다.
  select count(*) into approvals from challenge_goal_approvals a
  where a.challenge_id = p_challenge_id
    and exists (select 1 from challenge_participants cp
                where cp.challenge_id = p_challenge_id
                  and cp.user_id = a.approver_id
                  and cp.status = 'joined');
  if approvals < total then raise exception 'consent_incomplete:%/%', approvals, total; end if;

  -- ── 0157: 단체전 — 두 팀이 정확히 team_size명씩, 미배정 0 ──────────
  --    검사와 인원 고정과 상태 변경이 한 트랜잭션이고, 방 행을 위에서 `for update`로
  --    잡았으므로 그 사이에 누가 들어오거나 팀을 옮길 수 없다.
  if c.competition_mode = 'team' then
    v_block := public.team_start_blocker(p_challenge_id);
    if v_block is not null then raise exception '%', v_block; end if;
    update challenge_teams set locked_member_count = c.team_size
     where challenge_id = p_challenge_id;
  end if;

  update challenges set status = 'active' where id = p_challenge_id returning * into c;

  -- ── 0088: 시작 알림 ────────────────────────────────────────
  --
  -- 여기가 비어 있었다. `autostart_due_challenges`(예정일 도래)에만 알림이 붙어
  -- 있어서, **방장이 `지금 바로 시작하기`로 직접 시작하면 아무도 몰랐다.**
  -- 공개 모집으로 모르는 사람이 들어오면서 이게 진짜 문제가 된다 — 밖에서 말로
  -- 전할 사이가 아니다.
  --
  -- ⚠️ 중복 알림은 안 난다. `autostart_due_challenges`는 `setup`인 방만 올리는데,
  --    여기까지 왔으면 이미 `active`라 그 cron이 이 방을 건드리지 않는다.
  select nickname into v_nick from profiles where id = auth.uid();

  for r in
    select cp.user_id
    from challenge_participants cp
    where cp.challenge_id = p_challenge_id
      and cp.status = 'joined'
  loop
    continue when r.user_id = auth.uid();   -- 시작한 본인에게는 안 보낸다
    perform notify(
      r.user_id,
      auth.uid(),
      'challenge_started',
      p_challenge_id,                        -- ⚠ 챌린지 id다. 딥링크가 이걸 쓴다
      '🚀 ' || c.name || ' 시작!',
      coalesce(v_nick, '방장') || '님이 챌린지를 시작했어요'
    );
  end loop;

  return c;
end $function$;

-- ============================================================
-- 8) autostart_due_challenges — 현행 본문 + 단체전 분기 (0157 표시 줄만 추가)
-- ============================================================
--
-- 개인전: 지금과 같다(목표 없는 사람 dropped → 시작).
-- 단체전: 사람을 빼고 시작하면 3:2가 된다. 그래서 **조건이 안 맞으면 시작하지 않고**
--         방장에게 알린다. 같은 시작일로는 한 번만 알린다(team_start_blocked_for).
--         방장은 사람을 모으거나, 일정을 바꾸거나, 방을 취소할 수 있다.
-- ⚠️ 알림 종류는 새로 만들지 않고 'challenge_starting_soon'을 쓴다. 새 종류를 넣으려면
--    notifications_type_check를 지우고 다시 만들어야 하는데(drop) 그만한 이유가 없다.

create or replace function public.autostart_due_challenges()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
           ch.created_by, ch.team_start_blocked_for                    -- 0157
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
    with dropped as (
      update challenge_participants cp
         set status = 'dropped'
       where cp.challenge_id = c.id
         and cp.status = 'joined'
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

commit;

-- ============================================================
-- 확인 (적용 후)
-- ============================================================
-- select p.oid::regprocedure, p.proacl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.proname in ('create_team_challenge_room','assign_challenge_team',
--   'randomize_challenge_teams','rename_challenge_team','can_create_team_challenge','team_start_blocker');
--   → anon 없음, team_start_blocker는 authenticated도 없음
-- select count(*) from pg_proc where proname = 'create_challenge_room';           -- 1 (겹이름 없음)
-- select position('0157' in pg_get_functiondef('public.start_challenge(uuid)'::regprocedure)) > 0;
-- select position('0157' in pg_get_functiondef('public.autostart_due_challenges()'::regprocedure)) > 0;
