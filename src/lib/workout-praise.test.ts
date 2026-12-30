import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ results: {} as Record<string, unknown> }));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    from: (table: string) => {
      const chain: unknown = new Proxy({}, {
        get: (_, key) =>
          key === "then"
            ? (done: (v: unknown) => void) => Promise.resolve(db.results[table]).then(done)
            : () => chain,
      });
      return chain;
    },
  }),
}));
const profile = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/crew", () => ({ getMyProfile: profile.get }));
import { loadPraiseNote } from "./workout-praise";

const TODAY = "오늘 든 무게만 총 600kg이에요!";
const run = () =>
  loadPraiseNote({
    userId: "u", sessionId: "s", completedAtMs: Date.parse("2026-12-30T03:00:00Z"),
    exercises: [{ name: "스쿼트", exerciseType: "weight", measure: null, sets: [
      { weightKg: 60, reps: 10, distanceKm: 0, durationMin: 0, done: true },
      { weightKg: 200, reps: 10, distanceKm: 0, durationMin: 0, done: false },
    ] }] as never,
  });
const row = (tabata: number | null) => ({
  session_id: "p", exercise_name: "스쿼트", exercise_type: "weight", measure: null, sort_order: 0,
  workout_sessions: { completed_at: "2026-12-29T03:00:00Z", tabata_minutes: tabata, interval_start_index: 0 },
  workout_sets: [
    { weight_kg: "50.00", reps: 10, distance_meters: null, duration_seconds: null, is_completed: true },
    { weight_kg: "90.00", reps: 10, distance_meters: null, duration_seconds: null, is_completed: false },
  ],
});

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  profile.get.mockResolvedValue({ nickname: "형" });
  db.results = {
    workout_sessions: { data: [{ completed_at: "2026-12-29T03:00:00Z" }], error: null },
    workout_exercises: { data: [row(null)], error: null },
  };
});
afterEach(() => vi.useRealTimers());

it("완료한 세트끼리만 견준다", async () => {
  expect((await run()).praises.map((p) => p.fact)).toEqual(["스쿼트, 지난번보다 10kg 더 들었네요!"]);
});
it("인터벌 블록의 기록과는 견주지 않는다", async () => {
  db.results.workout_exercises = { data: [row(4)], error: null };
  expect((await run()).praises.map((p) => p.fact)).toEqual([TODAY]);
});
it("못 읽으면 던지지 않고 오늘 해낸 양만 말한다", async () => {
  db.results.workout_exercises = { data: null, error: new Error("x") };
  expect((await run()).praises.map((p) => p.fact)).toEqual([TODAY]);
});
it("이름을 못 읽어도 칭찬은 한다", async () => {
  profile.get.mockRejectedValue(new Error("x"));
  const note = await run();
  expect([note.nickname, note.praises.length]).toEqual([null, 1]);
});
it("1.5초를 넘기면 기다리지 않는다", async () => {
  vi.useFakeTimers();
  db.results.workout_sessions = new Promise(() => {});
  const result = run();
  await vi.advanceTimersByTimeAsync(1500);
  const note = await result;
  expect([note.nickname, note.praises.map((p) => p.fact)]).toEqual(["형", [TODAY]]);
});
