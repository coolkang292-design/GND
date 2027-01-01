// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AutoCloseBasis } from "@/lib/domain/auto-close";

const report = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auto-close", () => ({ reportWorkoutActivity: report }));
import { useAutoCloseReport } from "./use-auto-close-report";

const at = (anchorMs: number, over: Partial<AutoCloseBasis> = {}): AutoCloseBasis => ({
  kind: "strength", anchorMs, targetSeconds: null, ...over,
});
const mount = (sessionId: string | null, basis: AutoCloseBasis | null) =>
  renderHook((p: { sessionId: string | null; basis: AutoCloseBasis | null }) => useAutoCloseReport(p), {
    initialProps: { sessionId, basis },
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  report.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("마지막 동작을 서버에 알리기", () => {
  it("처음 것은 바로 보낸다", async () => {
    mount("s1", at(1));
    await wait(0);
    expect(report.mock.calls).toEqual([["s1", at(1)]]);
  });
  it("1분 안에 10번 눌러도 처음과 마지막, 두 번만 보낸다", async () => {
    const { rerender } = mount("s1", at(0));
    await wait(0);
    for (let i = 1; i <= 10; i += 1) {
      rerender({ sessionId: "s1", basis: at(i) });
      await wait(1_000);
    }
    await wait(120_000);
    expect(report.mock.calls.map((c) => c[1].anchorMs)).toEqual([0, 10]);
  });
  it("같은 값으로 다시 그려도 다시 보내지 않는다", async () => {
    const { rerender } = mount("s1", at(1));
    await wait(0);
    rerender({ sessionId: "s1", basis: at(1) });
    await wait(120_000);
    expect(report).toHaveBeenCalledTimes(1);
  });
  it("종류나 목표가 바뀌면 기다리지 않는다", async () => {
    const { rerender } = mount("s1", at(1));
    await wait(0);
    rerender({ sessionId: "s1", basis: at(2, { kind: "cardio", targetSeconds: 1800 }) });
    await wait(0);
    rerender({ sessionId: "s1", basis: at(2, { kind: "cardio", targetSeconds: 600 }) });
    await wait(0);
    expect(report).toHaveBeenCalledTimes(3);
  });
  it("화면을 떠날 때 밀린 것을 바로 보낸다", async () => {
    const { rerender } = mount("s1", at(1));
    await wait(0);
    rerender({ sessionId: "s1", basis: at(2) });
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(report.mock.calls.map((c) => c[1].anchorMs)).toEqual([1, 2]);
  });
  it("못 보내도 멈추지 않고, 다시 연결되면 최신 값만 한 번 보낸다", async () => {
    report.mockRejectedValue(new Error("offline"));
    const { rerender } = mount("s1", at(1));
    await wait(0);
    rerender({ sessionId: "s1", basis: at(2) });
    rerender({ sessionId: "s1", basis: at(3) });
    await wait(60_000);
    report.mockReset().mockResolvedValue(undefined);
    await act(async () => void window.dispatchEvent(new Event("online")));
    await wait(120_000);
    expect(report.mock.calls.map((c) => c[1].anchorMs)).toEqual([3]);
  });
  it("운동이 없으면 보내지 않는다", async () => {
    mount(null, at(1));
    mount("s1", null);
    await wait(120_000);
    expect(report).not.toHaveBeenCalled();
  });
});
