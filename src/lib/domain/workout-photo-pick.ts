import type { LogExercise } from "./workout-log";

/** 오늘 한 운동의 갈래 — 땀샷 화면의 사진을 여기에 맞춘다 (2026-12-30 사용자 지시) */
export type WorkoutKind = "weight" | "cardio" | "mixed";

/**
 * 끝낸 세트만 본다. 맨몸 운동은 근력이라 `weight`, 인터벌은 숨찬 운동이라 `cardio`다.
 * `exercises`에는 인터벌 블록을 **빼고** 넣는다 — 블록 속 종목은 맨몸으로 적혀 있어
 * 그대로 두면 인터벌만 한 날이 근력으로 보인다.
 */
export function workoutKind(
  exercises: readonly LogExercise[],
  didInterval: boolean,
): WorkoutKind {
  const done = exercises.filter((exercise) => exercise.sets.some((set) => set.done));
  const cardio = didInterval || done.some((exercise) => exercise.exerciseType === "cardio");
  const strength = done.some((exercise) => exercise.exerciseType !== "cardio");
  if (cardio) return strength ? "mixed" : "cardio";
  return "weight";
}

const src = (name: string) => `/record-assets/workout-backdrop-${name}.webp`;

/**
 * 갈래마다 돌아가며 나오는 사진. 숫자 이름은 사용자가 만든 완료 사진에서 **박혀 있던 문구를 뺀**
 * 부분이고, `cardio-`·`mixed-`는 GPT로 만든 사진이다. 화면이 요약·칭찬을 직접 쓰므로
 * 글자가 든 사진을 넣지 마라.
 */
export const WORKOUT_PHOTOS: Record<WorkoutKind, readonly string[]> = {
  weight: ["hero", "01", "02", "04", "05", "06", "07", "08"].map(src),
  cardio: ["03", "cardio-01", "cardio-02", "cardio-03", "cardio-04", "cardio-05"].map(src),
  mixed: ["mixed-01", "mixed-02", "mixed-03", "mixed-04"].map(src),
};

/**
 * 갈래 안에서 하나 뽑되 직전에 본 사진은 뺀다. `random`은 [0, 1) 난수다.
 * ⚠️ 렌더 중에 부르지 않는다 — 완료하는 순간 **한 번** 뽑아 결과에 저장한다.
 */
export function pickWorkoutPhoto(
  kind: WorkoutKind,
  random: number,
  previous: string | null,
): string {
  const pool = WORKOUT_PHOTOS[kind].filter((photo) => photo !== previous);
  return pool[Math.min(Math.floor(random * pool.length), pool.length - 1)];
}
