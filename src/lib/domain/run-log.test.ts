import { describe, expect, it } from "vitest";
import {
  buildRunExercise,
  doneDistanceKm,
  isUnusualKm,
  isZeroDistance,
  parseKm,
  pausedSecondsFor,
  pauseRun,
  resumeRun,
  runClock,
  runFormError,
  runSeconds,
  type RunState,
} from "./run-log";
import { cardioKindOf } from "./cardio-kind";

const T0 = 1_800_000_000_000;
const run: RunState = {
  sessionId: "s",
  kind: "run",
  startedAtMs: T0,
  pausedSeconds: 0,
  pausedAtMs: null,
  phase: "running",
  logged: false,
};

describe("달리기 시계", () => {
  it("화면이 꺼져 있던 시간도 시작 시각과의 차이로 센다", () => {
    expect(runSeconds(run, T0 + 1_830_000)).toBe(1830);
  });

  it("멈춘 동안은 세지 않고, 다시 시작하면 멈춘 만큼 뺀다", () => {
    const paused = pauseRun(run, T0 + 600_000, "running");
    expect(runSeconds(paused, T0 + 900_000)).toBe(600);
    const again = resumeRun(paused, T0 + 900_000);
    expect(runSeconds(again, T0 + 960_000)).toBe(660);
  });

  it("이미 멈춘 상태에서 끝을 눌러도 멈춘 시각이 밀리지 않는다", () => {
    const form = pauseRun(pauseRun(run, T0 + 600_000, "running"), T0 + 900_000, "form");
    expect(form.phase).toBe("form");
    expect(runSeconds(form, T0 + 999_000)).toBe(600);
  });

  it("서버에는 적은 시간만 남도록 나머지를 멈춘 시간으로 보낸다", () => {
    // 켠 채 2시간 잊었다가 40분으로 고친 경우
    expect(pausedSecondsFor(run, 2400, T0 + 7_200_000)).toBe(4800);
    // 뛰고 와서 적으면 방금 만든 운동이라 뺄 것이 없다
    expect(pausedSecondsFor(run, 1800, T0 + 3_000)).toBe(0);
  });

  it("시계를 읽기 쉽게 쓴다", () => {
    expect(runClock(725)).toBe("12:05");
    expect(runClock(3725)).toBe("1:02:05");
  });
});

describe("거리·시간 적기", () => {
  it("쉼표 소수점도 읽고, 숫자가 아니면 null", () => {
    expect(parseKm("5.2")).toBe(5.2);
    expect(parseKm(" 5,25 ")).toBe(5.25);
    expect(parseKm(".5")).toBe(0.5);
    expect(parseKm("")).toBeNull();
    expect(parseKm(".")).toBeNull();
    expect(parseKm("1.2.3")).toBeNull();
  });

  it("거리나 시간이 비면 막는다", () => {
    expect(runFormError({ km: 5, minutes: 30 })).toBeNull();
    expect(runFormError({ km: 0, minutes: 30 })).toContain("거리");
    expect(runFormError({ km: null, minutes: 30 })).toContain("거리");
    expect(runFormError({ km: 5, minutes: 0 })).toContain("몇 분");
    expect(runFormError({ km: 5, minutes: 360 })).toContain("6시간");
    expect(runFormError({ km: 520, minutes: 30 })).toContain("km");
  });

  it("52km처럼 큰 거리는 한 번 되묻는다", () => {
    expect(isUnusualKm(52)).toBe(true);
    expect(isUnusualKm(5.2)).toBe(false);
  });

  it("저장되는 종목은 거리로 세는 유산소다", () => {
    for (const kind of ["run", "walk"] as const) {
      const ex = buildRunExercise({ kind, km: 5.2, seconds: 1850, doneAtMs: T0, key: "k" });
      expect(cardioKindOf(ex.name)).toBe("distance");
      expect(ex.exerciseType).toBe("cardio");
      expect(ex.sets).toHaveLength(1);
      expect(ex.sets[0]).toMatchObject({ distanceKm: 5.2, durationSec: 1850, done: true });
      expect(doneDistanceKm([ex])).toBe(5.2);
    }
  });

  it("싸이클·안 끝낸 세트는 더한 거리에 넣지 않는다", () => {
    const ex = buildRunExercise({ kind: "run", km: 5, seconds: 60, doneAtMs: T0, key: "k" });
    expect(
      doneDistanceKm([
        ex,
        { ...ex, name: "싸이클" },
        { ...ex, sets: [{ ...ex.sets[0], done: false }] },
      ]),
    ).toBe(5);
  });

  it("0km는 거리로 재는 종목에서만 되묻는다", () => {
    expect(isZeroDistance({ isDistanceCardio: true, distanceKm: 0 })).toBe(true);
    expect(isZeroDistance({ isDistanceCardio: true, distanceKm: 3 })).toBe(false);
    expect(isZeroDistance({ isDistanceCardio: false, distanceKm: 0 })).toBe(false);
  });
});
