-- 0188 · 종료 안 누른 운동 닫기 — 예약 작업 켜기 (2027-01-02)
--
-- ⚠️ 0186이 적용되고 새 앱이 배포된 뒤, 닫힐 대상을 보여 주고 사용자 승인을 받아 적용한다.
--    옛 앱은 자동으로 닫힌 운동을 보면 폰의 기록을 비운다.
-- 되돌리기: select cron.unschedule('workout-auto-close');
select cron.schedule('workout-auto-close', '*/5 * * * *', 'select public.close_stale_workouts()');
