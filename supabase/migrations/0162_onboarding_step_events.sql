-- 0162 — 온보딩 STEP 01 → 닉네임 사이 이벤트 2종 (2026-12-12)
--
-- 왜: 11/20~12/12 사람 방문 37명이 첫 화면(onboarding_started)을 봤고 외부인 프로필은 0명이었는데,
--     그 사이를 재는 이벤트가 없어 "첫 화면에서 나갔나, 닉네임 화면에서 나갔나"를 가를 수 없었다.
--
-- ⓘ 제약을 **넓히기만** 한다(0109·0112와 같은 패턴). 기존 9종은 그대로다.
--   `drop constraint`가 들어가므로 **사용자 승인 후** 적용한다. 정책은 건드리지 않는다.
-- ⓘ 앱을 먼저 배포해도 깨지지 않는다 — `recordFunnelEvent`는 거부돼도 던지지 않고 false만 돌려준다.
--   다만 적용 전까지는 두 이벤트가 **기록되지 않는다.**
--
-- ⚠️ `unique (user_id, event_name)`이라 사람당 1번. `nickname_submit_blocked`는 처음 막힌 이유 하나만 남는다
--    (error_code: empty_nickname · age_unchecked · consent_failed · save_failed).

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
      'onboarding_cta_clicked',  -- 0162: 첫 화면 연두 버튼을 눌렀다 (= 닉네임 화면을 봤다)
      'nickname_submit_blocked'  -- 0162: 「다음」을 눌렀는데 못 넘어갔다 (이유는 error_code)
    ]::text[])
  );

commit;

-- 적용 후 확인:
--   select pg_get_constraintdef(oid) from pg_constraint
--    where conname = 'analytics_events_event_name_check';
