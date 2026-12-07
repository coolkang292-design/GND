-- 0159 — 목표 동의 대기실 ② 기존 동작 보정 (Issue #38, 2026-12-07)
--
-- ⚠️ 적용 시점: **앱 배포 승인과 함께.** 0158(새 함수만)과 달리 이 파일은 운영 앱이 지금 쓰는
--    함수·트리거의 동작을 바꾼다.
--   8. approve_challenge_goals      — 방 행 잠금(for update) 추가. 규칙은 0046 그대로
--   9. notify_challenge_goal_ready  — 단체전 문구 정정("M/D부터 시작돼요"는 동의 전엔 거짓)
--  10. 팀 배정이 바뀌면 동의 초기화 (새 트리거) — 누구와 같은 편인지도 합의 대상이다
-- 지우는 것 없음. 기존 동의 이력은 setup 방에서 팀이 실제로 바뀔 때만 지워진다.

-- ── 8. approve_challenge_goals — 방 행 잠금만 추가 (규칙은 0046 그대로) ──────────
create or replace function public.approve_challenge_goals(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare c challenges; v_missing int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  -- 0158: for update — save_my_challenge_goals(목표 변경)와 같은 행을 잠가, 바뀌기 전 목표를
  --       보고 누른 동의가 바뀐 뒤에 기록되는 일을 막는다.
  select * into c from challenges where id = p_challenge_id for update;
  -- 0046: is_group_member → is_challenge_participant
  if not found or not public.is_challenge_participant(p_challenge_id, auth.uid()) then
    raise exception 'challenge_not_found';
  end if;
  if c.status <> 'setup' then raise exception 'invalid_status:%', c.status; end if;

  -- 전원 목표 세팅 전에는 동의 불가 (목표가 확정돼야 동의가 의미 있음).
  -- 0046: group_members → challenge_participants(joined). 참가하지 않은
  -- 크루원의 목표를 기다리면 동의가 영영 불가능해진다.
  select count(*) into v_missing from challenge_participants cp
  where cp.challenge_id = p_challenge_id
    and cp.status = 'joined'
    and not exists (select 1 from user_goals ug
                    where ug.challenge_id = p_challenge_id and ug.user_id = cp.user_id);
  if v_missing > 0 then raise exception 'kpi_incomplete'; end if;

  insert into challenge_goal_approvals (challenge_id, approver_id)
  values (p_challenge_id, auth.uid())
  on conflict (challenge_id, approver_id) do nothing;
end $function$;

-- ── 9. notify_challenge_goal_ready — 단체전 문구 정정 ───────────────────────────
-- 단체전은 전원 동의 전엔 시작하지 않는다(team_start_blocker). "M/D부터 시작돼요"는 거짓이다.
create or replace function public.notify_challenge_goal_ready(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_me    uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  c       public.challenges;
  v_title text;
  v_body  text;
  v_n     int;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select * into c from public.challenges where id = p_challenge_id;

  -- 참가(joined)한 사람만. invited·dropped·남의 챌린지는 존재 자체를 숨긴다.
  if not found or not exists (
    select 1 from public.challenge_participants cp
     where cp.challenge_id = p_challenge_id
       and cp.user_id = v_me
       and cp.status = 'joined'
  ) then
    raise exception 'challenge_not_found';
  end if;

  -- 모집 기간(setup)에만. 시작한 뒤에 "며칠부터 시작해요"는 거짓말이다.
  if c.status <> 'setup' then
    return jsonb_build_object('sent', false, 'reason', 'not_setup');
  end if;

  -- 목표가 실제로 있어야 "목표 설정 완료"다. 화면을 믿지 않는다.
  if not exists (
    select 1 from public.user_goals ug
     where ug.challenge_id = p_challenge_id and ug.user_id = v_me
  ) then
    raise exception 'no_goals';
  end if;

  if c.competition_mode = 'team' then
    -- 0158: 단체전은 시작을 예고하지 않는다 — 동의가 남아 있다.
    v_title := '목표를 저장했어요 🎯';
    v_body  := c.name || ' · 모두 목표를 정하면 서로의 목표를 확인하고 동의해야 시작돼요';
  else
    v_title := case
      when c.start_date <= v_today     then '오늘 챌린지가 시작돼요 🏁'
      when c.start_date = v_today + 1  then '내일부터 챌린지가 시작돼요 🏁'
      else to_char(c.start_date, 'FMMM/FMDD') || '부터 챌린지가 시작돼요 🏁'
    end;
    v_body := c.name || ' · 목표 설정 완료! 시작하면 다시 알려드릴게요';
  end if;

  insert into public.notifications
    (user_id, actor_id, type, reference_id, title, body, dedupe_key)
  values (
    v_me, null, 'challenge_starting_soon', c.id,
    v_title, v_body,
    'challenge_goal_ready:' || c.id::text || ':' || v_me::text
  )
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;

  return jsonb_build_object('sent', v_n > 0, 'startDate', c.start_date);
end
$function$;

-- ── 10. 팀 배정이 바뀌면 동의 초기화 ─────────────────────────────────────────
-- 누구와 같은 편인지도 합의 대상이다. 바뀐 팀으로 다시 확인받는다.
create or replace function public.reset_approvals_on_team_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.team_id is distinct from old.team_id and exists (
    select 1 from public.challenges ch
     where ch.id = new.challenge_id and ch.status = 'setup'
  ) then
    delete from public.challenge_goal_approvals a where a.challenge_id = new.challenge_id;
  end if;
  return null;
end;
$$;

create trigger challenge_participants_reset_approvals_on_team
  after update of team_id on public.challenge_participants
  for each row execute function public.reset_approvals_on_team_change();

revoke execute on function public.reset_approvals_on_team_change() from public, anon, authenticated;
