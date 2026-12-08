-- ============================================================
-- 0161: 기본 운동 추가 — 디클라인 파이크 푸시업 (2026-12-09)
-- 사용자 요청: 의자·벤치에 발을 올린 파이크 푸시업을 별도 운동으로.
-- 파이크 푸시업(바닥)과 난도가 달라 기록·성장 추이를 나눠 보려고 독립 종목으로 둔다.
-- 적용: 에이전트가 Supabase MCP로 적용 (비파괴 insert). 0001~0160은 수정 금지.
--
-- 규칙 (0008·0054·0114와 같다)
--   · body_part는 0004 CHECK 안의 값 — '어깨'
--   · 맨몸은 measure가 reps/time — 횟수로 세므로 'reps'
--   · exercise_type 'bodyweight'는 챌린지 맨몸 실적 집계에 쓰인다
--   · 기본 운동 이름 유일성은 exercise_catalog_seed_name(created_by is null)이 막는다
-- 그림 연결은 DB가 아니라 코드(src/lib/domain/exercise-images.data.json)다.
-- ============================================================

insert into public.exercise_catalog (name, body_part, exercise_type, measure)
values ('디클라인 파이크 푸시업', '어깨', 'bodyweight', 'reps')
on conflict (name) where created_by is null do nothing;
