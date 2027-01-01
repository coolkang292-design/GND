import type { LocalExercise, WorkoutDraft } from "@/lib/workout";
import { cardioKindOf } from "./cardio-kind";
import { hasPendingCardio, idleClockStartMs } from "./idle-guard";
import { completeIntervalBlock, isIntervalBlockIndex, withoutIntervalBlock } from "./tabata";

/**
 * 종료를 안 누른 운동을 닫는 규칙 (설계 2027-01-02).
 *
 * 폰은 `AutoCloseBasis`를 서버에 알리고, 서버(`report_workout_activity`, 0185)가 같은 숫자로
 * 묻는/닫는 시각을 정한다. ⚠️ **숫자를 바꾸면 0185 뒤의 새 마이그레이션도 같이 바꿔라.**
 */
export type AutoCloseKind = "strength" | "cardio" | "interval" | "extended";
export type AutoCloseBasis = {
  kind: AutoCloseKind;
  anchorMs: number;
  targetSeconds: number | null;
};

const MINUTE = 60_000;
/** 이보다 긴 운동은 저장하지 않는다 — 서버(0185)·`runFormError`와 같다 */
const MAX_SECONDS = 6 * 60 * 60;

export function autoCloseTimes({ kind, anchorMs, targetSeconds }: AutoCloseBasis): {
  askAtMs: number | null;
  closeAtMs: number;
} {
  const after = (ask: number, close: number) => ({
    askAtMs: anchorMs + ask * MINUTE,
    closeAtMs: anchorMs + close * MINUTE,
  });
  // 근력은 세트마다 폰을 누르므로 한 시간 조용하면 끝난 것이다 — 묻지 않는다
  if (kind === "strength") return { askAtMs: null, closeAtMs: anchorMs + 60 * MINUTE };
  if (kind === "extended") return after(60, 90);
  if (targetSeconds === null || targetSeconds <= 0) return after(120, 180);
  return after(targetSeconds / 60 + 30, targetSeconds / 60 + 60);
}

export function autoCloseBasis(input: {
  exercises: readonly LocalExercise[];
  startedAtMs: number;
  lastActivityMs: number | null;
  lastRestEndsAtMs: number | null;
  /** 아직 안 끝낸 유산소 세트에서 도는 시계 */
  runningCardio: { startedAtMs: number; targetSeconds: number } | null;
  interval: { pending: boolean; startedAtMs: number | null; minutes: number } | null;
  /** "아직 하는 중"이라고 답한 시각 */
  extendedAtMs: number | null;
}): AutoCloseBasis {
  const lastActionMs = idleClockStartMs(
    input.lastActivityMs ?? input.startedAtMs,
    input.lastRestEndsAtMs,
  );
  const basis = ((): AutoCloseBasis => {
    const { interval, runningCardio } = input;
    if (interval?.pending && interval.startedAtMs !== null) {
      return { kind: "interval", anchorMs: interval.startedAtMs, targetSeconds: interval.minutes * 60 };
    }
    if (runningCardio) {
      return {
        kind: "cardio",
        anchorMs: runningCardio.startedAtMs,
        targetSeconds: runningCardio.targetSeconds || null,
      };
    }
    const waiting = interval?.pending || hasPendingCardio(input.exercises);
    return { kind: waiting ? "cardio" : "strength", anchorMs: lastActionMs, targetSeconds: null };
  })();

  if (input.extendedAtMs === null || basis.anchorMs > input.extendedAtMs) return basis;
  // 달리는 중에 답했다 — 그 뒤 화면을 만져도 옛 시작 시각으로 돌아가면 곧바로 닫힌다
  return {
    kind: "extended",
    anchorMs: Math.max(input.extendedAtMs, lastActionMs),
    targetSeconds: null,
  };
}

export type PendingCardio = {
  exerciseKey: string;
  setKey: string;
  name: string;
  needsDistance: boolean;
};

export type AutoClosedRecap = {
  doneSetCount: number;
  strengthSeconds: number;
  lastDoneAtMs: number | null;
  pendingCardio: PendingCardio[];
  /** 안 끝낸 인터벌이 있으면 그 코스 길이(분) */
  intervalMinutes: number | null;
};

/** 확인 화면에 보여 줄 것 — 완료한 세트까지의 시간과, 사용자에게 물을 것 */
export function autoClosedRecap(draft: WorkoutDraft): AutoClosedRecap {
  const startedAtMs = draft.startedAtMs ?? 0;
  const done = draft.exercises.flatMap((ex) => ex.sets).filter((set) => set.done);
  const times = done.flatMap((set) => (typeof set.doneAtMs === "number" ? [set.doneAtMs] : []));
  const lastDoneAtMs =
    done.length === 0
      ? null
      : times.length > 0
        ? Math.max(startedAtMs, ...times)
        : (draft.lastActivityMs ?? startedAtMs);
  const intervalPending = draft.exercises.some(
    (ex, index) =>
      isIntervalBlockIndex(draft.tabataMinutes, index, draft.intervalStartIndex) &&
      ex.sets.some((set) => !set.done),
  );
  return {
    doneSetCount: done.length,
    lastDoneAtMs,
    // `pausedAtMs`(지금 열려 있는 정지)는 마지막 세트 뒤라 빼지 않는다
    strengthSeconds:
      lastDoneAtMs === null
        ? 0
        : Math.max(0, Math.floor((lastDoneAtMs - startedAtMs) / 1_000) - draft.pausedSeconds),
    pendingCardio: withoutIntervalBlock(draft.tabataMinutes, draft.exercises, draft.intervalStartIndex)
      .filter((ex) => ex.exerciseType === "cardio")
      .flatMap((ex) =>
        ex.sets
          .filter((set) => !set.done)
          .map((set) => ({
            exerciseKey: ex.key,
            setKey: set.key,
            name: ex.name,
            needsDistance: cardioKindOf(ex.name) === "distance",
          })),
      ),
    intervalMinutes: intervalPending ? draft.tabataMinutes : null,
  };
}

export type CardioAnswer =
  | { setKey: string; did: false }
  | { setKey: string; did: true; seconds: number; km: number };

/** 사용자의 답을 더해 저장할 모양으로 — 시계 값과 목표는 쓰지 않는다 */
export function settleAutoClosed(input: {
  draft: WorkoutDraft;
  recap: AutoClosedRecap;
  cardio: CardioAnswer[];
  intervalDone: boolean | null;
  nowMs: number;
}):
  | { ok: true; exercises: LocalExercise[]; endedAtMs: number; durationSeconds: number }
  | { ok: false; reason: "nothing_done" | "too_long" } {
  const { draft, recap } = input;
  const typed = new Map(
    input.cardio.flatMap((answer) => (answer.did ? [[answer.setKey, answer] as const] : [])),
  );
  const withCardio = draft.exercises.map((ex) => ({
    ...ex,
    sets: ex.sets.map((set) => {
      const answer = typed.get(set.key);
      if (!answer) return set;
      return {
        ...set,
        done: true,
        durationSec: answer.seconds,
        durationMin: Math.floor(answer.seconds / 60),
        distanceKm: answer.km,
      };
    }),
  }));
  const intervalDone = input.intervalDone === true && recap.intervalMinutes !== null;
  const exercises = intervalDone
    ? completeIntervalBlock(withCardio, draft.intervalStartIndex)
    : withCardio;
  if (!exercises.some((ex) => ex.sets.some((set) => set.done))) {
    return { ok: false, reason: "nothing_done" };
  }

  const addedSeconds =
    [...typed.values()].reduce((sum, answer) => sum + answer.seconds, 0) +
    (intervalDone ? (recap.intervalMinutes ?? 0) * 60 : 0);
  const endedAtMs = (recap.lastDoneAtMs ?? draft.startedAtMs ?? 0) + addedSeconds * 1_000;
  const durationSeconds = recap.strengthSeconds + addedSeconds;
  if (endedAtMs > input.nowMs || durationSeconds >= MAX_SECONDS) {
    return { ok: false, reason: "too_long" };
  }
  return { ok: true, exercises, endedAtMs, durationSeconds };
}
