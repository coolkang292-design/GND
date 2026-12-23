-- 0166: 챌린지 방식 — 경쟁 / 공동 목표 (2026-12-23)
--
-- 사용자 요청: "경쟁과 공동 목표를 선택하는 옵션". 계획: docs/superpowers/plans/2026-12-23-rebootlab-donation-challenge.md
--
-- ⚠️ 기본값은 'compete' — 기존 방은 하나도 바뀌지 않는다.
-- 비파괴 변경만 담는다: 칸 추가 · 제약 추가(새 칸이라 어기는 행이 없다) · 새 함수. 기존 행 UPDATE 없음.
-- ⚠️ 칸에 authenticated 쓰기 권한을 주지 않는다. 방식과 공동 목표 거리는 **만들 때 한 번** 함수가 정하고,
--    만든 뒤에는 바꿀 수 없다(competition_mode와 같은 규칙). 기부 칸(0165)은 여전히 SQL로만 켠다.
-- ⚠️ 앱보다 먼저 적용한다 — 만들기 화면이 이 함수를 부른다.
--
-- 되돌리기 (앱을 먼저 되돌린 뒤):
--   drop function if exists public.create_together_challenge_room(text, date, date, numeric, boolean);
--   alter table public.challenges drop constraint if exists challenges_together_individual_check,
--     drop column if exists goal_style;

alter table public.challenges
  add column if not exists goal_style text not null default 'compete'
    check (goal_style in ('compete', 'together'));

-- 단체전은 팀끼리 겨루는 방이라 공동 목표와 함께 쓸 수 없다
alter table public.challenges
  add constraint challenges_together_individual_check
    check (goal_style = 'compete' or competition_mode = 'individual');

comment on column public.challenges.goal_style is
  '챌린지 방식 (0166). compete = 경쟁(기본), together = 걷기·달리기 거리를 함께 모으는 공동 목표(community_goal_km).';

-- 방 만들기 절차는 베끼지 않고 create_challenge_room을 그대로 부른다 (0157 단체전과 같은 이유).
-- 로그인·익명 차단·기간 검사도 그 함수가 한다.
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
  if p_goal_km is null or p_goal_km < 1 or p_goal_km > 100000 then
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

revoke execute on function public.create_together_challenge_room(text, date, date, numeric, boolean) from public, anon;
grant execute on function public.create_together_challenge_room(text, date, date, numeric, boolean) to authenticated;
