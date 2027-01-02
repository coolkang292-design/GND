import { describe, expect, it } from "vitest";
import {
  daysAhead,
  daysFromWeekly,
  foldYear,
  formatGoalKm,
  GOAL_EXAMPLES,
  kmFromMonthly,
  MONTHLY_KM_CHOICES,
  paceLine,
  totalsOf,
  WEEKLY_CHOICES,
  type YearGoal,
  type YearSession,
} from "./year-goal";

const at = (key: string) => new Date(`${key}T12:00:00+09:00`);
const run = (iso: string, name = "러닝", meters: number | null = 5000, completed = true): YearSession => ({
  completedAt: new Date(iso),
  exercises: [{ name, type: "cardio", sets: [{ distanceMeters: meters, completed }] }],
});
const record = (...days: string[]) => days.map((day) => ({ day, meters: 0 }));
const goal = (setAt: string, workoutDays: number | null = 156): YearGoal => ({
  year: 2027,
  workoutDays,
  distanceKm: null,
  setAt: at(setAt),
});

describe("쉬운 답을 올해 숫자로", () => {
  it("1월 1일에 정하면 한 해 전체로 계산한다", () => {
    expect(daysFromWeekly(3, 0, at("2027-01-01"))).toBe(156);
    expect(kmFromMonthly(30, 0, at("2027-01-01"))).toBe(360);
  });
  it("중간에 들어온 사람은 남은 기간만, 이미 한 것은 더한다", () => {
    expect(daysFromWeekly(3, 0, at("2027-10-01"))).toBe(39);
    expect(daysFromWeekly(3, 20, at("2027-10-01"))).toBe(59);
    expect(kmFromMonthly(30, 12, at("2027-10-01"))).toBe(100);
  });
  it("12월 31일에도 목표가 0이 되지 않는다", () => {
    expect(daysFromWeekly(2, 0, at("2027-12-31"))).toBe(1);
    expect(kmFromMonthly(10, 0, at("2027-12-31"))).toBe(1);
  });
  it("거리를 안 하면 목표가 없다", () => {
    expect(kmFromMonthly(0, 50, at("2027-01-01"))).toBeNull();
  });
  it("예시를 누르면 아래 칸에도 불이 켜진다", () => {
    expect(GOAL_EXAMPLES).toHaveLength(3);
    for (const ex of GOAL_EXAMPLES) {
      expect(WEEKLY_CHOICES).toContain(ex.weekly);
      expect(MONTHLY_KM_CHOICES).toContain(ex.monthlyKm);
    }
  });
});

describe("올해 기록 세기", () => {
  it("하루에 두 번 해도 1일이고 거리는 더한다", () => {
    const r = foldYear([run("2027-01-03T01:00:00Z"), run("2027-01-03T10:00:00Z", "걷기", 2300)], 2027);
    expect(totalsOf(r)).toEqual({ days: 1, km: 7.3 });
  });
  it("싸이클·안 끝낸 세트는 거리에 안 넣지만 운동한 날로는 센다", () => {
    const r = foldYear(
      [run("2027-01-03T01:00:00Z", "싸이클", 16000), run("2027-01-04T01:00:00Z", "러닝", 9000, false)],
      2027,
    );
    expect(totalsOf(r)).toEqual({ days: 2, km: 0 });
  });
  it("해가 바뀌는 순간은 한국 시간으로 가른다", () => {
    const r = foldYear([run("2026-12-31T14:59:00Z"), run("2026-12-31T15:00:00Z")], 2027);
    expect(r.map((d) => d.day)).toEqual(["2027-01-01"]);
  });
});

describe("계획과 견주기", () => {
  it("정한 첫날 운동하면 하루 앞선다", () => {
    expect(daysAhead(goal("2027-01-01"), record("2027-01-01"), at("2027-01-01"))).toBe(1);
  });
  it("7월에 정한 사람을 1월부터 밀린 것으로 보지 않는다", () => {
    const g = goal("2027-07-01", 79);
    expect(daysAhead(g, record(), at("2027-07-01"))).toBe(0);
    expect(paceLine(g, record("2027-07-01"), at("2027-07-02"))).toBe("계획보다 1일 앞서 있어요. 미래에서 오셨나요?");
  });
  it("밀리면 할 만큼만 말한다", () => {
    // 156일 목표, 1/15까지 14일치 기대 = 5.98 → 5일. 한 날 2일
    expect(paceLine(goal("2027-01-01"), record("2027-01-02", "2027-01-03"), at("2027-01-15"))).toBe(
      "3일만 더 하면 계획대로예요",
    );
  });
  it("다 채웠으면 그렇게 말한다", () => {
    expect(paceLine(goal("2027-01-01", 1), record("2027-01-02"), at("2027-01-02"))).toBe(
      "올해 운동 일수, 다 채웠어요",
    );
  });
});

it("거리는 소수 한 자리까지, 올려 적지 않는다", () => {
  expect(formatGoalKm(12.39)).toBe("12.3");
  expect(formatGoalKm(1300)).toBe("1,300");
});
