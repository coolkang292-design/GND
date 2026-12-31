-- 0176: 참가자 10명까지인 챌린지는, 하는 동안 크루가 아니어도 크루와 똑같이 알림을 받는다
--       (사용자 지시 2027-01-01 — 11명부터는 하루 한 번 모아 보낸다: 0177)
--
-- 대상 알림 3종 — 예전에는 셋 다 `crew_links`만 봤다.
--   workout_started (start_workout) · record_beaten (mark_record_beaten)
--   level_up        (gnd_evolution.notify_progress)
--
-- 받는 사람 규칙은 `workout_notice_recipients` 한 곳에만 둔다.
--   ① 크루 — 예전과 똑같다 (조건을 더하지도 빼지도 않았다)
--   ② 지금 진행 중인 같은 챌린지(참가자 10명 이하)의 참가자(joined) — 차단한 사이는 뺀다
--   크루이면서 같은 챌린지여도, 챌린지를 둘 이상 같이 해도 한 번만 간다(distinct on).
--
-- 크루가 아닌 사람에게 가는 알림은 본문 맨 앞에 챌린지 이름을 붙인다 — "이 사람 누구지?"를 막는다
-- (사용자 지시 2027-01-01). 크루에게는 `challenge_name`이 null이라 예전 문구 그대로다.
-- 제목이 아니라 본문인 이유: 이름이 40자까지라 제목에 넣으면 폰에서 **누가** 했는지가 잘린다.
--
-- ⚠️ `active`에 더해 **기간도 본다.** 종료 처리는 사람이 화면을 열 때 될 수 있어서,
--    상태만 보면 마지막 날이 지난 뒤에도 알림이 나간다.
-- ⚠️ `shares_active_challenge_with`를 쓰지 않는 이유 — 그건 "나와 저 사람" 한 쌍을 묻는 함수다.
--    여기서는 받을 사람 전원이 필요하다.
-- ⚠️ 비공개 운동의 기록 갱신은 챌린지 참가자에게 보내지 않는다(크루는 예전 그대로).
--
-- 기존 행·표·정책은 건드리지 않는다. 함수 3개의 "받는 사람"과 본문 앞머리만 바꾼다.
-- 되돌리기: `workout_notice_recipients`를 ①만 돌려주게 create or replace 한다.

begin;

create or replace function public.workout_notice_recipients(
  p_actor uuid,
  p_include_challenge boolean default true
)
returns table (user_id uuid, challenge_name text)
language sql
stable
security definer
set search_path to ''
as $function$
  select distinct on (x.uid) x.uid, x.cname
    from (
      select case when l.user_a = p_actor then l.user_b else l.user_a end as uid,
             null::text as cname, 0 as pri, null::date as ends, null::uuid as cid
        from public.crew_links l
       where p_actor in (l.user_a, l.user_b)
      union all
      select theirs.user_id, c.name, 1, c.end_date, c.id
        from public.challenge_participants mine
        join public.challenges c on c.id = mine.challenge_id
        join public.challenge_participants theirs on theirs.challenge_id = mine.challenge_id
       where p_include_challenge
         and mine.user_id = p_actor
         and mine.status = 'joined'
         and theirs.status = 'joined'
         and theirs.user_id <> p_actor
         and c.status = 'active'
         and (now() at time zone 'Asia/Seoul')::date between c.start_date and c.end_date
         -- 10명까지만 바로 보낸다. 0177의 `> 10`과 짝이다 — 한쪽만 바꾸면 둘 다 가거나 둘 다 안 간다
         and (select count(*) from public.challenge_participants n
               where n.challenge_id = c.id and n.status = 'joined') <= 10
         and not public.is_blocked_between(p_actor, theirs.user_id)
    ) x
   -- 크루가 먼저(이름 없음). 챌린지가 여럿이면 먼저 끝나는 방의 이름
   order by x.uid, x.pri, x.ends, x.cid
$function$;

comment on function public.workout_notice_recipients(uuid, boolean) is
  '운동 시작·기록 갱신·레벨업 알림을 받을 사람: 크루 + 진행 중인 같은 챌린지(10명 이하) 참가자. DB 함수 안에서만 부른다. 0176';

-- 아무나 부르면 남의 크루 명단이 샌다. 위 세 함수(definer)만 쓴다.
revoke all on function public.workout_notice_recipients(uuid, boolean) from public, anon, authenticated;

-- 현행 정의를 읽어 "받는 사람" 부분만 바꾼다(0095와 같은 방식). 긴 함수를 손으로 베끼면
-- 다른 줄이 조용히 바뀐다. 앵커가 정확히 한 번 나오지 않으면 전체를 멈춘다.
do $do$
declare
  r record;
  def text;
begin
  for r in
    select * from (values
      ('public.start_workout(uuid)',
       $a$select case when l.user_a = s.user_id then l.user_b else l.user_a end,$a$,
       $b$select r.user_id,$b$,
       E'from crew_links l\n    where s.user_id in (l.user_a, l.user_b);',
       'from public.workout_notice_recipients(s.user_id) as r;  -- 0176',
       $a$'응원을 보내볼까요?'$a$),
      ('public.mark_record_beaten(uuid,text)',
       $a$select case when l.user_a = v_session.user_id then l.user_b else l.user_a end,$a$,
       $b$select r.user_id,$b$,
       E'from crew_links l\n  where v_session.user_id in (l.user_a, l.user_b);',
       'from public.workout_notice_recipients(v_session.user_id, v_session.visibility = ''group'') as r;  -- 0176',
       $a$coalesce(v_nickname, '크루원') || '님이 ' || p_note$a$),
      ('gnd_evolution.notify_progress(uuid,integer,integer,integer,integer)',
       $a$select case when l.user_a=p_user_id then l.user_b else l.user_a end,$a$,
       $b$select r.user_id,$b$,
       'from public.crew_links l where p_user_id in(l.user_a,l.user_b);',
       'from public.workout_notice_recipients(p_user_id) as r;  -- 0176',
       $a$'level_up',v_session,title,body$a$)
    ) as t(fn, sel_old, sel_new, from_old, from_new, body_old)
  loop
    def := replace(pg_get_functiondef(r.fn::regprocedure), E'\r\n', E'\n');
    if position('workout_notice_recipients' in def) > 0 then
      raise notice '이미 적용됨: %', r.fn;
      continue;
    end if;
    if (length(def) - length(replace(def, r.sel_old, ''))) <> length(r.sel_old)
       or (length(def) - length(replace(def, r.from_old, ''))) <> length(r.from_old)
       or (length(def) - length(replace(def, r.body_old, ''))) <> length(r.body_old) then
      raise exception '바꿀 자리를 정확히 하나 찾지 못했다: %', r.fn;
    end if;
    def := replace(replace(def, r.sel_old, r.sel_new), r.from_old, r.from_new);
    -- 본문 앞머리: 크루면 빈 말, 아니면 "챌린지 이름 · "
    execute replace(def, r.body_old, case
      when r.body_old like '%,title,body' then
        replace(r.body_old, ',title,body', $b$,title,coalesce(r.challenge_name || ' · ', '') || body$b$)
      else $b$coalesce(r.challenge_name || ' · ', '') || $b$ || r.body_old end);
  end loop;
end $do$;

commit;

notify pgrst, 'reload schema';
