import { describe, expect, it } from "vitest";
import {
  PRIVACY_HINTS,
  PRIVACY_POLICY_VERSION,
  SIGNUP_CONSENT_KINDS,
  signupConsentRows,
} from "./privacy-notice";

describe("가입 동의 기록 (0155)", () => {
  it("만 14세 확인과 처리방침 안내 확인, 두 줄을 같은 버전으로 만든다", () => {
    expect(signupConsentRows("u1")).toEqual([
      { user_id: "u1", kind: "age_14_plus", version: PRIVACY_POLICY_VERSION },
      { user_id: "u1", kind: "privacy_notice", version: PRIVACY_POLICY_VERSION },
    ]);
  });

  it("종류는 DB check 제약과 같다 — 갈리면 insert가 통째로 실패한다", () => {
    expect([...SIGNUP_CONSENT_KINDS]).toEqual(["age_14_plus", "privacy_notice"]);
  });

  it("버전은 YYYY-MM-DD 형식이고 DB 길이 제한(32) 안이다", () => {
    expect(PRIVACY_POLICY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("순간 안내 문구 (Phase B, 2026-12-02)", () => {
  it("다섯 곳 모두 있고 한 줄(60자) 안이다 — 길면 아무도 안 읽는다", () => {
    expect(Object.keys(PRIVACY_HINTS).sort()).toEqual(
      ["linkAccount", "profilePhoto", "proofPhoto", "publicRecruit", "push"],
    );
    for (const text of Object.values(PRIVACY_HINTS)) expect(text.length).toBeLessThanOrEqual(60);
  });
});
