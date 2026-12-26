import { useEffect } from "react";

/** 화면이 꺼지지 않게 — 못 해도 시계는 맞다(시작한 시각으로 센다) */
export function useScreenAwake(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: { release: () => Promise<void> } | null = null;
    let ended = false;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
        };
        const next = (await nav.wakeLock?.request("screen")) ?? null;
        if (ended) void next?.release().catch(() => undefined);
        else lock = next;
      } catch {
        // 저전력 모드 등 — 무해하다
      }
    };
    void request();
    // 다른 앱에 다녀오면 풀린다 — 돌아올 때 다시 건다
    const onVisible = () => void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
