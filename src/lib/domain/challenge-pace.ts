import { cardioKindOf } from "./cardio-kind";

/**
 * 챌린지의 페이스 기준 — "1km 10분까지만 인정" (0172, 사용자 승인 2026-12-26).
 *
 * `challenges.pace_limit_seconds`가 있는 방은 그 페이스까지의 **달리기만** 거리로 센다.
 *  · 더 느린 달리기, 걷기, 시간을 안 적어 페이스를 모르는 거리는 뺀다.
 *  · 운동 기록과 피드는 그대로 남는다 — 빠지는 것은 챌린지 거리뿐이다.
 *
 * ⚠️ 저장 전 안내와 집계가 **이 파일 하나**를 쓴다. 규칙을 다른 곳에 또 쓰면
 *    "더해져요"라고 말하고 안 더하는 일이 생긴다.
 */

const WALK = /걷|워킹|walk/i;
const RUN = /러닝|런닝|달리기|조깅|트레드밀|run|jog|treadmill/i;

/** 이름이 걷기뿐인 종목. "트레드밀 걷기"처럼 섞인 이름은 페이스가 정한다 */
export function isWalkName(exerciseName: string): boolean {
  return WALK.test(exerciseName) && !RUN.test(exerciseName);
}

/**
 * 한 종목에서 챌린지에 더할 거리(km).
 * 페이스는 종목 전체(더한 거리 ÷ 더한 시간)로 본다 — 1km씩 나눠 적은 달리기에서 느린 한 칸만 빠지지 않게.
 * 화면이 보여 주는 페이스와 같이 초로 반올림한다: 10'00"으로 보이면 인정이다.
 */
export function countedKm(input: {
  exerciseName: string;
  sets: readonly { km: number; seconds: number }[];
  /** null·undefined = 기준 없는 방 */
  limit: number | null | undefined;
}): number {
  const moved = input.sets.filter((s) => s.km > 0);
  if (input.limit == null) return moved.reduce((sum, s) => sum + s.km, 0);
  if (isWalkName(input.exerciseName)) return 0;
  const timed = moved.filter((s) => s.seconds > 0);
  const km = timed.reduce((sum, s) => sum + s.km, 0);
  const seconds = timed.reduce((sum, s) => sum + s.seconds, 0);
  return km > 0 && Math.round(seconds / km) <= input.limit ? km : 0;
}

type CountedRow = {
  exercises: {
    exerciseType: string;
    exerciseName: string;
    sets: { distanceMeters: number | null; durationSeconds: number | null; isCompleted: boolean }[];
  }[];
};

/** 기준에 안 맞는 걷기·달리기를 뺀 기록. 기준 없는 방은 받은 것을 그대로 돌려준다 */
export function rowsWithinPace<R extends CountedRow>(
  rows: readonly R[],
  limit: number | null | undefined,
): readonly R[] {
  if (limit == null) return rows;
  return rows.map((row) => ({
    ...row,
    exercises: row.exercises
      .filter((ex) => ex.exerciseType === "cardio" && cardioKindOf(ex.exerciseName) === "distance")
      .map((ex) => ({
        ...ex,
        sets: ex.sets.filter((s) => s.isCompleted && (s.durationSeconds ?? 0) > 0),
      }))
      .filter(
        (ex) =>
          countedKm({
            exerciseName: ex.exerciseName,
            limit,
            sets: ex.sets.map((s) => ({
              km: Number(s.distanceMeters ?? 0) / 1000,
              seconds: s.durationSeconds ?? 0,
            })),
          }) > 0,
      ),
  }));
}

/** `600` → "10분", `630` → "10분 30초" */
export function paceLimitLabel(limit: number): string {
  const sec = limit % 60;
  return `${Math.floor(limit / 60)}분${sec ? ` ${sec}초` : ""}`;
}
