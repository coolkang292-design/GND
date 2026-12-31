-- 0178: 알림 문구의 '크루' → '땀짝' (사용자 지시 2027-01-01)
--
-- 보이는 말만 바꾼다. 함수·표 이름(crew_links 등)과 이미 보낸 알림, 사람들이 지은 그룹 이름은 그대로다.
-- 현행 정의를 읽어 따옴표 안의 정해진 문구만 바꾼다(0095·0176과 같은 방식). 다시 돌려도 안전하다.
-- ⚠️ 0176 **뒤에** 돌린다.
begin;

do $do$
declare
  r record;
  def text;
  nxt text;
begin
  for r in
    select p.oid, n.nspname || '.' || p.proname as fn
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.prokind = 'f'
       and (n.nspname, p.proname) in (
         ('public', 'accept_crew_request'), ('public', 'accept_friend_invite'),
         ('public', 'create_challenge_room'), ('public', 'invite_to_challenge'),
         ('public', 'join_challenge_as_newcomer'), ('public', 'join_discoverable_challenge'),
         ('public', 'mark_record_beaten'), ('gnd_evolution', 'notify_progress'),
         ('public', 'notify_reaction'), ('public', 'poke_user'),
         ('public', 'post_session_comment'), ('public', 'send_cheer'),
         ('public', 'send_crew_request'), ('public', 'start_workout'), ('public', 'view_record'))
  loop
    def := pg_get_functiondef(r.oid);
    nxt := replace(def, '''크루원''', '''땀짝''');
    nxt := replace(nxt, '''님과 크루가 됐어요 🤝''', '''님과 땀짝이 됐어요 🤝''');
    nxt := replace(nxt, '''님이 크루 요청을 보냈어요 🤝''', '''님이 땀짝 요청을 보냈어요 🤝''');
    nxt := replace(nxt, '''챌린지 참가자 목록에서 크루로 신청할 수 있어요''', '''챌린지 참가자 목록에서 땀짝으로 신청할 수 있어요''');
    nxt := replace(nxt, '''내 크루''', '''내 땀짝''');
    if nxt <> def then
      execute nxt;
    end if;
  end loop;
end $do$;

commit;

notify pgrst, 'reload schema';
