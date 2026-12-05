import { describe, expect, it } from "vitest";
import type { GoalDraft } from "@/lib/challenge";
import { scoreParticipant } from "./goal-score";
import type { DetailGoalInput } from "./challenge-simple-goal";
import {
  buildGoalScorePreview,
  extraGoalMissExample,
  recommendDetailGoal,
} from "./challenge-goal-preview";

/** 28일 · 주 3회 → 계획 12일 (형 화면 그대로) */
const PERIOD = 28;
const WEEKLY = 3;

const row = (type: GoalDraft["type"], target: number, qualifier: number | null = null): GoalDraft => ({
  type,
  target,
  qualifier,
});

const basic = row("workout_days", 12);

/** null이면 테스트를 실패시킨다 — 아래 단언들이 값이 있다고 가정한다 */
function preview(input: Parameters<typeof buildGoalScorePreview>[0]) {
  const r = buildGoalScorePreview(input);
  if (!r) throw new Error("preview is null");
  return r;
}

describe("buildGoalScorePreview — 내 목표를 다 채우면 몇 점인가", () => {
  it.each([
    [1, 103],
    [2, 106],
    [3, 109],
    [4, 109],
    [5, 109],
  ])("채점 줄 %i개 → 기본 점수 %i점 (보너스는 3개까지만)", (n, expected) => {
    const types: GoalDraft["type"][] = ["workout_days", "weight_days", "cardio_time", "cardio_days", "tabata_count"];
    const goals = types.slice(0, n).map((t) => row(t, 12, t.endsWith("_days") && t !== "workout_days" ? 1 : null));
    const p = preview({ goals, weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 2 });
    expect(p.baseTotal).toBe(expected);
    // 점수 엔진과 정확히 같은 값이어야 한다 — 따로 조립하면 화면마다 숫자가 갈린다
    const engine = scoreParticipant({
      userId: "x",
      goals: goals.map((g) => ({ type: g.type, target: g.target, actual: g.target })),
      workoutDays: 12,
      plannedDays: 12,
    });
    expect(p.baseTotal).toBeCloseTo(engine.overall, 6);
  });

  it("형 화면(기본 1 + 세부 2 + 유산소 자동 1) → 목표 80 · 꾸준함 20 · 보너스 +9 = 109점, 줄마다 20점", () => {
    const goals = [basic, row("weight_days", 12, 1), row("cardio_time", 360), row("cardio_days", 12, 1)];
    const p = preview({ goals, weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 2 });
    expect(p.plannedDays).toBe(12);
    expect(p.achievement).toBe(80);
    expect(p.participation).toBe(20);
    expect(p.bonus).toBe(9);
    expect(p.bonusMaxed).toBe(true);
    expect(p.baseTotal).toBe(109);
    expect(p.scoredCount).toBe(4);
    expect(p.chosenCount).toBe(3); // 자동 연동 줄은 내가 고른 개수에 안 센다
    expect(p.autoCount).toBe(1);
    expect(p.rows.map((r) => r.points)).toEqual([20, 20, 20, 20]);
    expect(p.rows.find((r) => r.type === "cardio_days")?.auto).toBe(true);
    expect(p.rows.find((r) => r.type === "workout_days")?.auto).toBe(false);
  });

  it("줄마다 점수를 반올림해도 합은 정확히 80점이다 (3줄 → 26.67 · 26.67 · 26.66)", () => {
    const goals = [basic, row("weight_days", 12, 1), row("tabata_count", 12)];
    const p = preview({ goals, weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 2 });
    const sum = p.rows.reduce((a, r) => a + Math.round(r.points * 100), 0);
    expect(sum).toBe(8000);
    expect(p.rows.map((r) => r.points)).toEqual([26.67, 26.67, 26.66]);
  });

  it("보너스가 아직 다 안 찼으면 다음 목표 하나의 보너스를 알려 준다", () => {
    const p = preview({ goals: [basic, row("weight_days", 12, 1)], weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 1 });
    expect(p.bonus).toBe(6);
    expect(p.bonusMaxed).toBe(false);
    expect(p.bonusSlotsFilled).toBe(2);
  });

  it("v2만 활동 점수 예시(하루 더 · 1회 · 30분 = +2.5점)를 준다 — 실제 활동 점수 계산 함수로", () => {
    const goals = [basic];
    const v2 = preview({ goals, weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 2 });
    expect(v2.extraDay).toEqual({ days: 1, sessions: 1, minutes: 30, points: 2.5 });
    const v1 = preview({ goals, weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 1 });
    expect(v1.extraDay).toBeNull();
  });

  it("목표가 없으면 0점으로 위장하지 않고 null을 준다", () => {
    expect(buildGoalScorePreview({ goals: [], weeklyDays: WEEKLY, periodDays: PERIOD, scoringVersion: 2 })).toBeNull();
    expect(buildGoalScorePreview({ goals: [basic], weeklyDays: 0, periodDays: PERIOD, scoringVersion: 2 })).toBeNull();
    expect(buildGoalScorePreview({ goals: [basic], weeklyDays: Number.NaN, periodDays: PERIOD, scoringVersion: 2 })).toBeNull();
  });
});

describe("extraGoalMissExample — 목표를 더 걸고 못 채우면 점수가 내려간다", () => {
  it("4줄 다 채운 109점에 0% 줄 하나를 더하면 93점 (−16점)", () => {
    const goals = [basic, row("weight_days", 12, 1), row("cardio_time", 360), row("cardio_days", 12, 1)];
    expect(extraGoalMissExample(goals)).toEqual({ before: 109, after: 93 });
  });

  it("2줄 다 채운 106점에 0% 줄 하나를 더하면 79.33점", () => {
    expect(extraGoalMissExample([basic, row("weight_days", 12, 1)])).toEqual({ before: 106, after: 79.33 });
  });
});

describe("recommendDetailGoal — 다음에 추가할 목표 하나", () => {
  const base = { weeklyDays: WEEKLY, periodDays: PERIOD };

  it("세부 목표가 없으면 쉬운 '웨이트 운동 일수'부터 권한다 — 기본 점수 103 → 106 (+3)", () => {
    const r = recommendDetailGoal({ ...base, details: [] });
    expect(r).not.toBeNull();
    expect(r!.goal.type).toBe("weight_days");
    expect(r!.before).toBe(103);
    expect(r!.after).toBe(106);
    expect(r!.delta).toBe(3);
  });

  it("이미 고른 지표와 같은 분류의 '일수형'을 먼저 권한다 (웨이트 횟수를 골랐으면 웨이트 운동 일수)", () => {
    const details: DetailGoalInput[] = [{ type: "weight_reps", perWeek: 100 }];
    const r = recommendDetailGoal({ ...base, details });
    expect(r!.goal.type).toBe("weight_days");
  });

  it("이미 고른 지표는 다시 권하지 않는다", () => {
    const details: DetailGoalInput[] = [{ type: "weight_days", perWeek: 2, qualifier: 1 }];
    const r = recommendDetailGoal({ ...base, details });
    expect(r!.goal.type).not.toBe("weight_days");
  });

  it("유산소를 권하면 자동 연동 줄이 같이 붙어서 점수 차이를 실제로 다시 계산한다 (103 → 109, +6)", () => {
    // 일수형 후보를 모두 막아 유산소 시간이 나오게 한다
    const details: DetailGoalInput[] = [];
    const r = recommendDetailGoal({ ...base, details, prefer: ["cardio_time"] });
    expect(r!.goal.type).toBe("cardio_time");
    expect(r!.goal.weeklyCount).toBe(WEEKLY);
    expect(r!.before).toBe(103);
    expect(r!.after).toBe(109);
    expect(r!.delta).toBe(6);
  });

  it("보너스가 이미 다 찼으면 점수 차이는 +0이다 — +3이라고 말하면 거짓이다", () => {
    const details: DetailGoalInput[] = [
      { type: "weight_days", perWeek: 3, qualifier: 1 },
      { type: "cardio_time", perWeek: 30, basis: "day", weeklyCount: 3 },
    ];
    const r = recommendDetailGoal({ ...base, details });
    expect(r).not.toBeNull();
    expect(r!.before).toBe(109);
    expect(r!.after).toBe(109);
    expect(r!.delta).toBe(0);
  });

  it("세부 목표 칸이 다 찼으면 권하지 않는다", () => {
    const details: DetailGoalInput[] = [
      { type: "weight_days", perWeek: 2, qualifier: 1 },
      { type: "bodyweight_days", perWeek: 2, qualifier: 1 },
      { type: "tabata_count", perWeek: 3 },
    ];
    expect(recommendDetailGoal({ ...base, details })).toBeNull();
  });

  it("일수형 권장값은 주 N회를 넘지 않는다 (주 1회 운동인데 웨이트 주 2일을 권하지 않는다)", () => {
    const r = recommendDetailGoal({ weeklyDays: 1, periodDays: PERIOD, details: [] });
    expect(r!.goal.perWeek).toBe(1);
  });

  it("주 N회가 잘못되면 권하지 않는다", () => {
    expect(recommendDetailGoal({ weeklyDays: 0, periodDays: PERIOD, details: [] })).toBeNull();
  });
});
