/**
 * 매일 가는 퀘스트 알림의 첫마디 — **그 사람이 실제로 한 일을 칭찬한다** (사용자 지시 2027-01-01).
 *
 * 칭찬 이론(과정 칭찬)에서 가져온 규칙:
 *  1. 재능("대단한 사람")이 아니라 **한 행동**(이어 옴·시간을 냄·돌아옴)을 말한다.
 *  2. **구체적**이다 — 기록에서 센 숫자를 넣는다. 누구에게나 할 수 있는 빈 칭찬을 하지 않는다.
 *  3. 남과 비교하지 않고, 쉰 날을 탓하지 않는다.
 *  4. **스스로 해냈다**고 돌려준다. "잘했으니 오늘도 해야죠" 같은 압박으로 끝내지 않는다.
 *  5. 유머는 **소파·핑계를** 놀린다. 쉰 사람이나 못 한 날을 놀리지 않는다 (2027-01-01 사용자 지시).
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
        "제일 무거운 건 덤벨이 아니라 첫 마음인데, 그걸 드셨네요",
        "소파가 서운해하겠어요. 시작할 마음을 먹으셨잖아요",
      ],
      todayKey,
    );
  }

  const total = dayKeys.length;
  if (gap >= 7) {
    return pickByDay(
      [
        `${total}일을 해낸 몸이에요. 근육도 주인 얼굴은 기억한대요`,
        `땀 흘린 ${total}일은 환불도 반품도 안 돼요. 전부 내 거예요`,
      ],
      todayKey,
    );
  }

  const week = daysInLastWeek(dayKeys, todayKey);
  if (week >= 2) {
    const streak = currentStreak(dayKeys, todayKey);
    const variants = [`최근 7일, 핑계 상대로 ${week}승! 직접 따낸 승리예요`];
    // 이틀 한 사람에게 "얼굴 잊겠어요"는 비꼬는 말로 들린다
    if (week >= 3) variants.push(`7일 중 ${week}일 출석! 소파가 얼굴 잊겠어요`);
    // 사흘을 넘겨 이어 온 사람에게만 '작심삼일을 이겼다'가 사실이다
    if (streak >= 4) variants.push(`작심삼일이 뭐였죠? 벌써 ${streak}번째 이어 오셨어요`);
    return pickByDay(variants, todayKey);
  }

  const when = gap === 1 ? "어제" : `${gap}일 전`;
  return pickByDay(
    [
      `${when} 소파의 유혹을 뿌리치고 끝까지 해내셨어요`,
      `${when}의 나, 좀 멋있었어요. 핑계 대신 운동을 골랐거든요`,
    ],
    todayKey,
  );
}
