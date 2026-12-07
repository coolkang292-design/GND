"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { noteTrail, pathOnly } from "@/lib/domain/bug-trail";
import {
  PENDING_LANDING_CACHE,
  PENDING_LANDING_KEY,
  isAlreadyAt,
  parsePendingLanding,
  parseSwNavigateMessage,
} from "@/lib/domain/sw-navigate";

/**
 * 이 문서가 **처음 열린 주소** — 모듈이 평가되는 순간(하이드레이션 전, 어떤 화면의
 * effect보다 먼저)에 잡는다. 기록 탭처럼 주소의 표식을 읽고 지우는 화면이 있어서,
 * 나중에 읽으면 "알림이 이 주소로 열었다"는 사실이 사라진다 (`isAlreadyAt` 주석).
 */
const INITIAL_URL =
  typeof window === "undefined" ? null : window.location.pathname + window.location.search;

function currentUrl(): string {
  return window.location.pathname + window.location.search;
}

/** 쪽지를 읽고 **지운다**. 한 번 읽은 쪽지가 다음에 앱을 열 때 또 끌고 가면 안 된다. */
async function takePendingLanding(): Promise<string | null> {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(PENDING_LANDING_CACHE);
    const res = await cache.match(PENDING_LANDING_KEY);
    if (!res) return null;
    await cache.delete(PENDING_LANDING_KEY);
    return parsePendingLanding(await res.json(), Date.now());
  } catch {
    return null;
  }
}

export function ServiceWorkerRegister() {
  const router = useRouter();
  /** 방금 보낸 목적지 — 메시지와 쪽지가 같은 알림을 두 번 실행하지 않게 */
  const lastSent = useRef<{ url: string; at: number } | null>(null);

  useEffect(() => {
    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.error("서비스워커 등록 실패:", err);
      });
    }
  }, []);

  useEffect(() => {
    function go(url: string, via: string) {
      const last = lastSent.current;
      if (last && last.url === url && Date.now() - last.at < 10_000) return;
      noteTrail("action", "push-open", `${via} ${pathOnly(url)}`);
      if (isAlreadyAt(url, currentUrl(), INITIAL_URL)) return;
      lastSent.current = { url, at: Date.now() };
      router.push(url);
    }

    // ① 알림이 남긴 쪽지 — 앱이 뜰 때, 그리고 백그라운드에서 돌아올 때 읽는다.
    async function checkPending() {
      const url = await takePendingLanding();
      if (url) go(url, "pending");
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkPending();
    };

    // ② 서비스워커가 `client.navigate()`로 못 옮긴 경우 보내는 메시지.
    const onMessage = (e: MessageEvent) => {
      const url = parseSwNavigateMessage(e.data);
      if (!url) return;
      void takePendingLanding(); // 같은 알림의 쪽지 — 이걸로 처리하니 지운다
      go(url, "message");
    };

    void checkPending();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onMessage);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onMessage);
      }
    };
  }, [router]);

  return null;
}
