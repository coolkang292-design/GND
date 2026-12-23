// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ insert: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseBrowserClient: () => ({ from: () => ({ insert: db.insert }) }),
}));

import { flushAuthFailure } from "./analytics-events";
import { classifyAuthError, readAuthFailure, rememberAuthFailure } from "./auth-failure";

describe("classifyAuthError", () => {
  it.each([
    [{ name: "AuthRetryableFetchError", status: 0 }, "network"],
    [{ name: "AuthRetryableFetchError", status: 503 }, "network"],
    [{ name: "AuthRefreshDiscardedError", status: 409 }, "network"],
    [new TypeError("Load failed"), "network"],
    [{ name: "AuthApiError", status: 429 }, "rate_limited"],
    // 서버가 토큰을 거절한 것은 연결 문제가 아니다 — network로 뭉개면 영영 다시 시도만 한다
    [{ name: "AuthApiError", status: 400 }, "unknown"],
    [null, "unknown"],
  ])("%o → %s", (error, expected) => {
    expect(classifyAuthError(error)).toBe(expected);
  });
});

describe("flushAuthFailure", () => {
  beforeEach(() => {
    localStorage.clear();
    db.insert.mockReset().mockResolvedValue({ error: null });
  });
  const memo = () =>
    rememberAuthFailure("network", "/record/programs", new Date("2026-12-23T00:10:30Z"));

  it("적힌 실패가 없으면 요청하지 않는다", async () => {
    await flushAuthFailure("me");
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("보내고 나면 지운다", async () => {
    memo();
    await flushAuthFailure("me");
    expect(db.insert).toHaveBeenCalledWith({
      user_id: "me",
      event_name: "auth_check_failed",
      error_code: "network:record@2026-12-23T00:10Z",
    });
    expect(readAuthFailure()).toBeNull();
  });

  it("이미 있는 기록(23505)이면 지우고, 다른 실패면 남겨 둔다", async () => {
    memo();
    db.insert.mockResolvedValue({ error: { code: "08006" } });
    await flushAuthFailure("me");
    expect(readAuthFailure()).not.toBeNull();
    db.insert.mockResolvedValue({ error: { code: "23505" } });
    await flushAuthFailure("me");
    expect(readAuthFailure()).toBeNull();
  });
});
