-- 0163 — 좋아요 알림이 "어느 날 운동"인지 말한다 (사장님 신고 2026-12-22)
--
-- 왜
--   운동 중에 크루가 **전날** 게시물에 ❤️를 눌렀는데 알림은 "내 운동에 반응했어요"라고만
--   해서, 오늘 운동에 온 좋아요로 읽혔다. 끝나고 보니 오늘 게시물은 0개라 "누락"으로 보였다.
--
-- 무엇
--   notify_reaction 본문(0153 현행)에서 제목만 바꾼다. 다른 규칙은 그대로다.
--   테이블·기존 알림 행은 건드리지 않는다.
--
-- ⚠️ 날짜는 Asia/Seoul로 고정한다. workout_sessions.timezone 은 앱이 보낸 글자라, 잘못된
--    값이면 `at time zone`이 오류를 내고 **좋아요 저장까지 취소된다**(트리거라서).
create or replace function public.notify_reaction()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_owner uuid;
  v_done timestamptz;
  v_nick text;
  v_workout text;
begin
  -- 0153: 응원에서 바뀐 좋아요는 알리지 않는다. 그 사람은 이미 응원 알림을 받았다.
  if new.source = 'cheer' then
    return new;
  end if;

  select user_id, completed_at into v_owner, v_done
    from workout_sessions where id = new.session_id;
  if v_owner is not null and v_owner <> new.user_id then
    select nickname into v_nick from profiles where id = new.user_id;
    -- 0163: 완료 시각이 없으면(정책상 없어야 한다) 날짜 없이 예전 말로 떨어진다
    v_workout := coalesce(
      to_char(v_done at time zone 'Asia/Seoul', 'FMMM"월 "FMDD"일 운동"'),
      '내 운동'
    );
    perform notify(
      v_owner, new.user_id, 'reaction_received', new.session_id,
      coalesce(v_nick, '크루원') || '님이 ' || v_workout ||
        case when new.reaction_type = 'like' then '을 좋아해요' else '에 반응했어요' end,
      new.reaction_type
    );
  end if;
  return new;
end $function$;
