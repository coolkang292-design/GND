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

  it("이번 주 여러 번 — 지난 7일의 날 수나 이어 온 횟수를 정확히 말한다", () => {
    const lines = month([1, 2, 4, 9]);
    for (const line of lines) expect(line).toMatch(/7일 중 3일|일주일에 3번|^3번째/);
    expect(new Set(lines).size).toBeGreaterThan(1);
  });

  it("한 번 — 언제였는지 말한다", () => {
    for (const line of month([1])) expect(line).toMatch(/^어제/);
    for (const line of month([5])) expect(line).toMatch(/^5일 전/);
  });

  it("오래 쉬었으면 쉰 날을 세지 않고 쌓은 날을 말한다", () => {
    for (const line of month([20, 21, 40])) {
      expect(line).toContain("3일");
      expect(line).not.toMatch(/20일|쉬|쉰/);
    }
  });
});
