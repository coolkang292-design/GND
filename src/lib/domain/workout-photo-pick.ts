import { durationSecondsOf } from "./set-timer";
import type { LogExercise } from "./workout-log";

/** 오늘 한 운동의 갈래 — 땀샷 화면의 사진을 여기에 맞춘다 (2026-12-30 사용자 지시) */
export type WorkoutKind = "weight" | "cardio" | "mixed";

/** 다 하고 나서 몰아 적으면 전체 시간이 짧게 남는다 — 그때 쓰는 근력 한 세트(쉬는 시간 포함) */
const MINUTES_PER_STRENGTH_SET = 2;

/**
 * 끝낸 세트만 본다. 맨몸 운동은 근력이라 `weight`, 인터벌은 숨찬 운동이라 `cardio`다.
 * `exercises`에는 인터벌 블록을 **빼고** 넣는다 — 블록 속 종목은 맨몸으로 적혀 있어
 * 그대로 두면 인터벌만 한 날이 근력으로 보인다.
 *
 * 둘 다 한 날은 **더 오래 한 쪽**이다 (사용자 지시 2026-12-31). 근력 시간은 따로 재지 않으므로
 * 전체에서 유산소·인터벌을 뺀다(`plan-time-estimate`와 같은 규칙). 시간이 같거나 유산소 시간을
 * 안 적어 견줄 수 없으면 `mixed`다.
 */
export function workoutKind(
  exercises: readonly LogExercise[],
  time: { totalMinutes: number; intervalMinutes: number | null },
): WorkoutKind {
  const doneSets = (cardio: boolean) =>
    exercises
      .filter((exercise) => (exercise.exerciseType === "cardio") === cardio)
      .flatMap((exercise) => exercise.sets.filter((set) => set.done));
  const cardioSets = doneSets(true);
  const strengthSets = doneSets(false).length;
  if (cardioSets.length === 0 && time.intervalMinutes === null) return "weight";
  if (strengthSets === 0) return "cardio";

  const seconds = cardioSets.map(durationSecondsOf);
  if (seconds.some((sec) => sec <= 0)) return "mixed";
  const cardio = seconds.reduce((sum, sec) => sum + sec, 0) / 60 + (time.intervalMinutes ?? 0);
  const rest = time.totalMinutes - cardio;
  const strength = rest > 0 ? rest : strengthSets * MINUTES_PER_STRENGTH_SET;
  if (strength === cardio) return "mixed";
  return strength > cardio ? "weight" : "cardio";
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
