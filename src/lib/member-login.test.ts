// @vitest-environment jsdom

import { stringToBase64URL } from "@supabase/ssr";
import { beforeEach, describe, expect, it } from "vitest";

import {
  forgetMemberLogin,
  hadMemberLogin,
  rememberMemberLogin,
  rememberMemberLoginFromCookie,
} from "./member-login";

const encode = (user: object) =>
  "base64-" + stringToBase64URL(JSON.stringify({ access_token: "x", user }));

describe("member-login", () => {
  beforeEach(() => localStorage.clear());

  it("회원이면 남기고, 익명이면 지우고, 모르면 그대로 둔다", () => {
    rememberMemberLogin({ is_anonymous: false });
    expect(hadMemberLogin()).toBe(true);
    rememberMemberLogin({});
    rememberMemberLogin(null);
    expect(hadMemberLogin()).toBe(true);
    rememberMemberLogin({ is_anonymous: true });
    expect(hadMemberLogin()).toBe(false);
  });

  it("스스로 로그아웃하면 지운다", () => {
    rememberMemberLogin({ is_anonymous: false });
    forgetMemberLogin();
    expect(hadMemberLogin()).toBe(false);
  });

  it("쿠키에서 읽는다 — 한글이 들어 있고 순서가 섞인 조각이어도", () => {
    const value = encode({ is_anonymous: false, user_metadata: { name: "헬스장주주" } });
    const cut = Math.floor(value.length / 2);
    rememberMemberLoginFromCookie(
      `other=1; sb-ref-auth-token.1=${value.slice(cut)}; sb-ref-auth-token.0=${value.slice(0, cut)}`,
    );
    expect(hadMemberLogin()).toBe(true);
  });

  it("익명 쿠키·로그인 중 임시 쿠키·깨진 값에는 남기지 않는다", () => {
    rememberMemberLoginFromCookie(`sb-ref-auth-token=${encode({ is_anonymous: true })}`);
    rememberMemberLoginFromCookie("sb-ref-auth-token-code-verifier=base64-abc");
    rememberMemberLoginFromCookie("sb-ref-auth-token=base64-%%%");
    rememberMemberLoginFromCookie("");
    expect(hadMemberLogin()).toBe(false);
  });
});
