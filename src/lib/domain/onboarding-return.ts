/**
 * 온보딩 STEP 03에서 「친구 초대하기」를 골랐는데 아직 카카오·구글이 없을 때 (2026-12-01).
 *
 * 친구 초대 링크·챌린지 방 만들기는 0094가 익명 계정에게 막는다. 그래서 그 자리에서
 * 카카오·구글을 붙이러 떠나는데, OAuth는 페이지를 떠나므로 "돌아와서 갈 곳"을
 * 저장소에 실어 `/auth/callback`까지 나른다(`creator-return.ts`와 같은 방식).
 *
 * ⚠️ **허용 목록만.** 아무 주소나 받으면 열린 리다이렉트가 된다. 지금은 챌린지 만들기 하나다.
 * ⚠️ 저장했다가 버려진 값이 나중의 상관없는 로그인을 가로채지 않게, 읽으면 **반드시 지운다.**
 */
export const ONBOARDING_INVITE_PATH = "/challenge?create=1";

const ALLOWED = new Set<string>([ONBOARDING_INVITE_PATH]);
const KEY = "gnd.onboarding-return";

export function onboardingReturnPath(raw: string | null | undefined): string | null {
  return raw && ALLOWED.has(raw) ? raw : null;
}

export function rememberOnboardingReturn(raw: string | null): void {
  const path = onboardingReturnPath(raw);
  try {
    if (path) localStorage.setItem(KEY, path);
    else localStorage.removeItem(KEY);
  } catch {
    // 저장이 막혀도 연결 자체는 된다. 그때는 기본 착지점(/account)으로 돌아온다.
  }
}

export function consumeOnboardingReturn(): string | null {
  try {
    const path = onboardingReturnPath(localStorage.getItem(KEY));
    localStorage.removeItem(KEY);
    return path;
  } catch {
    return null;
  }
}
