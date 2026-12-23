/**
 * 계정 확인 실패의 **분류와 메모** (2026-12-23).
 *
 * 왜 기기에 적나: 실패한 순간에는 계정이 없거나 인터넷이 없어서 서버에 보낼 수가 없다.
 * 그래서 서버 기록만 보면 "실패 0건"인데 사용자는 실패 화면을 봤다고 하는 일이 생긴다.
 * 마지막 실패 하나를 기기에 적어 두고, 계정이 확인된 뒤 `FunnelTracker`가 보낸다.
 *
 * ⚠️ 원문 오류·전체 주소를 담지 않는다. 주소에는 초대 코드가 들어 있다(`/invite/GND-…`).
 * ⚠️ 어떤 경우에도 던지지 않는다 — 계측이 로그인을 막으면 안 된다.
 */

export type AuthFailureReason = "network" | "rate_limited" | "unknown";

const STORAGE_KEY = "gnd:auth-failure";

type ErrorLike = { name?: unknown; status?: unknown };

/** supabase-js 오류를 사용자에게 다르게 말해야 하는 세 갈래로 나눈다. */
export function classifyAuthError(error: unknown): AuthFailureReason {
  const { name, status } = (error ?? {}) as ErrorLike;
  if (status === 429) return "rate_limited";
  // 응답이 아예 없었거나(0) 서버가 잠깐 아픈 것(5xx). supabase-js가 둘을 이 이름으로 묶는다.
  if (name === "AuthRetryableFetchError") return "network";
  // 다른 탭과 갱신이 겹친 것. 저장된 로그인은 살아 있으니 새 계정을 만들면 안 된다.
  if (name === "AuthRefreshDiscardedError") return "network";
  // 감싸지 않은 fetch 실패 — 브라우저마다 문구가 달라("Load failed" 등) 이름으로 본다.
  if (name === "TypeError") return "network";
  if (typeof status === "number" && status >= 500) return "network";
  return "unknown";
}

/** `/invite/GND-ABCDE` → `invite`. 뒤 칸은 버린다. */
function screenOf(pathname: string): string {
  return pathname.split("/").filter(Boolean)[0]?.slice(0, 20) ?? "root";
}

export function rememberAuthFailure(
  /** `signed_out`은 화면에 오류로 띄우지 않지만(로그인이 풀린 것) 얼마나 생기는지는 센다 */
  reason: AuthFailureReason | "signed_out",
  pathname: string,
  now: Date = new Date(),
): void {
  try {
    const minute = now.toISOString().slice(0, 16) + "Z";
    localStorage.setItem(STORAGE_KEY, `${reason}:${screenOf(pathname)}@${minute}`);
  } catch {
    // 프라이빗 모드 등 — 메모를 못 남길 뿐이다.
  }
}

export function readAuthFailure(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearAuthFailure(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시
  }
}
