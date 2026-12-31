import { describe, expect, it } from "vitest";
import { questPraise } from "./quest-praise";

const back = (today: string, n: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
/** 문구가 날마다 돌아가므로 한 달치를 모두 본다 */
const month = (gaps: number[]) =>
  Array.from({ length: 31 }, (_, i) => {
    const today = `2027-01-${String(i + 1).padStart(2, "0")}`;
    return questPraise(gaps.map((g) => back(today, g)).sort(), today);
  });

describe("questPraise — 실제로 한 일만 칭찬한다", () => {
  it("기록이 없으면 운동했다고 말하지 않는다", () => {
    for (const line of month([])) expect(line).not.toMatch(/\d|해내|운동을 마친/);
  });

  it("이번 주 여러 번 — 지난 7일의 날 수를 정확히 말한다", () => {
    const lines = month([1, 2, 4, 9]);
    for (const line of lines) expect(line).toMatch(/핑계 상대로 3승|7일 중 3일 출석/);
    expect(new Set(lines).size).toBeGreaterThan(1);
  });

  it("이틀뿐이면 '취향이 운동'이라고 비꼬지 않는다", () => {
    for (const line of month([1, 3])) expect(line).toContain("2승");
  });

  it("작심삼일 농담은 나흘 이상 이어 온 사람에게만 한다", () => {
    expect(month([1, 2, 3]).join()).not.toContain("작심삼일");
    expect(month([1, 2, 3, 4]).join()).toContain("벌써 4번째");
  });

  it("한 번 — 언제였는지 말한다", () => {
    for (const line of month([1])) expect(line).toMatch(/^어제/);
    for (const line of month([5])) expect(line).toMatch(/^5일 전/);
  });

  it("짧고 단단하다 — 28자 이내, 느낌표 없음", () => {
    for (const gaps of [[], [1], [6], [1, 2], [1, 2, 3, 4, 5, 6, 7], Array.from({ length: 120 }, (_, i) => i + 8)]) {
      for (const line of month(gaps)) {
        expect(line.length).toBeLessThanOrEqual(28);
        expect(line).not.toContain("!");
      }
    }
  });

  it("어제 운동의 성과가 있으면 그 칭찬이 먼저다. 이틀 뒤에는 다시 꺼내지 않는다", () => {
    const gain = "스쿼트, 지난번보다 5kg 더 들었네요! 나아진 거, 확실히 보여요";
    expect(questPraise(["2027-01-09"], "2027-01-10", gain)).toBe(`어제 ${gain}`);
    expect(questPraise(["2027-01-08"], "2027-01-10", gain)).toMatch(/^2일 전/);
    expect(questPraise(["2027-01-09"], "2027-01-10", null)).toMatch(/^어제/);
  });

  it("오래 쉬었으면 쉰 날을 세지 않고 쌓은 날을 말한다", () => {
    for (const line of month([20, 21, 40])) {
      expect(line).toContain("3일");
      expect(line).not.toMatch(/20일|쉬|쉰/);
    }
  });
});
