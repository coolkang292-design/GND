"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * **"지금은 알림·설치 안내를 띄우지 마라"는 신호** (2026-12-25).
 *
 * 가입 직후 챌린지로 간 사람에게는 목표 정하기 창이 먼저 뜬다. 그 위에 안내 시트(`InstallGate`)가
 * 겹치면 두 창이 싸우고, 특히 아이폰은 안내를 따라 앱으로 옮겨 가면서 **목표를 안 정한 채** 떠난다
 * (목표가 없으면 시작일에 참가가 빠진다). 그래서 화면이 자기 창을 여는 동안 안내를 잠깐 붙든다.
 *
 * 창이 닫히면 저절로 풀리고, 그때 안내가 이어서 뜬다.
 */
let holds = 0;
const listeners = new Set<() => void>();

function change(delta: number) {
  holds += delta;
  listeners.forEach((l) => l());
}

export function useHoldSetupGuide(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    change(1);
    return () => change(-1);
  }, [active]);
}

export function useSetupGuideHeld(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => holds > 0,
    () => false,
  );
}
