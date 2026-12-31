import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { loadLastWorkout } from "./praise-history";

const set = (weight: number, done = true) => ({ weight_kg: weight, reps: 10, distance_meters: null, duration_seconds: null, is_completed: done });
const row = (name: string, order: number, sets: unknown[] | null) => ({ exercise_name: name, exercise_type: "weight", measure: null, sort_order: order, workout_sets: sets });
const older = (id: string, day: string, weight: number) => ({
  ...row("스쿼트", 0, [set(weight)]), session_id: id,
  workout_sessions: { completed_at: `2026-12-${day}T10:00:00Z`, tabata_minutes: null, interval_start_index: null },
});

/** 마지막 운동 읽기(session_id로 찾음)와 지난 기록 읽기를 구분해 돌려준다 */
function fake(last: unknown[], history: unknown[]) {
  const calls: [string, string, unknown][] = [];
  const from = (table: string) => {
    let isLast = false;
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_, key: string) =>
        key === "then"
          ? (done: (v: unknown) => void) =>
              Promise.resolve({ data: table === "workout_sessions" ? [] : isLast ? last : history, error: null }).then(done)
          : (...args: unknown[]) => {
              calls.push([table, `${key}:${String(args[0])}`, args[1]]);
              if (key === "eq" && args[0] === "session_id") isLast = true;
              return chain;
            },
    });
    return chain;
  };
  return { client: { from } as unknown as SupabaseClient, calls };
}
const session = { userId: "me", sessionId: "s", tabataMinutes: null, intervalStartIndex: null };

it("완료한 세트만으로 무엇을 했는지 말하고, 어제 것이면 성과까지 읽는다", async () => {
  const { client, calls } = fake([row("스쿼트", 0, [set(80), set(200, false)]), row("벤치", 1, null)], [older("a", "10", 75)]);
  const last = await loadLastWorkout(client, session, true);
  expect(last.what).toBe("스쿼트 80kg");
  expect(last.gain).toMatch(/^스쿼트, 지난번보다 5kg 더 들었네요! /);
  // 관리자 권한으로 읽으므로 본인 조건이 빠지면 남의 기록으로 칭찬한다
  expect(calls).toContainEqual(["workout_exercises", "eq:workout_sessions.user_id", "me"]);
  expect(calls).toContainEqual(["workout_sessions", "eq:user_id", "me"]);
});

it("어제가 아니면 지난 기록을 읽지 않는다. 인터벌만 했으면 인터벌로 말한다", async () => {
  const { client, calls } = fake([0, 1, 2, 3].map((i) => row(`동작${i}`, i, [set(0)])), []);
  expect(await loadLastWorkout(client, { ...session, tabataMinutes: 4 }, false)).toEqual({ what: "전신 인터벌 4분", gain: null });
  expect(calls.some(([table]) => table === "workout_sessions")).toBe(false);
});
