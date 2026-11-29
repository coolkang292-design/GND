// 0153 검증: 운동 중 응원한 크루원 → 운동이 끝나면 좋아요 1건 (알림 없이, 한 번만).
// 실행: node scripts/cheer-like-check.mjs
// 사전조건: 0153이 적용되어 있어야 한다.
//
// ⚠️ 운영 DB에 익명 계정 4개를 만들고 끝나면 지운다(_safe-delete 가드).
// 쿨다운(10초)은 기다리지 않고 service_role로 cheers.created_at을 과거로 당긴다
// (cheer-points-check와 같은 방식).
import { readFileSync } from "node:fs";
import { createDeleteGuard } from "./_safe-delete.mjs";
import { makePermanent } from "./_permanent-user.mjs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line.includes("="))
    .map((line) => [
      line.slice(0, line.indexOf("=")).trim(),
      line.slice(line.indexOf("=") + 1).trim(),
    ]),
);

const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON_KEY || !SERVICE_KEY) {
  throw new Error(".env.local에 Supabase 설정이 없습니다");
}

const RUN = Date.now().toString(36).slice(-5);
let passed = 0;
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` - ${detail}`}`);
  if (ok) passed++;
  else failed++;
}

async function api(token, method, path, body, prefer = "return=representation") {
  const service = token === SERVICE_KEY;
  const res = await fetch(`${URL}${path}`, {
    method,
    headers: {
      apikey: service ? SERVICE_KEY : ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    // 본문 없는 응답
  }
  return { status: res.status, json };
}

const rpc = (token, name, args) =>
  api(token, "POST", `/rest/v1/rpc/${name}`, args ?? {});

// 가드는 첫 anonUser()보다 앞에서 만든다 (CLAUDE.md §검증 스크립트)
const guard = await createDeleteGuard({ url: URL, serviceKey: SERVICE_KEY });

async function anonUser(tag) {
  const res = await fetch(`${URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: "{}",
  });
  const json = await res.json();
  if (!json.access_token) {
    throw new Error(`익명 가입 실패(${tag}): ${JSON.stringify(json)}`);
  }
  json.access_token = await makePermanent(json);
  const user = {
    id: json.user.id,
    token: json.access_token,
    nickname: `좋아${RUN}${tag}`,
  };
  const created = await api(user.token, "POST", "/rest/v1/profiles", {
    id: user.id,
    nickname: user.nickname,
    avatar_url: "❤️",
    weekly_goal: 3,
  });
  if (created.status >= 400) {
    throw new Error(`프로필 생성 실패(${tag}): ${JSON.stringify(created.json)}`);
  }
  guard.register(user.id);
  return user;
}

async function linkCrew(from, to) {
  await rpc(from.token, "send_crew_request", { p_target_id: to.id });
  const inbox = await rpc(to.token, "get_incoming_crew_requests", {});
  const req = (inbox.json ?? [])[0];
  if (!req) throw new Error(`크루 요청이 받은함에 없음: ${JSON.stringify(inbox.json)}`);
  await rpc(to.token, "accept_crew_request", { p_request_id: req.request_id });
}

async function activeSession(owner) {
  const created = await api(owner.token, "POST", "/rest/v1/workout_sessions", {
    user_id: owner.id,
    visibility: "group",
    timezone: "Asia/Seoul",
  });
  const id = created.json?.[0]?.id;
  if (!id) throw new Error(`세션 생성 실패: ${JSON.stringify(created.json)}`);
  const started = await rpc(owner.token, "start_workout", { p_session_id: id });
  if (started.status >= 400) {
    throw new Error(`start_workout 실패: ${JSON.stringify(started.json)}`);
  }
  return id;
}

const finish = (owner, sessionId) =>
  rpc(owner.token, "complete_workout_v2", { p_session_id: sessionId });

async function rewindCheers(senderId) {
  const past = new Date(Date.now() - 60_000).toISOString();
  await api(
    SERVICE_KEY,
    "PATCH",
    `/rest/v1/cheers?sender_id=eq.${senderId}`,
    { created_at: past },
    "return=minimal",
  );
}

/** 그 세션의 반응 행 (service_role — RLS와 무관하게 실제로 몇 개인지 본다) */
async function reactionsOf(sessionId) {
  const r = await api(
    SERVICE_KEY,
    "GET",
    `/rest/v1/reactions?session_id=eq.${sessionId}&select=user_id,reaction_type,source`,
  );
  return r.json ?? [];
}

async function reactionNotifs(owner, sessionId) {
  const r = await api(
    SERVICE_KEY,
    "GET",
    `/rest/v1/notifications?user_id=eq.${owner.id}&type=eq.reaction_received&reference_id=eq.${sessionId}&select=id`,
  );
  return (r.json ?? []).length;
}

async function balanceOf(user) {
  const r = await api(user.token, "GET", "/rest/v1/user_wallet?select=balance");
  return r.json?.[0]?.balance ?? 0;
}

try {
  const a = await anonUser("a"); // 운동하는 사람
  const b = await anonUser("b"); // 크루 — 응원 3번
  const c = await anonUser("c"); // 크루였다가 완료 전에 차단됨
  const d = await anonUser("d"); // 비크루

  await linkCrew(b, a);
  await linkCrew(c, a);

  // ── 1. 응원 3번 → 완료 → 좋아요 1개 ──
  const s1 = await activeSession(a);
  let r = await rpc(b.token, "send_cheer", { p_session_id: s1, p_cheer_type: "fire" });
  check("[1] B 첫 응원 성공", r.status === 200, JSON.stringify(r.json));
  await rewindCheers(b.id);
  r = await rpc(b.token, "send_cheer", { p_session_id: s1, p_cheer_type: "clap" });
  check("[2] B 두 번째 응원 성공", r.status === 200, JSON.stringify(r.json));
  await rewindCheers(b.id);
  r = await rpc(b.token, "send_cheer", {
    p_session_id: s1,
    p_cheer_type: "custom",
    p_message: "끝까지 화이팅",
  });
  check("[3] B 세 번째(한마디) 응원 성공", r.status === 200, JSON.stringify(r.json));

  r = await rpc(c.token, "send_cheer", { p_session_id: s1, p_cheer_type: "power" });
  check("[4] C 응원 성공(아직 크루)", r.status === 200, JSON.stringify(r.json));
  r = await rpc(d.token, "send_cheer", { p_session_id: s1, p_cheer_type: "fire" });
  check("[5] 비크루 D는 응원 못 함", r.status >= 400, JSON.stringify(r.json));

  // 완료 전 A가 C를 차단 → 완료 시점에 크루가 아니다
  r = await rpc(a.token, "block_user", { p_target_id: c.id });
  check("[6] A가 C 차단", r.status === 200, JSON.stringify(r.json));

  check("[7] 진행 중에는 좋아요가 없다", (await reactionsOf(s1)).length === 0);

  const walletB = await balanceOf(b);
  r = await finish(a, s1);
  check("[8] 운동 완료 성공", r.status === 200, JSON.stringify(r.json));

  let rows = await reactionsOf(s1);
  const bRows = rows.filter((x) => x.user_id === b.id);
  check("[9] B 좋아요 정확히 1개 (응원 3번이어도)", bRows.length === 1, JSON.stringify(rows));
  check(
    "[10] B 좋아요는 like · source=cheer",
    bRows[0]?.reaction_type === "like" && bRows[0]?.source === "cheer",
    JSON.stringify(bRows),
  );
  check(
    "[11] 완료 시점에 크루가 아닌 C(차단)는 좋아요 없음",
    !rows.some((x) => x.user_id === c.id),
    JSON.stringify(rows),
  );
  check("[12] 세션 전체 반응 1개", rows.length === 1, JSON.stringify(rows));
  check("[13] 자동 좋아요는 A에게 반응 알림을 안 만든다", (await reactionNotifs(a, s1)) === 0);
  check("[14] 완료가 B 포인트를 바꾸지 않는다", (await balanceOf(b)) === walletB);

  // B가 보는 피드에서도 보인다 (RLS — 크루는 완료 세션 반응을 읽는다)
  const seen = await api(
    b.token,
    "GET",
    `/rest/v1/reactions?session_id=eq.${s1}&user_id=eq.${b.id}&select=reaction_type`,
  );
  check("[15] B가 자기 좋아요를 읽을 수 있다", (seen.json ?? []).length === 1, JSON.stringify(seen.json));

  // 한마디 응원은 그대로 cheers 행으로 남는다 (피드에서 댓글 줄로 선다)
  const said = await api(
    b.token,
    "GET",
    `/rest/v1/cheers?session_id=eq.${s1}&sender_id=eq.${b.id}&cheer_type=eq.custom&select=message`,
  );
  check(
    "[16] 한마디 응원이 메시지와 함께 남아 있다",
    (said.json ?? [])[0]?.message === "끝까지 화이팅",
    JSON.stringify(said.json),
  );

  // ── 2. 좋아요를 끄면 다시 안 생긴다 ──
  r = await api(
    b.token,
    "DELETE",
    `/rest/v1/reactions?session_id=eq.${s1}&user_id=eq.${b.id}&reaction_type=eq.like`,
  );
  check("[17] B가 좋아요를 끈다", r.status < 300, JSON.stringify(r.json));
  // 완료 세션을 다시 고쳐도(상태 그대로) 트리거가 돌지 않아야 한다
  await api(SERVICE_KEY, "PATCH", `/rest/v1/workout_sessions?id=eq.${s1}`, { status: "completed" }, "return=minimal");
  check("[18] 끈 좋아요는 되살아나지 않는다", (await reactionsOf(s1)).length === 0);

  // ── 3. 출처 위조 방지 — 앱이 source=cheer로 넣어도 manual이 되고 알림이 간다 ──
  const s2 = await activeSession(a);
  await finish(a, s2);
  r = await api(b.token, "POST", "/rest/v1/reactions", {
    session_id: s2,
    user_id: b.id,
    reaction_type: "like",
    source: "cheer",
  });
  check("[19] 직접 누른 좋아요 저장", r.status < 300, JSON.stringify(r.json));
  rows = await reactionsOf(s2);
  check("[20] 앱이 넣은 source=cheer는 manual로 바뀐다", rows[0]?.source === "manual", JSON.stringify(rows));
  check("[21] 직접 누른 좋아요는 알림이 간다", (await reactionNotifs(a, s2)) === 1);

  // ── 4. 응원 없는 운동은 아무것도 안 생긴다 ──
  const s3 = await activeSession(a);
  await finish(a, s3);
  check("[22] 응원 없는 완료 → 반응 0", (await reactionsOf(s3)).length === 0);

  // ── 5. 앱에서 변환 함수를 직접 부를 수 없다 ──
  r = await rpc(b.token, "convert_session_cheers_to_likes", { p_session_id: s3 });
  check("[23] 변환 함수는 앱에서 못 부른다", r.status >= 400, JSON.stringify(r.json));
} finally {
  // process.exit은 finally 밖에 둔다 — 안에 두면 예외가 exit 0으로 삼켜진다
  await guard.cleanup();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
