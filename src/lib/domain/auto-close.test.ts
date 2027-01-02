import { describe, expect, it } from "vitest";
import { emptyDraft, exercisesToRecord, newSet, type LocalExercise, type LocalSet, type WorkoutDraft } from "@/lib/workout";
import {
  autoCloseBasis,
  autoCloseTimes,
  autoClosedRecap,
  settleAutoClosed,
  type CardioAnswer,
} from "./auto-close";

const m = 60_000;
const T = Date.parse("2027-01-01T11:00:00Z");

const ex = (
  key: string,
  exerciseType: LocalExercise["exerciseType"],
  sets: Partial<LocalSet>[],
  name = key,
): LocalExercise => ({
  key,
  name,
  bodyPart: exerciseType === "cardio" ? "유산소" : "가슴",
  exerciseType,
  measure: null,
  isCustom: false,
  sets: sets.map((set, i) => ({ ...newSet(set), key: `${key}-${i}` })),
});

describe("autoCloseTimes — 묻는 시각과 닫는 시각", () => {
  it("근력은 묻지 않고 60분 뒤 닫는다", () =>
    expect(autoCloseTimes({ kind: "strength", anchorMs: T, targetSeconds: null })).toEqual({
      askAtMs: null,
      closeAtMs: T + 60 * m,
    }));
  it("목표 30분이면 60분에 묻고 90분에 닫는다", () =>
    expect(autoCloseTimes({ kind: "cardio", anchorMs: T, targetSeconds: 1800 })).toEqual({
      askAtMs: T + 60 * m,
      closeAtMs: T + 90 * m,
    }));
  it.each([null, 0])("목표가 %s이면 2시간·3시간", (targetSeconds) =>
    expect(autoCloseTimes({ kind: "cardio", anchorMs: T, targetSeconds })).toEqual({
      askAtMs: T + 120 * m,
      closeAtMs: T + 180 * m,
    }));
  it("인터벌 8분은 38분·68분", () =>
    expect(autoCloseTimes({ kind: "interval", anchorMs: T, targetSeconds: 480 })).toEqual({
      askAtMs: T + 38 * m,
      closeAtMs: T + 68 * m,
    }));
  it("아직 하는 중은 60분·90분", () =>
    expect(autoCloseTimes({ kind: "extended", anchorMs: T, targetSeconds: null })).toEqual({
      askAtMs: T + 60 * m,
      closeAtMs: T + 90 * m,
    }));
});

describe("autoCloseBasis — 지금 어떤 규칙인가", () => {
  const base = {
    exercises: [ex("벤치", "weight", [{ done: true }, {}])],
    startedAtMs: T,
    lastActivityMs: T + 10 * m,
    lastRestEndsAtMs: null,
    runningCardio: null,
    interval: null,
    extendedAtMs: null,
  };
  const withRun = [...base.exercises, ex("러닝", "cardio", [{}])];

  it("휴식이 마지막 동작보다 늦게 끝나면 휴식 끝부터", () =>
    expect(autoCloseBasis({ ...base, lastRestEndsAtMs: T + 12 * m })).toEqual({
      kind: "strength",
      anchorMs: T + 12 * m,
      targetSeconds: null,
    }));
  it("동작 기록이 없으면 시작 시각부터", () =>
    expect(autoCloseBasis({ ...base, lastActivityMs: null }).anchorMs).toBe(T));
  it("유산소 시계가 돌면 그 시작과 목표를 쓴다", () =>
    expect(
      autoCloseBasis({
        ...base,
        exercises: withRun,
        runningCardio: { startedAtMs: T + 5 * m, targetSeconds: 1800 },
      }),
    ).toEqual({ kind: "cardio", anchorMs: T + 5 * m, targetSeconds: 1800 }));
  it("안 끝낸 유산소를 아직 시작 안 했으면 마지막 동작부터, 목표 없음", () =>
    expect(autoCloseBasis({ ...base, exercises: withRun })).toEqual({
      kind: "cardio",
      anchorMs: T + 10 * m,
      targetSeconds: null,
    }));
  it("유산소를 끝냈으면 근력 규칙으로 돌아온다", () =>
    expect(
      autoCloseBasis({ ...base, exercises: [...base.exercises, ex("러닝", "cardio", [{ done: true }])] }).kind,
    ).toBe("strength"));
  it("인터벌 재생 중이면 코스 길이를 쓴다", () =>
    expect(
      autoCloseBasis({ ...base, interval: { pending: true, startedAtMs: T + 3 * m, minutes: 8 } }),
    ).toEqual({ kind: "interval", anchorMs: T + 3 * m, targetSeconds: 480 }));
  it("인터벌 시작 전이면 목표 없는 유산소처럼", () =>
    expect(
      autoCloseBasis({ ...base, interval: { pending: true, startedAtMs: null, minutes: 8 } }),
    ).toEqual({ kind: "cardio", anchorMs: T + 10 * m, targetSeconds: null }));
  it("인터벌이 끝났으면 시작 시각이 남아 있어도 근력 규칙", () =>
    expect(
      autoCloseBasis({ ...base, interval: { pending: false, startedAtMs: T, minutes: 8 } }).kind,
    ).toBe("strength"));

  it("'아직 하는 중'이 더 늦으면 그때부터", () =>
    expect(autoCloseBasis({ ...base, extendedAtMs: T + 70 * m })).toEqual({
      kind: "extended",
      anchorMs: T + 70 * m,
      targetSeconds: null,
    }));
  it("그 뒤 근력 동작이 있으면 원래 규칙", () =>
    expect(
      autoCloseBasis({ ...base, lastActivityMs: T + 80 * m, extendedAtMs: T + 70 * m }).kind,
    ).toBe("strength"));
  it("달리는 중 답하고 화면을 만져도 옛 시작 시각으로 돌아가지 않는다", () =>
    expect(
      autoCloseBasis({
        ...base,
        exercises: withRun,
        runningCardio: { startedAtMs: T, targetSeconds: 1800 },
        extendedAtMs: T + 70 * m,
        lastActivityMs: T + 75 * m,
      }),
    ).toEqual({ kind: "extended", anchorMs: T + 75 * m, targetSeconds: null }));
});

describe("저장할 기록 — 완료한 것과 직접 적은 것만", () => {
  const S = Date.parse("2026-12-28T03:13:00Z"); // 12:13 KST
  const last = S + 31 * m; // 12:44 KST
  const now = Date.parse("2026-12-28T08:34:00Z"); // 17:34 KST
  const draft = (over: Partial<WorkoutDraft> = {}): WorkoutDraft => ({
    ...emptyDraft(),
    sessionId: "s1",
    startedAtMs: S,
    lastActivityMs: last,
    exercises: [ex("벤치", "weight", [{ done: true, doneAtMs: S + 10 * m }, { done: true, doneAtMs: last }, {}])],
    ...over,
  });
  const settle = (
    d: WorkoutDraft,
    cardio: CardioAnswer[] = [],
    intervalDone: boolean | null = null,
    nowMs = now,
  ) => settleAutoClosed({ draft: d, recap: autoClosedRecap(d), cardio, intervalDone, nowMs });
  const run = ex("러닝", "cardio", [{ durationSec: 1800, durationMin: 30 }]);

  it("12:13 시작, 12:44 마지막 세트면 31분", () => {
    expect(autoClosedRecap(draft())).toMatchObject({
      doneSetCount: 2, strengthSeconds: 1860, lastDoneAtMs: last, pendingCardio: [], intervalMinutes: null,
    });
    expect(settle(draft())).toMatchObject({ ok: true, endedAtMs: last, durationSeconds: 1860 });
  });
  it("중간에 멈춘 시간은 뺀다", () =>
    expect(settle(draft({ pausedSeconds: 300 }))).toMatchObject({ durationSeconds: 1560 }));
  it("마지막 세트 뒤에 걸린 정지는 빼지 않는다", () =>
    expect(settle(draft({ pausedAtMs: last + 5 * m }))).toMatchObject({ durationSeconds: 1860 }));
  it("완료 시각이 없는 옛 세트는 마지막 동작 시각을 쓴다", () =>
    expect(settle(draft({ exercises: [ex("벤치", "weight", [{ done: true }])] }))).toMatchObject({
      endedAtMs: last, durationSeconds: 1860,
    }));
  it("안 끝낸 근력 세트는 끝까지 미완료", () => {
    const result = settle(draft());
    expect(result.ok && result.exercises[0].sets.map((s) => s.done)).toEqual([true, true, false]);
  });

  it("남은 유산소를 묻고, 거리는 거리 종목에만", () =>
    expect(
      autoClosedRecap(draft({ exercises: [run, ex("실내자전거", "cardio", [{}])] })).pendingCardio,
    ).toEqual([
      { exerciseKey: "러닝", setKey: "러닝-0", name: "러닝", needsDistance: true },
      { exerciseKey: "실내자전거", setKey: "실내자전거-0", name: "실내자전거", needsDistance: false },
    ]));
  it("근력 20분 + 유산소 30분 = 50분", () => {
    const d = draft({ exercises: [ex("벤치", "weight", [{ done: true, doneAtMs: S + 20 * m }]), run] });
    const result = settle(d, [{ setKey: "러닝-0", did: true, seconds: 1800, km: 5 }]);
    expect(result).toMatchObject({ ok: true, durationSeconds: 3000, endedAtMs: S + 50 * m });
    expect(result.ok && result.exercises[1].sets[0]).toMatchObject({
      done: true, durationSec: 1800, durationMin: 30, distanceKm: 5,
    });
  });
  it("유산소만 했으면 시작 + 적은 시간", () =>
    expect(
      settle(draft({ exercises: [run] }), [{ setKey: "러닝-0", did: true, seconds: 1800, km: 0 }]),
    ).toMatchObject({ durationSeconds: 1800, endedAtMs: S + 30 * m }));
  it("안 했다고 한 유산소는 미완료로 둔다", () => {
    const result = settle(draft({ exercises: [...draft().exercises, run] }), [{ setKey: "러닝-0", did: false }]);
    expect(result).toMatchObject({ ok: true, durationSeconds: 1860 });
    expect(result.ok && result.exercises[1].sets[0].done).toBe(false);
  });
  it("한 것이 없으면 저장하지 않는다", () =>
    expect(settle(draft({ exercises: [run] }), [{ setKey: "러닝-0", did: false }])).toEqual({
      ok: false, reason: "nothing_done",
    }));
  it("끝난 시각이 지금보다 늦거나 6시간 이상이면 막는다", () => {
    const d = draft({ exercises: [run] });
    const long = (seconds: number): CardioAnswer[] => [{ setKey: "러닝-0", did: true, seconds, km: 1 }];
    expect(settle(d, long(3600), null, S + 30 * m)).toEqual({ ok: false, reason: "too_long" });
    expect(settle(d, long(21_600), null, S + 24 * 60 * m)).toEqual({ ok: false, reason: "too_long" });
  });

  const block = ["a", "b", "c", "d"].map((k) => ex(k, "bodyweight", [{}]));
  it("인터벌을 끝까지 했다면 블록만 완료하고 코스 시간을 더한다", () => {
    const d = draft({
      tabataMinutes: 8,
      intervalStartIndex: 1,
      exercises: [ex("벤치", "weight", [{ done: true, doneAtMs: S + 20 * m }]), ...block, ex("스쿼트", "weight", [{}])],
    });
    expect(autoClosedRecap(d).intervalMinutes).toBe(8);
    const result = settle(d, [], true);
    expect(result).toMatchObject({ ok: true, durationSeconds: 1680, endedAtMs: S + 28 * m });
    expect(result.ok && result.exercises.map((e) => e.sets[0].done)).toEqual([true, true, true, true, true, false]);
  });
  it("저장할 때는 답한 인터벌이 남고, 안 한 종목과 안 했다고 답한 인터벌은 빠진다", () => {
    const d = draft({
      tabataMinutes: 8,
      intervalStartIndex: 1,
      exercises: [ex("벤치", "weight", [{ done: true, doneAtMs: S + 20 * m }]), ...block, ex("스쿼트", "weight", [{}])],
    });
    const recorded = (intervalDone: boolean) => {
      const result = settle(d, [], intervalDone);
      return result.ok && exercisesToRecord(result.exercises, { startIndex: 1 }).map((item) => item.exercise.name);
    };
    expect(recorded(true)).toEqual(["벤치", "a", "b", "c", "d"]);
    expect(recorded(false)).toEqual(["벤치"]);
  });
  it("인터벌만 하다 안 끝냈으면 저장할 것이 없다", () =>
    expect(settle(draft({ tabataMinutes: 8, exercises: block }), [], false)).toEqual({
      ok: false, reason: "nothing_done",
    }));
});
