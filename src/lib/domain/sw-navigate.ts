/**
 * 서비스워커가 알림 클릭 때 열린 창으로 보내는 이동 메시지 (`public/sw.js`).
 *
 * 앱이 열려 있는데 `client.navigate()`가 안 먹는 환경(제어되지 않는 창, iOS 홈 화면
 * 앱)에서 이 메시지가 대체 경로다. 받는 쪽은 **같은 출처의 앱 경로만** 따른다.
 */
export const SW_NAVIGATE_TYPE = "gnd:navigate";

/** 앱 안 경로(`/x`)인가. `//evil.com`, `/\evil.com`, `https://…`는 거른다. */
function isAppPath(url: unknown): url is string {
  return (
    typeof url === "string" &&
    url.startsWith("/") &&
    !url.startsWith("//") &&
    !url.startsWith("/\\")
  );
}

/** 메시지 데이터에서 이동할 경로를 꺼낸다. 형식이 틀리면 null. */
export function parseSwNavigateMessage(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const { type, url } = data as { type?: unknown; url?: unknown };
  if (type !== SW_NAVIGATE_TYPE) return null;
  return isAppPath(url) ? url : null;
}

/* ── 알림이 남기는 "가야 할 곳" 쪽지 (2026-12-08) ─────────────────────────────
   서비스워커는 알림을 누르는 순간 목적지를 **Cache Storage에 먼저 적고**, 그다음
   navigate → postMessage → openWindow를 시도한다. 앱은 뜰 때·다시 보일 때 이 쪽지를
   읽어, 아직 거기 안 가 있으면 router로 옮긴다.

   왜 필요한가 — 위 세 경로는 전부 "창이 그 순간 살아서 받아 준다"를 전제한다.
   iOS 홈 화면 앱은 백그라운드 창을 얼려 두거나, navigate를 무시하거나, 알림으로
   열 때 목적지 대신 마지막 화면(또는 start_url)을 띄울 수 있다. 그러면 사용자는
   알림을 눌렀는데 엉뚱한 화면을 본다(사용자 신고 2026-12-08 "운동 시작 알림을 눌러도
   응원 화면으로 안 간다"). 쪽지는 **앱이 어떤 경로로 뜨든 앱이 직접 읽는다.**

   ⚠️ 이 상수는 `public/sw.js`와 같아야 한다(서비스워커는 이 모듈을 import하지 못한다).
      `sw-navigate.test.ts`가 sw.js 본문에서 두 값을 찾아 대조한다. */
export const PENDING_LANDING_CACHE = "gnd-landing";
export const PENDING_LANDING_KEY = "/__gnd/pending-landing";
/** 이보다 오래된 쪽지는 버린다 — 어제 누른 알림이 오늘 앱을 열 때 끌고 가면 안 된다 */
export const PENDING_LANDING_TTL_MS = 2 * 60 * 1000;

/** 쪽지 JSON에서 목적지를 꺼낸다. 형식이 틀리거나 오래됐으면 null. */
export function parsePendingLanding(raw: unknown, nowMs: number): string | null {
  if (!raw || typeof raw !== "object") return null;
  const { url, at } = raw as { url?: unknown; at?: unknown };
  if (!isAppPath(url) || typeof at !== "number" || !Number.isFinite(at)) return null;
  const age = nowMs - at;
  // 시계가 살짝 어긋난 기기를 위해 미래 쪽은 1분까지 봐준다
  if (age > PENDING_LANDING_TTL_MS || age < -60 * 1000) return null;
  return url;
}

/**
 * 이미 목적지에 와 있나 — 또 옮기면 안 되는 경우.
 *
 * ⚠️ `initial`(이 문서가 처음 열린 주소)을 같이 본다. 기록 탭은 `?suggest`를 읽자마자
 *    주소에서 지운다. 알림이 창을 `/record?suggest=1`로 새로 열었으면 쪽지를 읽을 때쯤
 *    주소는 이미 `/record`라서, 지금 주소만 보면 "아직 안 갔다"로 오판하고 한 번 더
 *    보낸다 — 제안이 두 번 담긴다.
 */
export function isAlreadyAt(
  target: string,
  current: string,
  initial: string | null,
): boolean {
  return target === current || target === initial;
}
