import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { signupConsentRows } from "@/lib/domain/privacy-notice";

/**
 * 가입 동의 두 줄(만 14세 확인·처리방침 안내 확인)을 남긴다 (0155, 2026-12-02).
 *
 * ⚠️ **실패하면 던진다.** 기록 없이 가입을 진행하면 "언제 동의했는지" 근거가 없는 계정이
 *    생긴다. 부르는 쪽(온보딩 STEP 02)이 프로필 저장을 멈춘다.
 * RLS `user_consents_insert_own`이 남의 `user_id`로 쓰는 것을 막는다(리허설로 42501 확인).
 */
export async function recordSignupConsents(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.from("user_consents").insert(signupConsentRows(userId));
  if (error) throw error;
}
