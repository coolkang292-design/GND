/**
 * 매일 가는 퀘스트 알림의 첫마디 — **그 사람이 실제로 한 일을 칭찬한다** (사용자 지시 2027-01-01).
 *
 * 칭찬 이론(과정 칭찬)에서 가져온 규칙:
 *  1. 재능("대단한 사람")이 아니라 **한 행동**(이어 옴·시간을 냄·돌아옴)을 말한다.
 *  2. **구체적**이다 — 기록에서 센 숫자를 넣는다. 누구에게나 할 수 있는 빈 칭찬을 하지 않는다.
 *  3. 남과 비교하지 않고, 쉰 날을 탓하지 않는다.
 *  4. **스스로 해냈다**고 돌려준다. "잘했으니 오늘도 해야죠" 같은 압박으로 끝내지 않는다.
 *
 * ⚠️ 숫자는 사실만. 기록이 없는 사람에게는 운동을 칭찬하지 않는다(거짓 금지).
 */
import { pickByDay } from "./streak-messages";
import { currentStreak, daysSinceLastWorkout } from "./streak";

/** 오늘을 뺀 지난 7일 중 운동한 날 수 */
function daysInLastWeek(dayKeys: string[], todayKey: string): number {
  return dayKeys.filter((key) => {
    const gap = daysSinceLastWorkout([key], todayKey);
    return gap !== null && gap >= 1 && gap <= 7;
  }).length;
}

/** @param dayKeys 운동한 날 목록 (`workoutDayKeys` 결과 — 중복 없음) */
export function questPraise(dayKeys: string[], todayKey: string): string {
  const gap = daysSinceLastWorkout(dayKeys, todayKey);
  if (gap === null) {
    return pickByDay(
      [
        "운동하려고 마음먹은 것, 그게 첫걸음이에요",
        "시작할 자리를 직접 만드셨어요",
      ],
      todayKey,
    );
  }

  const total = dayKeys.length;
  if (gap >= 7) {
    return pickByDay(
      [
        `지금까지 ${total}일, 직접 시간을 내서 해내셨어요`,
        `땀 흘린 ${total}일은 사라지지 않아요. 직접 쌓으신 거예요`,
      ],
      todayKey,
    );
  }

  const week = daysInLastWeek(dayKeys, todayKey);
  if (week >= 2) {
    const streak = currentStreak(dayKeys, todayKey);
    const variants = [
      `지난 7일 중 ${week}일이나 시간을 내셨어요`,
      `일주일에 ${week}번, 스스로 만든 꾸준함이에요`,
    ];
    // 연속은 끊기지 않았을 때만 말한다
    if (streak >= 3) variants.push(`${streak}번째 운동일까지 직접 이어 오셨어요`);
    return pickByDay(variants, todayKey);
  }

  const when = gap === 1 ? "어제" : `${gap}일 전`;
  return pickByDay(
    [
      `${when} 시간을 내서 끝까지 해내셨어요`,
      `${when} 운동을 마친 것, 직접 해낸 일이에요`,
    ],
    todayKey,
  );
}
