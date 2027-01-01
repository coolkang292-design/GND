import { isAutoClosed } from "@/lib/auto-close";
import type { WorkoutSession } from "@/lib/types";
import type { WorkoutDraft } from "@/lib/workout";
import { autoCloseBasis, autoClosedRecap, autoCloseTimes, type AutoCloseBasis } from "./auto-close";
import type { SavedSetTimer } from "./set-timer-restore";
import { isIntervalBlockIndex } from "./tabata";

/**
 * 앱을 다시 열었을 때 폰의 기록과 서버 상태를 맞추는 규칙 (설계 2027-01-02).
 *
 * ⚠️ **서버를 읽지 못했으면 이 함수를 부르지 마라.** 모르는 상태를 `null`로 넘기면
 *    `clear`가 되어 폰에만 있는 기록이 사라진다.
 */
export type RestoreAction = "resume" | "to-draft" | "clear" | "confirm" | "reopen";

export function restoreAction({ session, hasLocalRecord, basis, nowMs }: {
  session: WorkoutSession | null;
  hasLocalRecord: boolean;
  basis: AutoCloseBasis | null;
  nowMs: number;
}): RestoreAction {
  const expired = basis !== null && nowMs >= autoCloseTimes(basis).closeAtMs;
  if (session?.status === "draft") return "to-draft";
  if (session?.status === "active") return expired && hasLocalRecord ? "confirm" : "resume";
  if (!isAutoClosed(session) || !hasLocalRecord) return "clear";
  return expired ? "confirm" : "reopen";
}

/** 지금 운동이 언제 닫히는지의 기준. 화면과 복구가 같은 답을 내도록 여기서만 만든다 */
export function draftBasis({ draft, timer, lastRestEndsAtMs }: {
  draft: WorkoutDraft;
  timer: SavedSetTimer | null;
  lastRestEndsAtMs: number | null;
}): AutoCloseBasis | null {
  const { sessionId, startedAtMs, exercises } = draft;
  if (!sessionId || startedAtMs === null) return null;

  const inBlock = (index: number) =>
    isIntervalBlockIndex(draft.tabataMinutes, index, draft.intervalStartIndex);
  /** 켜 둔 채 다른 세트를 끝냈으면 그 시계는 버린 것이다 — 옛 시각으로 세면 운동 중에 닫힌다 */
  const movedOn = (sinceMs: number, mine: (index: number) => boolean) =>
    exercises.some(
      (ex, index) => !mine(index) && ex.sets.some((set) => set.done && (set.doneAtMs ?? 0) > sinceMs),
    );

  const timed = timer?.sessionId === sessionId ? exercises.find((ex) => ex.key === timer.exerciseKey) : undefined;
  const timedSet = timer && timed?.exerciseType === "cardio" ? timed.sets[timer.setIndex] : undefined;
  const runningCardio =
    timer && timedSet && !timedSet.done && !movedOn(timer.startedAtMs, () => false)
      ? { startedAtMs: timer.startedAtMs, targetSeconds: timer.targetSec }
      : null;

  const playedAtMs = draft.intervalStartedAtMs ?? null;
  return autoCloseBasis({
    exercises,
    startedAtMs,
    lastActivityMs: draft.lastActivityMs,
    lastRestEndsAtMs,
    runningCardio,
    interval:
      draft.tabataMinutes === null
        ? null
        : {
            pending: exercises.some((ex, index) => inBlock(index) && ex.sets.some((set) => !set.done)),
            startedAtMs: playedAtMs !== null && !movedOn(playedAtMs, inBlock) ? playedAtMs : null,
            minutes: draft.tabataMinutes,
          },
    extendedAtMs: draft.autoCloseExtendedAtMs ?? null,
  });
}

/**
 * 앱을 연 순간 이미 닫을 시각이 지난 운동의 표식. 아니면 `null`.
 * 다른 운동을 시작하거나 "아직 하는 중"이라고 답하면 값이 달라져 저절로 풀린다.
 */
export function overdueKey({ draft, timer, nowMs }: {
  draft: WorkoutDraft;
  timer: SavedSetTimer | null;
  nowMs: number;
}): string | null {
  const basis = draftBasis({ draft, timer, lastRestEndsAtMs: null });
  return basis && nowMs >= autoCloseTimes(basis).closeAtMs ? sameWorkoutKey(draft) : null;
}

export function sameWorkoutKey(draft: WorkoutDraft): string {
  return `${draft.sessionId}:${draft.autoCloseExtendedAtMs ?? ""}`;
}

/** 확인받을 것이 이 폰에 남아 있는가 */
export function hasLocalRecord(draft: WorkoutDraft): boolean {
  const recap = autoClosedRecap(draft);
  return recap.doneSetCount > 0 || recap.pendingCardio.length > 0 || recap.intervalMinutes !== null;
}
