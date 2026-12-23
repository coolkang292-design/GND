// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

import { AuthProvider, useAuth } from "./auth-provider";

vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseBrowserClient: vi.fn(),
}));

const nav = vi.hoisted(() => ({ pathname: "/home" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

type AuthChangeHandler = (
  event: string,
  session: { user: { id: string } } | null,
) => void;

type FakeAuth = {
  getSession: ReturnType<typeof vi.fn>;
  getUser: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
  signInAnonymously: ReturnType<typeof vi.fn>;
  onAuthStateChange: ReturnType<typeof vi.fn>;
};

/** 마지막으로 등록된 onAuthStateChange 콜백 — 테스트에서 직접 쏘기 위해 붙든다 */
let emitAuthChange: AuthChangeHandler = () => {};

function stubSupabase(overrides: Partial<FakeAuth> = {}): FakeAuth {
  const auth: FakeAuth = {
    getSession: vi.fn(async () => ({ data: { session: null } })),
    getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    signInAnonymously: vi.fn(async () => ({
      data: { user: { id: "fresh-anon-id" } },
      error: null,
    })),
    onAuthStateChange: vi.fn((handler: AuthChangeHandler) => {
      emitAuthChange = handler;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    ...overrides,
  };
  vi.mocked(getSupabaseBrowserClient).mockReturnValue(
    { auth } as unknown as ReturnType<typeof getSupabaseBrowserClient>,
  );
  return auth;
}

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe("AuthProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.pathname = "/home";
  });

  // 로그아웃의 핵심 보증. 이게 없으면 로그아웃 직후 provider가 곧바로 새 익명
  // 계정을 만들어 ① 사용자는 로그아웃이 아니라 **다른 사람**이 되고
  // ② 로그아웃할 때마다 운영 DB에 프로필 없는 유령 계정이 쌓인다.
  it("never issues an anonymous account on the login screen", async () => {
    nav.pathname = "/login";
    const auth = stubSupabase();

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(result.current.userId).toBeNull();
    expect(result.current.error).toBeNull();
  });

  /**
   * ⚠️⚠️ 제공자에서 돌아오는 중에는 세션이 **아직 없는 것이 정상**이다.
   * 여기서 익명 계정을 발급하면 코드 교환이 실패한 순간(만료·재사용·PKCE
   * verifier 없음) 사용자가 조용히 새 익명 계정이 되고, 더 나쁘게는
   * `/auth/callback`의 `if (!session && code)` 가드가 **그 익명 세션을 보고
   * 교환을 통째로 건너뛴다** — 구글로 로그인했는데 빈 계정으로 온보딩에 떨어져
   * 원래 기록과 갈린다. `signInWithOAuth`/`linkIdentity`를 뒤바꿨을 때와 같은
   * 종류의 사고인데 조용해서 더 위험하다.
   */
  it("never issues an anonymous account on the auth callback", async () => {
    nav.pathname = "/auth/callback";
    const auth = stubSupabase();

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(result.current.userId).toBeNull();
  });

  it("still shows an existing session on the login screen", async () => {
    nav.pathname = "/login";
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: "existing-id" } } },
      })),
      getUser: vi.fn(async () => ({
        data: { user: { id: "existing-id" } },
        error: null,
      })),
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.userId).toBe("existing-id");
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("signs in anonymously when there is no session", async () => {
    const auth = stubSupabase();

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
    expect(result.current.userId).toBe("fresh-anon-id");
    expect(result.current.error).toBeNull();
  });

  it("keeps a session whose user still exists on the server", async () => {
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: "existing-id" } } },
      })),
      getUser: vi.fn(async () => ({
        data: { user: { id: "existing-id" } },
        error: null,
      })),
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.userId).toBe("existing-id");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("discards a ghost session for a deleted user and signs in fresh", async () => {
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: "deleted-id" } } },
      })),
      getUser: vi.fn(async () => ({
        data: { user: null },
        error: { status: 403, message: "User from sub claim does not exist" },
      })),
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
    expect(result.current.userId).toBe("fresh-anon-id");
    expect(result.current.error).toBeNull();
  });

  it("keeps the local session when the server check fails for other reasons", async () => {
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: "offline-id" } } },
      })),
      getUser: vi.fn(async () => ({
        data: { user: null },
        error: { status: 500, message: "fetch failed" },
      })),
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.userId).toBe("offline-id");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });
});

describe("AuthProvider — 로그인으로 계정이 바뀔 때", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // 이 구독이 없으면 /login에서 로그인해도 provider가 이전 익명 userId를
  // 계속 들고 있어, 화면이 남의 빈 계정을 조회하고 온보딩으로 튕긴다.
  it("SIGNED_IN 이벤트가 오면 userId를 새 계정으로 바꾼다", async () => {
    stubSupabase();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.userId).toBe("fresh-anon-id");

    act(() => {
      emitAuthChange("SIGNED_IN", { user: { id: "real-account-id" } });
    });

    await waitFor(() => expect(result.current.userId).toBe("real-account-id"));
    expect(result.current.loading).toBe(false);
  });

  it("같은 계정 이벤트가 반복돼도 상태를 흔들지 않는다", async () => {
    stubSupabase();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    const before = result.current;

    act(() => {
      emitAuthChange("TOKEN_REFRESHED", { user: { id: "fresh-anon-id" } });
    });

    expect(result.current).toBe(before);
  });
});

/**
 * **설치본(홈 화면 앱)의 첫 실행** — 계정 분리를 막는 안전핀.
 *
 * ⚠️ iOS는 홈 화면 앱과 사파리의 저장소가 갈려서, 사파리에서 로그인해 두고
 *    설치해도 설치본은 **세션 없이** 처음 열린다. 여기서 익명 계정을 발급하면
 *    그 사람은 새 사람이 되고 온보딩으로 밀려나 `identity_already_exists`
 *    막다른 길에 앉는다. 그래서 `/login`으로 보낸다.
 */
describe("AuthProvider — 설치본 첫 실행", () => {
  const assign = vi.fn();
  let realLocation: Location;

  function setStandalone(on: boolean) {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (q: string) => ({
        matches: on && q.includes("standalone"),
        media: q,
      }),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    nav.pathname = "/record";
    realLocation = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { pathname: "/record", search: "", assign },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: realLocation,
    });
    setStandalone(false);
  });

  it("⚠️ 설치본에서 세션이 없으면 익명 계정을 만들지 않고 /login으로 보낸다", async () => {
    setStandalone(true);
    const auth = stubSupabase();

    renderHook(() => useAuth(), { wrapper });

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/login?from=installed"),
    );
    // 이게 핵심이다 — 발급됐다면 그 사람은 이미 남이 됐다
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("설치본이라도 세션이 있으면 그대로 쓴다 — 안드로이드는 로그인이 유지된다", async () => {
    setStandalone(true);
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: "kept-id" } } },
      })),
      getUser: vi.fn(async () => ({
        data: { user: { id: "kept-id" } },
        error: null,
      })),
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.userId).toBe("kept-id"));
    expect(assign).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("⚠️ /onboarding은 예외 — 여기서도 되돌리면 두 화면이 서로를 가리키며 갇힌다", async () => {
    setStandalone(true);
    nav.pathname = "/onboarding";
    const auth = stubSupabase();

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(assign).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
  });

  it("브라우저 탭(설치본 아님)에서는 예전처럼 익명 계정을 발급한다", async () => {
    setStandalone(false);
    const auth = stubSupabase();

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(assign).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
    expect(result.current.userId).toBe("fresh-anon-id");
  });
});

/**
 * **"아직"과 "실패"를 섞지 않는다** (2026-12-23, "익명 인증에 실패했어요" 신고).
 *
 * 진짜 supabase-js는 구독하는 순간 `INITIAL_SESSION`을 쏘고, 세션이 없으면(또는 갱신에
 * 실패하면) 그 값이 **null**이다. 옛 코드는 그 null을 "발급이 끝났는데 계정이 없다"로 읽어
 * 가입이 진행되는 동안 실패 문구를 그렸다. 위쪽 테스트들의 가짜 구독은 아무것도 안 쏴서
 * 이걸 다섯 달 동안 못 잡았다 — 여기서는 진짜처럼 쏜다.
 */
describe("AuthProvider — 확인이 끝나기 전에는 실패라고 말하지 않는다", () => {
  const retryable = {
    name: "AuthRetryableFetchError",
    status: 0,
    message: "Failed to fetch",
  };

  function emitsInitialNull() {
    return vi.fn((handler: AuthChangeHandler) => {
      emitAuthChange = handler;
      queueMicrotask(() => handler("INITIAL_SESSION", null));
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
  }

  /** 화면이 실제로 받은 상태를 전부 모은다 — 잠깐 스친 실패도 잡으려고 */
  function renderRecording() {
    const seen: { loading: boolean; userId: string | null }[] = [];
    const hook = renderHook(
      () => {
        const auth = useAuth();
        seen.push({ loading: auth.loading, userId: auth.userId });
        return auth;
      },
      { wrapper },
    );
    const sawFailure = () => seen.some((s) => !s.loading && s.userId === null);
    return { ...hook, sawFailure };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    nav.pathname = "/record";
  });

  afterEach(() => vi.useRealTimers());

  it("⚠️ 가입이 끝나기 전에 온 INITIAL_SESSION(null)은 실패가 아니다", async () => {
    let finish: (v: unknown) => void = () => {};
    stubSupabase({
      onAuthStateChange: emitsInitialNull(),
      signInAnonymously: vi.fn(() => new Promise((r) => (finish = r))),
    });
    const { result, sawFailure } = renderRecording();

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.loading).toBe(true);

    await act(async () => finish({ data: { user: { id: "new-id" } }, error: null }));
    await waitFor(() => expect(result.current.userId).toBe("new-id"));
    expect(sawFailure()).toBe(false);
  });

  it("⚠️ 유령 세션을 지울 때 오는 SIGNED_OUT도 실패로 비치지 않는다", async () => {
    stubSupabase({
      // 진짜 순서대로: 저장된 (죽은) 계정이 먼저 이벤트로 온다
      onAuthStateChange: vi.fn((handler: AuthChangeHandler) => {
        emitAuthChange = handler;
        handler("INITIAL_SESSION", { user: { id: "deleted-id" } });
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: "deleted-id" } } },
      })),
      getUser: vi.fn(async () => ({
        data: { user: null },
        error: { status: 403, message: "gone" },
      })),
      signOut: vi.fn(async () => {
        emitAuthChange("SIGNED_OUT", null);
        return { error: null };
      }),
    });
    const { result, sawFailure } = renderRecording();
    await waitFor(() => expect(result.current.userId).toBe("fresh-anon-id"));
    expect(sawFailure()).toBe(false);
  });

  // 이게 가장 중요하다 — 발급했다면 기존 회원의 저장된 계정이 빈 계정으로 덮인다.
  it("⚠️⚠️ 갱신이 연결 문제로 실패하면 새 계정을 만들지 않는다", async () => {
    const auth = stubSupabase({
      onAuthStateChange: emitsInitialNull(),
      getSession: vi.fn(async () => ({ data: { session: null }, error: retryable })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(result.current.userId).toBeNull();
    expect(result.current.error).toBe("network");
  });

  it("다른 탭과 갱신이 겹치면 바뀐 로그인을 다시 읽는다 — 새 계정을 만들지 않는다", async () => {
    const auth = stubSupabase({
      getSession: vi
        .fn()
        .mockResolvedValueOnce({
          data: { session: null },
          error: { name: "AuthRefreshDiscardedError", message: "discarded" },
        })
        .mockResolvedValue({
          data: { session: { user: { id: "member-id" } } },
          error: null,
        }),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.userId).toBe("member-id"));
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("연결이 돌아와 토큰이 갱신되면 원래 계정으로 회복한다", async () => {
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({ data: { session: null }, error: retryable })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("network"));

    act(() => emitAuthChange("TOKEN_REFRESHED", { user: { id: "member-id" } }));
    expect(result.current.userId).toBe("member-id");
    expect(result.current.error).toBeNull();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("가입 요청이 실패하면 분류된 이유를 주고, 다시 시도하면 회복한다", async () => {
    const signInAnonymously = vi
      .fn()
      .mockResolvedValueOnce({ data: { user: null }, error: retryable })
      .mockResolvedValueOnce({ data: { user: { id: "second-try" } }, error: null });
    stubSupabase({ signInAnonymously });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("network"));

    act(() => result.current.retry());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.userId).toBe("second-try"));
    expect(signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it("가입 제한(429)은 따로 분류한다", async () => {
    stubSupabase({
      signInAnonymously: vi.fn(async () => ({
        data: { user: null },
        error: { name: "AuthApiError", status: 429, message: "rate" },
      })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("rate_limited"));
  });

  it("너무 오래 걸리면 알려 주되, 다시 시도해도 계정을 두 개 만들지 않는다", async () => {
    vi.useFakeTimers();
    let finish: (v: unknown) => void = () => {};
    const signInAnonymously = vi.fn(() => new Promise((r) => (finish = r)));
    stubSupabase({ signInAnonymously });
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    expect(result.current.loading).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(result.current.error).toBe("network");

    act(() => result.current.retry());
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(signInAnonymously).toHaveBeenCalledOnce();

    await act(async () => finish({ data: { user: { id: "late-id" } }, error: null }));
    expect(result.current.userId).toBe("late-id");
    expect(result.current.error).toBeNull();
  });

  it("확인이 끝난 뒤의 SIGNED_OUT은 로그인 풀림으로 반영한다", async () => {
    stubSupabase();
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.userId).toBe("fresh-anon-id"));
    act(() => emitAuthChange("SIGNED_OUT", null));
    expect(result.current.userId).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("실패를 기기에 적어 둔다 — 화면 첫 칸만, 초대 코드는 안 남긴다", async () => {
    nav.pathname = "/invite/GND-SECRET";
    stubSupabase({
      signInAnonymously: vi.fn(async () => ({
        data: { user: null },
        error: retryable,
      })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("network"));
    const saved = localStorage.getItem("gnd:auth-failure") ?? "";
    expect(saved).toMatch(/^network:invite@\d{4}-\d\d-\d\dT\d\d:\d\dZ$/);
    expect(saved).not.toContain("SECRET");
  });
});

describe("AuthProvider — 저장된 로그인을 못 읽었을 때의 다시 시도", () => {
  let realLocation: Location;
  const reload = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    nav.pathname = "/record";
    realLocation = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { pathname: "/record", search: "", reload },
    });
    stubSupabase({
      getSession: vi.fn(async () => ({
        data: { session: null },
        error: { name: "AuthRetryableFetchError", status: 0, message: "x" },
      })),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: realLocation,
    });
  });

  it("서버에 닿으면 페이지를 새로 연다 — 같은 페이지에서는 60초간 옛 실패만 돌아온다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true })));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("network"));
    act(() => result.current.retry());
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it("⚠️ 아직 끊겨 있으면 새로 열지 않는다 — 설치본이 브라우저 오류 화면에 갇힌다", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("network"));
    act(() => result.current.retry());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(reload).not.toHaveBeenCalled();
    expect(result.current.error).toBe("network");
  });
});

/**
 * **회원의 로그인이 거절되면 새 계정을 만들지 않는다** (2026-12-23).
 *
 * 진짜 supabase-js는 거절당한 세션을 지운 뒤 `{ session: null }`만 준다 — 오류도 없다.
 * 그래서 처음 온 사람과 구별할 단서는 `gnd:member-login`뿐이다.
 */
describe("AuthProvider — 회원의 로그인이 풀렸을 때", () => {
  const KEY = "gnd:member-login";
  const member = { id: "member-id", is_anonymous: false };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    nav.pathname = "/record";
  });
  afterEach(() => {
    localStorage.clear();
    document.cookie = "sb-ref-auth-token=; max-age=0";
  });

  it("⚠️⚠️ 새 익명 계정을 만들지 않고 '로그인이 풀렸다'로 끝낸다", async () => {
    localStorage.setItem(KEY, "1");
    const auth = stubSupabase();
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(result.current.userId).toBeNull();
    expect(result.current.error).toBeNull(); // null = AuthFailureNotice가 "로그인이 풀렸어요"
    expect(localStorage.getItem("gnd:auth-failure")).toContain("signed_out:record@");
  });

  it("표시가 없던 회원도 쿠키를 보고 막는다", async () => {
    document.cookie = `sb-ref-auth-token=base64-${btoa(JSON.stringify({ user: member })).replace(/=+$/, "")}`;
    const auth = stubSupabase();
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("로그인된 회원을 보면 표시를 남긴다", async () => {
    stubSupabase({
      getSession: vi.fn(async () => ({ data: { session: { user: member } } })),
      getUser: vi.fn(async () => ({ data: { user: member }, error: null })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => emitAuthChange("INITIAL_SESSION", { user: member }));
    await waitFor(() => expect(result.current.userId).toBe("member-id"));
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it("서버에서 세션이 끊긴 것(AuthSessionMissingError, 400)도 로그인이 풀린 것이다", async () => {
    localStorage.setItem(KEY, "1");
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({ data: { session: { user: member } } })),
      getUser: vi.fn(async () => ({
        data: { user: null },
        error: { name: "AuthSessionMissingError", status: 400 },
      })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.userId).toBeNull();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("계정이 삭제된 것(user_not_found)이면 돌아갈 계정이 없다 — 새로 시작하게 한다", async () => {
    localStorage.setItem(KEY, "1");
    const auth = stubSupabase({
      getSession: vi.fn(async () => ({ data: { session: { user: member } } })),
      getUser: vi.fn(async () => ({
        data: { user: null },
        error: { name: "AuthApiError", status: 403, code: "user_not_found" },
      })),
    });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.userId).toBe("fresh-anon-id"));
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("⚠️ /onboarding은 연다 — 로그인 화면의 '회원가입하기'가 막다른 길이 되면 안 된다", async () => {
    localStorage.setItem(KEY, "1");
    nav.pathname = "/onboarding";
    const auth = stubSupabase();
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.userId).toBe("fresh-anon-id"));
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
  });
});
