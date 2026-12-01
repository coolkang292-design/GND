/**
 * 개인정보 안내·동의 — **순수 상수와 함수만** (2026-12-02).
 * 화면 문구와 DB 기록 규칙을 한 곳에 둔다. 처리방침 본문은 `app/privacy/page.tsx`
 * (Phase C에서 `privacy-policy.ts` 데이터로 옮긴다).
 * 계획: docs/superpowers/plans/2026-12-02-onboarding-privacy-consent.md
 *
 * ⚠️ 2023 개정 개인정보보호법 제15조1항4호 — 서비스(계약) 이행에 필요한 정보(닉네임·운동 기록)는
 *    동의 없이 처리할 수 있다. 그래서 "필수 동의" 체크를 늘리지 않는다. 가입에서 받는 것은
 *    **만 14세 이상 확인**(제22조의2, GND엔 보호자 동의 절차가 없다)과 **처리방침 안내 확인** 둘뿐이다.
 *
 * ⚠️ `PRIVACY_POLICY_VERSION`은 `/privacy`의 최종 개정일(`LAST_UPDATED`)과 **같아야 한다.**
 *    처리방침을 고치면 둘 다 올린다 — 누가 어느 판을 보고 가입했는지가 이 값으로 남는다.
 */
export const PRIVACY_POLICY_VERSION = "2026-09-03";

/** DB `user_consents.kind` check 제약(0155)과 같은 순서·값 */
export const SIGNUP_CONSENT_KINDS = ["age_14_plus", "privacy_notice"] as const;
export type SignupConsentKind = (typeof SIGNUP_CONSENT_KINDS)[number];

export type ConsentRow = { user_id: string; kind: SignupConsentKind; version: string };

export function signupConsentRows(userId: string): ConsentRow[] {
  return SIGNUP_CONSENT_KINDS.map((kind) => ({
    user_id: userId,
    kind,
    version: PRIVACY_POLICY_VERSION,
  }));
}

/** STEP 02(닉네임) 화면 문구 */
export const SIGNUP_NOTICE_COPY = {
  ageLabel: "[필수] 만 14세 이상이에요",
  ageMissing: "만 14세 이상인지 확인해 주세요.",
  under14: "만 14세 미만은 아직 보호자 동의 절차가 없어 가입할 수 없어요.",
  notice: "「다음」을 누르면 GND가 서비스를 위해 닉네임과 운동 기록을 저장해요.",
  policyLink: "개인정보 처리방침 보기",
} as const;
