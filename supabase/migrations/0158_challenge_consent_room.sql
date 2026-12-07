-- 0158 — 목표 동의 대기실 · 미동의자 알림 (Issue #38, 2026-12-07)
--
-- ── 무엇이 고장이었나 (운영 DB 실측, 2026-12-07) ─────────────────────────────
-- 막힌 단체전 두 방(6/6 참가·6/6 목표)의 동의가 1/6, 3/6이었다. 1/6 방의 유일한 동의는
-- 마지막 목표 저장 0.3초 뒤였다 = **마지막으로 목표를 저장한 사람의 자동 동의만 들어갔다.**
--
--   ① 목표 설정의 마지막 단계 `동의하고 참여하기`(점수 규칙 동의)는 저장 뒤
--      `approve_challenge_goals`를 이어 부른다(2026-11-11). 그런데 다른 사람이 아직 목표가
--      없으면 서버가 `kpi_incomplete`로 막고, 화면은 "다른 참가자가 목표를 정하면 동의가
--      이어서 완료돼요"라고 말했다. **그 약속을 지키는 코드는 어디에도 없었다.**
--   ② 목표 저장은 DELETE + INSERT 두 번의 요청이라, 같은 값을 다시 저장해도 단체전
--      리셋 트리거(`user_goals_reset_team_approvals`)가 방 전체의 동의를 지웠다.
--   ③ "모두 목표를 정했으니 이제 확인해 달라"는 알림이 없었고, 누가 남았는지 볼 곳도,
--      방장이 다시 요청할 길도 없었다.
--
-- ── 이 파일이 하는 일 ─────────────────────────────────────────────────────────
--   1. challenge_consent_revision  — "무엇에 동의했나"의 지문(목표 행 id + 팀 배정)
--   2. challenge_consent_blocker   — 동의를 받을 수 있는 상태인가 (null = 받을 수 있다)
--   3. send_challenge_consent_requests — 미동의자에게 "모든 운동 목표가 설정됐어요" (지문당 1회)
--   4. save_my_challenge_goals     — 목표 저장 RPC. 한 트랜잭션, **같은 값이면 아무것도 안 바꾼다**
--   5. request_challenge_consent_if_ready — 대기실을 열 때 부른다 = 이미 대기 중인 방에도 적용
--   6. remind_challenge_consent    — 방장의 개별·일괄 요청 (6시간 쿨다운/받는 사람/챌린지)
--   7. get_challenge_consent_reminders — 방장 화면의 "다시 보낼 수 있는 시각"
--   ※ 기존 함수·트리거를 바꾸는 부분(동의 잠금·단체전 문구·팀 변경 시 초기화)은
--     0159에 따로 둔다 — 운영 앱 동작이 바로 바뀌므로 **배포 승인과 함께** 적용한다.
--     이 파일은 운영 앱이 아직 부르지 않는 새 함수만 만든다 = 지금 적용해도 사용자 화면은 그대로다.
--
-- ⚠️ 지우는 것 없음(drop·delete 대상 테이블 없음 · 기존 행 update 없음). 기존 동의 이력은
--    목표가 **실제로 바뀔 때만** 지워진다 — 지금도 단체전 트리거가 하는 일과 같다.
-- ⚠️ 개인전 자동 시작 규칙(`autostart_due_challenges` — 동의 없이 연다)은 건드리지 않는다.
-- ⚠️ 알림 유형은 새로 만들지 않는다 — `challenge_starting_soon`을 쓴다. 이미 푸시 허용 목록·
--    챌린지 딥링크(`/challenge?open=<id>`)·알림 아이콘에 들어 있다. 구분은 meta.kind로 한다.

-- ── 1. 합의 지문 ─────────────────────────────────────────────────────────────
-- 목표 행 id는 저장할 때마다 새로 생긴다(DELETE+INSERT). save_my_challenge_goals는 같은 값이면
-- 행을 건드리지 않으므로 **지문이 바뀐다 = 합의 대상이 실제로 바뀌었다**.
create or replace function public.challenge_consent_revision(p_challenge_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(
    coalesce((
      select string_agg(ug.id::text, ',' order by ug.id)
        from public.user_goals ug
        join public.challenge_participants cp
          on cp.challenge_id = ug.challenge_id
         and cp.user_id = ug.user_id
         and cp.status = 'joined'
       where ug.challenge_id = p_challenge_id
    ), '')
    || '|' ||
    coalesce((
      select string_agg(cp.user_id::text || ':' || coalesce(cp.team_id::text, '-'), ',' order by cp.user_id)
        from public.challenge_participants cp
       where cp.challenge_id = p_challenge_id
         and cp.status = 'joined'
    ), '')
  );
$$;

-- ── 2. 동의를 받을 수 있는가 ──────────────────────────────────────────────────
-- null = 받을 수 있다. "전원 목표 완료"와 "동의 가능"을 구분한다 — 단체전은 정원·팀 배정까지.
create or replace function public.challenge_consent_blocker(p_challenge_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status  text;
  v_mode    text;
  v_total   int;
  v_missing int;
  v_block   text;
begin
  select ch.status, ch.competition_mode into v_status, v_mode
    from public.challenges ch where ch.id = p_challenge_id;
  if not found then return 'challenge_not_found'; end if;
  if v_status <> 'setup' then return 'invalid_status'; end if;
  -- 개인전은 동의가 시작 조건이 아니다(autostart_due_challenges가 동의 없이 연다 — 이번 작업에서
  -- 안 바꾼다). "동의해 주세요"를 보내면 필요 없는 일을 시키는 셈이라 요청·리마인드는 단체전만.
  -- 개인전의 동의(일찍 시작용)는 화면에서 그대로 할 수 있다.
  if v_mode <> 'team' then return 'consent_not_required'; end if;

  select count(*) into v_total
    from public.challenge_participants cp
   where cp.challenge_id = p_challenge_id and cp.status = 'joined';
  -- 혼자면 동의를 구할 상대가 없다
  if v_total < 2 then return 'not_enough_participants'; end if;

  select count(*) into v_missing
    from public.challenge_participants cp
   where cp.challenge_id = p_challenge_id
     and cp.status = 'joined'
     and not exists (select 1 from public.user_goals ug
                      where ug.challenge_id = p_challenge_id and ug.user_id = cp.user_id);
  if v_missing > 0 then
    return format('kpi_incomplete:%s/%s', v_total - v_missing, v_total);
  end if;

  if v_mode = 'team' then
    v_block := public.team_start_blocker(p_challenge_id);
    -- 남은 것이 동의뿐이면 = 동의를 받을 때다
    if v_block is not null and v_block not like 'consent_incomplete%' then
      return v_block;
    end if;
  end if;

  return null;
end;
$$;

-- ── 3. 미동의자에게 동의 요청 (지문당 1회) ─────────────────────────────────────
create or replace function public.send_challenge_consent_requests(p_challenge_id uuid, p_exclude uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rev  text;
  v_name text;
  v_n    int;
begin
  if public.challenge_consent_blocker(p_challenge_id) is not null then return 0; end if;

  v_rev := public.challenge_consent_revision(p_challenge_id);
  select ch.name into v_name from public.challenges ch where ch.id = p_challenge_id;

  insert into public.notifications
    (user_id, actor_id, type, reference_id, title, body, dedupe_key, meta)
  select cp.user_id, null, 'challenge_starting_soon', p_challenge_id,
         '모든 운동 목표가 설정됐어요',
         v_name || ' · 참가자별 목표를 확인하고 동의해 주세요.',
         'consent_request:' || p_challenge_id::text || ':' || cp.user_id::text || ':' || v_rev,
         jsonb_build_object('kind', 'consent_request', 'revision', v_rev)
    from public.challenge_participants cp
   where cp.challenge_id = p_challenge_id
     and cp.status = 'joined'
     and cp.user_id is distinct from p_exclude
     and not exists (select 1 from public.challenge_goal_approvals a
                      where a.challenge_id = p_challenge_id and a.approver_id = cp.user_id)
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ── 4. 목표 저장 (한 트랜잭션) ────────────────────────────────────────────────
-- p_goals: [{ "type": "...", "target": 3, "unit": "회", "qualifier": 1 | null }, ...]
create or replace function public.save_my_challenge_goals(
  p_challenge_id uuid,
  p_goals jsonb,
  p_planned_days int,
  p_approve boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me        uuid := (select auth.uid());
  v_group     uuid;
  v_status    text;
  v_changed   boolean;
  v_all_set   boolean;
  v_approved  boolean := false;
  v_sent      int := 0;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  -- 방 행을 잠근다 — start_challenge·approve_challenge_goals와 같은 행이라 목표 변경과
  -- 동의·시작이 엇갈려 "이전 목표에 대한 동의로 시작"하는 일이 없다.
  select ch.group_id, ch.status into v_group, v_status
    from public.challenges ch where ch.id = p_challenge_id
   for update;
  if not found or not exists (
    select 1 from public.challenge_participants cp
     where cp.challenge_id = p_challenge_id and cp.user_id = v_me and cp.status = 'joined'
  ) then
    raise exception 'challenge_not_found';
  end if;
  if v_status <> 'setup' then raise exception 'invalid_status:%', v_status; end if;

  if p_goals is null or jsonb_typeof(p_goals) <> 'array' or jsonb_array_length(p_goals) = 0 then
    raise exception 'no_goals';
  end if;
  if p_planned_days is null or p_planned_days < 1 or p_planned_days > 7 then
    raise exception 'invalid_planned_days';
  end if;

  -- 같은 값인가? (종류·값·단위·조건·주 운동일). 숫자는 numeric으로 비교한다(3 = 3.0).
  select exists (
    (select g->>'type', (g->>'target')::numeric, coalesce(g->>'unit', ''),
            nullif(g->>'qualifier', '')::int, p_planned_days
       from jsonb_array_elements(p_goals) g
     except
     select ug.goal_type, ug.target_value, coalesce(ug.unit, ''), ug.qualifier, ug.planned_days
       from public.user_goals ug
      where ug.challenge_id = p_challenge_id and ug.user_id = v_me)
    union all
    (select ug.goal_type, ug.target_value, coalesce(ug.unit, ''), ug.qualifier, ug.planned_days
       from public.user_goals ug
      where ug.challenge_id = p_challenge_id and ug.user_id = v_me
     except
     select g->>'type', (g->>'target')::numeric, coalesce(g->>'unit', ''),
            nullif(g->>'qualifier', '')::int, p_planned_days
       from jsonb_array_elements(p_goals) g)
  ) into v_changed;

  if v_changed then
    delete from public.user_goals
     where challenge_id = p_challenge_id and user_id = v_me;

    insert into public.user_goals
      (user_id, challenge_id, group_id, goal_type, target_value, unit, planned_days, qualifier)
    select v_me, p_challenge_id, v_group,
           g->>'type', (g->>'target')::numeric, nullif(g->>'unit', ''),
           p_planned_days, nullif(g->>'qualifier', '')::int
      from jsonb_array_elements(p_goals) g;

    -- 합의 대상이 바뀌었다 → 이전 동의는 새 목표에 대한 것이 아니다. 단체전은 트리거가 이미
    -- 지웠고, 개인전(일찍 시작의 동의)도 같은 규칙으로 맞춘다.
    delete from public.challenge_goal_approvals where challenge_id = p_challenge_id;
  end if;

  select not exists (
    select 1 from public.challenge_participants cp
     where cp.challenge_id = p_challenge_id
       and cp.status = 'joined'
       and not exists (select 1 from public.user_goals ug
                        where ug.challenge_id = p_challenge_id and ug.user_id = cp.user_id)
  ) into v_all_set;

  -- 목표 설정 마지막 단계에서 동의했고 전원 목표가 있으면 내 동의를 남긴다(2026-11-11 규칙 유지).
  -- 아직 남은 사람이 있으면 남기지 않는다 — 남의 목표를 보기 전이다. 화면이 그렇게 말한다.
  if p_approve and v_all_set then
    insert into public.challenge_goal_approvals (challenge_id, approver_id)
    values (p_challenge_id, v_me)
    on conflict (challenge_id, approver_id) do nothing;
    v_approved := true;
  end if;

  v_sent := public.send_challenge_consent_requests(p_challenge_id, v_me);

  return jsonb_build_object(
    'changed', v_changed,
    'approved', v_approved,
    'allGoalsSet', v_all_set,
    'requestsSent', v_sent,
    'blocker', public.challenge_consent_blocker(p_challenge_id)
  );
end;
$$;

-- ── 5. 대기실을 열 때 — 이미 대기 중인 방에도 적용 (멱등) ───────────────────────
-- 일괄 발송(backfill) 대신 **누군가 대기실을 열 때** 서버가 판정한다. 지문당 1회라
-- 몇 번 불려도 같은 사람에게 두 번 가지 않는다. 여는 본인은 이미 화면을 보고 있으니 뺀다.
create or replace function public.request_challenge_consent_if_ready(p_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me    uuid := (select auth.uid());
  v_block text;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;
  if not exists (
    select 1 from public.challenge_participants cp
     where cp.challenge_id = p_challenge_id and cp.user_id = v_me and cp.status = 'joined'
  ) then
    raise exception 'challenge_not_found';
  end if;

  v_block := public.challenge_consent_blocker(p_challenge_id);
  if v_block is not null then
    return jsonb_build_object('sent', 0, 'blocker', v_block);
  end if;
  return jsonb_build_object(
    'sent', public.send_challenge_consent_requests(p_challenge_id, v_me),
    'blocker', null
  );
end;
$$;

-- ── 6. 방장의 동의 요청 (개별 / 미동의자 전원) ─────────────────────────────────
-- 쿨다운: 받는 사람·챌린지마다 6시간. 자동 요청(consent_request)도 센다 — 자동 알림 1분 뒤에
-- 또 보내면 스팸이다. 방 행을 잠가 연타·동시 요청이 줄을 서게 한다.
create or replace function public.remind_challenge_consent(p_challenge_id uuid, p_target uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me      uuid := (select auth.uid());
  v_host    uuid;
  v_status  text;
  v_name    text;
  v_block   text;
  v_nick    text;
  v_bucket  text := floor(extract(epoch from now()) / 21600)::bigint::text;
  v_targets int;
  v_sent    int;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select ch.created_by, ch.status, ch.name into v_host, v_status, v_name
    from public.challenges ch where ch.id = p_challenge_id
   for update;
  if not found or not exists (
    select 1 from public.challenge_participants cp
     where cp.challenge_id = p_challenge_id and cp.user_id = v_me and cp.status = 'joined'
  ) then
    raise exception 'challenge_not_found';
  end if;
  if v_host is distinct from v_me then raise exception 'host_only'; end if;
  if v_status <> 'setup' then raise exception 'invalid_status:%', v_status; end if;

  v_block := public.challenge_consent_blocker(p_challenge_id);
  if v_block is not null then raise exception 'not_ready:%', v_block; end if;

  -- 개별 요청 대상 검증: 같은 방 joined · 미동의 · 본인 아님
  if p_target is not null and (
       p_target = v_me
       or not exists (select 1 from public.challenge_participants cp
                       where cp.challenge_id = p_challenge_id and cp.user_id = p_target and cp.status = 'joined')
       or exists (select 1 from public.challenge_goal_approvals a
                   where a.challenge_id = p_challenge_id and a.approver_id = p_target)
     ) then
    raise exception 'target_not_pending';
  end if;

  select count(*) into v_targets
    from public.challenge_participants cp
   where cp.challenge_id = p_challenge_id
     and cp.status = 'joined'
     and cp.user_id <> v_me
     and (p_target is null or cp.user_id = p_target)
     and not exists (select 1 from public.challenge_goal_approvals a
                      where a.challenge_id = p_challenge_id and a.approver_id = cp.user_id);

  select p.nickname into v_nick from public.profiles p where p.id = v_me;

  insert into public.notifications
    (user_id, actor_id, type, reference_id, title, body, dedupe_key, meta)
  select cp.user_id, v_me, 'challenge_starting_soon', p_challenge_id,
         '목표 동의를 기다리고 있어요',
         coalesce(v_nick, '방장') || '님이 ' || v_name || ' 목표 확인을 요청했어요. 확인하고 동의해 주세요.',
         'consent_reminder:' || p_challenge_id::text || ':' || cp.user_id::text || ':' || v_bucket,
         jsonb_build_object('kind', 'consent_reminder')
    from public.challenge_participants cp
   where cp.challenge_id = p_challenge_id
     and cp.status = 'joined'
     and cp.user_id <> v_me
     and (p_target is null or cp.user_id = p_target)
     and not exists (select 1 from public.challenge_goal_approvals a
                      where a.challenge_id = p_challenge_id and a.approver_id = cp.user_id)
     and not exists (
       select 1 from public.notifications n
        where n.user_id = cp.user_id
          and n.reference_id = p_challenge_id
          and n.meta->>'kind' in ('consent_request', 'consent_reminder')
          and n.created_at > now() - interval '6 hours'
     )
  on conflict (dedupe_key) do nothing;
  get diagnostics v_sent = row_count;

  return jsonb_build_object('sent', v_sent, 'targets', v_targets, 'cooling', v_targets - v_sent);
end;
$$;

-- ── 7. 방장 화면: 미동의자별 "다시 보낼 수 있는 시각" ───────────────────────────
-- 방장이 아니면 빈 배열(남의 알림 이력을 들여다보는 길이 되지 않게).
create or replace function public.get_challenge_consent_reminders(p_challenge_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.challenges ch
                  where ch.id = p_challenge_id and ch.created_by = v_me) then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('userId', x.user_id, 'availableAt', x.last_at + interval '6 hours'))
      from (
        select n.user_id, max(n.created_at) as last_at
          from public.notifications n
          join public.challenge_participants cp
            on cp.challenge_id = p_challenge_id and cp.user_id = n.user_id and cp.status = 'joined'
         where n.reference_id = p_challenge_id
           and n.meta->>'kind' in ('consent_request', 'consent_reminder')
           and n.created_at > now() - interval '6 hours'
         group by n.user_id
      ) x
  ), '[]'::jsonb);
end;
$$;

-- ── 권한 ─────────────────────────────────────────────────────────────────────
-- 내부용(앱이 직접 부르지 않는다)
revoke execute on function public.challenge_consent_revision(uuid) from public, anon, authenticated;
revoke execute on function public.challenge_consent_blocker(uuid) from public, anon, authenticated;
revoke execute on function public.send_challenge_consent_requests(uuid, uuid) from public, anon, authenticated;

-- 앱이 부르는 것 — 로그인한 사람만. 각 함수가 auth.uid()·참가·방장을 다시 확인한다.
revoke execute on function public.save_my_challenge_goals(uuid, jsonb, int, boolean) from public, anon;
revoke execute on function public.request_challenge_consent_if_ready(uuid) from public, anon;
revoke execute on function public.remind_challenge_consent(uuid, uuid) from public, anon;
revoke execute on function public.get_challenge_consent_reminders(uuid) from public, anon;
grant execute on function public.save_my_challenge_goals(uuid, jsonb, int, boolean) to authenticated;
grant execute on function public.request_challenge_consent_if_ready(uuid) to authenticated;
grant execute on function public.remind_challenge_consent(uuid, uuid) to authenticated;
grant execute on function public.get_challenge_consent_reminders(uuid) to authenticated;
