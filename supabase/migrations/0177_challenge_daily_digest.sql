-- 0177: 참가자 11명부터는 "하루 동안 N명이 운동했어요"를 하루 한 번 모아 보낸다
--       (사용자 지시 2027-01-01 — 10명까지는 바로 알림: 0176)
--
-- 매일 밤 9시(한국)에 pg_cron이 DB 함수를 직접 부른다. 알림 행이 생기면 0016 트리거가 푸시까지 보낸다.
--
-- 세는 것: 지난 24시간에 **끝낸** 공개 운동의 사람 수. 오늘 0시부터 세면 밤 9시 뒤에 운동한 사람이
--          영영 빠져서, 직전 발송 뒤를 이어 센다. 그래서 문구도 "오늘"이 아니라 "하루 동안"이다.
-- 받는 사람 본인과 차단한 사이는 세지 않는다. 0명이면 보내지 않는다.
--
-- ⚠️ 허용목록은 목록 전체를 다시 쓰는 방식이다(0140과 같은 수법). 2027-01-01 운영 정의 26종 + 1종.
--    제약을 잠깐 지웠다 다시 만들지만 한 트랜잭션이고 기존 행은 바뀌지 않는다.
--
-- 되돌리기(순서가 있다): ⓐ select cron.unschedule('challenge-daily-digest');
--   ⓑ delete from notifications where type='challenge_daily_digest'; ⓒ 허용목록에서 뺀다.

begin;

alter table public.notifications
  drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (type in (
    'workout_started', 'cheer_received', 'poke', 'reaction_received',
    'rank_change', 'record_viewed', 'morning_briefing',
    'challenge_started', 'challenge_ended', 'record_beaten', 'badge_earned',
    'level_up', 'app_update',
    'crew_request', 'crew_accepted',                     -- 0038
    'challenge_invite',                                  -- 0042
    'bug_reported', 'bug_fixed',                         -- 0052
    'challenge_peek_unlocked',                           -- 0054
    'challenge_starting_soon', 'challenge_dropped',      -- 0077
    'workout_suggestion',                                -- 0078
    'comment_received',                                  -- 0082
    'challenge_cancelled', 'challenge_joined',           -- 0088
    'rank_drop',                                         -- 0140
    'challenge_daily_digest'                             -- 0177 <- 새것
  ));

create or replace function public.send_challenge_daily_digest()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_sent int;
begin
  insert into public.notifications (user_id, actor_id, type, reference_id, title, body, dedupe_key)
  select t.user_id, null, 'challenge_daily_digest', t.challenge_id,
         '🔥 ' || t.name,
         '하루 동안 ' || t.people || '명이 운동했어요. 누가 했는지 보러 갈까요?',
         'challenge_daily_digest:' || t.challenge_id || ':' || t.user_id || ':' || to_char(v_today, 'YYYY-MM-DD')
    from (
      select me.user_id, c.id as challenge_id, c.name, count(distinct s.user_id) as people
        from public.challenges c
        join public.challenge_participants me
          on me.challenge_id = c.id and me.status = 'joined'
        join public.challenge_participants other
          on other.challenge_id = c.id and other.status = 'joined' and other.user_id <> me.user_id
        join public.workout_sessions s
          on s.user_id = other.user_id
         and s.status = 'completed'
         and s.deleted_at is null
         and s.visibility = 'group'
         and s.completed_at > now() - interval '24 hours'
         and s.completed_at <= now()
         and s.completed_at >= (c.start_date::timestamp at time zone 'Asia/Seoul')
       where c.status = 'active'
         and v_today between c.start_date and c.end_date
         -- 0176의 `<= 10`과 짝이다
         and (select count(*) from public.challenge_participants n
               where n.challenge_id = c.id and n.status = 'joined') > 10
         and not public.is_blocked_between(me.user_id, other.user_id)
       group by me.user_id, c.id, c.name
    ) t
  on conflict (dedupe_key) do nothing;
  get diagnostics v_sent = row_count;
  return v_sent;
end $function$;

comment on function public.send_challenge_daily_digest() is
  '참가자 11명 이상 챌린지의 하루 모음 알림. pg_cron이 밤 9시(한국)에 부른다. 0177';
revoke all on function public.send_challenge_daily_digest() from public, anon, authenticated;

-- 12:00 UTC = 21:00 한국. 같은 이름이면 덮어쓴다.
select cron.schedule('challenge-daily-digest', '0 12 * * *',
  'select public.send_challenge_daily_digest()');

commit;

notify pgrst, 'reload schema';
