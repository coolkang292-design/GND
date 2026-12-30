import type { LocalExercise, LocalSet } from "@/lib/workout";
import { durationSecondsOf, formatDurationAmount } from "./set-timer";

export type ImportMergeResult = {
  exercises: LocalExercise[];
  added: LocalExercise[];
  skippedCount: number;
};

/** 지난 기록 조회 결과에서 완료 여부·순서 판정에 필요한 최소 형태 */
export type RecordedSetRow = {
  set_number: number;
  is_completed: boolean;
};

/**
 * 실제로 **완료 체크한 세트만** 세트 번호 순으로 (2026-08-01).
 *
 * 완료 세션이라도 체크하지 않은 세트가 남아 있다 — 계획만 하고 하지 않은 세트다.
 * 예전에는 이것까지 복사해서 '이전 기록 불러오기'가 기록이 아니라 계획을
 * 불러오는 것처럼 보였다.
 */
export function completedSetsInOrder<T extends RecordedSetRow>(
  rows: readonly T[],
): T[] {
  return rows
    .filter((row) => row.is_completed)
    .sort((a, b) => a.set_number - b.set_number);
}

/**
 * 완료 세트가 하나라도 있는 종목만. 완료 세트가 없는 종목은 그날 하지 않은
 * 운동이므로 목록에서 통째로 뺀다.
 */
export function withCompletedSetsOnly<T extends RecordedSetRow, E>(
  exercises: readonly { exercise: E; sets: readonly T[] }[],
): { exercise: E; sets: T[] }[] {
  return exercises
    .map((item) => ({
      exercise: item.exercise,
      sets: completedSetsInOrder(item.sets),
    }))
    .filter((item) => item.sets.length > 0);
}

export function replaceWithLastRecordedSets(
  exercise: LocalExercise,
  recordedSets: LocalSet[],
): LocalExercise {
  return {
    ...exercise,
    sets: recordedSets.map((set) => ({ ...set, done: false })),
  };
}

/**
 * 이전 기록으로 세트를 덮어써도 되는가 (2026-12-30).
 *
 * 운동 중에는 **끝낸 세트가 없는 종목만** 된다 — 끝낸 세트를 덮으면 오늘 한 기록이 사라진다.
 * 예전엔 운동 중이면 전부 막아서, 운동 중에 추가한 종목이 0kg으로 남았다.
 */
export function canLoadLastRecord(
  active: boolean,
  exercise: { sets: readonly { done: boolean }[] },
): boolean {
  return !active || !exercise.sets.some((set) => set.done);
}

export function applyLastRecordedSetsToExercises({
  active,
  exercises,
  targetKey,
  recordedSets,
}: {
  active: boolean;
  exercises: LocalExercise[];
  targetKey: string;
  recordedSets: LocalSet[];
}): { exercises: LocalExercise[]; loaded: LocalExercise | null } {
  const target = exercises.find((exercise) => exercise.key === targetKey);
  if (!target || !canLoadLastRecord(active, target)) {
    return { exercises, loaded: null };
  }

  const loaded = replaceWithLastRecordedSets(target, recordedSets);
  return {
    exercises: exercises.map((exercise) =>
      exercise.key === targetKey ? loaded : exercise,
    ),
    loaded,
  };
}

/**
 * 종목 이름 비교 규칙 — 지난 기록 불러오기와 계획 합치기가 **같은 규칙**을 쓴다.
 * 두 벌로 두면 한쪽만 고쳐졌을 때 "이미 있는 운동"의 기준이 갈린다.
 */
export function normalizedExerciseName(name: string): string {
  return name.trim().toLocaleLowerCase("ko-KR");
}

/** 기존 준비 목록을 유지하면서 이름이 겹치지 않는 지난 운동만 뒤에 붙인다. */
export function mergeImportedExercises(
  current: LocalExercise[],
  imported: LocalExercise[],
): ImportMergeResult {
  const knownNames = new Set(current.map((item) => normalizedExerciseName(item.name)));
  const added: LocalExercise[] = [];

  for (const item of imported) {
    const name = normalizedExerciseName(item.name);
    if (!name || knownNames.has(name)) continue;
    knownNames.add(name);
    added.push(item);
  }

  return {
    exercises: [...current, ...added],
    added,
    skippedCount: imported.length - added.length,
  };
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function lastSet(exercise: LocalExercise): LocalSet | undefined {
  return exercise.sets.at(-1);
}

/** 불러온 기록의 첫 번째 측정 가능한 종목으로 무리하지 않는 한 단계 제안을 만든다. */
export function buildEffortMessage(exercises: LocalExercise[]): string {
  for (const exercise of exercises) {
    const set = lastSet(exercise);
    if (!set) continue;

    if (exercise.exerciseType === "weight" && set.weightKg > 0 && set.reps > 0) {
      return `${exercise.name} 마지막 세트가 ${formatNumber(set.weightKg)}kg × ${set.reps}회였어요. 컨디션 괜찮으면 이번에는 1회만 더 들어봐요.`;
    }

    if (
      exercise.exerciseType === "bodyweight" &&
      exercise.measure === "reps" &&
      set.reps > 0
    ) {
      return `${exercise.name} 마지막 세트에서 ${set.reps}회 했어요. 컨디션 괜찮으면 오늘은 1회만 더 도전해봐요.`;
    }

    if (
      exercise.exerciseType === "bodyweight" &&
      exercise.measure === "time" &&
      durationSecondsOf(set) > 0
    ) {
      // 초로 말한다 (2026-08-28). `분`이던 시절엔 45초 버틴 사람에게
      // `0분 했어요`라고 했다.
      return `${exercise.name}를 지난번에는 ${formatDurationAmount(durationSecondsOf(set))} 버텼어요. 컨디션 괜찮으면 오늘은 5초만 더 버텨봐요.`;
    }

    if (exercise.exerciseType === "cardio" && set.distanceKm > 0) {
      return `${exercise.name}을 지난번에는 ${formatNumber(set.distanceKm)}km 했어요. 컨디션 괜찮으면 오늘은 0.1km만 더 가봐요.`;
    }

    if (exercise.exerciseType === "cardio" && durationSecondsOf(set) > 0) {
      return `${exercise.name}을 지난번에는 ${formatDurationAmount(durationSecondsOf(set))} 했어요. 컨디션 괜찮으면 오늘은 1분만 더 해봐요.`;
    }
  }

  return "지난번 루틴을 불러왔어요. 컨디션 괜찮으면 오늘은 마지막 세트에서 1회만 더 도전해봐요.";
}
