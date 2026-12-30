import { pickByDay } from "@/lib/domain/streak-messages";
import { dayKey, hourOfDay } from "@/lib/domain/time";

/**
 * 홈 인사말 — 뒤에 `, 닉네임님`이 붙는다 (사용자 요청 2026-12-30).
 * `from`시부터 다음 줄 전까지 쓴다. 같은 시간대 안에서는 날마다 하나로 고정된다.
 * ⚠️ 운동을 했는지 모르고 하는 말이다 — "오늘 운동 수고했어요"처럼 단정하지 마라.
 * ⚠️ 한 줄에 들어가야 한다. 10자를 넘기지 마라.
 */
export const GREETINGS: readonly { from: number; lines: string[] }[] = [
  { from: 0, lines: ["고요한 새벽이에요", "아직 깨어 있네요"] },
  { from: 5, lines: ["좋은 아침이에요", "상쾌한 아침이에요"] },
  { from: 11, lines: ["점심 맛있게 드세요", "든든한 점심 드세요"] },
  { from: 14, lines: ["활기찬 오후예요", "좋은 오후예요"] },
  { from: 18, lines: ["좋은 저녁이에요", "오늘도 고생했어요"] },
  { from: 22, lines: ["편안한 밤이에요", "포근한 밤이에요"] },
];

/** `timeZone`은 지금 있는 곳 기준이다 — 인사는 크루와 맞출 "하루"가 아니라 창밖 시각을 따른다 */
export function greetingAt(now: Date, timeZone: string): string {
  const hour = hourOfDay(now, timeZone);
  const slot = GREETINGS.filter((g) => g.from <= hour).pop()!;
  return pickByDay(slot.lines, dayKey(now, timeZone));
}
