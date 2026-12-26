import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { togetherPaceLimit } from "./challenge-confirmation";
import { countedKm, isWalkName, paceLimitLabel } from "./challenge-pace";
import { dailyQuestCopy } from "./daily-quest";
import { doneDistanceKm } from "./run-log";

const km = (sets: [number, number][], limit: number | null = 600, exerciseName = "러닝") =>
  countedKm({ exerciseName, limit, sets: sets.map(([d, seconds]) => ({ km: d, seconds })) });

describe("countedKm — 1km 10분까지만 (0172)", () => {
  it("10분 00초는 인정, 10분 01초는 뺀다", () => {
    expect(km([[5, 3000]])).toBe(5);
    expect(km([[5, 3005]])).toBe(0);
    // 화면에 10'00"으로 보이는 기록은 인정한다(초 반올림)
    expect(km([[5.2, 3122]])).toBe(5.2);
  });
  it("걷기와 시간을 모르는 거리는 뺀다", () => {
    expect(km([[5, 2400]], 600, "걷기")).toBe(0);
    expect(km([[5, 0]])).toBe(0);
    // 시간 없는 칸이 다른 칸의 페이스를 빠르게 만들지 않는다
    expect(km([[5, 0], [2, 1800]])).toBe(0);
    expect(km([[5, 0], [2, 1000]])).toBe(2);
  });
  it("여러 칸은 합친 페이스로 본다", () => {
    expect(km([[1, 640], [4, 1400]])).toBe(5);
  });
  it("기준 없는 방은 전부 센다", () => {
    expect(km([[5, 0], [2, 3000]], null, "걷기")).toBe(7);
  });
  it("트레드밀 걷기처럼 섞인 이름은 페이스가 정한다", () => {
    expect(isWalkName("걷기")).toBe(true);
    expect(isWalkName("파워 워킹")).toBe(true);
    expect(isWalkName("트레드밀 걷기")).toBe(false);
    expect(isWalkName("러닝")).toBe(false);
  });
  it("기준을 말로 적는다", () => {
    expect(paceLimitLabel(600)).toBe("10분");
    expect(paceLimitLabel(630)).toBe("10분 30초");
  });
});

describe("기록 탭", () => {
  const exercise = (name: string, distanceKm: number, durationMin: number) =>
    ({ name, exerciseType: "cardio", sets: [{ distanceKm, durationMin, done: true }] }) as never;
  it("끝낸 거리 가운데 그 방에 더해질 거리만 센다", () => {
    const done = [exercise("러닝", 5, 30), exercise("트레드밀", 2, 30), exercise("걷기", 3, 40)];
    expect(doneDistanceKm(done)).toBe(10);
    expect(doneDistanceKm(done, 600)).toBe(5);
  });
  it("기준 없는 방에도 있으면 안 더해진다고 말하지 않는다", () => {
    expect(togetherPaceLimit([{ together: true, paceLimit: 600 }, { together: false }])).toBe(600);
    expect(togetherPaceLimit([{ together: true, paceLimit: 600 }, { together: true }])).toBeNull();
    expect(togetherPaceLimit([{ together: false }])).toBeNull();
  });
  it("달리기만 세는 방에서는 걷기를 권하지 않는다", () => {
    const copy = (runOnly: boolean) =>
      dailyQuestCopy({ kind: "walk", todayKey: "2027-01-05", streak: null, runOnly });
    expect(copy(true).lead).toBe("10분만 달려도 퀘스트 완료예요");
    expect(copy(true).headline[1]).toBe("오늘 달리기 완료");
    expect(copy(false).lead).toBe("10분만 걸어도 퀘스트 완료예요");
  });
});

/** 칸을 안 읽으면 기준이 **조용히** 사라진다 — 화면과 알림·운영자 화면의 순위가 갈라진다 */
it("거리를 세려고 챌린지를 골라 읽는 곳은 페이스 기준도 읽는다", () => {
  for (const file of ["src/app/api/challenge/rank-check/route.ts", "src/lib/creator-access.ts"]) {
    const select = readFileSync(file, "utf8").match(/\.select\(\s*"[^"]*community_goal_km[^"]*"/)?.[0];
    expect(select, file).toContain("pace_limit_seconds");
  }
});
