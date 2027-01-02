import { cardioKindOf } from "@/lib/domain/cardio-kind";
import { DAY_MS, DEFAULT_TIMEZONE, dayKey } from "@/lib/domain/time";

/**
 * 올해 운동 목표 — 계산만 한다 (2027-01-01).
 * 설계: `docs/superpowers/specs/2027-01-01-year-goal-design.md`
 *
 * 홈과 기록 탭이 같은 카드를 그리므로 하루 기준도 하나다: `DEFAULT_TIMEZONE`.
 */

export type YearGoal = {
  year: number;
  /** `null` = "나중에"를 눌렀다 */
  workoutDays: number | null;
  /** `null` = 거리 목표 없음 */
  distanceKm: number | null;
  setAt: Date;
};

export type YearSession = {
  completedAt: Date;
  exercises: {
    name: string;
    type: string;
    sets: { distanceMeters: number | null; completed: boolean }[];
  }[];
};

/** 한 해의 기록 — 날짜별로 접어 둔다. `목표를 정한 날까지`를 다시 셀 수 있어야 해서다 */
export type YearRecord = { day: string; meters: number }[];

export type YearTotals = { days: number; km: number };

export const WEEKLY_CHOICES = [2, 3, 4, 5, 6] as const;
/** 0 = 거리는 안 정한다 */
export const MONTHLY_KM_CHOICES = [0, 10, 30, 50, 100] as const;

/**
 * 목표 예시 (사용자 지시 2027-01-01) — 누르면 두 칸이 한 번에 채워진다.
 * `weekly`·`monthlyKm`은 위 두 목록 안의 값이어야 한다(아래 칸도 같이 켜진다).
 */
export const GOAL_EXAMPLES = [
  { key: "light", name: "가볍게", hint: "운동이 처음이라면", weekly: 2, monthlyKm: 10 },
  { key: "steady", name: "꾸준히", hint: "습관을 만들고 싶다면", weekly: 3, monthlyKm: 30 },
  { key: "strong", name: "제대로", hint: "몸을 바꾸고 싶다면", weekly: 5, monthlyKm: 100 },
] as const;

export const MAX_DISTANCE_KM = 20_000;

export function yearOf(now: Date): number {
  return Number(dayKey(now, DEFAULT_TIMEZONE).slice(0, 4));
}

export function daysInYear(year: number): number {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS;
}

/** 그해의 며칠째인가 — 1월 1일이 1 */
function dayOfYear(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / DAY_MS + 1;
}

/** 오늘을 포함해 올해 남은 날 */
export function daysLeft(now: Date): number {
  return daysInYear(yearOf(now)) - dayOfYear(dayKey(now, DEFAULT_TIMEZONE)) + 1;
}

export function foldYear(sessions: YearSession[], year: number): YearRecord {
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    const day = dayKey(s.completedAt, DEFAULT_TIMEZONE);
    if (!day.startsWith(`${year}-`)) continue;
    let meters = 0;
    for (const e of s.exercises) {
      if (e.type !== "cardio" || cardioKindOf(e.name) !== "distance") continue;
      for (const set of e.sets) if (set.completed) meters += set.distanceMeters ?? 0;
    }
    byDay.set(day, (byDay.get(day) ?? 0) + meters);
  }
  return [...byDay].map(([day, meters]) => ({ day, meters }));
}

export function totalsOf(record: YearRecord): YearTotals {
  return {
    days: record.length,
    km: record.reduce((sum, r) => sum + r.meters, 0) / 1000,
  };
}

/** 일주일에 N일 → 올해 며칠. 이미 한 날에 남은 기간을 더한다 */
export function daysFromWeekly(perWeek: number, done: number, now: Date): number {
  const left = daysLeft(now);
  const target = done + Math.round((perWeek * left) / 7);
  return clampDays(target, yearOf(now));
}

/** 한 달에 Nkm → 올해 몇 km. 10km 단위로 맞춘다. 0이면 목표 없음 */
export function kmFromMonthly(perMonth: number, doneKm: number, now: Date): number | null {
  if (perMonth <= 0) return null;
  const months = (daysLeft(now) / daysInYear(yearOf(now))) * 12;
  return clampKm(Math.round((doneKm + perMonth * months) / 10) * 10);
}

export function clampDays(days: number, year: number): number {
  return Math.min(daysInYear(year), Math.max(1, Math.round(days)));
}

export function clampKm(km: number): number {
  return Math.min(MAX_DISTANCE_KM, Math.max(1, Math.round(km)));
}

export function progressPercent(done: number, goal: number): number {
  return goal > 0 ? Math.min(100, Math.floor((done / goal) * 100)) : 0;
}

/**
 * 계획보다 며칠 앞섰나(+) 밀렸나(−).
 *
 * 목표를 **정한 날**부터 고르게 간다고 본다. 7월에 정한 사람을 1월부터 재면 정하자마자
 * 수십 일 밀린 사람이 된다. 오늘 몫은 아직 밀린 것이 아니라서 어제까지만 기대한다.
 */
export function daysAhead(goal: YearGoal, record: YearRecord, now: Date): number {
  if (goal.workoutDays === null) return 0;
  const setKey = dayKey(goal.setAt, DEFAULT_TIMEZONE);
  const start = setKey.startsWith(`${goal.year}-`) ? dayOfYear(setKey) : 1;
  const today = dayOfYear(dayKey(now, DEFAULT_TIMEZONE));
  const before = record.filter((r) => dayOfYear(r.day) < start).length;
  const span = daysInYear(goal.year) - start + 1;
  const expected = before + ((goal.workoutDays - before) * (today - start)) / span;
  return record.length - Math.floor(expected);
}

/** 카드의 한 줄. 밀렸다고 혼내지 않고 할 만큼만 말한다 */
export function paceLine(goal: YearGoal, record: YearRecord, now: Date): string {
  if (goal.workoutDays === null) return "";
  if (record.length >= goal.workoutDays) return "올해 운동 일수, 다 채웠어요";
  if (record.length === 0) return "첫날만 찍으면 시작이에요";
  const ahead = daysAhead(goal, record, now);
  if (ahead > 0) return `계획보다 ${ahead}일 앞서 있어요. 미래에서 오셨나요?`;
  if (ahead === 0) return "계획대로 가는 중이에요";
  return `${-ahead}일만 더 하면 계획대로예요`;
}

/** 12.34 → "12.3", 300 → "300" */
export function formatGoalKm(km: number): string {
  return (Math.floor(km * 10) / 10).toLocaleString("ko-KR", { maximumFractionDigits: 1 });
}
