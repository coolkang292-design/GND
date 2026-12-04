import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

export const backend = "http://127.0.0.1:4318";
export const sessionId = (index) => `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const user = { id: sessionId(1001), aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {} };
const mate = { id: sessionId(1002), nickname: "연습 크루", avatar_url: null, weekly_goal: 3 };
const profile = { ...mate, id: user.id, nickname: "연습 회원" };
const catalog = [
  { id: sessionId(2001), name: "벤치프레스", body_part: "가슴" },
  { id: sessionId(2002), name: "바벨 스쿼트", body_part: "하체" },
].map((exercise) => ({ ...exercise, exercise_type: "weight", measure: "reps", is_custom: false }));
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
const now = new Date().toISOString();
const originalPlan = {
  id: sessionId(3001), user_id: user.id, plan_date: day, source_session_id: null,
  exercises: [{
    name: catalog[0].name, bodyPart: catalog[0].body_part, exerciseType: "weight", measure: "reps", isCustom: false,
    sets: [{ weightKg: 30, reps: 10, distanceKm: 0, durationMin: 0 }],
  }],
  title: "연습 계획", created_at: now, updated_at: now,
};

function workoutRows(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: sessionId(index + 1),
    user_id: index % 2 === 0 ? mate.id : user.id,
    title: `연습 기록 ${index + 1}`,
    completed_at: new Date(Date.now() - (index + 1) * 86_400_000).toISOString(),
    duration_minutes: 30,
    workout_exercises: Array.from({ length: count > 20 ? 6 : 2 }, (_, exerciseIndex) => ({
      exercise_name: catalog[exerciseIndex % catalog.length].name,
      exercise_type: "weight",
      measure: "reps",
      sort_order: exerciseIndex,
      workout_sets: Array.from({ length: count > 20 ? 5 : 3 }, (_, setIndex) => ({
        set_number: setIndex + 1, weight_kg: 30, reps: 10, is_completed: true,
      })),
    })),
    workout_images: Array.from({ length: index % 3 === 0 ? 2 : 0 }, (_, photoIndex) => ({
      id: sessionId(5000 + index * 2 + photoIndex),
      image_path: `example/${index}-${photoIndex}.png`,
      source: "camera", sort_order: photoIndex, client_captured_at: null,
    })),
  }));
}

export async function startFixture() {
  const photo = await readFile(new URL("../../public/gnd/brand/logo.png", import.meta.url));
  let workouts = workoutRows(8);
  let plan = structuredClone(originalPlan);
  const expires_at = Math.floor(Date.now() / 1000) + 86_400;
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");

  const server = createServer(async (request, response) => {
    const actor = request.headers["x-gnd-fixture-viewer"] === "mate" ? { ...user, id: mate.id } : user;
    const url = new URL(request.url, backend);
    const path = url.pathname;
    const method = request.method;
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST, PATCH");
    response.setHeader("Access-Control-Allow-Headers", request.headers["access-control-request-headers"] ?? "*");
    response.setHeader("Access-Control-Expose-Headers", "Content-Range");
    response.setHeader("Access-Control-Max-Age", "600");
    response.setHeader("Timing-Allow-Origin", "*");
    if (method === "OPTIONS") return response.writeHead(204).end();

    function json(value, status = 200) {
      response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(value));
    }

    try {
      // Fixed delay for comparison runs. Every response is generated in this process.
      await new Promise((resolve) => setTimeout(resolve, 35));
      if (path === "/auth/v1/signup" && method === "POST") {
        const access_token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: actor.id, exp: expires_at })}.synthetic`;
        return json({ user: actor, access_token, expires_at, expires_in: 86_400, refresh_token: "fixture", token_type: "bearer" });
      }
      if (path === "/auth/v1/user" && method === "GET") return json(actor);
      if (path.startsWith("/storage/v1/object/sign/") && method === "GET") {
        return response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" }).end(photo);
      }
      if (path === "/storage/v1/object/sign/workout-images" && method === "POST") {
        const body = await readJson(request);
        return json(body.paths.map((entry) => ({ path: entry, signedURL: `/object/sign/workout-images/${entry}` })));
      }
      if (path.startsWith("/rest/v1/rpc/") && method === "POST") return json([]);
      if (path === "/rest/v1/analytics_events" && method === "POST") {
        request.resume();
        return response.writeHead(201).end();
      }
      if (path === "/rest/v1/workout_plans" && (method === "POST" || method === "PATCH")) {
        plan = { ...plan, ...await readJson(request) };
        return json(plan);
      }
      if (!path.startsWith("/rest/v1/") || !["GET", "HEAD"].includes(method)) {
        return json({ message: "Fixture route not implemented" }, 404);
      }
      const table = path.split("/").at(-1);
      const select = url.searchParams.get("select") ?? "";
      const completed = url.searchParams.getAll("completed_at").find((value) => value.startsWith("lt."));
      const idFilter = url.searchParams.get("id") ?? "";
      const id = idFilter.startsWith("eq.") ? idFilter.slice(3) : null;
      const selectedSessions = url.searchParams.get("session_id") ?? "";
      let rows = [];
      switch (table) {
        case "profiles":
          rows = [profile, mate].filter((row) =>
            id ? row.id === id : !idFilter || idFilter.includes(row.id),
          );
          break;
        case "crew_links":
          rows = [{ user_a: user.id, user_b: mate.id }];
          break;
        case "exercise_catalog":
          rows = catalog;
          break;
        case "workout_plans":
          rows = [plan];
          break;
        case "workout_sessions":
          if (select.includes("progress_event")) {
            rows = workouts.filter((row) => (!id || row.id === id) && (!completed || row.completed_at < completed.slice(3)));
            if (!select.includes("workout_sets")) {
              rows = rows.map((row) => Object.fromEntries(
                Object.entries(row).filter(([key]) => key !== "workout_exercises" && key !== "workout_images"),
              ));
            }
          } else if (select === "user_id,completed_at") {
            rows = workouts.map(({ user_id, completed_at }) => ({ user_id, completed_at }));
          }
          break;
        case "workout_exercises":
          rows = workouts
            .filter((row) => selectedSessions.includes(row.id))
            .flatMap((row) => row.workout_exercises.map((exercise) => ({ session_id: row.id, ...exercise })));
          break;
        case "workout_images":
          rows = workouts
            .filter((row) => selectedSessions.includes(row.id))
            .flatMap((row) => row.workout_images.map((photo) => ({ session_id: row.id, ...photo })));
          break;
        case "cheers": {
          rows = workouts.filter((row) => selectedSessions.includes(row.id)).map((row) => ({
            id: `comment-${row.id}`, session_id: row.id, sender_id: mate.id,
            cheer_type: "comment", message: "연습용 댓글", created_at: row.completed_at, parent_id: null,
          }));
          break;
        }
      }
      const offset = Number(url.searchParams.get("offset") ?? 0);
      rows = rows.slice(offset, offset + Number(url.searchParams.get("limit") ?? rows.length));
      response.setHeader("Content-Range", `0-${Math.max(0, rows.length - 1)}/${rows.length}`);
      const single = request.headers.accept?.includes("application/vnd.pgrst.object");
      json(single ? rows[0] ?? null : rows);
    } catch {
      json({ message: "Invalid fixture request" }, 400);
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(Number(new URL(backend).port), "127.0.0.1", resolve);
  });
  return {
    reset(count) {
      workouts = workoutRows(count);
      plan = structuredClone(originalPlan);
    },
    renameLatest(title) {
      workouts[0].title = title;
    },
    lastPlan: () => plan,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
