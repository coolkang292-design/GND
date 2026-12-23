"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  classifyAuthError,
  rememberAuthFailure,
  type AuthFailureReason,
} from "@/lib/auth-failure";
import { noteTrail } from "@/lib/domain/bug-trail";
import {
  forgetMemberLogin,
  hadMemberLogin,
  rememberMemberLogin,
  rememberMemberLoginFromCookie,
} from "@/lib/member-login";
import { isStandaloneDisplay } from "@/lib/domain/install-prompt";

type AuthState = {
  /** Supabase env 미설정이면 false — 인증 시도 안 함 */
  configured: boolean;
  /** 계정 확인이 **아직 안 끝났다**. 끝나기 전에는 실패라고 말하지 않는다 */
  loading: boolean;
  userId: string | null;
  /**
   * 확인이 실패로 끝난 이유. `userId`가 null인데 이것도 null이면 "로그인이 풀린 것"이다.
   * 문구는 `AuthFailureNotice`가 정한다 — 원문 오류는 콘솔에만 남긴다.
   */
  error: AuthFailureReason | null;
  /** 실패 뒤 다시 확인한다 */
  retry: () => void;
};

type InnerState = {
  userId: string | null;
  error: AuthFailureReason | null;
  /**
   * 어느 확인이 끝났는가. 지금 확인의 이름(`runKey`)과 다르면 아직 진행 중이다.
   * boolean으로 두면 화면을 옮기거나 다시 시도한 **첫 렌더**에 지난 확인의 실패가 비친다.
   */
  settledKey: string | null;
};

/** 이만큼 지나도 안 끝나면 "연결이 불안정해요"를 보여준다. 확인은 뒤에서 계속된다. */
const SLOW_AFTER_MS = 12_000;
/** 다시 시도가 눌렸다는 것을 알아볼 만큼은 "불러오는 중"을 보여준다 */
const RETRY_MIN_MS = 700;

const AuthContext = createContext<AuthState>({
  configured: false,
  loading: true,
  userId: null,
  error: null,
  retry: () => {},
});

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

/**
 * 익명 계정을 **발급하지 않는** 경로 — "계정이 없는 것이 정상"인 화면들이다.
 *
 * ⚠️ `/login` (2026-08-01 로그아웃 도입): 여기서 발급하면 로그아웃 직후 곧바로
 *    새 익명 계정이 생겨 ① 사용자는 로그아웃이 아니라 **다른 사람**이 되고
 *    ② 로그아웃할 때마다 운영 DB에 프로필 없는 유령 계정이 쌓인다.
 *
 * ⚠️⚠️ `/auth/callback` (2026-08-09): 제공자에서 돌아오는 중이라 세션이 **아직
 *    없는 것이 정상**이다. 여기서 발급하면 코드 교환이 실패한 순간
 *    (만료·재사용·PKCE verifier 없음) 사용자가 조용히 새 익명 계정이 되고,
 *    더 나쁘게는 콜백 화면의 `if (!session && code)` 가드가 **그 익명 세션을 보고
 *    교환을 통째로 건너뛴다.** 결과: 구글로 로그인했는데 빈 계정으로 온보딩에
 *    떨어지고 원래 기록과 갈린다. `signInWithOAuth`/`linkIdentity`를 뒤바꿨을 때와
 *    같은 종류의 사고다 — 조용해서 더 위험하다.
 *
 * ⚠️ `/privacy` (2026-09-03 외부 파일럿): 개인정보 처리방침은 **로그인하지 않은
 *    사람도 읽을 수 있어야 한다.** 여기서 익명 계정을 발급하면 **방침을 읽었다는
 *    이유로 계정이 생긴다** — 그 문서가 약속하는 내용과 정면으로 어긋나고, 운영
 *    DB에 프로필 없는 유령 계정이 쌓인다. 이 화면은 세션이 필요 없는 정적
 *    문서라 `userId=null`인 채로 끝나는 것이 **정상이자 의도**다.
 *
 * ⚠️ 여기에 경로를 더할 때는 그 화면이 **스스로 세션을 만들거나 되찾는지** 확인해라.
 *    아무도 세션을 안 만드는 화면을 넣으면 그 화면은 영원히 `userId=null`이다.
 *    (`/privacy`는 그래도 되는 화면이라 예외다 — 위 문단 참고.)
 */
const NO_ANON_ROUTES = ["/login", "/auth/callback", "/privacy"];

/**
 * **설치본에서 세션이 없어도 익명 계정을 발급해 주는** 경로.
 *
 * `/onboarding`만이다. `/login`의 "처음이신가요? 시작하기"로 온 사람인데, 여기서도
 * `/login`으로 되돌리면 **두 화면이 서로를 가리키며 갇힌다.** 진짜 신규 가입자는
 * 이 문으로 들어와야 한다.
 */
const STANDALONE_ANON_OK_ROUTES = ["/onboarding"];

/** 로그인이 풀린 회원을 보내는 곳 — 로그인 화면이 "기록은 그대로 있어요"를 말한다 */
export const LOGIN_AGAIN_PATH = "/login?from=expired";

function requestAnonymousAccount(
  supabase: ReturnType<typeof getSupabaseBrowserClient>,
) {
  return supabase.auth.signInAnonymously();
}

/**
 * 앱 첫 진입 시 자동 익명 신원 발급 (§3).
 * 세션이 이미 있으면 재사용, 없으면 signInAnonymously().
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const pathname = usePathname();
  const isNoAnonRoute = NO_ANON_ROUTES.includes(pathname);
  const isStandaloneAnonOk = STANDALONE_ANON_OK_ROUTES.includes(pathname);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<InnerState>({
    userId: null,
    error: null,
    settledKey: null,
  });
  const runKey = `${attempt}|${isNoAnonRoute}|${isStandaloneAnonOk}`;

  // 진행 중인 가입 요청. 다시 시도·화면 이동으로 effect가 또 돌아도 **같은 요청을 기다린다** —
  // 새로 보내면 한 사람에게 계정이 두 개 생긴다.
  const signup = useRef<ReturnType<typeof requestAnonymousAccount> | null>(null);
  // 저장된 로그인을 아직 못 읽었는가(갱신 중이거나 갱신이 실패했다). supabase-js는 갱신을
  // 점점 길게(최대 13초) 쉬며 되풀이하고, 실패하면 60초 동안 **요청 없이** 같은 실패를
  // 돌려준다. 그래서 이때의 "다시 시도"는 페이지를 새로 여는 것이어야 바로 풀린다.
  const sessionUnread = useRef(false);
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!configured) return;

    // ⚠️ 클라이언트를 부르기 **전에** 읽는다 — 거절당한 로그인은 클라이언트가 지운다.
    rememberMemberLoginFromCookie(document.cookie);
    const supabase = getSupabaseBrowserClient();
    let cancelled = false;
    // 아래 확인이 끝났는가. 끝나기 전에 오는 "세션 없음" 이벤트는 **결과가 아니라 과정**이다.
    let settled = false;
    // 이벤트로 계정을 먼저 받았는가. `settled`와 합치면 안 된다 — 유령 세션은
    // INITIAL_SESSION(계정 있음) → 서버 확인 → SIGNED_OUT 순서로 와서 실패로 비친다.
    let sawUser = false;
    const startedAt = Date.now();

    function settle(userId: string | null, error: AuthFailureReason | null = null) {
      if (cancelled) return;
      settled = true;
      setState({ userId, error, settledKey: runKey });
    }

    function fail(reason: AuthFailureReason) {
      if (cancelled) return;
      noteTrail("fail", "auth", reason);
      rememberAuthFailure(reason, pathRef.current);
      // 끊긴 채 다시 시도하면 몇 ms 만에 또 실패해 "안 눌린 것"처럼 보인다. 잠깐은 확인 중을 보여준다.
      const rest = attempt > 0 ? RETRY_MIN_MS - (Date.now() - startedAt) : 0;
      if (rest > 0) setTimeout(() => settle(null, reason), rest);
      else settle(null, reason);
    }

    async function ensureAnonymousSession() {
      sessionUnread.current = true;
      let read = await supabase.auth.getSession();
      if (read.error?.name === "AuthRefreshDiscardedError") {
        // 다른 탭이 먼저 갱신해 저장된 로그인이 바뀐 것 — 고장이 아니다. 바뀐 값을 다시 읽는다.
        read = await supabase.auth.getSession();
      }
      if (cancelled) return;
      const sessionError = read.error;
      const session = read.data.session;

      // ⚠️⚠️ **세션이 "없는" 것과 "못 읽은" 것은 다르다** (2026-12-23).
      //    저장된 토큰이 만료돼 갱신하려는데 인터넷이 끊기면 supabase-js는
      //    `session: null` + 오류를 준다. 저장된 로그인은 **그대로 남아 있다.**
      //    여기서 null만 보고 익명 계정을 발급하면 연결이 돌아오는 순간 그 새 계정이
      //    기존 회원의 저장된 로그인을 **덮어쓴다.** 설치본에서 /login으로 내보내도 안 된다.
      if (sessionError && !session) {
        const reason = classifyAuthError(sessionError);
        if (reason !== "unknown") {
          console.error("세션 갱신 실패:", sessionError.message);
          fail(reason);
          return;
        }
        // 그 밖은 서버가 토큰을 거절한 것 — supabase-js가 세션을 이미 지웠다. 아래로 간다.
      }
      sessionUnread.current = false;

      if (session) {
        // 로컬 세션은 서버에서 계정이 삭제돼도 토큰 만료 전까지 살아 있다
        // (데이터 리셋 후 "저장 실패"의 원인). 서버에 실존 여부를 확인해
        // 유령 세션이면 지우고 새 익명 계정을 발급한다. 네트워크 오류 등
        // 그 외 실패는 로컬 세션을 그대로 신뢰한다.
        const { error: userError } = await supabase.auth.getUser();
        const isGhostSession =
          userError !== null &&
          userError !== undefined &&
          (userError.status === 401 ||
            userError.status === 403 ||
            // 서버에서 세션이 끊긴 것(다른 기기에서 전체 로그아웃 등). supabase-js가 이것만
            // 400으로 바꿔 던지고 저장된 로그인은 이미 지웠다. 놓치면 로그인된 척하며 다 비어 보인다.
            userError.name === "AuthSessionMissingError");

        if (!isGhostSession) {
          settle(session.user.id);
          return;
        }

        // 계정 자체가 삭제됐으면 다시 로그인할 곳이 없다 — 새로 시작하게 둔다.
        if (userError.code === "user_not_found") forgetMemberLogin();
        await supabase.auth.signOut();
        if (cancelled) return;
      }

      // "계정 없음"이 정상 상태인 화면들(NO_ANON_ROUTES)에서는 발급하지 않는다.
      // 화면만 그리고 끝낸다 — 세션은 그 화면이 스스로 만들거나 되찾는다.
      if (isNoAnonRoute) {
        settle(null);
        return;
      }

      // ⚠️⚠️ **회원의 로그인이 풀린 것**이면 익명 계정을 발급하지 않는다 (2026-12-23).
      //    발급하면 그 사람은 말없이 빈 계정이 되고, 기록이 사라진 것처럼 보인다.
      //    `/onboarding`은 연다 — 로그인 화면의 "회원가입하기"로 스스로 고른 것이다.
      const lostLogin = !isStandaloneAnonOk && hadMemberLogin();
      if (lostLogin) {
        noteTrail("fail", "auth", "signed_out");
        rememberAuthFailure("signed_out", pathRef.current);
      }

      // ⚠️⚠️ **설치본에서 세션이 없다 = 방금 홈 화면에 추가했다는 뜻이다.**
      //
      // iOS는 홈 화면 앱과 사파리의 **저장소가 갈린다.** 사파리에서 로그인해
      // 두고 설치하면, 설치본은 로그인되지 않은 상태로 처음 열린다. 여기서
      // 익명 계정을 발급하면 그 사람은 **새 사람**이 되고, `OnboardingGate`가
      // 온보딩으로 보낸다 → 카카오를 누르면 `identity_already_exists`
      // (`identity.ts`), 닉네임을 넣으면 중복. **나갈 문이 없는 화면에 앉는다.**
      //
      // 그래서 발급 대신 `/login`으로 보낸다. 거기엔 두 문이 다 있다 —
      // 돌아오는 사람은 로그인, 진짜 신규는 "처음이신가요? 시작하기".
      //
      // ⚠️ `/login`은 `NO_ANON_ROUTES`라 도착해서 다시 발급하지 않는다. 루프는
      //    생기지 않는다. `/onboarding`을 예외로 둔 이유는 위 상수의 주석 참고.
      // ⚠️ 안드로이드는 여기 안 걸린다 — 크롬과 저장소를 공유해서 설치본에도
      //    세션이 그대로 있다. 즉 이 분기는 사실상 iOS 전용이다.
      if (
        !isStandaloneAnonOk &&
        typeof window !== "undefined" &&
        isStandaloneDisplay(window)
      ) {
        // 이동 중에는 상태를 건드리지 않는다. loading을 끄면 그 한 프레임에
        // 게이트가 돌아 엉뚱한 화면이 번쩍인다.
        window.location.assign(lostLogin ? LOGIN_AGAIN_PATH : "/login?from=installed");
        return;
      }

      if (lostLogin) {
        // error는 null이다 — `AuthFailureNotice`가 "로그인이 풀렸어요"와 로그인 버튼을 그린다.
        settle(null);
        return;
      }

      signup.current ??= requestAnonymousAccount(supabase);
      const pending = signup.current;
      try {
        const { data, error } = await pending;
        if (cancelled) return;
        if (error) {
          console.error("익명 인증 실패:", error.message);
          fail(classifyAuthError(error));
          return;
        }
        settle(data.user?.id ?? null);
      } finally {
        if (signup.current === pending) signup.current = null;
      }
    }

    // 예외로 죽으면 loading이 영원히 안 끝난다 — 반드시 여기서 회수
    ensureAnonymousSession().catch((e: unknown) => {
      if (cancelled) return;
      console.error("익명 인증 예외:", e);
      fail(classifyAuthError(e));
    });

    // 느린 연결에서 "불러오는 중…"만 수십 초 보여주지 않는다. 확인은 멈추지 않으므로
    // 뒤늦게 끝나면 settle()이 이 실패를 덮어 저절로 회복한다.
    const slowTimer = setTimeout(() => {
      if (!settled && !sawUser) fail("network");
    }, SLOW_AFTER_MS);

    // 로그인·로그아웃으로 계정이 바뀌면 여기서 userId를 갱신한다.
    // 이게 없으면 /login에서 로그인해도 provider가 **이전 익명 userId**를 계속
    // 들고 있어, 화면은 남의 빈 계정을 조회하고 온보딩으로 튕긴다.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      const nextId = session?.user?.id ?? null;
      if (nextId === null) {
        // ⚠️⚠️ `INITIAL_SESSION`은 구독하자마자 오고, 처음 온 사람은 그 값이 null이다.
        //    그걸 결과로 읽으면 **가입이 진행되는 동안** "인증에 실패했어요"가 뜬다.
        //    초대 화면은 그 순간에 잠겨 영영 멈췄다. 유령 세션을 지울 때의 SIGNED_OUT도
        //    같은 과정이다. 결과는 위 ensureAnonymousSession만 정한다.
        if (!settled || event === "INITIAL_SESSION") return;
        // 이미 알린 실패는 덮지 않는다
        setState((prev) => (prev.userId === null ? prev : { ...prev, userId: null }));
        return;
      }
      sawUser = true;
      rememberMemberLogin(session?.user);
      sessionUnread.current = false;
      setState((prev) =>
        prev.userId === nextId && prev.settledKey === runKey
          ? prev
          : { userId: nextId, error: null, settledKey: runKey },
      );
    });

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      subscription.unsubscribe();
    };
    // isNoAnonRoute는 /login·/auth/callback에 들어가고 나올 때만 뒤집힌다 —
    // 매 이동마다 재실행되지 않는다.
  }, [configured, isNoAnonRoute, isStandaloneAnonOk, runKey, attempt]);

  const retry = useCallback(() => {
    if (!sessionUnread.current) {
      setAttempt((n) => n + 1);
      return;
    }
    // 끊긴 채로 새로 열면 설치본이 브라우저 오류 화면에 갇힌다. 닿는지 먼저 본다.
    void fetch("/api/version", { cache: "no-store" })
      .then((res) => {
        if (res.ok) window.location.reload();
      })
      .catch(() => {});
  }, []);

  // 연결이 돌아오거나 앱으로 돌아오면 누르지 않아도 한 번 더 해 본다.
  const waitingForNetwork = state.error === "network" && state.settledKey === runKey;
  useEffect(() => {
    if (!waitingForNetwork) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") retry();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [waitingForNetwork, retry]);

  const loading =
    configured && state.userId === null && state.settledKey !== runKey;
  const value = useMemo<AuthState>(
    () => ({
      configured,
      loading,
      userId: state.userId,
      error: loading ? null : state.error,
      retry,
    }),
    [configured, loading, state.userId, state.error, retry],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
