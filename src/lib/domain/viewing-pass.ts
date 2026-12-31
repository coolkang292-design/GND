/**
 * 이번 주 운동일 계산. 홈 주간 칸과 관리자 통계가 쓴다.
 *
 * 5일을 채우면 남의 성과를 보던 꾸준왕 열람권·챌린지 성과 열람은 화면에서 지웠다
 * (사용자 지시 2026-12-31). `KING_DAYS`는 관리자 화면의 지난 통계에만 남아 있다.
 */

import { dayKey, weekRange } from "./time";

export const KING_DAYS = 5;

/** 이번 주(tz 월요일 시작) 고유 운동일 dayKey 목록과 5일째 달성 순간 */
export function weekWorkoutDays(
  completedAts: Date[],
  now: Date,
  timeZone: string,
): { days: string[]; fifthAt: Date | null } {
  const { start, end } = weekRange(now, timeZone);
  const inWeek = completedAts
    .filter((d) => d >= start && d < end)
    .sort((a, b) => a.getTime() - b.getTime());

  const seen = new Set<string>();
  let fifthAt: Date | null = null;
  for (const instant of inWeek) {
    const key = dayKey(instant, timeZone);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size === KING_DAYS && !fifthAt) fifthAt = instant;
  }
  return { days: [...seen].sort(), fifthAt };
}
