-- 0160 — 목표 동의 알림 문구 보강 (Issue #38, 2026-12-07 사용자 지시)
--
-- "동의를 해야 챌린지가 정상적으로 진행된다는 메시지와 함께" — 받는 사람이 **왜 눌러야 하는지**
-- 알림만 보고 알 수 있게 본문에 한 문장을 더한다. 제목·중복 방지 키·쿨다운 규칙은 0158 그대로다.
-- 바뀌는 것: send_challenge_consent_requests · remind_challenge_consent 의 body 문자열뿐.
-- 지우는 것 없음 · 권한(grant/revoke)은 create or replace가 유지한다.

create or replace function public.send_challenge_consent_requests(p_challenge_id uuid, p_exclude uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
         v_name || ' · 참가자별 목표를 확인하고 동의해 주세요. 모두 동의해야 챌린지가 정상적으로 진행돼요.',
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
$function$;

create or replace function public.remind_challenge_consent(p_challenge_id uuid, p_target uuid default null::uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
         coalesce(v_nick, '방장') || '님이 ' || v_name || ' 목표 확인을 요청했어요. 모두 동의해야 챌린지가 정상적으로 진행돼요.',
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
$function$;
