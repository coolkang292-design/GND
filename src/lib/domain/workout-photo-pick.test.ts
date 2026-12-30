import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LogExercise } from "./workout-log";
import { WORKOUT_PHOTOS, pickWorkoutPhoto, workoutKind, type WorkoutKind } from "./workout-photo-pick";

const KINDS = Object.keys(WORKOUT_PHOTOS) as WorkoutKind[];
const ex = (exerciseType: LogExercise["exerciseType"], done = true): LogExercise => ({
  name: "x", exerciseType, measure: null,
  sets: [{ weightKg: 0, reps: 1, distanceKm: 0, durationMin: 0, done }],
});

describe("workoutKind", () => {
  it("근력만 하면 weight, 유산소만 하면 cardio, 둘 다 하면 mixed다", () => {
    expect(workoutKind([ex("weight"), ex("bodyweight")], false)).toBe("weight");
    expect(workoutKind([ex("cardio")], false)).toBe("cardio");
    expect(workoutKind([ex("weight"), ex("cardio")], false)).toBe("mixed");
  });

  it("담기만 하고 안 한 운동은 세지 않는다", () => {
    expect(workoutKind([ex("weight"), ex("cardio", false)], false)).toBe("weight");
    expect(workoutKind([ex("weight", false), ex("cardio")], false)).toBe("cardio");
  });

  it("인터벌은 유산소로 본다", () => {
    expect(workoutKind([], true)).toBe("cardio");
    expect(workoutKind([ex("weight")], true)).toBe("mixed");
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
