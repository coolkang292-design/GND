import { durationSecondsOf, formatDurationAmount } from "./set-timer";
import type { VolumeSummary } from "./volume";
import type { LogExercise, LogSet } from "./workout-log";

/**
 * 땀샷 화면의 "오늘 한 운동" 요약과 칭찬 (2026-12-30 사용자 지시).
 *
 * 완료한 세트만 센다 — 볼륨·운동 일지와 같은 원칙이다.
 */
export type WorkoutRecap = {
  /** `운동 3개` · `8세트` · `1,460kg` */
  totals: string[];
  rows: { name: string; detail: string }[];
  /** 자리가 모자라 줄인 운동 수 */
  more: number;
};

/** 폰 화면에서 사진과 셔터를 가리지 않는 줄 수 */
const MAX_ROWS = 4;

const kg = (value: number) =>
  `${value.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}kg`;
const sum = (sets: LogSet[], pick: (set: LogSet) => number) =>
  sets.reduce((total, set) => total + pick(set), 0);

function detailOf(exercise: LogExercise, done: LogSet[]): string {
  const sets = `${done.length}세트`;
  const reps = `총 ${sum(done, (set) => set.reps)}회`;
  const seconds = sum(done, durationSecondsOf);

  if (exercise.exerciseType === "cardio") {
    const km = Math.round(sum(done, (set) => set.distanceKm) * 100) / 100;
    const parts = [km > 0 && `${km}km`, seconds > 0 && formatDurationAmount(seconds)];
    return parts.filter(Boolean).join(" ") || sets;
  }
  if (exercise.exerciseType === "bodyweight") {
    return `${sets}, ${exercise.measure === "time" ? `총 ${formatDurationAmount(seconds)}` : reps}`;
  }
  const top = Math.max(...done.map((set) => set.weightKg));
  return `${sets}, ${top > 0 ? `최고 ${kg(top)}` : reps}`;
}

/**
 * `exercises`에는 인터벌 블록을 **빼고** 넣고, 했으면 `intervalMinutes`로 알린다.
 * 블록의 횟수는 라운드 수라 `총 8회`로 적으면 거짓말이 된다.
 */
export function workoutRecap(
  exercises: readonly LogExercise[],
  intervalMinutes: number | null = null,
): WorkoutRecap {
  const rows: WorkoutRecap["rows"] = [];
  let setCount = 0;
  let volume = 0;
  for (const exercise of exercises) {
    const done = exercise.sets.filter((set) => set.done);
    if (done.length === 0) continue;
    setCount += done.length;
    if (exercise.exerciseType === "weight") {
      volume += sum(done, (set) => set.weightKg * set.reps);
    }
    rows.push({ name: exercise.name, detail: detailOf(exercise, done) });
  }
  if (intervalMinutes !== null) rows.push({ name: "인터벌", detail: `${intervalMinutes}분` });

  const totals: string[] = [];
  if (rows.length > 1) totals.push(`운동 ${rows.length}개`);
  if (setCount > 1) totals.push(`${setCount}세트`);
  if (volume > 0) totals.push(`총 ${kg(volume)}`);

  // 한 개만 줄일 바에는 그 자리에 그 운동을 보여 준다
  const shown = rows.length > MAX_ROWS ? MAX_ROWS - 1 : rows.length;
  return { totals, rows: rows.slice(0, shown), more: rows.length - shown };
}

/** 기록 포스터에 놓을 오늘의 양 하나 — 무게, 없으면 거리, 없으면 세트 */
export function recordAmount(summary: VolumeSummary): { value: string; label: string } | null {
  if (summary.weightVolumeKg > 0) {
    return { value: `${Math.round(summary.weightVolumeKg).toLocaleString("ko-KR")}kg`, label: "든 무게" };
  }
  if (summary.cardioDistanceMeters > 0) {
    return { value: `${Math.round(summary.cardioDistanceMeters / 10) / 100}km`, label: "움직인 거리" };
  }
  return summary.completedSetCount > 0
    ? { value: `${summary.completedSetCount}세트`, label: "해낸 세트" }
    : null;
}

/**
 * 돌아가며 나오는 칭찬. 한 줄(폰 폭)에 들어가야 한다 — 20자 안팎.
 *
 * ⚠️ **세트를 남기고 끝낸 사람도 본다.** "다 끝냈다"처럼 틀릴 수 있는 말은 쓰지 않는다.
 */
export const PRAISES: readonly string[] = [
  "땀 식기 전, 지금이 제일 섹시해요",
  "핑계가 이길 뻔했는데, 당신이 이겼어요",
  "오늘의 나, 솔직히 좀 멋있었어요",
  "거울 보고 가세요. 볼 만합니다",
  "쉬고 싶은 마음까지 들어 올렸어요",
  "내일의 몸이 오늘을 고마워할 거예요",
  "나온 것도 대단한데, 해내기까지 했네요",
  "오늘 흘린 땀은 하나도 안 버려져요",
  "이 맛에 운동하죠. 오늘 제대로 했어요",
  "어제의 나보다 한 걸음 앞섰어요",
];

/** 첫 문구를 운동마다 다르게 — 같은 운동은 언제 열어도 같은 문구로 시작한다 */
export function praiseStart(sessionId: string): number {
  let hash = 0;
  for (const char of sessionId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % PRAISES.length;
}
