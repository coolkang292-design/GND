-- 0175: "🎟️ 챌린지 성과 열람 2시간 시작!" 알림을 끈다 (2026-12-31, 사용자 승인)
-- 성과 열람 화면이 앱에서 없어져(e23fe0d5) 알림을 눌러도 볼 것이 없다.
--
-- ⚠️ 함수를 drop 하지 마라. `complete_workout_v2`가 운동을 저장할 때마다 부른다 —
--    없애면 운동 저장이 통째로 실패한다. 그래서 이름·인자·권한은 두고 본문만 비운다.
-- 기존 알림·테이블·행은 건드리지 않는다.
-- 되돌리기: 0065_peek_unlock_after_use.sql의 `notify_challenge_peek_unlock` 정의를 다시 실행한다.
-- 규칙을 대조하던 scripts/peek-reset-check.mjs도 같이 지웠다.

create or replace function public.notify_challenge_peek_unlock(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  -- 2026-12-31: 성과 열람 기능을 없앴다. 아무 알림도 만들지 않는다.
  return;
end $function$;
