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
 *     이름·운동을 뺀 말은 28자 이내(성과 칭찬은 완료 화면의 말을 그대로 쓴다). 느낌표(!)·"~하셨네요" 같은 늘어지는 말을 쓰지 않는다.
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

export type LastWorkout = {
  /** 무엇을 했나 — "스쿼트 80kg 외 2종목" (`describeWorkout`) */
  what: string | null;
  /** 완료 화면의 성과 칭찬 (`pickGainPraise`) */
  gain: string | null;
};

const NAME_MAX = 10;

/**
 * **이름 + 실제로 한 운동**으로 말한다 (사용자 지시 2027-01-01). 주간 목표는 넣지 않는다.
 *
 * @param last 마지막 운동. 못 읽었으면 null — 날 수만으로 말한다
 */
export function questPraise(input: {
  dayKeys: string[];
  todayKey: string;
  nickname?: string | null;
  last?: LastWorkout | null;
}): string {
  const chars = [...(input.nickname ?? "").trim()];
  const name = chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX - 1).join("")}…` : chars.join("");
  const line = praiseLine(input.dayKeys, input.todayKey, input.last ?? null);
  return name ? `${name}님, ${line}` : line;
}

function praiseLine(dayKeys: string[], todayKey: string, last: LastWorkout | null): string {
  const gap = daysSinceLastWorkout(dayKeys, todayKey);
  if (gap === null) {
    // 기록이 없다 — 운동이 아니라 **가입하고 마음먹은 선택**을 알아준다(과정·자율성 칭찬)
    return pickByDay(
      [
        "시작할 마음, 이미 장착 완료",
        "핑계는 로그아웃. 첫 마음은 로그인",
        "해보기로 한 것, 그게 제일 큰 한 걸음",
        "남이 시킨 거 아니죠. 직접 고른 시작, 멋져요",
      ],
      todayKey,
    );
  }
  // 성과는 어제 것만 — 이틀 뒤에도 꺼내면 같은 말이 날마다 온다
  if (gap === 1 && last?.gain) return `어제 ${last.gain}`;

  const what = last?.what ?? null;
  const total = dayKeys.length;
  if (gap >= 7) {
    // 며칠 쉬었는지는 말하지 않는다
    return pickByDay(
      what
        ? [
            `${what} 해낸 사람. 클래스는 그대로`,
            `${what}까지, 땀 흘린 ${total}일. 환불 불가, 전부 내 것`,
          ]
        : [`${total}일 해낸 사람. 클래스는 그대로`, `땀 흘린 ${total}일. 환불 불가, 전부 내 것`],
      todayKey,
    );
  }

  const when = gap === 1 ? "어제" : `${gap}일 전`;
  const did = what ? `${when} ${what}` : `${when} 운동`;
  const variants = [
    `${did}. 소파 말고 땀, 그 선택 힙했어요`,
    `${did}, 직접 해낸 거죠. 이런 게 멋이에요`,
  ];
  const week = daysInLastWeek(dayKeys, todayKey);
  if (week >= 2) variants.push(`${did}. 최근 7일, 핑계 상대로 ${week}승`);
  // 이틀 한 사람에게 "이쯤이면 취향"은 비꼬는 말로 들린다
  if (week >= 3) variants.push(`${did}. 7일 중 ${week}일 출석, 이쯤이면 취향`);
  // 사흘을 넘겨 이어 온 사람에게만 '작심삼일을 이겼다'가 사실이다
  const streak = currentStreak(dayKeys, todayKey);
  if (streak >= 4) variants.push(`${did}. 작심삼일은 스킵, 벌써 ${streak}번째`);
  return pickByDay(variants, todayKey);
}
