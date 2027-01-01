-- 0179: 올해 운동 목표 (2027-01-01)
--
-- 무엇: 한 사람이 한 해에 하나씩 정하는 목표 — 운동한 날 수와 걷고 달린 거리.
-- 진행 현황은 저장하지 않는다. 운동 기록에서 매번 센다(같은 사실을 두 곳에 두지 않는다).
-- "나중에"를 누르면 두 목표가 모두 null인 행이 남는다. 폰을 바꿔도 창이 또 뜨지 않게 한다.
-- 챌린지 목표(user_goals)와 profiles.weekly_goal과는 상관없다.
-- 비파괴: 새 테이블·정책만. 설계: docs/superpowers/specs/2027-01-01-year-goal-design.md

create table if not exists public.year_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  year int not null check (year between 2026 and 2100),
  workout_days int check (workout_days between 1 and 366),
  distance_km int check (distance_km between 1 and 20000),
  -- 이 목표를 마지막으로 정한 때. "계획대로인가"를 이날부터 잰다.
  set_at timestamptz not null default now(),
  primary key (user_id, year),
  -- 거리만 있는 목표는 없다. 둘 다 비면 "나중에"다.
  constraint year_goals_days_first check (workout_days is not null or distance_km is null)
);

alter table public.year_goals enable row level security;

create policy year_goals_select_own on public.year_goals
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy year_goals_insert_own on public.year_goals
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy year_goals_update_own on public.year_goals
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update on public.year_goals to authenticated;
