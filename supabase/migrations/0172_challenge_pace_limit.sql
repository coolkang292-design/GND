-- 0172: 챌린지마다 "이 페이스까지만 거리로 인정" 기준 (2026-12-26)
--
-- 사용자 승인: 리부트랩 기부챌린지는 1km 10분 00초까지의 달리기만 인정한다. 느린 기록과 걷기는 거리에서 뺀다.
-- 뜻: pace_limit_seconds = NULL 이면 기준 없음(지금까지와 같다). 값이 있으면 1km당 그 초까지의 달리기만 센다.
-- 거르는 일은 앱의 한 함수(`countsForPace`, src/lib/domain/challenge-pace.ts)가 한다. 운동 기록은 지우지 않는다.
--
-- 새 칸(nullable)만 더한다 — 기존 행의 값은 바뀌지 않는다. 앱보다 먼저 적용한다(앱이 이 칸을 읽는다).
-- 참가자·방장은 이 칸을 쓸 수 없다: authenticated의 INSERT·UPDATE는 칸 단위 권한이고 여기 넣지 않는다.
-- 되돌리기: 앱을 먼저 되돌린 뒤 alter table public.challenges drop column pace_limit_seconds;

alter table public.challenges
  add column if not exists pace_limit_seconds integer
  constraint challenges_pace_limit_seconds_check check (pace_limit_seconds between 120 and 3600);

comment on column public.challenges.pace_limit_seconds is
  '거리로 인정하는 가장 느린 페이스(1km당 초). NULL = 기준 없음. 값이 있으면 걷기와 더 느린 달리기는 거리에 넣지 않는다 (0172).';
