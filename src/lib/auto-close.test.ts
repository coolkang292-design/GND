import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutSession } from "@/lib/types";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ rpc }) }));
import { completeAutoClosedWorkout, isAutoClosed, reportWorkoutActivity } from "./auto-close";

beforeEach(() => void rpc.mockReset().mockResolvedValue({ data: { awarded: true }, error: null }));

describe("서버 함수에 보내는 값", () => {
  it("시각은 ISO, 목표는 정수 초", async () => {
    await reportWorkoutActivity("s1", { kind: "cardio", anchorMs: 0, targetSeconds: 1800.4 });
    expect(rpc).toHaveBeenCalledWith("report_workout_activity", {
      p_session_id: "s1", p_kind: "cardio", p_anchor: "1970-01-01T00:00:00.000Z", p_target_seconds: 1800,
    });
  });
  it("저장 결과를 돌려주고, 오류는 던진다", async () => {
    await expect(completeAutoClosedWorkout("s1", 60_000, 60)).resolves.toEqual({ awarded: true });
    rpc.mockResolvedValue({ data: null, error: new Error("not_auto_closed") });
    await expect(completeAutoClosedWorkout("s1", 60_000, 60)).rejects.toThrow("not_auto_closed");
  });
});

describe("isAutoClosed — 자동으로 닫혀 확인을 기다리는 운동", () => {
  const s = (over: Partial<WorkoutSession>) => over as WorkoutSession;
  it.each([
    ["자동으로 닫힘", s({ status: "cancelled", auto_closed_at: "x", auto_close_confirmed_at: null }), true],
    ["직접 취소", s({ status: "cancelled", auto_closed_at: null }), false],
    ["칸이 아직 없는 서버", s({ status: "cancelled" }), false],
    ["확인해 저장함", s({ status: "completed", auto_closed_at: "x", auto_close_confirmed_at: "y" }), false],
    ["없음", null, false],
  ])("%s", (_, session, expected) => expect(isAutoClosed(session)).toBe(expected));
});
