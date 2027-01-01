import { describe, expect, it } from "vitest";

import type { WorkoutSession } from "@/lib/types";
import { emptyDraft, newSet, type LocalExercise, type WorkoutDraft } from "@/lib/workout";
import type { AutoCloseBasis } from "./auto-close";
import { draftBasis, hasLocalRecord, overdueKey, restoreAction } from "./auto-close-restore";

const T0 = Date.parse("2027-01-02T10:00:00Z");
const MIN = 60_000;
const strength: AutoCloseBasis = { kind: "strength", anchorMs: T0, targetSeconds: null };
const session = (over: Partial<WorkoutSession>) =>
  ({ id: "s", status: "active", started_at: new Date(T0).toISOString(), ...over }) as WorkoutSession;
const closed = session({ status: "cancelled", auto_closed_at: new Date(T0).toISOString() });
const act = (s: WorkoutSession | null, minutes: number, hasRecord = true) =>
  restoreAction({ session: s, hasLocalRecord: hasRecord, basis: strength, nowMs: T0 + minutes * MIN });

describe("다시 열었을 때 할 일", () => {
  it("진행 중이고 닫을 시각 전이면 이어 간다", () => expect(act(session({}), 59)).toBe("resume"));
  it("진행 중인데 닫을 시각이 지났으면 확인받는다 (옛 앱에서 시작해 신호가 없어도)", () =>
    expect(act(session({ auto_close_at: null }), 60)).toBe("confirm"));
  it("진행 중인데 한 것이 없으면 확인할 것도 없다", () =>
    expect(act(session({}), 90, false)).toBe("resume"));
  it("통신이 끊긴 사이 닫혔지만 계속 운동했으면 다시 연다", () => expect(act(closed, 30)).toBe("reopen"));
  it("닫혔고 닫을 시각도 지났으면 확인받는다", () => expect(act(closed, 60)).toBe("confirm"));
  it("닫혔는데 이 폰에 기록이 없으면 비운다", () => expect(act(closed, 30, false)).toBe("clear"));
  it("직접 취소·완료·확인 끝·없는 운동은 비운다", () => {
    const confirmed = { ...closed, auto_close_confirmed_at: new Date(T0).toISOString() };
    for (const s of [session({ status: "cancelled" }), session({ status: "completed" }), confirmed, null]) {
      expect(act(s, 0)).toBe("clear");
    }
  });
  it("시작 전 운동은 준비 상태로 되돌린다", () => expect(act(session({ status: "draft" }), 0)).toBe("to-draft"));
});

const ex = (key: string, exerciseType: "weight" | "cardio", doneAtMs?: number): LocalExercise => ({
  key, name: exerciseType === "cardio" ? "러닝" : "벤치프레스",
  bodyPart: exerciseType === "cardio" ? "유산소" : "가슴", exerciseType, measure: null, isCustom: false,
  sets: [{ ...newSet({ done: doneAtMs !== undefined }), key: `${key}-0`, doneAtMs }],
});
const draft = (exercises: LocalExercise[], over: Partial<WorkoutDraft> = {}): WorkoutDraft => ({
  ...emptyDraft(90), sessionId: "s", startedAtMs: T0, lastActivityMs: T0, exercises, ...over,
});
const timer = {
  sessionId: "s", exerciseKey: "run", setIndex: 0, startedAtMs: T0 + MIN,
  targetSec: 1800, pauseBaselineSeconds: 0, baseSeconds: 0,
};

describe("지금 운동의 기준", () => {
  it("시작하지 않았으면 없다", () =>
    expect(draftBasis({ draft: draft([], { startedAtMs: null }), timer: null, lastRestEndsAtMs: null })).toBeNull());
  it("유산소 시계가 돌면 그 시작과 목표다", () =>
    expect(draftBasis({ draft: draft([ex("run", "cardio")]), timer, lastRestEndsAtMs: null }))
      .toEqual({ kind: "cardio", anchorMs: T0 + MIN, targetSeconds: 1800 }));
  it("다른 운동의 시계는 보지 않는다", () =>
    expect(draftBasis({
      draft: draft([ex("run", "cardio")]), timer: { ...timer, sessionId: "old" }, lastRestEndsAtMs: null,
    })).toEqual({ kind: "cardio", anchorMs: T0, targetSeconds: null }));
  it("시계를 켜 둔 채 다른 세트를 끝냈으면 그 동작부터 센다", () => {
    const later = T0 + 80 * MIN;
    expect(draftBasis({
      draft: draft([ex("run", "cardio"), ex("bench", "weight", later)], { lastActivityMs: later }),
      timer, lastRestEndsAtMs: null,
    })).toEqual({ kind: "cardio", anchorMs: later, targetSeconds: null });
  });
  it("끝낸 유산소의 시계는 세지 않는다", () =>
    expect(draftBasis({ draft: draft([ex("run", "cardio", T0)]), timer, lastRestEndsAtMs: null })?.kind)
      .toBe("strength"));

  const block = ["a", "b", "c", "d"].map((key) => ex(key, "weight"));
  it("인터벌은 음원을 켠 시각과 코스 길이다 — 앞 종목을 건너뛰어도", () =>
    expect(draftBasis({
      draft: draft([ex("x", "weight"), ...block], {
        tabataMinutes: 8, intervalStartIndex: 1, intervalStartedAtMs: T0 + 2 * MIN,
      }),
      timer: null, lastRestEndsAtMs: null,
    })).toEqual({ kind: "interval", anchorMs: T0 + 2 * MIN, targetSeconds: 480 }));
  it("인터벌을 그만두고 다른 세트를 끝냈으면 그 동작부터 센다", () => {
    const later = T0 + 70 * MIN;
    expect(draftBasis({
      draft: draft([...block, ex("x", "weight", later)], {
        tabataMinutes: 8, intervalStartedAtMs: T0, lastActivityMs: later,
      }),
      timer: null, lastRestEndsAtMs: null,
    })?.anchorMs).toBe(later);
  });
});

describe("이 폰에 남은 기록", () => {
  it("끝낸 세트나 물어볼 유산소가 있어야 기록이다", () => {
    expect(hasLocalRecord(draft([ex("bench", "weight", T0)]))).toBe(true);
    expect(hasLocalRecord(draft([ex("run", "cardio")]))).toBe(true);
    expect(hasLocalRecord(draft([ex("bench", "weight")]))).toBe(false);
  });
});

describe("열었을 때 이미 닫을 시각이 지난 운동", () => {
  const key = (minutes: number, over: Partial<WorkoutDraft> = {}) =>
    overdueKey({ draft: draft([ex("run", "cardio")], over), timer: null, nowMs: T0 + minutes * MIN });
  it("지났으면 그 운동을 가리키고, 아니면 null", () => {
    expect(key(181)).not.toBeNull();
    expect(key(100)).toBeNull();
    expect(key(181, { sessionId: null })).toBeNull();
  });
  it("아직 하는 중이라고 답하면 더는 지난 운동이 아니다", () => {
    expect(key(181, { autoCloseExtendedAtMs: T0 + 180 * MIN })).toBeNull();
  });
});
