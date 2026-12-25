-- 0168: 한번 뭉치자 방의 모을 거리를 선택 사항으로 (2026-12-25)
--
-- 사용자 요청: "거리를 미리 세팅하지 않으면 참여자가 누적으로 모은 거리만 확인되도록".
-- 뜻: community_goal_km = NULL 이면 **목표 없음**. 화면은 목표·남은 거리·달성률을 그리지 않는다.
--
-- ⚠️ 칸의 NOT NULL을 푼다(alter column) — 사용자 승인 뒤에 적용한다. 기존 행의 값은 하나도 바뀌지 않는다.
-- ⚠️ 기본값 2000은 그대로 둔다. 경쟁 방은 이 칸을 읽지 않고, 기부를 SQL로 켤 때의 옛 규칙(0165)도 유지된다.
--    목표가 없는 방은 아래 함수가 NULL을 **직접** 적는다. check (> 0)은 NULL을 통과시킨다.
-- ⚠️ 앱보다 먼저 적용한다 — 새 만들기 화면이 p_goal_km = null을 보낸다.
--
-- 되돌리기 (앱을 먼저 되돌린 뒤, NULL인 방의 거리를 정한 다음):
--   0166의 create_together_challenge_room 본문을 다시 만들고
--   alter table public.challenges alter column community_goal_km set not null;

alter table public.challenges
  alter column community_goal_km drop not null;

comment on column public.challenges.community_goal_km is
  '함께 모을 거리(km). NULL = 목표 없이 모은 거리만 보여 준다 (0168). 기부 상한이 아니다.';

-- 0166과 같은 이름·같은 인자다. 달라진 것은 p_goal_km가 NULL이어도 되는 것뿐이다(권한도 그대로 남는다).
create or replace function public.create_together_challenge_room(
  p_name text,
  p_start_date date,
  p_end_date date,
  p_goal_km numeric,
  p_photo_required boolean default true
)
returns public.challenges
language plpgsql
security definer
set search_path = public
as $$
declare
  c challenges;
begin
  -- NULL = 목표 없음. 적었으면 1~100,000km만 받는다
  if p_goal_km is not null and (p_goal_km < 1 or p_goal_km > 100000) then
    raise exception 'invalid_goal_km';
  end if;

  c := public.create_challenge_room(p_name, p_start_date, p_end_date, coalesce(p_photo_required, true));

  update challenges
     set goal_style = 'together',
         community_goal_km = p_goal_km
   where id = c.id
  returning * into c;

  return c;
end;
$$;
