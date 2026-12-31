import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LogExercise } from "./workout-log";
import { WORKOUT_PHOTOS, pickWorkoutPhoto, workoutKind, type WorkoutKind } from "./workout-photo-pick";

const KINDS = Object.keys(WORKOUT_PHOTOS) as WorkoutKind[];
const ex = (exerciseType: LogExercise["exerciseType"], { done = true, minutes = 0, sets = 1 } = {}): LogExercise => ({
  name: "x", exerciseType, measure: null,
  sets: Array.from({ length: sets }, () => ({ weightKg: 0, reps: 1, distanceKm: 0, durationMin: minutes, done })),
});
const kind = (exercises: LogExercise[], totalMinutes = 60, intervalMinutes: number | null = null) =>
  workoutKind(exercises, { totalMinutes, intervalMinutes });

describe("workoutKind", () => {
  it("한 가지만 하면 그 갈래다. 담기만 하고 안 한 운동은 세지 않는다", () => {
    expect(kind([ex("weight"), ex("bodyweight")])).toBe("weight");
    expect(kind([ex("cardio")])).toBe("cardio");
    expect(kind([], 4, 4)).toBe("cardio");
    expect(kind([ex("weight"), ex("cardio", { done: false, minutes: 50 })])).toBe("weight");
    expect(kind([ex("weight", { done: false }), ex("cardio", { minutes: 5 })])).toBe("cardio");
  });

  it("둘 다 하면 더 오래 한 쪽이다", () => {
    expect(kind([ex("weight"), ex("cardio", { minutes: 20 })], 60)).toBe("weight");
    expect(kind([ex("weight"), ex("cardio", { minutes: 40 })], 60)).toBe("cardio");
    expect(kind([ex("weight")], 30, 4)).toBe("weight");
    expect(kind([ex("weight"), ex("cardio", { minutes: 15 })], 60, 20)).toBe("cardio"); // 인터벌도 더한다
  });

  it("끝나고 몰아 적어 전체 시간이 짧으면 근력은 세트 수로 어림한다", () => {
    expect(kind([ex("weight", { sets: 20 }), ex("cardio", { minutes: 30 })], 3)).toBe("weight");
    expect(kind([ex("weight", { sets: 5 }), ex("cardio", { minutes: 30 })], 3)).toBe("cardio");
  });

  it("시간이 같거나 유산소 시간을 안 적었으면 둘 다 나오는 사진이다", () => {
    expect(kind([ex("weight"), ex("cardio", { minutes: 30 })], 60)).toBe("mixed");
    expect(kind([ex("weight"), ex("cardio")], 60)).toBe("mixed");
  });
});

describe("WORKOUT_PHOTOS", () => {
  it("갈래마다 4장 이상이고, 사진이 겹치지 않으며, 파일이 실제로 있다", () => {
    const all = KINDS.flatMap((kind) => WORKOUT_PHOTOS[kind]);
    expect(new Set(all).size).toBe(all.length);
    for (const kind of KINDS) expect(WORKOUT_PHOTOS[kind].length).toBeGreaterThanOrEqual(4);
    for (const photo of all) expect(existsSync(`public${photo}`), photo).toBe(true);
  });
});

describe("pickWorkoutPhoto", () => {
  it.each(KINDS)("%s: 갈래 안의 사진이 전부 나오고 다른 갈래는 안 나온다", (kind) => {
    const seen = new Set<string>();
    for (let k = 0; k < 200; k++) seen.add(pickWorkoutPhoto(kind, k / 200, null));
    expect([...seen].sort()).toEqual([...WORKOUT_PHOTOS[kind]].sort());
  });

  it("직전에 본 사진은 바로 다시 나오지 않고, 난수가 1이어도 사진을 준다", () => {
    for (const previous of WORKOUT_PHOTOS.mixed) {
      for (let k = 0; k <= 50; k++) {
        const photo = pickWorkoutPhoto("mixed", k / 50, previous);
        expect(WORKOUT_PHOTOS.mixed).toContain(photo);
        expect(photo).not.toBe(previous);
      }
    }
  });
});
