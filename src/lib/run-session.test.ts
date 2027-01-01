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

const closing = vi.hoisted(() => ({ report: vi.fn(), complete: vi.fn() }));
vi.mock("@/lib/auto-close", async (original) => ({
  ...(await original<object>()),
  reportWorkoutActivity: closing.report,
  completeAutoClosedWorkout: closing.complete,
}));

import { beginRun, cancelRun, completeRun, isRunSession, loadRun, runStatus, saveRun } from "./run-session";

const photo = { file: new File(["x"], "a.jpg"), source: "album" as const };

beforeEach(() => {
  calls.length = 0;
  closing.report.mockReset().mockResolvedValue(undefined);
  closing.complete.mockReset().mockResolvedValue({ xpAwarded: 110 });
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

describe("종료를 안 누른 달리기", () => {
  const HOUR = 3_600_000;
  const run = (over = {}) => ({
    sessionId: "s1", kind: "run" as const, startedAtMs: Date.now() - HOUR, pausedSeconds: 0,
    pausedAtMs: null, phase: "running" as const, logged: false, ...over,
  });
  const server = (session: unknown) => { w.getSessionById = vi.fn(async () => session); };

  it("자동으로 닫혔으면 알려 주고, 저장해 둔 달리기는 지우지 않는다", async () => {
    saveRun("me", run());
    server({ status: "cancelled", auto_closed_at: "2027-01-02T00:00:00Z" });
    expect(await runStatus(run())).toBe("auto-closed");
    expect(loadRun("me")?.sessionId).toBe("s1");
  });
  it("아직 안 닫혔어도 닫을 시각(3시간)이 지났으면 같은 일이다", async () => {
    server({ status: "active" });
    expect(await runStatus(run({ startedAtMs: Date.now() - 3 * HOUR }))).toBe("auto-closed");
    expect(await runStatus(run({ startedAtMs: Date.now() - 3 * HOUR + 60_000 }))).toBe("active");
  });
  it("아직 하는 중이라고 답했으면 그때부터 90분이다", async () => {
    server({ status: "active" });
    const old = { startedAtMs: Date.now() - 5 * HOUR };
    expect(await runStatus(run({ ...old, autoCloseExtendedAtMs: Date.now() - HOUR }))).toBe("active");
    expect(await runStatus(run({ ...old, autoCloseExtendedAtMs: Date.now() - 1.5 * HOUR }))).toBe("auto-closed");
  });
  it("직접 취소했거나 없으면 사라진 것이고, 못 읽으면 그대로 둔다", async () => {
    server({ status: "cancelled" });
    expect(await runStatus(run())).toBe("gone");
    server(null);
    expect(await runStatus(run())).toBe("gone");
    w.getSessionById = vi.fn(async () => { throw new Error("network"); });
    expect(await runStatus(run())).toBe("active");
  });
  it("답한 시각은 다시 열어도 남는다", () => {
    saveRun("me", run({ autoCloseExtendedAtMs: 123 }));
    expect(loadRun("me")?.autoCloseExtendedAtMs).toBe(123);
  });

  const save = (over = {}) =>
    completeRun({ userId: "me", run: run(), kind: "run", km: 5, seconds: 1800, photo: null, closed: true, ...over });
  it("적은 시간만큼 운동한 것으로, 운동한 때에 저장한다", async () => {
    const r = run();
    const done = await save({ run: r });
    expect(closing.complete).toHaveBeenCalledWith("s1", r.startedAtMs + 1_800_000, 1800);
    expect(calls).not.toContain("finish");
    expect(done.completedAtMs).toBe(r.startedAtMs + 1_800_000);
    expect(loadRun("me")).toBeNull();
  });
  it("알리기가 거절돼도(이미 닫힘) 저장은 된다", async () => {
    closing.report.mockRejectedValue(new Error("not_active"));
    await expect(save()).resolves.toMatchObject({ km: 5 });
  });
  it("적는 사이 서버가 먼저 닫았으면 오류 대신 그대로 저장한다", async () => {
    w.finishWorkout = vi.fn(async () => { throw { message: "invalid_status:cancelled" }; });
    server({ status: "cancelled", auto_closed_at: "2027-01-02T00:00:00Z" });
    await save({ closed: false });
    expect(closing.complete).toHaveBeenCalledTimes(1);
    server({ status: "cancelled" });
    await expect(save({ closed: false })).rejects.toMatchObject({ message: "invalid_status:cancelled" });
  });
  it("지난 시간보다 길게 적으면 저장하지 않는다", async () => {
    await expect(save({ seconds: 7200 })).rejects.toThrow("longer_than_elapsed");
    expect(calls).toEqual([]);
  });
  it("이미 닫힌 달리기를 버리면 폰에서만 치운다", async () => {
    saveRun("me", run());
    w.cancelWorkout = vi.fn(async () => { throw new Error("invalid_status:cancelled"); });
    await cancelRun("me", run());
    expect(loadRun("me")).toBeNull();
  });
});
