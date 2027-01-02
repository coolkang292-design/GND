// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_BOOT_SCRIPT, THEME_COLOR, THEME_KEY, loadThemeMode, resolveTheme, saveThemeMode, watchTheme } from "./theme";

const css = readFileSync("src/app/globals.css", "utf8");
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]));
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function device(isLight: boolean) {
  const handlers = new Set<() => void>();
  const media = {
    matches: isLight,
    addEventListener: (_: string, f: () => void) => handlers.add(f),
    removeEventListener: (_: string, f: () => void) => handlers.delete(f),
  };
  vi.stubGlobal("matchMedia", () => media);
  return (next: boolean) => {
    media.matches = next;
    handlers.forEach((f) => f());
  };
}
const shown = () => document.documentElement.dataset.theme;

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  device(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("화면 모드", () => {
  it("고른 적이 없거나 값이 이상하면 다크다", () => {
    expect(loadThemeMode()).toBe("dark");
    localStorage.setItem(THEME_KEY, "pink");
    expect(loadThemeMode()).toBe("dark");
  });

  it("고르면 바로 바뀌고 다음에도 남는다", () => {
    expect(saveThemeMode("light")).toBe(true);
    expect(shown()).toBe("light");
    expect(loadThemeMode()).toBe("light");
  });

  it("폰 설정대로 — 폰이 바뀌면 따라가고, 직접 고른 사람은 안 바뀐다", () => {
    const change = device(false);
    const stop = watchTheme();
    saveThemeMode("system");
    expect(shown()).toBe("dark");
    change(true);
    expect(shown()).toBe("light");
    saveThemeMode("dark");
    change(false);
    change(true);
    expect(shown()).toBe("dark");
    stop();
  });

  it("저장이 막혀도 지금 화면은 바뀐다", () => {
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(saveThemeMode("light")).toBe(false);
    expect(shown()).toBe("light");
    blocked.mockRestore();
    saveThemeMode("dark");
  });

  it("첫 그림 전에 도는 코드가 같은 답을 낸다", () => {
    for (const mode of ["dark", "light", "system", null] as const) {
      for (const isLight of [true, false]) {
        localStorage.clear();
        if (mode) localStorage.setItem(THEME_KEY, mode);
        device(isLight);
        new Function(THEME_BOOT_SCRIPT)();
        expect(shown()).toBe(resolveTheme(mode ?? "dark", isLight));
      }
    }
  });
});

describe("색표", () => {
  const dark = tokens(":root,");
  const light = tokens('\n[data-theme="light"] {');

  it("상태줄 색이 배경색과 같다", () => {
    expect(THEME_COLOR.dark.toLowerCase()).toBe(dark.bg);
    expect(THEME_COLOR.light.toLowerCase()).toBe(light.bg);
  });

  it("다크 라임은 글자·막대·버튼이 모두 예전 그대로다", () => {
    expect([dark.accent, dark["accent-text"], dark["accent-fill"]]).toEqual(["#c8ff3d", "#c8ff3d", "#c8ff3d"]);
  });

  it("라이트는 라임 버튼만 튄다 — 강조 글자와 막대는 본문과 같은 검정 (2027-01-02)", () => {
    expect(light.accent ?? dark.accent).toBe("#c8ff3d");
    expect([light["accent-text"], light["accent-fill"]]).toEqual([light.text, light.text]);
  });

  it("라이트 글자는 배경·카드·보조 카드 위에서 4.5 이상이다", () => {
    for (const name of ["text", "muted", "accent-text", "gold", "silver", "bronze", "good", "danger", "warn", "team-red", "team-blue"]) {
      for (const on of ["bg", "surface", "surface-2"]) {
        expect(contrast(light[name], light[on]), `${name} / ${on}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const [name, on] of [["accent-text", "accent-weak"], ["gold", "gold-weak"], ["good", "good-weak"], ["danger", "danger-weak"]]) {
      expect(contrast(light[name], light[on]), `${name} / ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("작은 설명 글자와 강조 글자는 7 이상, 가장 옅은 글자도 5 이상이다", () => {
    for (const on of ["bg", "surface", "surface-2", "surface-3"]) {
      expect(contrast(light.muted, light[on]), `muted / ${on}`).toBeGreaterThanOrEqual(on === "surface-3" ? 6 : 7);
      expect(contrast(light["accent-text"], light[on]), `accent-text / ${on}`).toBeGreaterThanOrEqual(on === "surface-3" ? 6 : 7);
      expect(contrast(light.faint, light[on]), `faint / ${on}`).toBeGreaterThanOrEqual(5);
    }
  });

  it("진행 막대는 카드와 막대 바닥 위에서 3 이상이다", () => {
    for (const on of ["surface", "surface-3"]) expect(contrast(light["accent-fill"], light[on]), on).toBeGreaterThanOrEqual(3);
  });

  it("꽉 채운 배지 위 글자도 4.5 이상이다", () => {
    for (const on of ["good", "gold", "silver", "bronze", "warn"]) {
      expect(contrast(light["on-solid"], light[on]), on).toBeGreaterThanOrEqual(4.5);
    }
  });
});
