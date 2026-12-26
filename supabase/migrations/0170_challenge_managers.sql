-- 0170 — 챌린지 함께 운영하는 사람 (사용자 요청 2026-12-26)
--
-- 방장은 방마다 한 명이다(`challenge_participants_one_host`). 리부트랩처럼 방을 만든 사람과
-- 실제 운영하는 사람이 다르면 운영 화면(/challenge/creator)을 둘이 같이 볼 방법이 없었다.
--
-- 이 표는 **운영 화면을 여는 자격만** 준다. 방 이름·기간 바꾸기, 취소, 초대 보내기는 여전히
-- challenges.created_by(방장)만 한다 — 그쪽 정책·함수는 이 파일이 건드리지 않는다.
-- 운영 화면이 읽는 자료도 참가자에게 이미 열려 있는 것뿐이라 읽기 범위가 넓어지지 않는다.
--
-- ⚠️ 앱에서는 아무도 쓸 수 없다. 자기를 운영자로 올리는 길이 없어야 해서 쓰기 정책을 만들지
--    않았다. 추가·삭제는 service_role(운영 작업)로만 한다.
-- 새 표 하나뿐이다. drop · delete · 기존 행 update 없음. 앱보다 먼저 적용해도 안전하다.

create table if not exists public.challenge_managers (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

create index if not exists challenge_managers_user_idx on public.challenge_managers (user_id);

alter table public.challenge_managers enable row level security;
revoke all on public.challenge_managers from anon, authenticated;
grant select on public.challenge_managers to authenticated;

-- 내 자격만 보인다. 방을 나가면(참가 줄이 없어지면) 자격도 함께 사라진 것으로 본다.
create policy challenge_managers_select_own on public.challenge_managers
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_challenge_participant(challenge_id, (select auth.uid()))
  );
