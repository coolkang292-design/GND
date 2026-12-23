import { stringFromBase64URL } from "@supabase/ssr";

/**
 * "이 기기는 **다시 로그인할 수 있는 회원**이 쓰던 곳"이라는 표시 (2026-12-23).
 *
 * 왜 따로 적나: 서버가 저장된 로그인을 거절하면(만료·다른 기기에서 전체 로그아웃·계정 삭제)
 * supabase-js가 저장된 로그인을 **먼저 지우고** `session: null, error: null`을 준다.
 * 앱에는 "처음 온 사람"과 똑같이 보여서, 표시가 없으면 회원에게 말없이 새 빈 계정이 생긴다.
 *
 * ⚠️ 익명 계정에는 남기지 않는다. 그 사람은 다시 로그인할 방법이 없어서 "다시 로그인해 주세요"가
 *    막다른 길이 된다.
 * ⚠️ 누구였는지는 적지 않는다. 있다/없다만 있으면 된다.
 * ⚠️ 어떤 경우에도 던지지 않는다.
 */
const STORAGE_KEY = "gnd:member-login";

type UserLike = { is_anonymous?: boolean } | null | undefined;

/** 지금 로그인한 사람에 맞춘다. 익명이면 지운다 — 새로 시작하기를 고른 것이다. */
export function rememberMemberLogin(user: UserLike): void {
  if (typeof user?.is_anonymous !== "boolean") return;
  try {
    if (user.is_anonymous) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // 프라이빗 모드 등 — 표시를 못 남기면 예전 동작으로 돌아갈 뿐이다.
  }
}

/** 스스로 로그아웃했거나 계정이 사라졌다. "풀린 것"이 아니므로 다시 로그인하라고 하지 않는다. */
export function forgetMemberLogin(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시
  }
}

export function hadMemberLogin(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 저장된 로그인 쿠키를 보고 표시를 남긴다. **거절당해 지워지기 전에** 불러야 한다.
 *
 * 이 기능이 나오기 전부터 로그인해 있던 회원은 표시가 없다. 오래 쉬다 온 사람이 바로 거절당할
 * 사람이라, 쿠키를 안 보면 정작 필요한 첫 번째에 못 막는다.
 * 쿠키 모양은 `@supabase/ssr`이 정한다: `sb-<ref>-auth-token(.0, .1 …)` = `base64-` + JSON.
 */
export function rememberMemberLoginFromCookie(cookie: string): void {
  try {
    const chunks = cookie
      .split("; ")
      .flatMap((pair) => {
        const m = /^sb-[^=]+-auth-token(?:\.(\d+))?=(.*)$/.exec(pair);
        return m ? [{ order: Number(m[1] ?? 0), value: decodeURIComponent(m[2]) }] : [];
      })
      .sort((a, b) => a.order - b.order);
    if (chunks.length === 0) return;
    const raw = chunks.map((c) => c.value).join("");
    const json = raw.startsWith("base64-") ? stringFromBase64URL(raw.slice(7)) : raw;
    rememberMemberLogin((JSON.parse(json) as { user?: UserLike }).user);
  } catch {
    // 모르는 모양이면 아무것도 하지 않는다
  }
}
