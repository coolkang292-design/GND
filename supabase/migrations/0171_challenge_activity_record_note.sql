-- 챌린지 안 피드에도 '지난번보다 더 멀리·더 오래·더 빨리'를 보여 준다 (사용자 요청 2026-12-26).
-- 본문은 운영 현행(docs/db-current-schema.sql) 그대로이고 'record_note' 한 칸만 더한다. 누가 볼 수 있는지는 바꾸지 않는다.
-- 옛 앱은 모르는 칸을 무시하므로 앱보다 먼저 적용해도 안전하다.
CREATE OR REPLACE FUNCTION public.get_challenge_activity(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  c      public.challenges;
  v_me   uuid := (select auth.uid());
  v_rows jsonb;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select * into c from public.challenges where id = p_challenge_id;
  if not found then raise exception 'challenge_not_found'; end if;

  /*
    ⚠️⚠️ **active일 때만 연다.** 챌린지가 끝나면(ended·cancelled) 임시 소셜
       권한이 상태 판정만으로 사라진다 — 행을 지워서 권한을 없애지 않는다.
       최종 랭킹·결과는 다른 경로(get_challenge_period_sessions)가 계속 준다.

    ⚠️ 요청자가 **지금 그 방의 유효 참가자**여야 한다. dropped는 제외다.
       존재 자체를 숨기려고 'challenge_not_found'로 뭉갠다(기존 관례와 같다).
  */
  if c.status <> 'active' then raise exception 'challenge_not_found'; end if;
  if not exists (
    select 1 from public.challenge_participants
    where challenge_id = p_challenge_id and user_id = v_me and status = 'joined'
  ) then
    raise exception 'challenge_not_found';
  end if;

  select coalesce(jsonb_agg(row order by ord desc), '[]'::jsonb) into v_rows
  from (
    select
      coalesce(s.completed_at, s.started_at) as ord,
      jsonb_build_object(
        'session_id',   s.id,
        'user_id',      s.user_id,
        -- ⚠️ 개인정보 최소. 닉네임·아바타까지다. 이메일·유입·초대코드는 주지 않는다.
        'nickname',     p.nickname,
        'avatar_url',   p.avatar_url,
        'status',       s.status,
        'title',        s.title,
        'workout_type', s.workout_type,
        'started_at',   s.started_at,
        'completed_at', s.completed_at,
        'has_photo',    exists (select 1 from public.workout_images wi where wi.session_id = s.id),
        'cheer_count',  (select count(*) from public.cheers ch where ch.session_id = s.id),
        -- 0171: 지난번보다 나아진 점. 늘어난 만큼만 말하고, 비교한 옛 기록 자체는 주지 않는다
        'record_note',  s.record_note,
        'my_cheers',    (select count(*) from public.cheers ch
                          where ch.session_id = s.id and ch.sender_id = v_me),
        'is_mine',      s.user_id = v_me
      ) as row
    from public.workout_sessions s
    join public.challenge_participants cp
      on cp.user_id = s.user_id
     and cp.challenge_id = p_challenge_id
     and cp.status = 'joined'
    join public.profiles p on p.id = s.user_id
    where s.deleted_at is null
      -- ⚠️ 비공개 운동은 챌린지 참가자에게도 열지 않는다. 기존 visibility 의미 존중.
      and s.visibility = 'group'
      and s.status in ('active', 'completed')
      /*
        ⚠️ **챌린지 기간의 운동만.** 같은 챌린지를 한다고 상대의 3개월 전 기록까지
           열면 안 된다. 집계 함수와 같은 창(시작 -1일 ~ 종료 +2일)을 쓴다 —
           시간대 차이로 경계 하루가 잘리는 것을 막으려고 기존이 그렇게 잡았다.
      */
      and coalesce(s.completed_at, s.started_at) >= (c.start_date - 1)::timestamptz
      and coalesce(s.completed_at, s.started_at) <  (c.end_date + 2)::timestamptz
      -- ⚠️ 차단은 양방향으로 가린다. 기존 차단 정책과 같은 원칙.
      and not public.is_blocked_between(v_me, s.user_id)
    -- ⚠️ (0107) 자르기 전에 정렬한다. 이 줄이 없으면 200개를 넘는 순간 "아무 200개"가 된다.
    order by coalesce(s.completed_at, s.started_at) desc
    limit 200
  ) t;

  return v_rows;
end $function$;
