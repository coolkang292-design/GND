"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { applyTheme, loadThemeMode, subscribeThemeMode, watchTheme, type ThemeMode } from "@/lib/theme";

/** 고른 화면 모드를 지키고, 폰 설정이 바뀌면 새로고침 없이 따라간다. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    applyTheme();
    return watchTheme();
  }, []);
  return children;
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribeThemeMode, loadThemeMode, () => "dark");
}
