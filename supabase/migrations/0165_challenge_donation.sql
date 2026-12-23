-- 0165: 기부형 챌린지 설정값 (2026-12-23)
--
-- 리부트랩 30일 기부 챌린지용 (2027-01-01~01-30, 1km당 100원, 공동 목표 2,000km).
-- 계획: docs/superpowers/plans/2026-12-23-rebootlab-donation-challenge.md
--
-- ⚠️ 기본값은 "꺼짐" — 기존·일반 챌린지의 화면·집계·추가 조회는 바뀌지 않는다.
-- 비파괴 변경만 담는다: 칸 추가. 기존 행을 바꾸는 UPDATE 없음.
-- ⚠️ authenticated INSERT/UPDATE 권한을 주지 않는다. challenges는 칸 단위로만 열려 있어서
--    (0086·0087·0115) 새 칸은 앱에서 쓸 수 없다. 설정은 SQL로 한 번만 넣는다.
-- ⚠️ 앱보다 먼저 적용한다 — creator-access.ts가 칸 이름을 직접 적어 조회한다.
--
-- 되돌리기 (앱을 먼저 되돌린 뒤):
--   alter table public.challenges
--     drop column if exists donation_enabled,
--     drop column if exists donation_per_km,
--     drop column if exists community_goal_km,
--     drop column if exists donation_sponsor;

alter table public.challenges
  add column if not exists donation_enabled boolean not null default false,
  add column if not exists donation_per_km integer not null default 100
    check (donation_per_km > 0),
  add column if not exists community_goal_km numeric(10,1) not null default 2000
    check (community_goal_km > 0),
  add column if not exists donation_sponsor text
    check (donation_sponsor is null or char_length(donation_sponsor) between 1 and 20);

comment on column public.challenges.donation_enabled is
  '기부형 챌린지 스위치 (0165). false면 기부 카드·집계·내보내기가 화면에 나오지 않는다.';
comment on column public.challenges.donation_per_km is
  '1km당 예상 기부금(원) (0165). 예상 기부금 = 누적 거리(km) × 이 값.';
comment on column public.challenges.community_goal_km is
  '공동 목표 거리(km) (0165). 달성률 = 누적 거리 ÷ 이 값. 기부 상한이 아니다.';
comment on column public.challenges.donation_sponsor is
  '실제로 기부하는 사람 이름 (0165). 화면에 "○○이(가) 기부해요"로 나온다. null이면 이름 없이.';
