"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { noteTrail, pathOnly } from "@/lib/domain/bug-trail";
import {
  PENDING_LANDING_CACHE,
  PENDING_LANDING_KEY,
  howToMove,
  isAlreadyAt,
  openedByNotification,
  parseSwNavigateMessage,
  readPendingLanding,
} from "@/lib/domain/sw-navigate";
import { INITIAL_URL, catchStuckLinks, goUrl } from "@/lib/url-state";
import { logPushLanding, type LandingOutcome } from "@/lib/push-landing-log";

/** 이 문서가 뜬 시각 — 알림이 이 문서를 연 것인지 가른다 (`openedByNotification`) */
const DOCUMENT_LOADED_AT = Date.now();

/**
 * 앱이 다시 보인 뒤 쪽지를 몇 번 더 읽는 때(ms). 폰에 따라 앱이 먼저 보이고 서비스워커가 나중에
 * 쪽지를 쓴다 — 한 번만 읽으면 그 쪽지를 놓친다 (2027-01-01).
 */
const RECHECK_MS = [0, 400, 1200, 3000];
/** 이만큼 지나도 화면이 그대로면 주소를 새로 연다 */
const ARRIVAL_CHECK_MS = 4000;

function currentUrl(): string {
  return window.location.pathname + window.location.search;
}

/** 쪽지를 읽고 **지운다**. 한 번 읽은 쪽지가 다음에 앱을 열 때 또 끌고 가면 안 된다. */
async function takePendingLanding(): Promise<ReturnType<typeof readPendingLanding>> {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(PENDING_LANDING_CACHE);
    const res = await cache.match(PENDING_LANDING_KEY);
    if (!res) return null;
    await cache.delete(PENDING_LANDING_KEY);
    return readPendingLanding(await res.json(), Date.now());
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

  useEffect(() => catchStuckLinks(router), [router]);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function later(run: () => void, ms: number) {
      const id = setTimeout(() => {
        timers.delete(id);
        run();
      }, ms);
      timers.add(id);
    }

    function go(url: string, via: "pending" | "message", initial: string | null) {
      const report = (outcome: LandingOutcome) => logPushLanding(outcome, via, url);
      const last = lastSent.current;
      if (last && last.url === url && Date.now() - last.at < 10_000) return;
      noteTrail("action", "push-open", `${via} ${pathOnly(url)}`);
      lastSent.current = { url, at: Date.now() };
      if (isAlreadyAt(url, currentUrl(), initial)) return void report("already");
      const from = window.location.pathname;
      // 기록이 나갈 틈을 잠깐 준다. 늦어도 이동은 한다
      const load = (outcome: LandingOutcome) =>
        void Promise.race([report(outcome), new Promise((r) => setTimeout(r, 500))]).then(() =>
          window.location.assign(url),
        );
      const how = howToMove(url, currentUrl(), INITIAL_URL);
      if (how === "load") return load("moved");
      if (how === "url") {
        goUrl(url);
        return void report("moved");
      }
      router.push(url);
      // 정말 옮겨졌는지 본다. 그 사이 사람이 다른 데로 갔으면(`from`이 아니면) 건드리지 않는다.
      later(() => {
        if (window.location.pathname !== from) return void report("moved");
        load("forced");
      }, ARRIVAL_CHECK_MS);
    }

    // ① 알림이 남긴 쪽지 — 앱이 뜰 때, 그리고 백그라운드에서 돌아올 때 읽는다.
    async function checkPending() {
      const note = await takePendingLanding();
      if (!note) return;
      if (!note.fresh) return void logPushLanding("missed", "pending", note.url);
      go(note.url, "pending", openedByNotification(note.at, DOCUMENT_LOADED_AT) ? INITIAL_URL : null);
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      for (const ms of RECHECK_MS) later(() => void checkPending(), ms);
    };

    // ② 서비스워커가 `client.navigate()`로 못 옮긴 경우 보내는 메시지.
    const onMessage = (e: MessageEvent) => {
      const url = parseSwNavigateMessage(e.data);
      if (!url) return;
      e.ports?.[0]?.postMessage("ok"); // 서비스워커에게 "받았다" — 이제 앱이 도착까지 책임진다
      void takePendingLanding(); // 같은 알림의 쪽지 — 이걸로 처리하니 지운다
      go(url, "message", null); // 이미 떠 있던 창이 받는다. 처음 열린 주소는 상관없다
    };

    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onMessage);
    }
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onMessage);
      }
    };
  }, [router]);

  return null;
}
