/**
 * 퍼널 계측 — **기존 DB가 알 수 없는 5가지만** 기록한다 (배포 D).
 *
 * ⛔ **이건 Mixpanel이 아니다. 모든 클릭을 추적하지 않는다.**
 *    온보딩 완료·첫 운동·챌린지 참가·3회 운동·D7은 이미 `profiles`·
 *    `workout_sessions`·`challenge_participants`가 정확히 알고 있어서 여기서
 *    기록하지 않는다. 같은 사실을 두 곳에 저장하면 숫자가 갈린다.
 *    전수 감사: `docs/analytics/public-beta-funnel-audit.md`
 *
 * ⚠️ **어떤 경우에도 던지지 않는다** (`noteTrail`·`captureAcquisitionOnce`와 같은 규약).
 *    계측이 앱을 죽이면 계측을 안 하느니만 못하다.
 *
 * ⚠️ **개인정보를 싣지 않는다.** 이메일·닉네임·토큰·raw referrer URL·초대 코드
 *    원문·검색어를 넣지 않는다. 실을 수 있는 것은 스키마가 정한 5칸뿐이고
 *    (`source`·`medium`·`campaign`·`error_code`), 자유 JSON 칸이 없다.
 *    0093이 `check` 제약으로 이름과 길이를 강제한다.
 */

import { readAcquisition } from "@/lib/acquisition";
import { clearAuthFailure, readAuthFailure } from "@/lib/auth-failure";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

/** 0093의 `check` 제약과 **정확히 같아야 한다.** 다르면 DB가 거부한다. */
export const FUNNEL_EVENTS = [
  "landing_opened",
  "onboarding_started",
  "identity_link_started",
  "identity_link_failed",
  "challenge_viewed",
  // 0109 — 눌렀지만 끝내지 않은 것. 끝낸 것(생성·참가·목표 저장·첫 운동)은
  // challenges·challenge_participants·user_goals·workout_sessions가 이미 안다.
  "challenge_create_started",
  "challenge_share_started",
  "challenge_goal_started",
  // 0112 — AI 코치 목표 설정을 열었다. 끝냈는지는 training_profiles.created_at이 안다.
  // 생성·열람·체감 응답은 workout_ai_feedback·workout_session_feedback이 센다.
  "ai_coach_onboarding_started",
  // 0162 — 온보딩 STEP 01 → 닉네임 사이 (2026-12-12). 이게 없을 때는 첫 화면을 본 사람(onboarding_started)과
  // 프로필을 만든 사람(profiles) 사이가 통째로 비어서, 첫 화면에서 나갔는지 닉네임 화면에서 나갔는지 몰랐다.
  "onboarding_cta_clicked", // 첫 화면 버튼을 눌렀다. ~2026-12-25 연두 버튼(→ 닉네임), 이후 카카오·구글(→ 로그인)
  "nickname_submit_blocked", // 「다음」을 눌렀는데 못 넘어갔다. 이유는 error_code (아래 NicknameBlockReason)
  // 0164 — 계정 확인에 실패한 적이 있다 (2026-12-23). 실패한 순간에는 보낼 수 없어서
  // 기기에 적어 뒀다가 계정이 확인된 뒤 보낸다. error_code = `이유:화면@UTC시각`.
  "auth_check_failed",
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

/**
 * `nickname_submit_blocked`의 `error_code`. **분류 코드만** 싣는다(닉네임 원문 금지).
 * ⚠️ `unique (user_id, event_name)`이라 사람당 **처음 막힌 이유 하나**만 남는다.
 */
export type NicknameBlockReason =
  | "empty_nickname"
  | "age_unchecked"
  | "consent_failed"
  | "save_failed";

/**
 * 이번 브라우저 세션에서 이미 시도한 이벤트 — 새로고침마다 네트워크를 때리지
 * 않으려는 것뿐이다. **정확성의 방어선이 아니다** — 진짜 중복 방지는 0093의
 * `unique (user_id, event_name)`이 한다. 여기가 비어도 DB가 막는다.
 */
function attemptedKey(event: FunnelEvent): string {
  return `gnd:funnel:${event}`;
}

function alreadyAttempted(event: FunnelEvent): boolean {
  try {
    return sessionStorage.getItem(attemptedKey(event)) === "1";
  } catch {
    return false;
  }
}

function markAttempted(event: FunnelEvent): void {
  try {
    sessionStorage.setItem(attemptedKey(event), "1");
  } catch {
    // 프라이빗 모드 등. 다음 로드에서 한 번 더 시도할 뿐 해가 없다.
  }
}

/**
 * 유입 귀속은 **`landing_opened`에만** 싣는다.
 *
 * 왜 여기에도 싣나: 프로필을 안 만든 사람의 캠페인은 `profiles.acquisition_*`에
 * 영영 안 남는다(`crew.ts`가 프로필 생성 때 쓰기 때문). 인플루언서 링크를 열고
 * 그냥 나간 사람을 세려면 이 값이 여기 있어야 한다.
 */
function landingAttribution(): {
  source: string | null;
  medium: string | null;
  campaign: string | null;
} {
  const a = readAcquisition();
  return {
    source: a?.source ?? null,
    medium: a?.medium ?? null,
    campaign: a?.campaign ?? null,
  };
}

/**
 * 이벤트 한 건 기록. **성공 여부를 돌려주되 던지지 않는다.**
 *
 * @param userId 지금 로그인(익명 포함)한 사용자. 없으면 기록하지 않는다 —
 *   0093의 정책이 `auth.uid() = user_id`를 요구하므로 세션 없이는 어차피 거부된다.
 * @param errorCode `identity_link_failed`·`nickname_submit_blocked`에만 쓴다. **분류 코드만** — raw error 금지.
 */
export async function recordFunnelEvent(
  event: FunnelEvent,
  userId: string | null,
  errorCode?: string,
): Promise<boolean> {
  try {
    if (!isSupabaseConfigured() || !userId) return false;
    if (alreadyAttempted(event)) return false;

    const attribution =
      event === "landing_opened"
        ? landingAttribution()
        : { source: null, medium: null, campaign: null };

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from("analytics_events").insert({
      user_id: userId,
      event_name: event,
      ...attribution,
      // 길이 제약(64)을 넘기면 DB가 통째로 거부한다. 여기서 잘라 둔다.
      error_code: errorCode ? errorCode.slice(0, 64) : null,
    });

    if (error) {
      // 23505 = unique 위반 = **이미 기록됐다.** 정상이므로 표시하고 끝낸다.
      if (error.code === "23505") {
        markAttempted(event);
        return false;
      }
      return false;
    }

    markAttempted(event);
    return true;
  } catch {
    return false;
  }
}

/**
 * 기기에 적어 둔 계정 확인 실패를 보낸다. 적힌 것이 없으면 아무 요청도 하지 않는다.
 *
 * ⚠️ `unique (user_id, event_name)`이라 사람당 **처음 한 번**만 남는다. 두 번째부터는
 *    DB가 중복(23505)으로 답하고, 그때도 메모는 지운다 — 안 지우면 열 때마다 보낸다.
 * ⚠️ 그 밖의 실패(연결 끊김 등)에는 메모를 남겨 둔다. 다음에 다시 보낸다.
 */
export async function flushAuthFailure(userId: string | null): Promise<void> {
  try {
    const memo = readAuthFailure();
    if (!memo || !userId || !isSupabaseConfigured()) return;
    const { error } = await getSupabaseBrowserClient()
      .from("analytics_events")
      .insert({
        user_id: userId,
        event_name: "auth_check_failed" satisfies FunnelEvent,
        error_code: memo.slice(0, 64),
      });
    if (!error || error.code === "23505") clearAuthFailure();
  } catch {
    // 계측은 앱을 멈추지 않는다
  }
}
