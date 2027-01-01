-- 0186 · "아직 운동 중이에요?" 알림 유형 (2027-01-02)
--
-- ⚠️ 제약을 바꿔 끼우므로(drop → add) 사용자 승인 뒤에 적용한다. 0188(예약 작업)보다 먼저여야 한다.
-- 목록은 2027-01-02 운영 DB의 제약에 `workout_check` 하나만 더한 것이다.
begin;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'workout_started', 'cheer_received', 'poke', 'reaction_received', 'rank_change',
  'record_viewed', 'morning_briefing', 'challenge_started', 'challenge_ended', 'record_beaten',
  'badge_earned', 'level_up', 'app_update', 'crew_request', 'crew_accepted',
  'challenge_invite', 'bug_reported', 'bug_fixed', 'challenge_peek_unlocked',
  'challenge_starting_soon', 'challenge_dropped', 'workout_suggestion', 'comment_received',
  'challenge_cancelled', 'challenge_joined', 'rank_drop', 'challenge_daily_digest',
  'workout_check'
));

commit;
