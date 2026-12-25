"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/auth-provider";
import { PUSH_CARD_DISMISS_KEY } from "@/components/push-enable-card";
import { useSetupGuideHeld } from "@/lib/guide-hold";
import { hasLinkedIdentity } from "@/lib/identity";
import { enablePush, shouldOfferPush } from "@/lib/push";
import { useLocationSearch } from "@/lib/url-state";
import {
  canOfferPush,
  decideGuide,
  detectInstallEnv,
  isStandaloneDisplay,
  readOfferState,
  recordDismiss,
  recordDone,
  withinPolicy,
  PUSH_OFFER_KEY,
  type InstallEnv,
} from "@/lib/domain/install-prompt";

import { InstallSheet, type SheetVariant } from "./install-sheet";

/**
 * **홈 화면 설치 안내를 언제 띄울지 정하는 곳** (계획서
 * `docs/superpowers/plans/2026-08-21-pwa-install-prompt-pipeline.md`).
 *
 * ⚠️ **루트 레이아웃에 둔다. `(tabs)` 안이 아니다.** 로그인 직후의 착지점은
 *    보통 `/record`(탭 안)지만, 초대를 들고 온 사람은 `/challenge`로, 신원을
 *    연결한 사람은 `/account`로 간다. 탭 안에만 두면 그 경로들에서 안 뜬다.
 *
 * ── 알림 켜기도 여기서 잇는다 (2026-12-25 사용자 지시) ─────────
 * 가입 → 알림 → 홈 화면을 **한 줄로** 잇는다. 시트를 따로 두면 둘이 겹치고 순서가 어긋난다.
 *   · 안드로이드: 알림 켜기 → 앱 설치
 *   · 아이폰: 홈 화면에 추가 → (설치한 앱에서 로그인) → 알림 켜기. 사파리 탭에서는 알림이 안 된다
 *   · 카톡·인스타 안: 둘 다 안 되므로 먼저 사파리·크롬으로 내보낸다
 *
 * ── 왜 전부 "로그인 뒤"인가 ──────────────────────────────────
 * ⚠️ 탈출 안내든 설치 안내든 **신원이 붙은 뒤에만** 띄운다. 두 가지 이유다.
 *
 *  1. **익명 계정에 설치를 밀면 기록이 갈린다.** 설치본에서 그 계정으로 돌아올
 *     방법이 없다.
 *  2. **아직 앱을 못 본 사람은 안내를 안 듣는다** (2026-08-21 사장님 결정).
 *     카톡 링크를 처음 누른 사람에게 첫 화면부터 "사파리로 옮기세요"를 띄우면
 *     그냥 나간다. iOS는 이 순서 때문에 로그인이 한 번 늘지만(카톡·사파리·
 *     설치본), 그건 **카카오 버튼 한 번**이고 계정도 같다 — 훨씬 싼 비용이다.
 */

/**
 * **자동 안내를 띄우지 않는 화면** — 가입·로그인이 진행 중인 곳 (2026-10-11, Issue #2).
 *
 * ⚠️ 인스타 인앱에서 카카오를 붙이고 `/onboarding`으로 돌아오면 `linked && inapp-ios`라
 *    탈출 안내가 **닉네임 입력칸을 덮는다.** 가입을 마치고 다음 화면에 착지한 뒤에 띄운다.
 *    내 정보 탭에서 직접 여는 것(`OPEN_INSTALL_GUIDE_EVENT`)은 막지 않는다.
 */
const AUTH_FLOW_PATHS = ["/onboarding", "/login", "/auth/callback"];

function inAuthFlow(pathname: string | null): boolean {
  if (!pathname) return false;
  return AUTH_FLOW_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 크롬이 설치 가능 시점에 던지는 이벤트 — 표준 타입에 아직 없다 */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * **내 정보 탭에서 직접 열 때 쓰는 신호.**
 *
 * ⚠️ 게이트는 루트 레이아웃에 한 벌만 있다. 시트를 여는 동작(안드로이드
 *    `prompt()`·주소 복사·크롬 인텐트)을 다른 화면이 복사하면 두 벌이 갈린다.
 *    화면은 "열어라"만 보내고 실제 동작은 여기 한 곳에 둔다.
 */
export const OPEN_INSTALL_GUIDE_EVENT = "gnd:open-install-guide";

/**
 * 세션당 1회 — 화면을 옮길 때마다 다시 뜨는 것을 막는다.
 *
 * ⚠️⚠️ **표식은 "띄울 때"가 아니라 "사용자가 닫을 때" 남긴다** (2026-08-22 수정).
 *    처음엔 띄우는 순간 남겼는데, 그러면 **사용자가 아무 버튼도 누르기 전에**
 *    페이지가 한 번 더 로드되는 순간(사파리가 다시 여는 경우·새로고침·복원)
 *    표식만 남고 시트는 사라져 그 세션에서 영영 안 뜬다. 사장님 실기기에서
 *    *"설치 화면이 잠깐 떴다가 사라지고 기록화면으로 랜딩"* 으로 나타났다.
 *
 *    표식은 **사람이 봤다는 증거**여야 한다. 렌더는 증거가 아니다.
 */
const SESSION_ESCAPE = "gnd:install:escape-shown";

function sessionSeen(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function markSessionSeen(key: string): void {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // 저장소가 막혀도 이번 화면에서는 상태로 닫힌다
  }
}

function localStore() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function escapeVariant(env: InstallEnv): SheetVariant | null {
  if (env === "inapp-ios") return "escape-ios";
  if (env === "inapp-android") return "escape-android";
  if (env === "ios-other") return "escape-ios-other";
  return null;
}

function installVariant(env: InstallEnv): SheetVariant | null {
  if (env === "ios-safari") return "install-ios";
  if (env === "android-prompt") return "install-android-prompt";
  if (env === "android-manual") return "install-android-manual";
  return null;
}

/** 가입 직후 챌린지로 온 사람은 목표 창·만들기 창이 먼저다. 창이 뜨기 전 잠깐도 주소로 알아본다 */
const PENDING_SHEET = /[?&](goal|create|join)=/;

/**
 * 화면을 옮긴 뒤 이만큼 기다렸다가 판단한다.
 *
 * ⚠️ 없애지 마라. Next는 화면을 **그린 다음에** 주소를 바꾼다. 가입을 마치고 `/challenge?…&goal=joined`로
 *    넘어오는 순간 그리는 중에 읽은 주소는 아직 옛것이라, 목표 창 위에 알림 창이 겹쳐 떴다
 *    (2026-12-25 화면 확인에서 발견 — 단위 테스트는 통과했다). 주소에서 `goal`을 떼고 목표 창을 여는
 *    사이의 짧은 틈도 같은 문제라 함께 넘긴다.
 */
const SETTLE_MS = 400;

/** 지금 알림을 켜자고 물을 것인가 — 닫은 적이 있으면 설치 안내와 같은 유예를 지킨다 */
async function wantsPush(env: InstallEnv): Promise<boolean> {
  if (!canOfferPush(env)) return false;
  const store = localStore();
  try {
    if (store?.getItem(PUSH_CARD_DISMISS_KEY)) return false;
  } catch {
    return false;
  }
  if (!withinPolicy(readOfferState(store, PUSH_OFFER_KEY), Date.now())) return false;
  return shouldOfferPush();
}

export function InstallGate() {
  const { userId, loading } = useAuth();
  const pathname = usePathname();
  const authFlow = inAuthFlow(pathname);
  const held = useSetupGuideHeld();
  const search = useLocationSearch();
  const waiting = authFlow || held || PENDING_SHEET.test(search ?? "");
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [variant, setVariant] = useState<SheetVariant | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  /** 한 번 결정하면 다시 판정하지 않는다 — 이벤트가 늦게 와도 두 번 뜨지 않게 */
  const decided = useRef(false);

  useEffect(() => {
    function onBeforeInstall(e: Event) {
      // ⚠️ 막아야 크롬이 자기 배너를 안 띄운다. 우리 시트와 겹치면 사용자가
      //    같은 말을 두 번 듣는다.
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  useEffect(() => {
    if (loading || decided.current || waiting) return;

    let cancelled = false;
    void (async () => {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      // 기다리는 창이 열렸다 닫히거나 주소가 바뀌면 이 effect가 다시 돈다
      if (cancelled || PENDING_SHEET.test(window.location.search)) return;
      const env = detectInstallEnv({
        userAgent: navigator.userAgent,
        standalone: isStandaloneDisplay(window),
        hasPromptEvent: promptEvent !== null,
      });
      if (env === "desktop") return;

      // 익명 계정인지 신원이 붙었는지.
      //
      // ⚠️⚠️ **네트워크를 타는 `getMyIdentities()`를 쓰면 안 된다** (2026-08-22).
      //    그건 `/auth/v1/user`를 호출해서, 느리거나 실패하면 "신원 없음"이 되고
      //    안내가 **떴다 안 떴다** 한다. 카톡 → 사파리로 막 넘어온 순간이 네트워크가
      //    가장 불안정한데 하필 그때가 이 안내를 띄워야 하는 순간이다.
      //    세션은 이미 로컬에 있다 — 물어보지 말고 읽는다.
      let linked = false;
      if (userId) {
        try {
          linked = await hasLinkedIdentity();
        } catch {
          // ⚠️ **"모른다"는 "안 붙었다"가 아니다.** 여기서 false로 밀면 신원이
          //    멀쩡히 붙은 사람에게 "먼저 로그인해 주세요"라는 **틀린 말**을 한다.
          //    아무 말도 안 하고 다음 기회로 넘긴다.
          return;
        }
      }
      if (cancelled) return;

      if (linked && (await wantsPush(env))) {
        if (cancelled) return;
        decided.current = true;
        setVariant(env === "installed" ? "push-installed" : "push-android");
        return;
      }
      if (cancelled) return;

      const kind = decideGuide({
        env,
        linked,
        state: readOfferState(localStore()),
        now: Date.now(),
      });
      if (kind === "none") return;

      // ⚠️ 세션 표식은 **탈출 안내에만** 쓴다.
      //
      //    탈출 안내는 닫아도 저장소에 이력을 안 남긴다(카톡에 다시 들어올 때마다
      //    필요하니까). 그래서 같은 세션에서 반복 노출을 막을 것이 세션 표식뿐이다.
      //
      //    설치·로그인 안내는 다르다. 닫으면 저장소에 유예가 남으므로 세션 표식이
      //    **중복**이고, 사파리 탭은 며칠씩 살아 있어서 유예가 지난 뒤에도 계속
      //    막는 **숨은 빗장**이 된다(2026-08-22, 앱을 지우고 다시 해도 안 뜬 원인).
      if (kind === "escape" && sessionSeen(SESSION_ESCAPE)) return;

      const v =
        kind === "escape"
          ? escapeVariant(env)
          : kind === "login-first"
            ? ("login-first" as const)
            : installVariant(env);
      if (!v) return;
      decided.current = true;
      setVariant(v);
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, userId, promptEvent, waiting, search]);

  /**
   * **내 정보 탭에서 직접 열었다** — 닫기 이력을 보지 않는다.
   *
   * ⚠️ "다 했어요"를 한 번 누르면 자동 안내가 영영 안 뜬다. 실제로 그 상태에
   *    갇힌 일이 있었다(사장님 사파리, 2026-08-22). 그때 돌아올 문이 여기다.
   */
  useEffect(() => {
    function openNow() {
      const env = detectInstallEnv({
        userAgent: navigator.userAgent,
        standalone: isStandaloneDisplay(window),
        hasPromptEvent: promptEvent !== null,
      });
      void (async () => {
        let linked = false;
        try {
          linked = await hasLinkedIdentity();
        } catch {
          linked = false;
        }
        const kind = decideGuide({
          env,
          linked,
          state: readOfferState(localStore()),
          now: Date.now(),
          manual: true,
        });
        if (kind === "none") return;
        const v =
          kind === "escape"
            ? escapeVariant(env)
            : kind === "login-first"
              ? ("login-first" as const)
              : installVariant(env);
        if (v) setVariant(v);
      })();
    }
    window.addEventListener(OPEN_INSTALL_GUIDE_EVENT, openNow);
    return () => window.removeEventListener(OPEN_INSTALL_GUIDE_EVENT, openNow);
  }, [promptEvent]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  /**
   * 알림 다음 걸음 — 안드로이드면 바로 설치 안내로 잇는다. 설치한 앱이면 할 일이 끝났다.
   * 알림을 켰든 미뤘든 똑같이 잇는다. 둘은 따로따로 쓸모가 있다.
   */
  const afterPush = useCallback(() => {
    const env = detectInstallEnv({
      userAgent: navigator.userAgent,
      standalone: isStandaloneDisplay(window),
      hasPromptEvent: promptEvent !== null,
    });
    const kind = decideGuide({
      env,
      linked: true,
      state: readOfferState(localStore()),
      now: Date.now(),
    });
    setVariant(kind === "install" ? installVariant(env) : null);
  }, [promptEvent]);

  /**
   * 사용자가 시트를 닫았다 — **이때** 세션 표식을 남긴다(위 상수 주석).
   * 어느 표식인지는 지금 떠 있던 시트가 정한다.
   */
  const close = useCallback(() => {
    // ⚠️⚠️ **부수효과를 `setState` 갱신함수 안에 넣지 마라** (2026-08-22).
    //    거기 넣었더니 한 번 닫았는데 `dismissCount`가 **2**가 됐다 — React는
    //    갱신함수를 순수하다고 보고 두 번 부를 수 있다(StrictMode). 유예가 두
    //    배로 빨리 길어지고 중단 상한에도 절반 만에 닿는다.
    if (variant?.startsWith("push-")) {
      recordDismiss(localStore(), Date.now(), PUSH_OFFER_KEY);
      afterPush();
      return;
    }
    if (variant) {
      // 탈출 안내는 카톡에 다시 들어올 때마다 필요하므로 이력을 남기지 않는다.
      if (variant.startsWith("escape-")) markSessionSeen(SESSION_ESCAPE);
      else recordDismiss(localStore(), Date.now());
    }
    setVariant(null);
  }, [variant, afterPush]);

  /**
   * 손으로 하는 안내를 띄운 뒤에 크롬의 설치 신호가 늦게 오기도 한다. 그러면 버튼 한 번짜리로
   * 바꿔 보여준다 — 더 쉬운 길이 생겼는데 어려운 길을 계속 가리킬 이유가 없다.
   */
  const shown: SheetVariant | null =
    variant === "install-android-manual" && promptEvent ? "install-android-prompt" : variant;

  const copyUrl = useCallback(() => {
    void navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => setToast("주소를 복사했어요"))
      .catch(() => {});
  }, []);

  const handlePrimary = useCallback(async () => {
    if (busy) return;

    if (shown === "push-android" || shown === "push-installed") {
      setBusy(true);
      try {
        // ⚠️ 누른 자리에서 바로 부른다. 앞에 다른 await를 넣으면 아이폰이 허용 창을 안 띄운다.
        const status = await enablePush();
        setToast(
          status === "subscribed"
            ? shown === "push-installed"
              ? "준비 끝! 이제 챌린지 소식이 와요"
              : "알림을 켰어요"
            : "알림은 내 정보 → ⚙️에서 다시 켤 수 있어요",
        );
        if (status !== "subscribed") recordDismiss(localStore(), Date.now(), PUSH_OFFER_KEY);
      } finally {
        setBusy(false);
        afterPush();
      }
      return;
    }

    if (shown === "login-first") {
      // ⚠️ 여기서 로그인시키지 않는다 — 익명 세션에 `signInWithOAuth`를 쓰면
      //    계정이 갈린다. `linkIdentity`를 쓰는 화면으로 보낸다.
      close();
      window.location.assign("/account");
      return;
    }

    if (shown === "escape-android") {
      // 크롬을 직접 연다. 크롬이 없으면 아무 일도 안 일어나므로
      // '주소 복사하기'를 항상 같이 둔다.
      const { host, pathname, search } = window.location;
      window.location.href = `intent://${host}${pathname}${search}#Intent;scheme=https;package=com.android.chrome;end`;
      return;
    }

    if (shown === "install-android-prompt" && promptEvent) {
      setBusy(true);
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        // ⚠️ 브라우저가 "설치됨"이라고 확인해 준 유일한 자리다. 사람의 선언이
        //    아니라 **시스템의 답**이라 믿을 수 있다.
        if (outcome === "accepted") {
          recordDone(localStore());
          setToast("홈 화면에 GND가 생겨요");
        }
      } catch {
        // 이벤트는 한 번만 쓸 수 있다 — 실패하면 다음 기회로 넘긴다
      } finally {
        setPromptEvent(null);
        setBusy(false);
        close();
      }
      return;
    }

    // 그 밖(탈출 안내의 '주소 복사하기')은 복사만 하고 닫지 않는다 —
    // 복사한 뒤에도 안내를 봐야 어디에 붙여넣을지 안다.
    copyUrl();
  }, [busy, shown, promptEvent, close, copyUrl, afterPush]);

  /** 지금은 안드로이드 탈출 안내의 '주소 복사하기' 하나뿐이다 */
  const handleSecondary = useCallback(() => copyUrl(), [copyUrl]);

  return (
    <>
      {shown && (
        <InstallSheet
          variant={shown}
          busy={busy}
          onClose={close}
          onPrimary={() => void handlePrimary()}
          onSecondary={handleSecondary}
        />
      )}
      {toast && (
        <div
          role="status"
          className="fixed top-[calc(env(safe-area-inset-top)+12px)] left-1/2 z-[70] -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-4 py-2 text-[13px] font-bold text-accent-ink"
        >
          {toast}
        </div>
      )}
    </>
  );
}
