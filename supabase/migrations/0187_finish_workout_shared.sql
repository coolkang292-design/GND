-- 0187 · 운동 종료 계산을 한 곳으로 (2027-01-02)
--
-- ⚠️ 사용자 승인 뒤에 적용한다 — 지금 쓰는 종료 함수의 본문을 바꾼다.
-- 0185의 `_finish_workout`은 `complete_workout_v2`의 계산을 그대로 옮긴 것이다. 이 파일을 적용하기 전에는
-- 같은 계산이 두 곳에 있다. 적용하면 기존 함수는 상태 확인과 시간 계산만 하고 나머지를 넘긴다.
begin;

CREATE OR REPLACE FUNCTION public.complete_workout_v2(p_session_id uuid, p_paused_seconds integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s workout_sessions;
  v_orig int;
  v_elapsed int; v_paused int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into s from workout_sessions
  where id = p_session_id and user_id = auth.uid() for update;
  if not found then raise exception 'session_not_found'; end if;

  if s.status = 'cancelled' then
    raise exception 'invalid_status:cancelled';
  elsif s.status = 'completed' then
    select amount into v_orig from xp_transactions
    where user_id = s.user_id and reason = 'workout_completed'
      and source_type = 'workout' and source_id = p_session_id::text
    limit 1;
    return (
      select jsonb_build_object(
        'idempotentReplay', true, 'awarded', false,
        'originalXpAwarded', coalesce(v_orig, 0),
        'currentTotalXp', up.total_xp, 'currentLevel', up.current_level,
        'currentStage', up.current_stage, 'rejectionReason', 'XP_ALREADY_AWARDED')
      from user_progress up where up.user_id = s.user_id
    );
  elsif s.status <> 'active' then
    raise exception 'invalid_status:%', s.status;
  end if;

  v_elapsed := floor(extract(epoch from now() - s.started_at))::int;
  v_paused := least(greatest(coalesce(p_paused_seconds, 0), 0), greatest(v_elapsed, 0));

  return public._finish_workout(
    p_session_id, now(),
    greatest(0, floor((v_elapsed - v_paused) / 60.0))::int, v_paused);
end $function$;

commit;

notify pgrst, 'reload schema';
