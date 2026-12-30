// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const step = <T,>(name: string, value: T) =>
  vi.fn(async () => {
    calls.push(name);
    return value;
  });
const w = vi.hoisted(() => ({}) as Record<string, ReturnType<typeof vi.fn>>);
vi.mock("@/lib/workout", () => new Proxy({ localId: () => "k" } as Record<string, unknown>, {
  has: () => true,
  get: (t, k: string) => (k === "then" ? undefined : (t[k] ?? ((...a: unknown[]) => (w[k] as (...x: unknown[]) => unknown)(...a)))),
}));
vi.mock("@/lib/crew", () => ({ getMyGroups: async () => [{ id: "g" }] }));
vi.mock("@/lib/day-plan-store", () => ({ settleOtherDayPlans: async () => undefined }));
vi.mock("@/lib/image", () => ({ compressImage: async (f: File) => f }));
vi.mock("@/lib/record-beaten", () => ({ noteRecordBeaten: async () => undefined }));
vi.mock("@/lib/workout-praise", () => ({ loadPraiseNote: async () => ({ nickname: "형", praises: [] }) }));
vi.mock("@/lib/stamps", () => ({ claimWorkoutStamp: async () => null }));

import { beginRun, completeRun, isRunSession, loadRun } from "./run-session";

const photo = { file: new File(["x"], "a.jpg"), source: "album" as const };

beforeEach(() => {
  calls.length = 0;
  localStorage.clear();
  localStorage.setItem("gnd-workout-draft", "담아 둔 계획");
  Object.assign(w, {
    getMyActiveSession: step("active", null),
    createDraftSession: step("create", { id: "s1" }),
    startWorkout: step("start", { started_at: new Date().toISOString() }),
    saveSessionExercises: step("exercises", undefined),
    uploadWorkoutImage: step("photo", undefined),
    finishWorkout: step("finish", { xpAwarded: 110 }),
    finalizeWorkoutVerification: step("verify", { ok: true }),
    awardWorkoutPhotoXp: step("photoXp", { awarded: true, xpAwarded: 10 }),
  });
});

describe("챌린지에서 바로 달리기", () => {
  it("운동 → 사진 → 완료 → 인증 순서로 저장하고, 끝나면 남은 달리기를 지운다", async () => {
    const run = await beginRun("me", "run", false);
    expect(isRunSession("me", "s1")).toBe(true);
    const r = await completeRun({ userId: "me", run, kind: "run", km: 5.2, seconds: 1800, photo });
    expect(calls).toEqual(["active", "create", "start", "exercises", "photo", "finish", "verify", "photoXp"]);
    expect(r).toMatchObject({ km: 5.2, photoDone: true, photoFailed: false, xp: 120 });
    expect(loadRun("me")).toBeNull();
    // 기록 탭에 담아 둔 계획은 건드리지 않는다
    expect(localStorage.getItem("gnd-workout-draft")).toBe("담아 둔 계획");
  });

  it("이미 하던 운동이 있으면 새 운동을 만들지 않는다", async () => {
    w.getMyActiveSession = step("active", { id: "old" });
    await expect(beginRun("me", "run", true)).rejects.toThrow("active_session_exists");
    expect(calls).toEqual(["active"]);
    expect(loadRun("me")).toBeNull();
  });

  it("사진이 안 올라가도 기록은 저장되고, 실패했다고 알려 준다", async () => {
    w.uploadWorkoutImage = vi.fn(async () => { throw new Error("network"); });
    const run = await beginRun("me", "walk", true);
    const r = await completeRun({ userId: "me", run, kind: "walk", km: 3, seconds: 1800, photo });
    expect(calls).toContain("finish");
    expect(calls).not.toContain("photoXp");
    expect(r).toMatchObject({ photoDone: false, photoFailed: true });
  });

  it("사진 XP를 못 받아도 기록과 인증은 성공이다", async () => {
    w.awardWorkoutPhotoXp = vi.fn(async () => { throw new Error("network"); });
    const run = await beginRun("me", "run", false);
    const r = await completeRun({ userId: "me", run, kind: "run", km: 3, seconds: 1800, photo });
    expect(r).toMatchObject({ photoDone: true, xp: 110 });
  });

  it("완료가 실패하면 달리기를 남겨 두어 같은 기록으로 다시 누를 수 있다", async () => {
    w.finishWorkout = vi.fn(async () => { throw new Error("network"); });
    const run = await beginRun("me", "run", false);
    await expect(
      completeRun({ userId: "me", run, kind: "run", km: 3, seconds: 1800, photo: null }),
    ).rejects.toThrow("network");
    expect(loadRun("me")?.sessionId).toBe("s1");
  });
});
