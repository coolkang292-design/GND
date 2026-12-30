/**
 * 화면 모드 — 다크 / 라이트 / 기기 설정에 맞춤 (2026-12-30 사용자 지시).
 *
 * 로그인 전 화면에서도 써야 해서 계정이 아니라 **기기** 단위로 남긴다. 고른 적이 없으면 다크다.
 * 실제 색은 `globals.css`의 `[data-theme]`가 정하고, 여기서는 `<html data-theme>`만 바꾼다.
 */
export type ThemeMode = "dark" | "light" | "system";
export type Theme = "dark" | "light";

export const THEME_KEY = "gnd-theme";
/** 브라우저 주소창·상태줄 색 — `globals.css`의 `--bg`와 같은 값이다 */
export const THEME_COLOR: Record<Theme, string> = { dark: "#090A0C", light: "#F5F6F3" };
const LIGHT_QUERY = "(prefers-color-scheme: light)";

const listeners = new Set<() => void>();
/** 저장이 막힌 브라우저에서도 이번 실행 동안은 고른 대로 보인다 */
let unsaved: ThemeMode | null = null;

export function loadThemeMode(): ThemeMode {
  if (unsaved) return unsaved;
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

export function resolveTheme(mode: ThemeMode, deviceIsLight: boolean): Theme {
  if (mode === "system") return deviceIsLight ? "light" : "dark";
  return mode;
}

export function applyTheme(): void {
  const theme = resolveTheme(loadThemeMode(), window.matchMedia?.(LIGHT_QUERY).matches ?? false);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

/** 고른 즉시 바꾼다. 저장하지 못했으면 false — 앱을 다시 열면 원래대로다 */
export function saveThemeMode(mode: ThemeMode): boolean {
  let saved = true;
  try {
    window.localStorage.setItem(THEME_KEY, mode);
    unsaved = null;
  } catch {
    unsaved = mode;
    saved = false;
  }
  applyTheme();
  listeners.forEach((notify) => notify());
  return saved;
}

export function subscribeThemeMode(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** 폰 설정이 바뀌거나 다른 탭에서 고르면 따라간다 */
export function watchTheme(): () => void {
  const media = window.matchMedia?.(LIGHT_QUERY);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== THEME_KEY) return;
    applyTheme();
    listeners.forEach((notify) => notify());
  };
  media?.addEventListener?.("change", applyTheme);
  window.addEventListener("storage", onStorage);
  return () => {
    media?.removeEventListener?.("change", applyTheme);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * 첫 그림이 그려지기 **전에** 도는 코드. 이게 없으면 라이트를 고른 사람은 앱을 열 때마다
 * 검은 화면이 번쩍인다. `resolveTheme`과 같은 규칙이다(`theme.test.ts`가 둘을 대조한다).
 */
export const THEME_BOOT_SCRIPT = `(function(){var t="dark";try{var m=localStorage.getItem("${THEME_KEY}");if(m==="light"||(m==="system"&&matchMedia("${LIGHT_QUERY}").matches))t="light"}catch(e){}document.documentElement.dataset.theme=t})()`;
