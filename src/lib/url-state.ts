"use client";

import { useSyncExternalStore } from "react";
import { howToMove } from "@/lib/domain/sw-navigate";

/**
 * 주소(쿼리) = 화면 상태 — 탭 화면들이 **같은 방식으로** 주소를 읽게 하는 한 곳 (2026-12-08).
 *
 * 왜 한 곳으로 모았나: 알림은 주소 하나(`/feed?session=…`, `/record?suggest=1`,
 * `/challenge?open=…`)로 "무엇을 보여 줄지"를 말한다. 그런데 화면마다 주소를 읽는 방법이
 * 제각각이었다 — 챌린지는 자체 이벤트, 피드는 렌더마다, 기록은 **처음 열릴 때 한 번만**.
 * 그래서 기록 탭에 있는 채로 운동 제안 알림을 누르면 주소만 바뀌고 아무 일도 없었다.
 * 앱 상태(꺼짐·다른 탭·같은 탭) × 화면 수만큼 경우가 곱해지고, 확인 안 한 칸이 고장 났다.
 *
 * ⚠️ `useSearchParams`를 쓰지 않는다 — Suspense 경계를 요구해 빌드가 깨진다
 *    (이 저장소가 네 번 거부했다: feed·login·auth/callback·record-view).
 * ⚠️ Next 라우터의 `router.push`는 같은 경로에서 화면을 다시 그린다(다시 마운트는 안 한다).
 *    `useSyncExternalStore`는 그리는 순간 스냅샷을 다시 읽으므로 그 이동도 잡는다.
 *    뒤로가기(popstate)와 우리가 직접 바꾼 주소(`goUrl`)는 아래 구독이 잡는다.
 */

/** 주소를 직접 바꾼 뒤 알리는 이벤트. 옛 이름(챌린지 화면)을 그대로 쓴다 — 구독자가 같다. */
export const URL_CHANGE_EVENT = "gnd:challenge-url";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(URL_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(URL_CHANGE_EVENT, onChange);
  };
}

/** `history.pushState/replaceState`를 직접 부른 뒤 화면들에 알린다. */
export function notifyUrlChange(): void {
  window.dispatchEvent(new Event(URL_CHANGE_EVENT));
}

/** 주소를 바꾸고 알린다. 네이티브 history는 Next 14.1+에서 라우터와 연동된다. */
export function goUrl(url: string, mode: "push" | "replace" = "push"): void {
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
  notifyUrlChange();
}

/** 지금 주소의 쿼리 문자열(`?a=1`). 서버에서는 null — 하이드레이션 뒤 한 번 다시 그린다. */
export function useLocationSearch(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => null,
  );
}

/** 쿼리 값 하나. 없으면 null. */
export function useUrlParam(name: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(name),
    () => null,
  );
}

/**
 * 이 문서가 **처음 열린 주소** — 모듈이 평가되는 순간(하이드레이션 전, 어떤 화면의 effect보다
 * 먼저)에 잡는다. 주소의 표식을 읽고 지우는 화면이 있어서 나중에 읽으면 사라진다.
 */
export const INITIAL_URL =
  typeof window === "undefined" ? null : window.location.pathname + window.location.search;

/**
 * 쿼리가 붙은 주소로 옮길 때는 `router.push` 대신 이것을 쓴다 — 이유는 `howToMove` 주석.
 * 어떻게 옮겼는지 돌려준다.
 */
export function openUrl(
  router: { push: (url: string) => void; replace: (url: string) => void },
  url: string,
  mode: "push" | "replace" = "push",
): ReturnType<typeof howToMove> {
  const how = howToMove(url, window.location.pathname + window.location.search, INITIAL_URL);
  if (how === "url") goUrl(url, mode);
  else if (how === "router") router[mode](url);
  else if (mode === "push") window.location.assign(url);
  else window.location.replace(url);
  return how;
}

/**
 * 하단 탭·카드의 `<Link>`도 같은 함정에 빠진다(`/feed` 탭이 처음 알림으로 되돌아간다). 처음 주소가
 * 박힌 화면으로 가는 누름만 가로챈다. Next `Link`는 `defaultPrevented`면 스스로 옮기지 않는다.
 */
export function catchStuckLinks(router: Parameters<typeof openUrl>[0]): () => void {
  const onClick = (e: MouseEvent) => {
    if (!INITIAL_URL?.includes("?")) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.("a");
    if (!a || a.origin !== window.location.origin || a.target || a.hasAttribute("download")) return;
    if (a.pathname !== INITIAL_URL.split("?")[0]) return;
    e.preventDefault();
    openUrl(router, a.pathname + a.search + a.hash);
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
