import { describe, expect, it } from "vitest";
import { KING_DAYS, weekWorkoutDays } from "./viewing-pass";

const TZ = "Asia/Seoul";
const d = (iso: string) => new Date(iso);
// 이번 주: 2026-07-13(월) 00:00 KST ~ / now 기본값: 금요일 저녁
const NOW = d("2026-07-17T19:00:00+09:00");

describe("weekWorkoutDays — 이번 주(월요일 시작) 고유 운동일", () => {
  it("빈 입력 → 0일, fifthAt 없음", () => {
    expect(weekWorkoutDays([], NOW, TZ)).toEqual({ days: [], fifthAt: null });
  });

  it("하루 2세션은 1일로 센다", () => {
    const r = weekWorkoutDays(
      [d("2026-07-14T07:00:00+09:00"), d("2026-07-14T21:00:00+09:00")],
      NOW,
      TZ,
    );
    expect(r.days).toEqual(["2026-07-14"]);
  });

  it("지난 주 세션은 제외 — 월요일 00:00 KST 직전은 지난 주", () => {
    const r = weekWorkoutDays(
      [d("2026-07-12T14:59:59Z"), d("2026-07-12T15:00:00Z")], // KST 일 23:59:59 / 월 00:00
      NOW,
      TZ,
    );
    expect(r.days).toEqual(["2026-07-13"]);
  });

  it("5번째 고유 날짜의 '첫' 세션 시각이 fifthAt", () => {
    const r = weekWorkoutDays(
      [
        d("2026-07-13T08:00:00+09:00"),
        d("2026-07-14T08:00:00+09:00"),
        d("2026-07-15T08:00:00+09:00"),
        d("2026-07-16T08:00:00+09:00"),
        d("2026-07-17T06:00:00+09:00"), // 5일째 첫 세션 ← fifthAt
        d("2026-07-17T20:00:00+09:00"),
      ],
      NOW,
      TZ,
    );
    expect(r.days).toHaveLength(KING_DAYS);
    expect(r.fifthAt).toEqual(d("2026-07-17T06:00:00+09:00"));
  });
});
