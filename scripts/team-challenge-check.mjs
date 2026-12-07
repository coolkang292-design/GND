// 단체전(3:3) — 만들기·참가 정원·팀 배정·시작·자동 시작을 실제 계정으로 검사한다 (0156·0157).
// 실행: node scripts/team-challenge-check.mjs
//
// 설계: docs/superpowers/specs/2026-12-04-team-challenge-mvp-review.md §4·§8
//
// 이 스크립트가 지키는 것 — 하나라도 깨지면 3:3 승부가 공정하지 않거나 3:2로 시작된다:
//   · 베타 스위치: 허용 목록 밖은 단체전을 못 만든다(화면이 아니라 서버에서)
//   · 정원: 참가 경로(초대 코드)로 7번째가 들어오지 못한다
//   · 배정: 방장만, 시작 전만, 팀당 정확히 3명
//   · 시작: 두 팀이 3명씩·미배정 0·목표·동의를 다 채워야 시작, 시작하면 분모(3) 고정
//   · 대기 중 목표를 바꾸면 그 방 동의가 전부 풀린다(1단계 감사에서 찾은 구멍)
//   · 예정일 자동 시작: 조건 미달 단체전은 시작하지 않고 방장에게 **한 번만** 알린다
//
// ⚠️ 운영 DB에 붙는다. 계정 7개를 만들고(정식 계정으로 승격) 끝에 지운다.
// ⚠️ 베타 스위치(team_challenge_settings.enabled)를 **잠깐 켰다가 원래 값으로 되돌린다.**
//    허용 목록에는 이 실행이 만든 방장 1명만 넣었다 뺀다 — 켜진 동안에도 다른 사람은 못 만든다.
// ⚠️ autostart_due_challenges는 **모든** 예정일 도래 방을 처리한다. 그래서 부르기 직전에
//    이 실행이 만든 방 말고 시작을 기다리는 방이 있는지 보고, 있으면 **실행을 멈춘다**
//    (실사용자 방을 대신 시작시키지 않는다).
import { readFileSync } from "node:fs";
import { createDeleteGuard } from "./_safe-delete.mjs";
import { makePermanent } from "./_permanent-user.mjs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
// ⚠️ 가드는 첫 계정을 만들기 **전에** 만든다(뒤에 만들면 자기 픽스처를 "기존 계정"으로 잠근다)
const guard = await createDeleteGuard({ url: URL_, serviceKey: SERVICE });

let passed = 0, failed = 0;
const check = (n, ok, d = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${n}${ok ? "" : ` — ${d}`}`);
  if (ok) passed++;
  else failed++;
};

async function api(token, method, path, body) {
  const r = await fetch(`${URL_}${path}`, {
    method,
    headers: {
      apikey: token === SERVICE ? SERVICE : KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await r.json(); } catch { /* 본문 없음 */ }
  return { status: r.status, json };
}
const rpc = (t, fn, args = {}) => api(t, "POST", `/rest/v1/rpc/${fn}`, args);
const errText = (res) => JSON.stringify(res.json);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const users = [];
async function signup(nick) {
  const r = await fetch(`${URL_}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: "{}",
  });
  const j = await r.json();
  if (!j.access_token) throw new Error("가입 실패: " + JSON.stringify(j));
  guard.register(j.user.id);
  // 0094: 익명은 챌린지 방을 못 만든다. 실사용자는 정식 계정이 정상 상태다.
  j.access_token = await makePermanent(j);
  const u = { token: j.access_token, id: j.user.id, nick };
  users.push(u);
  await api(u.token, "POST", "/rest/v1/profiles", {
    id: u.id, nickname: `${nick}-${Date.now().toString(36).slice(-5)}`, weekly_goal: 3,
  });
  return u;
}

/** 한국 날짜(YYYY-MM-DD) — 자동 시작은 Asia/Seoul 기준이다 */
function kstDate(offsetDays = 0) {
  const d = new Date(Date.now() + 9 * 3600000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

async function setGoal(u, room) {
  return api(u.token, "POST", "/rest/v1/user_goals", {
    user_id: u.id, challenge_id: room.id, group_id: room.group_id,
    goal_type: "workout_days", target_value: 10, planned_days: 5, qualifier: 1,
  });
}
const teamsOf = async (roomId) =>
  (await api(SERVICE, "GET", `/rest/v1/challenge_teams?select=id,slot,locked_member_count&challenge_id=eq.${roomId}&order=slot`)).json ?? [];
const approvalCount = async (roomId) =>
  ((await api(SERVICE, "GET", `/rest/v1/challenge_goal_approvals?select=approver_id&challenge_id=eq.${roomId}`)).json ?? []).length;

const rooms = [];
let settingsBefore = null;
let betaHostId = null;

try {
  // ── 준비: 계정 7개 (A=방장, B~F=참가자, G=7번째)
  const people = [];
  for (const n of ["tcA", "tcB", "tcC", "tcD", "tcE", "tcF", "tcG"]) {
    people.push(await signup(n));
    await sleep(800); // 가입 rate limit(429) 완화
  }
  const [a, b, c, d, e, f, g] = people;

  const s0 = await api(SERVICE, "GET", "/rest/v1/team_challenge_settings?select=enabled");
  settingsBefore = s0.json?.[0]?.enabled ?? null;
  check("픽스처: 베타 스위치 현재값을 읽었다", typeof settingsBefore === "boolean", errText(s0));

  // ── 1. 베타 스위치
  const denied = await rpc(a.token, "create_team_challenge_room", {
    p_name: "단체전-거부", p_start_date: kstDate(1), p_end_date: kstDate(14),
  });
  check("허용 목록 밖이면 단체전 생성 거부(team_beta_only)", denied.status >= 400 && errText(denied).includes("team_beta_only"), errText(denied));

  await api(SERVICE, "PATCH", "/rest/v1/team_challenge_settings?singleton=eq.true", { enabled: true });
  await api(SERVICE, "POST", "/rest/v1/team_challenge_beta_users", { user_id: a.id });
  betaHostId = a.id;
  const canA = await rpc(a.token, "can_create_team_challenge");
  const canB = await rpc(b.token, "can_create_team_challenge");
  check("can_create: 허용된 A=true · 아닌 B=false", canA.json === true && canB.json === false, `${errText(canA)} / ${errText(canB)}`);

  // ── 2. 만들기
  const made = await rpc(a.token, "create_team_challenge_room", {
    p_name: "단체전-수동", p_start_date: kstDate(1), p_end_date: kstDate(14),
  });
  const r1 = made.json;
  if (r1?.id) rooms.push(r1);
  check("단체전 생성: team · 3명 · V2 · 공개 모집 꺼짐",
    made.status === 200 && r1?.competition_mode === "team" && r1?.team_size === 3 && r1?.scoring_version === 2 && r1?.discoverable === false,
    `${made.status} ${errText(made)}`);
  const t1 = await teamsOf(r1.id);
  check("팀이 정확히 2개(레드·블루)", t1.length === 2 && t1[0].slot === 1 && t1[1].slot === 2, JSON.stringify(t1));
  const [red, blue] = t1;
  const hostRow = (await api(SERVICE, "GET", `/rest/v1/challenge_participants?select=team_id&challenge_id=eq.${r1.id}&user_id=eq.${a.id}`)).json?.[0];
  check("방장은 레드 팀으로 시작", hostRow?.team_id === red?.id, JSON.stringify(hostRow));

  const seenByA = (await api(a.token, "GET", `/rest/v1/challenge_teams?select=id&challenge_id=eq.${r1.id}`)).json ?? [];
  const seenByG = (await api(g.token, "GET", `/rest/v1/challenge_teams?select=id&challenge_id=eq.${r1.id}`)).json ?? [];
  check("팀 목록은 참가자만 본다(A 2개 · 외부인 G 0개)", seenByA.length === 2 && seenByG.length === 0, `${seenByA.length}/${seenByG.length}`);

  const directTeam = await api(a.token, "POST", "/rest/v1/challenge_teams", { challenge_id: r1.id, slot: 1, name: "x", color: "red" });
  check("팀 표에 직접 쓰기 거부", directTeam.status >= 400, `${directTeam.status} ${errText(directTeam)}`);

  const disc = await api(a.token, "PATCH", `/rest/v1/challenges?id=eq.${r1.id}`, { discoverable: true });
  check("단체전은 공개 모집을 켤 수 없다(team_not_discoverable)", disc.status >= 400 && errText(disc).includes("team_not_discoverable"), `${disc.status} ${errText(disc)}`);

  // ── 3. 참가 정원 — 초대 코드로 6명까지, 7번째 거부
  let joinedOk = 0;
  for (const u of [b, c, d, e, f]) {
    const j = await rpc(u.token, "join_challenge_with_code", { p_code: r1.invite_code });
    if (j.status === 200) joinedOk++;
    else console.log("  참가 실패:", u.nick, errText(j));
  }
  check("초대 코드로 5명 참가 → 6명", joinedOk === 5, `${joinedOk}/5`);
  const seventh = await rpc(g.token, "join_challenge_with_code", { p_code: r1.invite_code });
  check("7번째 참가 거부(team_full:6)", seventh.status >= 400 && errText(seventh).includes("team_full:6"), `${seventh.status} ${errText(seventh)}`);

  // ── 4. 목표·동의 — 대기 중 목표를 바꾸면 동의 초기화
  const six = [a, b, c, d, e, f];
  let goalsOk = 0;
  for (const u of six) if ((await setGoal(u, r1)).status === 201) goalsOk++;
  check("6명 목표 저장", goalsOk === 6, `${goalsOk}/6`);
  for (const u of six) await rpc(u.token, "approve_challenge_goals", { p_challenge_id: r1.id });
  const before = await approvalCount(r1.id);
  await api(b.token, "PATCH", `/rest/v1/user_goals?challenge_id=eq.${r1.id}&user_id=eq.${b.id}`, { target_value: 1 });
  const after = await approvalCount(r1.id);
  check("동의 6개 → B가 목표를 낮추면 0개로 초기화", before === 6 && after === 0, `${before} → ${after}`);
  for (const u of six) await rpc(u.token, "approve_challenge_goals", { p_challenge_id: r1.id });
  check("다시 동의 6개", (await approvalCount(r1.id)) === 6, String(await approvalCount(r1.id)));

  // ── 5. 배정
  const notHost = await rpc(b.token, "randomize_challenge_teams", { p_challenge_id: r1.id });
  check("방장 아닌 사람은 무작위 배정 불가(not_host)", errText(notHost).includes("not_host"), errText(notHost));
  const notHost2 = await rpc(b.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: b.id, p_team_id: red.id });
  check("방장 아닌 사람은 배정 불가(not_host)", errText(notHost2).includes("not_host"), errText(notHost2));

  const unassignedStart = await rpc(a.token, "start_challenge", { p_challenge_id: r1.id });
  check("미배정 5명이면 시작 거부(team_unassigned:5)", errText(unassignedStart).includes("team_unassigned:5"), errText(unassignedStart));

  for (const u of [b, c]) await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: u.id, p_team_id: red.id });
  const overRed = await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: d.id, p_team_id: red.id });
  check("레드 4번째 배정 거부(team_full:3)", errText(overRed).includes("team_full:3"), errText(overRed));
  const outsider = await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: g.id, p_team_id: blue.id });
  check("참가자가 아닌 사람은 배정 불가(not_joined)", errText(outsider).includes("not_joined"), errText(outsider));

  await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: d.id, p_team_id: blue.id });
  await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: e.id, p_team_id: blue.id });
  const uneven = await rpc(a.token, "start_challenge", { p_challenge_id: r1.id });
  check("한 명 미배정이면 시작 거부(team_unassigned:1)", errText(uneven).includes("team_unassigned:1"), errText(uneven));
  await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: f.id, p_team_id: blue.id });

  const ren = await rpc(a.token, "rename_challenge_team", { p_team_id: red.id, p_name: "  불꽃팀  " });
  check("팀 이름 변경(앞뒤 공백 제거)", ren.status === 200 && ren.json?.name === "불꽃팀", errText(ren));

  // ── 6. 시작 성공 + 분모 고정
  // 0159(Issue #38): 팀 배정이 바뀌면 동의가 풀린다 — 위에서 배정을 바꿨으니 다시 동의한다.
  //   (0159 적용 전에도 이 줄은 무해하다: 이미 있는 동의는 on conflict do nothing)
  for (const u of six) await rpc(u.token, "approve_challenge_goals", { p_challenge_id: r1.id });
  const started = await rpc(a.token, "start_challenge", { p_challenge_id: r1.id });
  check("🎯 3:3 · 목표 · 동의 다 채우면 시작 성공", started.status === 200 && started.json?.status === "active", `${started.status} ${errText(started)}`);
  const lockedTeams = await teamsOf(r1.id);
  check("시작하면 두 팀 모두 인원 3으로 고정(locked_member_count)", lockedTeams.length === 2 && lockedTeams.every((t) => t.locked_member_count === 3), JSON.stringify(lockedTeams));
  const moveAfter = await rpc(a.token, "assign_challenge_team", { p_challenge_id: r1.id, p_user_id: f.id, p_team_id: red.id });
  check("시작 뒤 팀 이동 거부(invalid_status:active)", errText(moveAfter).includes("invalid_status:active"), errText(moveAfter));
  const renAfter = await rpc(a.token, "rename_challenge_team", { p_team_id: red.id, p_name: "바꿈" });
  check("시작 뒤 팀 이름 변경 거부", errText(renAfter).includes("invalid_status:active"), errText(renAfter));

  // ── 7. 개인전은 그대로
  const indiv = await rpc(b.token, "create_challenge_room", { p_name: "개인전-대조", p_start_date: kstDate(1), p_end_date: kstDate(14) });
  if (indiv.json?.id) rooms.push(indiv.json);
  check("개인전 생성은 그대로 individual · team_size 없음",
    indiv.status === 200 && indiv.json?.competition_mode === "individual" && indiv.json?.team_size === null,
    errText(indiv));
  let indivJoined = 0;
  for (const u of [a, c, d, e, f, g]) if ((await rpc(u.token, "join_challenge_with_code", { p_code: indiv.json.invite_code })).status === 200) indivJoined++;
  check("개인전은 정원 제한 없음(7명 참가)", indivJoined === 6, `${indivJoined}/6`);

  // ── 8. 예정일 자동 시작
  const r2 = (await rpc(a.token, "create_team_challenge_room", { p_name: "단체전-미달", p_start_date: kstDate(0), p_end_date: kstDate(14) })).json;
  if (r2?.id) rooms.push(r2);
  await rpc(b.token, "join_challenge_with_code", { p_code: r2.invite_code });

  const r3 = (await rpc(a.token, "create_team_challenge_room", { p_name: "단체전-준비", p_start_date: kstDate(0), p_end_date: kstDate(14) })).json;
  if (r3?.id) rooms.push(r3);
  for (const u of [b, c, d, e, f]) await rpc(u.token, "join_challenge_with_code", { p_code: r3.invite_code });
  const rnd = await rpc(a.token, "randomize_challenge_teams", { p_challenge_id: r3.id });
  const t3 = await teamsOf(r3.id);
  const counts = await Promise.all(t3.map(async (t) =>
    ((await api(SERVICE, "GET", `/rest/v1/challenge_participants?select=user_id&challenge_id=eq.${r3.id}&team_id=eq.${t.id}`)).json ?? []).length));
  check("무작위 배정: 6명 → 3명·3명", rnd.json?.assigned === 6 && counts.join(",") === "3,3", `${errText(rnd)} ${counts}`);
  for (const u of six) await setGoal(u, r3);
  for (const u of six) await rpc(u.token, "approve_challenge_goals", { p_challenge_id: r3.id });

  // ⚠️ 실사용자 방을 대신 시작시키지 않는다 — 우리 방 말고 대기 중인 방이 있으면 멈춘다
  const ours = new Set(rooms.map((r) => r.id));
  const due = (await api(SERVICE, "GET", `/rest/v1/challenges?select=id&status=eq.setup&start_date=lte.${kstDate(0)}`)).json ?? [];
  const foreign = due.filter((r) => !ours.has(r.id));
  if (foreign.length > 0) {
    throw new Error(`시작을 기다리는 다른 방이 ${foreign.length}개 있어 자동 시작 검사를 하지 않는다(실사용자 방 보호)`);
  }

  const auto1 = await rpc(SERVICE, "autostart_due_challenges");
  check("자동 시작: 준비된 단체전 1개 시작 · 미달 1개 보류",
    auto1.status === 200 && auto1.json?.started === 1 && auto1.json?.team_blocked === 1,
    errText(auto1));
  const r2Now = (await api(SERVICE, "GET", `/rest/v1/challenges?select=status,team_start_blocked_for&id=eq.${r2.id}`)).json?.[0];
  check("미달 단체전은 setup 그대로 · 알린 날짜 기록", r2Now?.status === "setup" && r2Now?.team_start_blocked_for === kstDate(0), JSON.stringify(r2Now));
  const r3Now = (await api(SERVICE, "GET", `/rest/v1/challenges?select=status&id=eq.${r3.id}`)).json?.[0];
  const t3Locked = await teamsOf(r3.id);
  check("준비된 단체전은 active · 인원 3 고정", r3Now?.status === "active" && t3Locked.every((t) => t.locked_member_count === 3), `${JSON.stringify(r3Now)} ${JSON.stringify(t3Locked)}`);
  const r3Parts = (await api(SERVICE, "GET", `/rest/v1/challenge_participants?select=status&challenge_id=eq.${r3.id}`)).json ?? [];
  check("자동 시작이 단체전에서 사람을 빼지 않았다(joined 6)", r3Parts.filter((p) => p.status === "joined").length === 6, JSON.stringify(r3Parts));

  const notif = async () =>
    ((await api(SERVICE, "GET", `/rest/v1/notifications?select=id&user_id=eq.${a.id}&type=eq.challenge_starting_soon&reference_id=eq.${r2.id}`)).json ?? []).length;
  const n1 = await notif();
  const auto2 = await rpc(SERVICE, "autostart_due_challenges");
  const n2 = await notif();
  check("방장에게 '시작 못 함' 알림 1건, 다시 돌아도 1건(중복 없음)",
    n1 === 1 && n2 === 1 && auto2.json?.started === 0 && auto2.json?.team_blocked === 1,
    `${n1} → ${n2} ${errText(auto2)}`);
} finally {
  // 정리 순서: 스위치·허용 목록 원복 → 방 → 그룹 → 계정
  if (betaHostId) await api(SERVICE, "DELETE", `/rest/v1/team_challenge_beta_users?user_id=eq.${betaHostId}`);
  if (typeof settingsBefore === "boolean") {
    await api(SERVICE, "PATCH", "/rest/v1/team_challenge_settings?singleton=eq.true", { enabled: settingsBefore });
  }
  const groupIds = new Set(rooms.map((r) => r.group_id).filter(Boolean));
  for (const r of rooms) await api(SERVICE, "DELETE", `/rest/v1/challenges?id=eq.${r.id}`);
  // 방을 만들 때 생긴 각자의 그룹도 지운다(groups.owner_id는 cascade가 아니라 남으면 계정 삭제가 막힌다)
  for (const u of users) {
    const owned = (await api(SERVICE, "GET", `/rest/v1/groups?select=id&owner_id=eq.${u.id}`)).json ?? [];
    for (const gr of owned) groupIds.add(gr.id);
  }
  for (const id of groupIds) await api(SERVICE, "DELETE", `/rest/v1/groups?id=eq.${id}`);
  for (const u of users) await guard.deleteIfCreatedThisRun(u.id);

  const s1 = await api(SERVICE, "GET", "/rest/v1/team_challenge_settings?select=enabled");
  const beta = await api(SERVICE, "GET", "/rest/v1/team_challenge_beta_users?select=user_id");
  console.log(`정리: 베타 스위치 ${settingsBefore} → ${s1.json?.[0]?.enabled} · 허용 목록 ${beta.json?.length ?? "?"}명`);
}

// ⚠️ process.exit을 finally 안에 두지 않는다 — 예외를 삼켜 아무것도 검사 못 한 실행이 성공으로 보고된다
console.log(`\n${passed}/${passed + failed} passed`);
if (failed > 0) process.exitCode = 1;
