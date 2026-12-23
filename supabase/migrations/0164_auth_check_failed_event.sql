-- 0164 — 계정 확인 실패를 센다 (2026-12-23)
--
-- 12/23 "익명 인증에 실패했어요" 신고 때 서버 기록에는 실패가 0건이었다. 실패한 순간에는
-- 계정이나 인터넷이 없어서 아무것도 보낼 수 없기 때문이다. 앱이 기기에 적어 뒀다가 계정이
-- 확인된 뒤 `auth_check_failed`로 보낸다. error_code = `network:record@2026-12-23T00:10Z`.
--
-- 허용 이름을 **하나 더할 뿐**이다. 기존 11종은 0162와 같다 — 기존 행은 하나도 안 바뀐다.
-- ⚠️ `drop constraint`가 있어 사용자 승인 뒤에 적용한다 (CLAUDE.md §DB 마이그레이션).
-- 앱보다 먼저 적용한다. 순서가 뒤집혀도 앱은 멀쩡하고 이 기록만 거부된다.

begin;

alter table public.analytics_events
  drop constraint analytics_events_event_name_check;

alter table public.analytics_events
  add constraint analytics_events_event_name_check check (
    event_name = any (array[
      'landing_opened',
      'onboarding_started',
      'identity_link_started',
      'identity_link_failed',
      'challenge_viewed',
      'challenge_create_started',
      'challenge_share_started',
      'challenge_goal_started',
      'ai_coach_onboarding_started',
      'onboarding_cta_clicked',
      'nickname_submit_blocked',
      'auth_check_failed'  -- 0164: 계정 확인에 실패한 적이 있다 (이유·화면·시각은 error_code)
    ]::text[])
  );

commit;

-- 적용 후 확인: 12종이어야 한다
--   select pg_get_constraintdef(oid) from pg_constraint
--    where conname = 'analytics_events_event_name_check';
