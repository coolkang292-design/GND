// GND 서비스워커 — 설치 가능성(installability) + 웹 푸시 수신.
// 오프라인 캐싱 전략은 P1에서 고도화.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // 네트워크 passthrough (기본 동작)
});

self.addEventListener("push", (event) => {
  let payload = { title: "GND", body: "", url: "/home" };
  try {
    const data = event.data ? event.data.json() : null;
    if (data && typeof data === "object") {
      payload = {
        title: data.title || "GND",
        body: data.body || "",
        url: data.url || "/home",
      };
    }
  } catch {
    // 파싱 실패 시 기본 페이로드로 표시
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/gnd-monogram-192.png",
      badge: "/icons/gnd-monogram-badge-96.png",
      data: { url: payload.url },
    }),
  );
});

// 같은 출처 경로만 허용한다. 페이로드가 이상하면 /home.
function resolveTarget(raw) {
  try {
    const u = new URL(raw || "/home", self.location.origin);
    if (u.origin !== self.location.origin) return "/home";
    return u.pathname + u.search + u.hash;
  } catch {
    return "/home";
  }
}

// "가야 할 곳" 쪽지 — 앱(`service-worker-register.tsx`)이 뜰 때·다시 보일 때 읽는다.
// ⚠️ 이름 두 개는 `src/lib/domain/sw-navigate.ts`의 상수와 같아야 한다(테스트가 대조한다).
const PENDING_LANDING_CACHE = "gnd-landing";
const PENDING_LANDING_KEY = "/__gnd/pending-landing";

async function savePendingLanding(target) {
  try {
    const cache = await caches.open(PENDING_LANDING_CACHE);
    await cache.put(
      PENDING_LANDING_KEY,
      new Response(JSON.stringify({ url: target, at: Date.now() }), {
        headers: { "content-type": "application/json" },
      }),
    );
  } catch {
    // 쪽지를 못 남겨도 아래 이동 시도는 그대로 한다
  }
}

/** 열린 창에 "여기로 가 줘"라고 말하고 **앱이 받았다는 답**을 기다린다. 답이 없으면 false. */
const ACK_TIMEOUT_MS = 1200;
function askClient(client, target) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ACK_TIMEOUT_MS);
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        clearTimeout(timer);
        resolve(true);
      };
      client.postMessage({ type: "gnd:navigate", url: target }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

// ⚠️ `client.navigate()`가 성공했다고 답해도 화면이 그대로일 수 있다(iOS 홈 화면 앱 신고).
//    옛 구현은 그 답을 믿고 거기서 끝내서, 앱은 알림이 눌린 줄도 몰랐다. 순서를 바꿨다 (2027-01-01):
//    ⓪ 목적지를 쪽지로 남긴다(아래가 다 조용히 실패해도 앱이 직접 읽고 옮긴다)
//    ① focus → 앱에 메시지. **앱이 받았다고 답하면** 앱이 옮기고 도착까지 확인한다
//    ② 답이 없으면(얼어 있거나 옛 화면) navigate ③ 열린 창이 없거나 다 실패하면 openWindow.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = resolveTarget(
    event.notification.data && event.notification.data.url,
  );

  event.waitUntil(
    (async () => {
      await savePendingLanding(target);
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      // 보고 있던 창을 먼저 쓴다
      windows.sort(
        (a, b) =>
          (b.visibilityState === "visible") - (a.visibilityState === "visible"),
      );
      for (const client of windows) {
        try {
          if ("focus" in client) await client.focus();
        } catch {
          // focus 거부여도 이동은 시도한다
        }
        if (await askClient(client, target)) return;
        try {
          if ("navigate" in client) {
            const navigated = await client.navigate(target);
            if (navigated) return;
          }
        } catch {
          // 다음 창을 시도한다
        }
      }
      try {
        await self.clients.openWindow(target);
      } catch {
        // 쪽지가 남아 있다 — 앱이 다음에 보일 때 읽는다
      }
    })(),
  );
});
