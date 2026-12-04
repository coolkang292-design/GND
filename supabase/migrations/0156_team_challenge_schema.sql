-- 0156: 단체전(3:3) MVP — 구조 (Issue #35)
--
-- 설계: docs/superpowers/specs/2026-12-04-team-challenge-mvp-review.md §4-1, §7-3
-- 결정: D1 결과 저장 안 함 · D2 공개 범위는 개인전과 같게 · D3 진행 중 탈퇴 기능 없음(분모 고정)
--       · D4 DB 스위치 (사용자 2026-12-04)
--
-- ⚠️ 이 파일은 **비파괴**다. 칼럼·테이블·트리거·함수를 **추가만** 한다.
--    drop · delete · truncate · 기존 행 update · revoke(기존 객체) 없음.
--    기존 67개 챌린지는 전부 competition_mode='individual', team_size=null로 남는다.
--
-- ⚠️ 배포보다 먼저 적용해도 안전하다. 운영 앱은 새 칼럼·테이블을 읽지 않고,
--    새 트리거는 전부 `competition_mode = 'team'`인 방에서만 동작한다(지금 0개).
--    0157(심부름 함수)과 같은 날 적용한다 — 0157이 이 파일의 칼럼을 쓴다.
--
-- 되돌리기(필요할 때만, drop이라 승인 후):
--   drop trigger if exists challenges_guard_team_mode on public.challenges;
--   drop trigger if exists challenge_participants_guard_team on public.challenge_participants;
--   drop trigger if exists user_goals_reset_team_approvals on public.user_goals;
--   drop function if exists public.guard_challenge_team_mode();
--   drop function if exists public.guard_challenge_participant_team();
--   drop function if exists public.reset_team_challenge_approvals();
--   alter table public.challenge_participants drop constraint if exists challenge_participants_team_fkey;
--   alter table public.challenge_participants drop column if exists team_id;
--   drop table if exists public.challenge_teams;
--   drop table if exists public.team_challenge_beta_users;
--   drop table if exists public.team_challenge_settings;
--   alter table public.challenges drop constraint if exists challenges_team_mode_check;
--   alter table public.challenges drop column if exists team_start_blocked_for,
--     drop column if exists team_size, drop column if exists competition_mode;

begin;

-- ============================================================
-- 1) challenges — 경쟁 방식 · 팀 인원
-- ============================================================
--
-- ⚠️ 칼럼 권한을 열지 않는다(0127 scoring_version과 같은 규약). 이 테이블은
--    칼럼 단위로 INSERT/UPDATE를 여는데, 아래 셋은 목록에 없으므로
--    authenticated는 쓰지도 바꾸지도 못한다. 단체전은 create_team_challenge_room(0157)만 만든다.

alter table public.challenges
  add column if not exists competition_mode text not null default 'individual',
  add column if not exists team_size smallint,
  -- 자동 시작이 "조건이 안 맞아 시작 못 함"을 방장에게 알린 시작일.
  -- 같은 시작일로는 한 번만 알린다(매일 도는 크론이 같은 알림을 반복하지 않게).
  add column if not exists team_start_blocked_for date;

alter table public.challenges
  add constraint challenges_team_mode_check check (
    (competition_mode = 'individual' and team_size is null)
    or (competition_mode = 'team' and team_size between 2 and 5 and scoring_version = 2)
  );

comment on column public.challenges.competition_mode is
  '경쟁 방식. individual=개인전(기본), team=단체전(0156). 서버만 정한다 — authenticated에 쓰기 권한 없음. 단체전이 되면 바꿀 수 없다.';
comment on column public.challenges.team_size is
  '단체전 한 팀 인원(2~5, MVP는 3). 개인전은 null.';
comment on column public.challenges.team_start_blocked_for is
  '자동 시작이 조건 미충족으로 방장에게 알린 시작일 — 같은 날짜로 중복 알림 방지(0156/0157).';

-- ============================================================
-- 2) 베타 스위치 (D4) — 1행 설정 + 허용 사용자
-- ============================================================
--
-- 모양은 stage_evolution_settings(0133)를 따른다. 기본은 **꺼짐**.
-- 켜도 허용 목록에 있는 사람만 단체전을 **만들** 수 있다. 참가는 초대받은 누구나.
-- 끄면 새 단체전 생성만 막히고, 이미 있는 단체전은 그대로 돈다.
-- 화면이 아니라 create_team_challenge_room(0157) 안에서 확인한다 — 화면만 숨기면 직접 호출로 뚫린다.

create table if not exists public.team_challenge_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.team_challenge_settings (singleton) values (true)
on conflict (singleton) do nothing;

create table if not exists public.team_challenge_beta_users (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.team_challenge_settings enable row level security;
alter table public.team_challenge_beta_users enable row level security;
-- 정책을 만들지 않는다 = authenticated는 읽지도 쓰지도 못한다.
-- 앱은 can_create_team_challenge()(0157)로 "나는 만들 수 있나"만 묻는다.
-- 허용 목록(누가 베타인지)은 남에게 보이지 않는다.
revoke all on public.team_challenge_settings, public.team_challenge_beta_users from anon, authenticated;

-- ============================================================
-- 3) challenge_teams — 방마다 정확히 두 팀(레드·블루)
-- ============================================================

create table if not exists public.challenge_teams (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  slot smallint not null check (slot in (1, 2)),
  name text not null check (char_length(btrim(name)) between 1 and 20),
  color text not null check (color in ('red', 'blue')),
  -- 시작할 때 고정하는 인원 = 팀 점수의 분모(D3). 시작 전에는 null
  locked_member_count smallint check (locked_member_count between 2 and 5),
  created_at timestamptz not null default now(),
  unique (challenge_id, slot),
  unique (challenge_id, color),
  -- 아래 복합 FK의 대상. "다른 방 팀 ID"를 넣으면 FK가 거부한다
  unique (challenge_id, id)
);

comment on table public.challenge_teams is
  '단체전 팀(0156). 생성·이름 변경·배정은 0157 RPC만. 직접 쓰기 권한 없음.';

alter table public.challenge_teams enable row level security;
revoke all on public.challenge_teams from anon;
revoke insert, update, delete on public.challenge_teams from authenticated;
grant select on public.challenge_teams to authenticated;

-- 읽기 범위는 참가자 명단(challenge_participants_select_member)과 똑같이
create policy challenge_teams_select_member on public.challenge_teams
  for select to authenticated
  using (public.is_challenge_participant(challenge_id, (select auth.uid())));

-- ============================================================
-- 4) challenge_participants.team_id
-- ============================================================
--
-- ⚠️ 복합 FK (challenge_id, team_id) → challenge_teams(challenge_id, id).
--    team_id만 FK로 걸면 **다른 방의 팀 ID**를 넣어도 통과한다. 복합으로 걸어야
--    "같은 방의 팀"만 들어간다. team_id가 null이면(미배정·개인전) 검사하지 않는다.
-- ⚠️ on delete 동작을 주지 않는다. set null로 하면 challenge_id까지 null이 된다.
--    팀은 방이 지워질 때만 함께 지워지고, 그때 참가 행도 방 cascade로 같이 지워진다.

alter table public.challenge_participants
  add column if not exists team_id uuid;

alter table public.challenge_participants
  add constraint challenge_participants_team_fkey
  foreign key (challenge_id, team_id)
  references public.challenge_teams (challenge_id, id);

create index if not exists challenge_participants_team_idx
  on public.challenge_participants (challenge_id, team_id)
  where team_id is not null;

comment on column public.challenge_participants.team_id is
  '단체전 팀(0156). 개인전·미배정은 null. setup 단계에서 방장만 RPC로 바꾼다.';

-- ============================================================
-- 5) 트리거 ① 단체전 방 자체를 지킨다
-- ============================================================
--
--   · 단체전은 공개 모집(discoverable) 금지 — 모르는 사람이 7번째로 들어오다 막히는 흐름을 없앤다.
--     방장은 discoverable 칼럼 UPDATE 권한이 있으므로(0085~) 트리거로 막아야 한다.
--   · 한 번 단체전이 된 방은 경쟁 방식·팀 인원을 못 바꾼다(지시서 "시작 이후 모드 변경 금지"보다 강하게).
--   · 개인전 → 단체전 전환은 create_team_challenge_room(0157) 안에서 방을 만든 직후에만 일어난다.
--     authenticated는 이 칼럼 쓰기 권한이 없어 직접은 불가.

create or replace function public.guard_challenge_team_mode()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.competition_mode = 'team'
     and (new.competition_mode is distinct from old.competition_mode
          or new.team_size is distinct from old.team_size) then
    raise exception 'team_mode_locked';
  end if;
  if new.competition_mode = 'team' and new.discoverable then
    raise exception 'team_not_discoverable'
      using hint = '단체전은 공개 모집을 열 수 없어요';
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_challenge_team_mode() from public, anon, authenticated;

create trigger challenges_guard_team_mode
  before update on public.challenges
  for each row execute function public.guard_challenge_team_mode();

-- ============================================================
-- 6) 트리거 ② 단체전 참가 정원 · 팀 배정 잠금
-- ============================================================
--
-- 참가 경로가 4개다(accept_challenge_invite · join_challenge_with_code ·
-- join_discoverable_challenge · join_challenge_as_newcomer→with_code). 넷을 각각 고치지 않고
-- 이 트리거 하나로 막는다. 지금 이 테이블에는 사용자 트리거가 0개다(2026-12-04 운영 실측).
--
--   · joined가 되려는 순간: 이 방의 joined(자기 제외)가 team_size×2 이상이면 거부(team_full)
--   · team_id가 바뀌는 순간: 방이 setup이 아니면 거부(team_locked)
--
-- ⚠️ 동시에 두 명이 6번째 자리로 들어오면 둘 다 "5명"을 보고 7명이 될 수 있다.
--    방 행을 `for update`로 잠가 한 줄로 세운다. 같은 트랜잭션에서 이미 잡은 잠금이면 그냥 지나간다.
-- ⚠️ security definer: RLS 아래에서 호출돼도 방 전체 인원을 셀 수 있어야 한다.

create or replace function public.guard_challenge_participant_team()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_joined int;
begin
  -- 먼저 잠그지 않고 본다 — 개인전 참가에 잠금이 새로 끼어들지 않게(지금 동작 그대로)
  if not exists (
    select 1 from public.challenges ch
     where ch.id = new.challenge_id and ch.competition_mode = 'team'
  ) then
    -- 개인전은 아무것도 검사하지 않는다. team_id도 못 붙인다.
    if new.team_id is not null then raise exception 'not_team_challenge'; end if;
    return new;
  end if;

  -- 단체전일 때만 방 행을 잠근다(competition_mode는 한 번 team이면 안 바뀐다 — 트리거 ①)
  select ch.status, ch.competition_mode, ch.team_size
    into c
    from public.challenges ch
   where ch.id = new.challenge_id
   for update;

  if new.status = 'joined'
     and (tg_op = 'INSERT' or old.status is distinct from 'joined') then
    select count(*) into v_joined
      from public.challenge_participants cp
     where cp.challenge_id = new.challenge_id
       and cp.status = 'joined'
       and cp.user_id <> new.user_id;
    if v_joined >= c.team_size * 2 then
      raise exception 'team_full:%', c.team_size * 2;
    end if;
  end if;

  if tg_op = 'UPDATE' and new.team_id is distinct from old.team_id and c.status <> 'setup' then
    raise exception 'team_locked';
  end if;
  if tg_op = 'INSERT' and new.team_id is not null and c.status <> 'setup' then
    raise exception 'team_locked';
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_challenge_participant_team() from public, anon, authenticated;

create trigger challenge_participants_guard_team
  before insert or update of status, team_id on public.challenge_participants
  for each row execute function public.guard_challenge_participant_team();

-- ============================================================
-- 7) 트리거 ③ 단체전: 대기 중 목표가 바뀌면 그 방의 동의를 전부 초기화
-- ============================================================
--
-- 1단계 감사(§7-1 A8-b)에서 찾은 구멍: 전원 동의 뒤 한 명이 목표를 낮춰도 남들의
-- 동의(challenge_goal_approvals)가 그대로 남아 바로 시작할 수 있다. 점수가 "내 목표 대비 %"라
-- 단체전에서는 승부에 직결된다 → 단체전에 한해 막는다.
--
--   · setup 단계에서 user_goals가 생기거나·바뀌거나·지워지면 → 그 방 동의 전부 삭제
--   · active에서는 손대지 않는다(올리기만 허용 0090, 시작 뒤엔 동의가 의미 없음)
--
-- ⚠️ 개인전에도 같은 구멍이 있지만 이 파일은 개인전 동작을 바꾸지 않는다(별도 과제).
-- ⚠️ saveMyGoals는 "내 목표 전부 삭제 → 다시 삽입"이라 행마다 여러 번 불린다.
--    삭제는 멱등이라 여러 번 돌아도 결과가 같다.

create or replace function public.reset_team_challenge_approvals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cid uuid := coalesce(new.challenge_id, old.challenge_id);
begin
  if exists (
    select 1 from public.challenges ch
     where ch.id = v_cid
       and ch.competition_mode = 'team'
       and ch.status = 'setup'
  ) then
    delete from public.challenge_goal_approvals a where a.challenge_id = v_cid;
  end if;
  return null;
end;
$$;

revoke execute on function public.reset_team_challenge_approvals() from public, anon, authenticated;

create trigger user_goals_reset_team_approvals
  after insert or update or delete on public.user_goals
  for each row execute function public.reset_team_challenge_approvals();

commit;

-- ============================================================
-- 확인 (적용 후, 객체를 다시 조회해서 본다)
-- ============================================================
-- select competition_mode, count(*) from public.challenges group by 1;          -- individual 67
-- select has_column_privilege('authenticated','public.challenges','competition_mode','UPDATE'),
--        has_column_privilege('authenticated','public.challenges','team_size','INSERT');   -- f, f
-- select enabled from public.team_challenge_settings;                            -- false
-- select has_table_privilege('authenticated','public.challenge_teams','INSERT');  -- f
-- select conname from pg_constraint where conname = 'challenge_participants_team_fkey';
-- select tgname from pg_trigger where tgname in ('challenges_guard_team_mode',
--   'challenge_participants_guard_team','user_goals_reset_team_approvals');      -- 3행
