-- 0182: 알림을 누른 뒤 그 화면에 도착했는지 (2027-01-01)
--
-- 왜: "알림을 눌러도 안 간다"가 두 번째다. 몇 번 중 몇 번, 어느 폰에서 실패하는지 셀 수 없었다.
-- 담는 것: 화면 이름(/feed)·폰 종류·결과. 누구의 어떤 운동인지는 담지 않는다.
-- analytics_events를 안 쓰는 이유: 사람당 이벤트 하나만 남아(unique) 횟수를 못 센다.
-- 비파괴: 새 표·정책만. 앱은 쓰기만 하고, 읽기는 관리자(SQL)만 한다.
-- 되돌리기: drop table public.push_landings;

create table if not exists public.push_landings (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  outcome text not null check (outcome in ('already', 'moved', 'forced', 'missed')),
  via text not null check (via in ('pending', 'message')),
  screen text not null check (char_length(screen) <= 40),
  platform text not null check (platform in ('ios', 'android', 'other')),
  created_at timestamptz not null default now()
);

create index if not exists push_landings_user_idx on public.push_landings (user_id);

alter table public.push_landings enable row level security;

create policy push_landings_insert_own on public.push_landings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

grant insert on public.push_landings to authenticated;
