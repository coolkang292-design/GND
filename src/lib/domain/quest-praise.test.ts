import { describe, expect, it } from "vitest";
import { questPraise, type LastWorkout } from "./quest-praise";

const back = (today: string, n: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const WHAT = "스쿼트 80kg 외 2종목";
/** 문구가 날마다 돌아가므로 한 달치를 모두 본다 */
const month = (gaps: number[], last: LastWorkout | null = { what: WHAT, gain: null }, nickname: string | null = null) =>
  Array.from({ length: 31 }, (_, i) => {
    const todayKey = `2027-01-${String(i + 1).padStart(2, "0")}`;
    return questPraise({ dayKeys: gaps.map((g) => back(todayKey, g)).sort(), todayKey, last, nickname });
  });

describe("questPraise — 이름과 실제로 한 운동으로 칭찬한다", () => {
  it("이름을 부르고, 길면 줄이고, 없으면 뺀다", () => {
    for (const line of month([1], undefined, "민수")) expect(line).toMatch(/^민수님, 어제 스쿼트 80kg/);
    for (const line of month([], null, "가나다라마바사아자차카")) expect(line).toMatch(/^가나다라마바사아자…님, /);
    for (const line of month([1], undefined, "  ")) expect(line).toMatch(/^어제/);
  });

  it("운동한 적이 있으면 날마다 그 운동을 말한다", () => {
    for (const gaps of [[1], [3], [1, 2, 4], [1, 2, 3, 4, 5], [20, 21]]) {
      for (const line of month(gaps)) expect(line).toContain(WHAT);
    }
  });

  it("언제 했는지 정확히 말한다", () => {
    for (const line of month([1])) expect(line).toMatch(/^어제/);
    for (const line of month([5])) expect(line).toMatch(/^5일 전/);
  });

  it("기록이 없으면 운동했다고 말하지 않는다", () => {
    const lines = month([], null);
    for (const line of lines) expect(line).not.toMatch(/\d|해내|해낸|어제|운동을 마친/);
    expect(new Set(lines).size).toBeGreaterThan(2);
  });

  it("날 수와 농담은 사실일 때만 한다", () => {
    expect(month([1, 2, 4, 9]).join()).toMatch(/핑계 상대로 3승/);
    expect(month([1, 2, 4, 9]).join()).toMatch(/7일 중 3일 출석/);
    expect(month([1, 3]).join()).not.toContain("취향");
    expect(month([1, 2, 3]).join()).not.toContain("작심삼일");
    expect(month([1, 2, 3, 4]).join()).toContain("벌써 4번째");
  });

  it("오래 쉬었으면 며칠 쉬었는지 말하지 않는다", () => {
    for (const line of month([20, 21, 40])) expect(line).not.toMatch(/20일|쉬|쉰/);
  });

  it("운동을 못 읽어도 말이 된다", () => {
    for (const gaps of [[1], [3], [1, 2, 3, 4], [20]]) {
      for (const line of month(gaps, null)) expect(line).not.toMatch(/null|undefined|  /);
    }
  });

  it("짧고 단단하다 — 운동 이름을 뺀 말은 28자 이내, 느낌표 없음", () => {
    for (const gaps of [[], [1], [6], [1, 2], [1, 2, 3, 4, 5, 6, 7], Array.from({ length: 120 }, (_, i) => i + 8)]) {
      for (const line of month(gaps)) {
        expect(line.replace(WHAT, "").length).toBeLessThanOrEqual(28);
        expect(line).not.toContain("!");
      }
    }
  });

  it("어제 성과가 있으면 그 칭찬이 먼저다. 이틀 뒤에는 다시 꺼내지 않는다", () => {
    const last = { what: WHAT, gain: "스쿼트, 지난번보다 5kg 더 들었네요! 나아진 거, 확실히 보여요" };
    for (const line of month([1], last)) expect(line).toBe(`어제 ${last.gain}`);
    for (const line of month([2], last)) expect(line).toMatch(/^2일 전 스쿼트 80kg/);
  });
});
