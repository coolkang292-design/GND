// 목표 동의 대기실 — 동의 요청 알림·방장 리마인드·같은 값 재저장·권한 (Issue #38, 0158)
// 실행: node scripts/consent-room-check.mjs
//
// 이 스크립트가 지키는 것 (Issue #38 §6 수용 테스트의 서버 쪽):
//   1. 3/4 목표 → 동의 요청 0건 · 동의 불가(kpi_incomplete)
//   2. 마지막 목표 저장(마지막 단계 동의 포함) → 저장한 사람 동의 1 · 나머지 3명에게 요청 각 1건
//   3. 같은 값 재저장 → changed=false · 동의 보존 · 새 알림 0
//   4. 대기실을 다시 열어도(request_if_ready) 같은 지문이면 0건 — 이미 대기 중인 방 적용 경로
//   5. 방장 요청: 자동 요청 직후엔 쿨다운(0건) · 이미 동의한 사람 지정은 거부 · 방장 아니면 거부
//   6. 목표를 실제로 바꾸면 동의 전부 초기화 + 새 지문으로 다시 요청
//   7. 외부인·비로그인은 요청·조회·저장 불가
//   8. 개인전은 동의 요청 대상이 아니다(동의 없이 자동 시작 — 규칙 그대로)
//
// ⚠️ 운영 DB에 붙는다. 계정 5개를 만들고(정식 계정으로 승격) 끝에 지운다.
// ⚠️ 단체전 베타 스위치를 **잠깐 켰다가 원래 값으로 되돌린다**(team-challenge-check와 같은 방식).
//    허용 목록에는 이 실행이 만든 방장 1명만 넣었다 뺀다.
// ⚠️ 시작일은 내일 이후라 자동 시작이 이 방을 건드리지 않는다. 실사용자 방은 읽지도 않는다.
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
// ⚠️ 가드는 첫 계정을 만들기 **전에** 만든다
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
  j.access_token = await makePermanent(j);
  const u = { token: j.access_token, id: j.user.id, nick };
  users.push(u);
  await api(u.token, "POST", "/rest/v1/profiles", {
    id: u.id, nickname: `${nick}-${Date.now().toString(36).slice(-5)}`, weekly_goal: 3,
  });
  return u;
}

function kstDate(offsetDays = 0) {
  const d = new Date(Date.now() + 9 * 3600000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

const GOALS = [
  { type: "workout_days", target: 10, unit: "일", qualifier: null },
  { type: "weight_days", target: 6, unit: "일", qualifier: 1 },
];
const save = (u, roomId, goals = GOALS, approve = true, days = 3) =>
  rpc(u.token, "save_my_challenge_goals", {
    p_challenge_id: roomId, p_goals: goals, p_planned_days: days, p_approve: approve,
  });
const approvals = async (roomId) =>
  ((await api(SERVICE, "GET", `/rest/v1/challenge_goal_approvals?select=approver_id&challenge_id=eq.${roomId}`)).json ?? [])
    .map((r) => r.approver_id);
/** 이 방의 동의 요청·리마인드 알림 (kind별) */
const consentNotifs = async (roomId, kind) =>
  (await api(SERVICE, "GET",
    `/rest/v1/notifications?select=user_id,title,meta&reference_id=eq.${roomId}&meta->>kind=eq.${kind}`)).json ?? [];
const countBy = (rows) => rows.reduce((m, r) => m.set(r.user_id, (m.get(r.user_id) ?? 0) + 1), new Map());

const rooms = [];
let settingsBefore = null;
let betaHostId = null;

try {
  const people = [];
  for (const n of ["crA", "crB", "crC", "crD", "crX"]) {
    people.push(await signup(n));
    await sleep(800); // 가입 rate limit(429) 완화
  }
  const [a, b, c, d, x] = people;

  // 베타 스위치 — 방장만 잠깐 허용
  const s0 = await api(SERVICE, "GET", "/rest/v1/team_challenge_settings?select=enabled");
  settingsBefore = s0.json?.[0]?.enabled ?? null;
  check("픽스처: 베타 스위치 현재값을 읽었다", typeof settingsBefore === "boolean", errText(s0));
  await api(SERVICE, "PATCH", "/rest/v1/team_challenge_settings?singleton=eq.true", { enabled: true });
  await api(SERVICE, "POST", "/rest/v1/team_challenge_beta_users", { user_id: a.id });
  betaHostId = a.id;

  // 2:2 단체전
  const made = await rpc(a.token, "create_team_challenge_room", {
    p_name: "동의대기실-점검", p_start_date: kstDate(2), p_end_date: kstDate(15), p_photo_required: false, p_team_size: 2,
  });
  const room = made.json;
  if (room?.id) rooms.push(room);
  check("픽스처: 2:2 단체전 생성", made.status === 200 && room?.team_size === 2, `${made.status} ${errText(made)}`);
  for (const u of [b, c, d]) await rpc(u.token, "join_challenge_with_code", { p_code: room.invite_code });
  const rnd = await rpc(a.token, "randomize_challenge_teams", { p_challenge_id: room.id });
  check("픽스처: 4명 참가 · 무작위 2:2 배정", rnd.json?.assigned === 4, errText(rnd));

  // ── 1. 3/4 목표 → 요청 0 · 동의 불가
  for (const u of [a, b, c]) await save(u, room.id);
  const early = await consentNotifs(room.id, "consent_request");
  check("1. 3/4 목표 → 동의 요청 0건", early.length === 0, JSON.stringify(early));
  check("1. 3/4 목표 → 마지막 단계 동의도 기록 안 됨(남의 목표를 보기 전)", (await approvals(room.id)).length === 0,
    JSON.stringify(await approvals(room.id)));
  const tooEarly = await rpc(b.token, "approve_challenge_goals", { p_challenge_id: room.id });
  check("1. 3/4 목표 → 직접 동의도 거부(kpi_incomplete)", errText(tooEarly).includes("kpi_incomplete"), errText(tooEarly));

  // ── 2. 마지막 목표 → 저장한 D 동의 · 나머지 3명에게 요청 각 1건
  const last = await save(d, room.id);
  check("2. 마지막 저장 결과: changed · approved · allGoalsSet · requestsSent=3",
    last.status === 200 && last.json?.changed === true && last.json?.approved === true &&
      last.json?.allGoalsSet === true && last.json?.requestsSent === 3,
    `${last.status} ${errText(last)}`);
  const req1 = await consentNotifs(room.id, "consent_request");
  const by1 = countBy(req1);
  check("2. 요청은 A·B·C에게 정확히 1건씩, D(이미 동의)에게는 0건",
    req1.length === 3 && [a, b, c].every((u) => by1.get(u.id) === 1) && !by1.has(d.id),
    JSON.stringify([...by1]));
  check("2. 요청 문구: '모든 운동 목표가 설정됐어요'", req1.every((n) => n.title === "모든 운동 목표가 설정됐어요"),
    JSON.stringify(req1.map((n) => n.title)));
  check("2. 동의는 D 1명", JSON.stringify(await approvals(room.id)) === JSON.stringify([d.id]),
    JSON.stringify(await approvals(room.id)));

  // ── 3. 같은 값 재저장 → 동의 보존 · 새 알림 0
  await rpc(b.token, "approve_challenge_goals", { p_challenge_id: room.id });
  const same = await save(b, room.id, [...GOALS].reverse().map((g) => ({ ...g, target: String(g.target) + ".0" })), false);
  check("3. 같은 값(순서·표기만 다름) 재저장 → changed=false", same.status === 200 && same.json?.changed === false,
    `${same.status} ${errText(same)}`);
  const kept = await approvals(room.id);
  check("3. 동의 2개(D·B) 그대로", kept.length === 2 && kept.includes(b.id) && kept.includes(d.id), JSON.stringify(kept));
  check("3. 새 요청 알림 0건", (await consentNotifs(room.id, "consent_request")).length === 3,
    String((await consentNotifs(room.id, "consent_request")).length));

  // ── 4. 대기실을 다시 열어도 같은 지문이면 0건
  const reopen = await rpc(c.token, "request_challenge_consent_if_ready", { p_challenge_id: room.id });
  check("4. 다시 열기(request_if_ready) → 0건", reopen.status === 200 && reopen.json?.sent === 0, errText(reopen));

  // ── 5. 방장 요청
  const remindAll = await rpc(a.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: null });
  // 미동의는 A(방장 본인 — 대상 아님)·C. 그래서 대상은 C 1명이다.
  check("5. 자동 요청 직후 전원 요청 → 대상 1명(C) · 0건 발송(6시간 쿨다운)",
    remindAll.status === 200 && remindAll.json?.targets === 1 && remindAll.json?.sent === 0 && remindAll.json?.cooling === 1,
    errText(remindAll));
  const cools = await rpc(a.token, "get_challenge_consent_reminders", { p_challenge_id: room.id });
  const coolC = (cools.json ?? []).find((r) => r.userId === c.id);
  const hoursLeft = coolC ? (new Date(coolC.availableAt).getTime() - Date.now()) / 3600000 : -1;
  check("5. 방장 화면: C는 약 6시간 뒤 다시 보낼 수 있음", hoursLeft > 5.9 && hoursLeft <= 6, `${hoursLeft} ${errText(cools)}`);
  const toApproved = await rpc(a.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: b.id });
  check("5. 이미 동의한 사람 지정 → target_not_pending", errText(toApproved).includes("target_not_pending"), errText(toApproved));
  const toSelf = await rpc(a.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: a.id });
  check("5. 본인 지정 → target_not_pending", errText(toSelf).includes("target_not_pending"), errText(toSelf));
  const notHost = await rpc(c.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: null });
  check("5. 방장 아닌 참가자 → host_only", errText(notHost).includes("host_only"), errText(notHost));
  const memberView = await rpc(c.token, "get_challenge_consent_reminders", { p_challenge_id: room.id });
  check("5. 방장 아닌 참가자는 쿨다운 목록을 못 본다(빈 배열)", Array.isArray(memberView.json) && memberView.json.length === 0, errText(memberView));

  // 쿨다운이 풀린 상황 — 자동 요청 시각을 7시간 전으로 돌려 놓고 C 한 명에게 요청
  await api(SERVICE, "PATCH",
    `/rest/v1/notifications?reference_id=eq.${room.id}&user_id=eq.${c.id}&meta->>kind=eq.consent_request`,
    { created_at: new Date(Date.now() - 7 * 3600000).toISOString() });
  const toC = await rpc(a.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: c.id });
  check("5. 쿨다운이 풀리면 C에게 1건", toC.status === 200 && toC.json?.sent === 1 && toC.json?.targets === 1, errText(toC));
  const toCAgain = await rpc(a.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: c.id });
  check("5. 연타 → 0건(방금 보냄)", toCAgain.status === 200 && toCAgain.json?.sent === 0, errText(toCAgain));
  const rem = await consentNotifs(room.id, "consent_reminder");
  check("5. 리마인드 알림은 C에게 1건뿐 · 보낸 사람(actor)=방장 문구",
    rem.length === 1 && rem[0].user_id === c.id && rem[0].title === "목표 동의를 기다리고 있어요", JSON.stringify(rem));

  // ── 6. 목표를 실제로 바꾸면 동의 초기화 + 새 지문으로 다시 요청
  const changed = await save(c, room.id, [{ type: "workout_days", target: 12, unit: "일", qualifier: null }], false);
  check("6. C가 목표를 바꿈 → changed=true", changed.status === 200 && changed.json?.changed === true, errText(changed));
  check("6. 동의 전부 초기화(0개)", (await approvals(room.id)).length === 0, JSON.stringify(await approvals(room.id)));
  const req2 = countBy(await consentNotifs(room.id, "consent_request"));
  check("6. 새 지문으로 A·B·D에게 요청 1건씩 더(A·B 2건 · D 1건), 바꾼 C는 그대로 1건",
    req2.get(a.id) === 2 && req2.get(b.id) === 2 && req2.get(d.id) === 1 && req2.get(c.id) === 1,
    JSON.stringify([...req2]));
  for (const u of [a, b, c, d]) await rpc(u.token, "approve_challenge_goals", { p_challenge_id: room.id });
  const blocker = await rpc(SERVICE, "team_start_blocker", { p_challenge_id: room.id });
  check("6. 4명 다시 동의 → 시작 조건 충족(team_start_blocker null)", blocker.status === 200 && blocker.json === null, errText(blocker));

  // ── 7. 권한
  const xReq = await rpc(x.token, "request_challenge_consent_if_ready", { p_challenge_id: room.id });
  check("7. 외부인 request_if_ready → challenge_not_found", errText(xReq).includes("challenge_not_found"), errText(xReq));
  const xRem = await rpc(x.token, "remind_challenge_consent", { p_challenge_id: room.id, p_target: null });
  check("7. 외부인 remind → challenge_not_found", errText(xRem).includes("challenge_not_found"), errText(xRem));
  const xCool = await rpc(x.token, "get_challenge_consent_reminders", { p_challenge_id: room.id });
  check("7. 외부인 쿨다운 조회 → 빈 배열", Array.isArray(xCool.json) && xCool.json.length === 0, errText(xCool));
  const xSave = await save(x, room.id);
  check("7. 외부인 목표 저장 → challenge_not_found", errText(xSave).includes("challenge_not_found"), errText(xSave));
  const anonSave = await api(KEY, "POST", "/rest/v1/rpc/save_my_challenge_goals", {
    p_challenge_id: room.id, p_goals: GOALS, p_planned_days: 3, p_approve: false,
  });
  check("7. 비로그인(anon 키) 저장 → 거부", anonSave.status >= 400, `${anonSave.status} ${errText(anonSave)}`);
  const internal = await rpc(a.token, "send_challenge_consent_requests", { p_challenge_id: room.id, p_exclude: null });
  check("7. 내부 함수(send_challenge_consent_requests)는 앱에서 못 부른다", internal.status >= 400, `${internal.status} ${errText(internal)}`);

  // ── 8. 개인전은 요청 대상이 아니다
  const indiv = (await rpc(b.token, "create_challenge_room", { p_name: "개인전-대조", p_start_date: kstDate(2), p_end_date: kstDate(15) })).json;
  if (indiv?.id) rooms.push(indiv);
  await rpc(c.token, "join_challenge_with_code", { p_code: indiv.invite_code });
  await save(b, indiv.id);
  const indivLast = await save(c, indiv.id);
  check("8. 개인전: 전원 목표여도 동의 요청 0건 · 마지막 단계 동의는 기록",
    indivLast.status === 200 && indivLast.json?.requestsSent === 0 && indivLast.json?.approved === true &&
      (await consentNotifs(indiv.id, "consent_request")).length === 0,
    errText(indivLast));
  const indivRemind = await rpc(b.token, "remind_challenge_consent", { p_challenge_id: indiv.id, p_target: null });
  check("8. 개인전 방장 리마인드 → not_ready:consent_not_required", errText(indivRemind).includes("consent_not_required"), errText(indivRemind));
} finally {
  if (betaHostId) await api(SERVICE, "DELETE", `/rest/v1/team_challenge_beta_users?user_id=eq.${betaHostId}`);
  if (typeof settingsBefore === "boolean") {
    await api(SERVICE, "PATCH", "/rest/v1/team_challenge_settings?singleton=eq.true", { enabled: settingsBefore });
  }
  const groupIds = new Set(rooms.map((r) => r.group_id).filter(Boolean));
  for (const r of rooms) await api(SERVICE, "DELETE", `/rest/v1/challenges?id=eq.${r.id}`);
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

// ⚠️ process.exit을 finally 안에 두지 않는다
console.log(`\n${passed}/${passed + failed} passed`);
if (failed > 0) process.exitCode = 1;
