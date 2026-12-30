import { describe, expect, it } from "vitest";
import { GREETINGS, greetingAt } from "./greeting";

const TZ = "Asia/Seoul";
const at = (hhmm: string) => greetingAt(new Date(`2026-12-30T${hhmm}:00+09:00`), TZ);
const lines = (from: number) => GREETINGS.find((g) => g.from === from)!.lines;

describe("greetingAt", () => {
  it.each([
    ["00:00", 0], ["04:59", 0], ["05:00", 5], ["10:59", 5], ["11:00", 11], ["13:59", 11],
    ["14:00", 14], ["17:59", 14], ["18:00", 18], ["21:59", 18], ["22:00", 22], ["23:59", 22],
  ])("%s에는 %i시 인사말이다", (time, from) => {
    expect(lines(from)).toContain(at(time));
  });

  it("같은 날 같은 시간대에는 바뀌지 않고, 날이 바뀌면 다른 인사말도 나온다", () => {
    expect(at("05:00")).toBe(at("10:59"));
    const week = Array.from({ length: 14 }, (_, d) => greetingAt(new Date(Date.UTC(2026, 11, 1 + d, 0)), TZ));
    expect(new Set(week).size).toBe(2);
  });

  it("지금 있는 곳의 시각을 따른다", () => {
    const now = new Date("2026-12-30T08:00:00+09:00");
    expect(lines(5)).toContain(greetingAt(now, TZ));
    expect(lines(18)).toContain(greetingAt(now, "America/New_York")); // 전날 18시
  });

  it("한 줄에 들어가게 10자를 넘지 않는다", () => {
    for (const line of GREETINGS.flatMap((g) => g.lines)) expect(line.length).toBeLessThanOrEqual(10);
  });
});
