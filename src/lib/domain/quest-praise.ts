/**
 * 매일 가는 퀘스트 알림의 첫마디 — **그 사람이 실제로 한 일을 칭찬한다** (사용자 지시 2027-01-01).
 *
 * 칭찬 이론(과정 칭찬)에서 가져온 규칙:
 *  1. 재능("대단한 사람")이 아니라 **한 행동**(이어 옴·시간을 냄·돌아옴)을 말한다.
 *  2. **구체적**이다 — 기록에서 센 숫자를 넣는다. 누구에게나 할 수 있는 빈 칭찬을 하지 않는다.
 *  3. 남과 비교하지 않고, 쉰 날을 탓하지 않는다.
 *  4. **스스로 해냈다**고 돌려준다. "잘했으니 오늘도 해야죠" 같은 압박으로 끝내지 않는다.
 *  5. 유머는 **소파·핑계를** 놀린다. 쉰 사람이나 못 한 날을 놀리지 않는다 (2027-01-01 사용자 지시).
 *  6. **GND 말투 = 느슨하지 않다** (2027-01-01 사용자 지시). 트렌디하게: 짧게 끊고, 사실 먼저, 여유 있게 한마디. 금방 낡는 유행어(밈)는 쓰지 않는다.
 *     28자 이내(어제 성과 칭찬은 예외 — 완료 화면의 말을 그대로 쓴다). 느낌표(!)·"~하셨네요" 같은 늘어지는 말을 쓰지 않는다.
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

/**
 * @param yesterdayGain 어제 운동의 성과 칭찬(`pickGainPraise`). 어제 운동했을 때만 쓴다 —
 *   이틀 뒤에도 꺼내면 같은 말이 날마다 온다.
 */
export function questPraise(
  dayKeys: string[],
  todayKey: string,
  yesterdayGain: string | null = null,
): string {
  const gap = daysSinceLastWorkout(dayKeys, todayKey);
  if (gap === 1 && yesterdayGain) return `어제 ${yesterdayGain}`;
  if (gap === null) {
    return pickByDay(
      [
        "시작할 마음, 이미 장착 완료",
        "핑계는 로그아웃. 첫 마음은 로그인",
      ],
      todayKey,
    );
  }

  const total = dayKeys.length;
  if (gap >= 7) {
    return pickByDay(
      [
        `${total}일 해낸 사람. 클래스는 그대로`,
        `땀 흘린 ${total}일. 환불 불가, 전부 내 것`,
      ],
      todayKey,
    );
  }

  const week = daysInLastWeek(dayKeys, todayKey);
  if (week >= 2) {
    const streak = currentStreak(dayKeys, todayKey);
    const variants = [`최근 7일, 핑계 상대로 ${week}승. 폼 좋네요`];
    // 이틀 한 사람에게 "취향이 운동"은 비꼬는 말로 들린다
    if (week >= 3) variants.push(`7일 중 ${week}일 출석. 이쯤 되면 취향이 운동`);
    // 사흘을 넘겨 이어 온 사람에게만 '작심삼일을 이겼다'가 사실이다
    if (streak >= 4) variants.push(`작심삼일은 스킵. 벌써 ${streak}번째`);
    return pickByDay(variants, todayKey);
  }

  const when = gap === 1 ? "어제" : `${gap}일 전`;
  return pickByDay(
    [
      `${when}, 소파 말고 땀. 그 선택, 힙했어요`,
      `${when} 운동, 끝까지 완료. 이런 게 멋이죠`,
    ],
    todayKey,
  );
}
