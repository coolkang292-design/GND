import { describe, expect, it } from "vitest";
import { parseSwNavigateMessage } from "./sw-navigate";

describe("parseSwNavigateMessage", () => {
  it("앱 경로를 그대로 돌려준다", () => {
    expect(
      parseSwNavigateMessage({ type: "gnd:navigate", url: "/feed?session=abc" }),
    ).toBe("/feed?session=abc");
  });

  it.each([
    ["다른 type", { type: "x", url: "/feed" }],
    ["url 없음", { type: "gnd:navigate" }],
    ["url이 문자열 아님", { type: "gnd:navigate", url: 1 }],
    ["외부 절대 주소", { type: "gnd:navigate", url: "https://evil.com" }],
    ["프로토콜 상대", { type: "gnd:navigate", url: "//evil.com" }],
    ["역슬래시 우회", { type: "gnd:navigate", url: "/\\evil.com" }],
    ["null", null],
    ["문자열", "gnd:navigate"],
  ])("거른다: %s", (_name, data) => {
    expect(parseSwNavigateMessage(data)).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PENDING_LANDING_CACHE,
  PENDING_LANDING_KEY,
  PENDING_LANDING_TTL_MS,
  isAlreadyAt,
  parsePendingLanding,
} from "./sw-navigate";

/** 2026-12-08 — 알림이 남기는 "가야 할 곳" 쪽지 */
describe("parsePendingLanding", () => {
  const NOW = 1_800_000_000_000;

  it("갓 남긴 쪽지의 목적지를 돌려준다", () => {
    expect(parsePendingLanding({ url: "/feed?session=abc", at: NOW - 3000 }, NOW)).toBe(
      "/feed?session=abc",
    );
  });

  it("오래된 쪽지는 버린다 — 어제 누른 알림이 오늘 앱을 끌고 가면 안 된다", () => {
    expect(
      parsePendingLanding({ url: "/feed", at: NOW - PENDING_LANDING_TTL_MS - 1 }, NOW),
    ).toBeNull();
  });

  it.each([
    ["외부 주소", { url: "https://evil.com", at: NOW }],
    ["프로토콜 상대", { url: "//evil.com", at: NOW }],
    ["역슬래시 우회", { url: "/\\evil.com", at: NOW }],
    ["시각 없음", { url: "/feed" }],
    ["시각이 숫자 아님", { url: "/feed", at: "now" }],
    ["한참 미래", { url: "/feed", at: NOW + 10 * 60 * 1000 }],
    ["null", null],
  ])("거른다: %s", (_name, raw) => {
    expect(parsePendingLanding(raw, NOW)).toBeNull();
  });
});

describe("isAlreadyAt", () => {
  it("지금 주소가 목적지면 또 옮기지 않는다", () => {
    expect(isAlreadyAt("/feed?session=a", "/feed?session=a", "/record")).toBe(true);
  });

  /** 기록 탭은 `?suggest`를 읽자마자 지운다 — 처음 열린 주소로 판단해야 두 번 담기지 않는다 */
  it("처음 열린 주소가 목적지였으면 이미 도착한 것이다", () => {
    expect(isAlreadyAt("/record?suggest=1", "/record", "/record?suggest=1")).toBe(true);
  });

  it("다른 곳에 있으면 옮긴다", () => {
    expect(isAlreadyAt("/feed?session=a", "/record", "/record")).toBe(false);
    expect(isAlreadyAt("/feed?session=a", "/feed?session=b", null)).toBe(false);
  });
});

/** 서비스워커는 이 모듈을 import하지 못한다 — 이름이 갈라지면 쪽지를 아무도 못 읽는다 */
describe("public/sw.js와 쪽지 이름이 같다", () => {
  const sw = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
  it("캐시 이름", () => {
    expect(sw).toContain(`const PENDING_LANDING_CACHE = "${PENDING_LANDING_CACHE}";`);
  });
  it("쪽지 키", () => {
    expect(sw).toContain(`const PENDING_LANDING_KEY = "${PENDING_LANDING_KEY}";`);
  });
  it("알림을 누르면 이동을 시도하기 전에 쪽지부터 남긴다", () => {
    const click = sw.slice(sw.indexOf('addEventListener("notificationclick"'));
    expect(click.indexOf("savePendingLanding(target)")).toBeGreaterThan(-1);
    expect(click.indexOf("savePendingLanding(target)")).toBeLessThan(click.indexOf("matchAll"));
  });
});
