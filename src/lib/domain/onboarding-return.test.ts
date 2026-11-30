// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  ONBOARDING_INVITE_PATH,
  consumeOnboardingReturn,
  onboardingReturnPath,
  rememberOnboardingReturn,
} from "./onboarding-return";

beforeEach(() => localStorage.clear());

describe("온보딩 → 카카오 연결 → 돌아올 곳 (2026-12-01)", () => {
  it("챌린지 만들기만 받는다 — 다른 주소는 열린 리다이렉트라 버린다", () => {
    expect(onboardingReturnPath(ONBOARDING_INVITE_PATH)).toBe("/challenge?create=1");
    for (const bad of ["https://evil.com", "//evil.com", "/account", "/challenge", "/challenge?create=1&x=1", "", null, undefined]) {
      expect(onboardingReturnPath(bad)).toBeNull();
    }
  });

  it("맡긴 값은 한 번 꺼내면 사라진다 — 나중의 상관없는 연결을 가로채지 않게", () => {
    rememberOnboardingReturn(ONBOARDING_INVITE_PATH);
    expect(consumeOnboardingReturn()).toBe("/challenge?create=1");
    expect(consumeOnboardingReturn()).toBeNull();
  });

  it("null을 맡기면 남아 있던 값을 치운다", () => {
    rememberOnboardingReturn(ONBOARDING_INVITE_PATH);
    rememberOnboardingReturn(null);
    expect(consumeOnboardingReturn()).toBeNull();
  });

  it("저장소에 누가 이상한 값을 넣어 둬도 따라가지 않는다", () => {
    localStorage.setItem("gnd.onboarding-return", "https://evil.com");
    expect(consumeOnboardingReturn()).toBeNull();
  });
});
