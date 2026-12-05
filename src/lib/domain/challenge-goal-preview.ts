/**
 * 목표 점수 미리보기 + 다음 목표 추천 (2026-12-05, 사용자 요청 — "내 목표를 다 채우면 몇 점인지,
 * 목표를 추가하면 몇 점이 더 되는지 처음 보는 사람도 바로 알 수 있게").
 *
 * 계획서: `docs/superpowers/plans/2026-12-05-challenge-score-preview-battle-experience.md`
 *
 * ⚠️⚠️ **점수를 여기서 다시 조립하지 마라.** 기본 점수는 `scoreParticipant`(goal-score.ts)를,
 *    활동 점수는 `calculateActivityPoints`(goal-score-v2.ts)를 그대로 부른다. 화면마다 따로
 *    더하면 한 화면만 보너스를 빠뜨리는 사고가 난다(goal-score.ts 주석).
 * ⚠️ 이건 **목표를 전부 100% 채웠다고 가정한** 값이다. 실제 점수가 아니다 — 화면에 "다 채우면"을 붙인다.
 * ⚠️ 새 규칙(v2) 챌린지는 시작 전에 세부 목표 2개 이상이 필요해서(`minDetailGoals`) 최종 확인 화면에
 *    들어온 사람은 **언제나 채점 줄 3개 이상 = 보너스 최대**다. 그때 "목표 추가 +3점"은 거짓이다 —
 *    `recommendDetailGoal`이 점수 차이를 **실제로 계산해** +0을 돌려준다.
 */
import type { GoalDraft } from "@/lib/challenge";
import {
  ACHIEVEMENT_WEIGHT,
  COMPLETED_GOAL_BONUS_MAX,
  PARTICIPATION_WEIGHT,
  completedGoalBonus,
  plannedDaysForPeriod,
  scoreParticipant,
  type GoalType,
  type ScoredGoal,
} from "./goal-score";
import { SCORING_VERSION_V2, allocateCents, calculateActivityPoints, toCents } from "./goal-score-v2";
import {
  DETAIL_METRICS,
  MAX_DETAIL_GOALS,
  MAX_WEEKLY_DAYS,
  MIN_WEEKLY_DAYS,
  buildGoalDrafts,
  defaultBasisFor,
  detailCategoryOf,
  detailDefaults,
  hasWeeklyCount,
  isDaysMetric,
  type DetailGoalInput,
  type DetailGoalType,
} from "./challenge-simple-goal";

export type GoalPreviewRow = {
  type: GoalType;
  target: number;
  qualifier: number | null;
  /** 이 줄을 100% 채웠을 때의 목표 달성 몫(점, 소수 둘째 자리). 줄들의 합은 정확히 80 */
  points: number;
  /** 유산소 칸에 딸려 자동으로 붙은 줄(`cardio_days`) — 내가 고른 개수에는 안 센다 */
  auto: boolean;
};

/** 목표를 다 채운 뒤 "하루 더" 운동하면 오르는 활동 점수 예시 (v2만) */
export type ExtraDayExample = { days: number; sessions: number; minutes: number; points: number };

export type GoalScorePreview = {
  rows: GoalPreviewRow[];
  plannedDays: number;
  /** 목표 달성 몫 만점 (80) */
  achievement: number;
  /** 꾸준함 몫 만점 (20) */
  participation: number;
  /** 다 채웠을 때 완료 보너스 */
  bonus: number;
  /** 보너스 칸 중 채워지는 개수 (0~3) */
  bonusSlotsFilled: number;
  bonusSlotsMax: number;
  bonusMaxed: boolean;
  /** 다 채웠을 때 기본 점수 (소수 둘째 자리) — 활동 점수 제외 */
  baseTotal: number;
  /** 채점에 들어가는 줄 수 (자동 줄 포함) */
  scoredCount: number;
  /** 내가 고른 목표 수 (기본 1 + 세부) */
  chosenCount: number;
  autoCount: number;
  extraDay: ExtraDayExample | null;
};

const EXTRA_DAY = { days: 1, sessions: 1, minutes: 30 } as const;
const cents = (n: number) => toCents(n) / 100;

/** 모든 줄 100% + 계획한 날 전부 운동 → 점수 엔진의 기본 점수 */
function fullScore(goals: readonly ScoredGoal[], plannedDays: number) {
  return scoreParticipant({ userId: "preview", goals: [...goals], workoutDays: plannedDays, plannedDays });
}

function validWeekly(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_WEEKLY_DAYS && n <= MAX_WEEKLY_DAYS;
}

export function buildGoalScorePreview(input: {
  goals: readonly GoalDraft[];
  weeklyDays: number;
  periodDays: number;
  scoringVersion?: number;
}): GoalScorePreview | null {
  const { goals, weeklyDays, periodDays } = input;
  if (goals.length === 0 || !validWeekly(weeklyDays) || !(periodDays > 0)) return null;
  if (goals.some((g) => !(g.target > 0))) return null;

  const plannedDays = plannedDaysForPeriod(weeklyDays, periodDays);
  const scored = goals.map((g) => ({ type: g.type, target: g.target, actual: g.target }));
  const s = fullScore(scored, plannedDays);

  const achievement = cents(s.achievement * ACHIEVEMENT_WEIGHT);
  const perRow = (ACHIEVEMENT_WEIGHT * 100) / goals.length;
  const rowCents = allocateCents(
    goals.map(() => perRow),
    Math.round(achievement * 100),
  );
  const bonus = completedGoalBonus(s.completedGoalCount);
  const autoCount = goals.filter((g) => g.type === "cardio_days").length;
  const extra =
    input.scoringVersion === SCORING_VERSION_V2
      ? { ...EXTRA_DAY, points: calculateActivityPoints(EXTRA_DAY).total }
      : null;

  return {
    rows: goals.map((g, i) => ({
      type: g.type,
      target: g.target,
      qualifier: g.qualifier ?? null,
      points: rowCents[i] / 100,
      auto: g.type === "cardio_days",
    })),
    plannedDays,
    achievement,
    participation: cents(s.participation * PARTICIPATION_WEIGHT),
    bonus,
    bonusSlotsFilled: Math.min(s.completedGoalCount, COMPLETED_GOAL_BONUS_MAX),
    bonusSlotsMax: COMPLETED_GOAL_BONUS_MAX,
    bonusMaxed: s.completedGoalCount >= COMPLETED_GOAL_BONUS_MAX,
    baseTotal: cents(s.overall),
    scoredCount: goals.length,
    chosenCount: goals.length - autoCount,
    autoCount,
    extraDay: extra,
  };
}

/**
 * "목표를 하나 더 걸고 **못 채우면**" — 지금 줄을 전부 100% 채우고 새 줄은 0%일 때의 기본 점수.
 * 보너스 이득만 말하지 않으려고 같이 보여 준다(달성률은 평균이라 못 채운 줄이 끌어내린다).
 */
export function extraGoalMissExample(goals: readonly GoalDraft[]): { before: number; after: number } | null {
  if (goals.length === 0) return null;
  const done = goals.map((g) => ({ type: g.type, target: g.target, actual: g.target }));
  // 계획일은 점수 비교에 영향이 없다(둘 다 100%) — 1일로 고정
  const before = fullScore(done, 1).overall;
  const after = fullScore([...done, { type: "tabata_count", target: 1, actual: 0 }], 1).overall;
  return { before: cents(before), after: cents(after) };
}

export type GoalRecommendation = {
  goal: DetailGoalInput;
  /** 지금 목표를 다 채웠을 때 기본 점수 */
  before: number;
  /** 추천 목표까지 다 채웠을 때 기본 점수 */
  after: number;
  delta: number;
};

/**
 * 후보 순서 — 부담이 적은 것부터. **일수형**("주 N회 중 웨이트 한 날")이 가장 채우기 쉽다.
 * 운동 이력·몸 상태는 추정하지 않는다 — 고른 계획만 본다. 값은 사용자가 다음 화면에서 고칠 수 있다.
 */
const FALLBACK_ORDER: readonly DetailGoalType[] = [
  "weight_days",
  "bodyweight_days",
  "tabata_count",
  "cardio_time",
  "cardio_distance",
  "cycle_time",
  "weight_reps",
  "bodyweight_reps",
  "bodyweight_time",
  "volume",
];

function candidateGoal(type: DetailGoalType, weeklyDays: number): DetailGoalInput {
  const basis = defaultBasisFor(type);
  const d = detailDefaults(type, basis);
  // 일수형·인터벌은 주 N회를 넘기면 채울 수 없다 — 인터벌은 주 1회로 가볍게(계획서 예시)
  const perWeek = isDaysMetric(type)
    ? Math.min(d.perWeek, weeklyDays)
    : type === "tabata_count"
      ? 1
      : d.perWeek;
  return {
    type,
    basis,
    perWeek,
    qualifier: isDaysMetric(type) ? 1 : undefined,
    weeklyCount: hasWeeklyCount(type) ? weeklyDays : undefined,
  };
}

export function recommendDetailGoal(input: {
  weeklyDays: number;
  periodDays: number;
  details: readonly DetailGoalInput[];
  /** 후보 순서를 바꾼다 — 기본은 FALLBACK_ORDER */
  prefer?: readonly DetailGoalType[];
}): GoalRecommendation | null {
  const { weeklyDays, periodDays, details } = input;
  if (!validWeekly(weeklyDays) || details.length >= MAX_DETAIL_GOALS) return null;
  const now = buildGoalDrafts({ weeklyDays, periodDays, details });
  if (!now.ok) return null;

  const used = new Set(details.map((d) => d.type));
  const usedCategories = new Set(details.map((d) => detailCategoryOf(d.type)));
  // 이미 하는 운동의 일수형이 먼저 — 웨이트 횟수를 골랐다면 웨이트를 하는 날은 어차피 있다
  const sameCategoryDays = [...usedCategories].flatMap((c) =>
    DETAIL_METRICS[c].map((m) => m.type).filter((t) => isDaysMetric(t)),
  );
  const order = input.prefer ?? [...sameCategoryDays, ...FALLBACK_ORDER];

  const before = buildGoalScorePreview({ goals: now.goals, weeklyDays, periodDays });
  if (!before) return null;
  for (const type of order) {
    if (used.has(type)) continue;
    const goal = candidateGoal(type, weeklyDays);
    const next = buildGoalDrafts({ weeklyDays, periodDays, details: [...details, goal] });
    if (!next.ok) continue;
    const after = buildGoalScorePreview({ goals: next.goals, weeklyDays, periodDays });
    if (!after) continue;
    return {
      goal,
      before: before.baseTotal,
      after: after.baseTotal,
      delta: cents(after.baseTotal - before.baseTotal),
    };
  }
  return null;
}
