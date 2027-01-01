import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

/**
 * 알림을 누른 뒤 **도착했는지** 한 줄 (0180, 2027-01-01).
 *
 * 2026-12-08에 고친 뒤에도 "안 간다"는 말이 나왔는데, 몇 번 중 몇 번 실패하는지 알 길이 없었다.
 *  - already: 폰이 제대로 열었다 · moved: 앱이 옮겼다 · forced: 안 옮겨져 새로 열었다
 *  - missed: 쪽지를 너무 늦게 읽었다 = 사용자는 엉뚱한 화면을 봤다
 *
 * ⚠️ 화면 이름(`/feed`)만 보낸다. 누구의 어떤 운동인지(쿼리)는 보내지 않는다.
 * ⚠️ 던지지 않는다. 계측이 앱을 멈추면 안 된다.
 */
export type LandingOutcome = "already" | "moved" | "forced" | "missed";

export function devicePlatform(ua: string): "ios" | "android" | "other" {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  return /Android/i.test(ua) ? "android" : "other";
}

export async function logPushLanding(
  outcome: LandingOutcome,
  via: "pending" | "message",
  url: string,
): Promise<void> {
  try {
    if (!isSupabaseConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    // 로그인 확인이 끝난 뒤에 보낸다 — 없으면 DB가 거부한다
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await supabase.from("push_landings").insert({
      outcome,
      via,
      screen: url.split(/[?#]/)[0].slice(0, 40),
      platform: devicePlatform(navigator.userAgent),
    });
  } catch {
    // 계측은 앱을 멈추지 않는다
  }
}
