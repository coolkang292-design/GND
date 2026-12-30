import { describe, expect, it } from "vitest";
import type { LogExercise } from "./workout-log";
import { PRAISES, praiseStart, recordAmount, workoutRecap } from "./workout-recap";

const set = (over: Partial<LogExercise["sets"][number]> = {}) => ({
  weightKg: 0, reps: 0, distanceKm: 0, durationMin: 0, done: true, ...over,
});
const ex = (
  name: string,
  exerciseType: LogExercise["exerciseType"],
  sets: LogExercise["sets"],
  measure: LogExercise["measure"] = null,
): LogExercise => ({ name, exerciseType, measure, sets });

describe("workoutRecap", () => {
  it("끝낸 세트만 세어 운동·세트·무게를 요약한다", () => {
    const recap = workoutRecap([
      ex("벤치프레스", "weight", [
        set({ weightKg: 60, reps: 10 }),
        set({ weightKg: 62.5, reps: 8 }),
        set({ weightKg: 100, reps: 10, done: false }),
      ]),
      ex("스쿼트", "weight", [set({ weightKg: 80, reps: 5, done: false })]),
      ex("버피", "bodyweight", [set({ reps: 10 }), set({ reps: 12 })], "reps"),
    ]);
    expect(recap).toEqual({
      totals: ["운동 2개", "4세트", "총 1,100kg"],
      rows: [
        { name: "벤치프레스", detail: "2세트, 최고 62.5kg" },
        { name: "버피", detail: "2세트, 총 22회" },
      ],
      more: 0,
    });
  });

  it("유산소는 거리와 시간, 버티기는 시간으로 적는다", () => {
    const { rows, totals } = workoutRecap([
      ex("러닝", "cardio", [set({ distanceKm: 5.2, durationSec: 1960 })]),
      ex("플랭크", "bodyweight", [set({ durationSec: 60 }), set({ durationSec: 30 })], "time"),
    ]);
    expect(rows.map((row) => row.detail)).toEqual(["5.2km 32분 40초", "2세트, 총 1분 30초"]);
    expect(totals).toEqual(["운동 2개", "3세트"]);
  });

  it("맨몸으로 한 웨이트는 0kg 대신 횟수를 적는다", () => {
    expect(workoutRecap([ex("런지", "weight", [set({ reps: 10 })])])).toEqual({
      totals: [], rows: [{ name: "런지", detail: "1세트, 총 10회" }], more: 0,
    });
  });

  it("다섯 개부터는 세 개만 보여 주고 나머지 수를 말한다", () => {
    const many = (n: number) =>
      workoutRecap(Array.from({ length: n }, (_, i) => ex(`${i}`, "weight", [set({ reps: 1 })])));
    expect([many(4).rows.length, many(4).more]).toEqual([4, 0]);
    expect([many(6).rows.length, many(6).more]).toEqual([3, 3]);
  });

  it("인터벌은 횟수가 아니라 시간으로 적는다", () => {
    expect(workoutRecap([], 4).rows).toEqual([{ name: "인터벌", detail: "4분" }]);
  });
});

it("칭찬은 여러 개이고, 시작 문구는 운동마다 정해져 있다", () => {
  expect(new Set(PRAISES).size).toBeGreaterThanOrEqual(8);
  expect(PRAISES.every((line) => line.length <= 23)).toBe(true);
  expect(praiseStart("abc")).toBe(praiseStart("abc"));
  const starts = new Set(Array.from({ length: 50 }, (_, i) => praiseStart(`session-${i}`)));
  expect(starts.size).toBeGreaterThan(3);
});

describe("recordAmount", () => {
  const none = { weightVolumeKg: 0, cardioDistanceMeters: 0, completedSetCount: 0 };
  const amount = (over: Partial<typeof none>) => recordAmount({ ...none, ...over } as never);
  it("무게 → 거리 → 세트 순으로 하나만 고르고, 없으면 비운다", () => {
    expect(amount({ weightVolumeKg: 1040, cardioDistanceMeters: 500, completedSetCount: 5 })?.value).toBe("1,040kg");
    expect(amount({ cardioDistanceMeters: 3250, completedSetCount: 1 })?.value).toBe("3.25km");
    expect(amount({ completedSetCount: 5 })?.value).toBe("5세트");
    expect(amount({})).toBeNull();
  });
});
