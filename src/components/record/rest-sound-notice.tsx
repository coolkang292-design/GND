"use client";

import { useSyncExternalStore } from "react";

import {
  getRestCountdownAudioStatus,
  subscribeRestCountdownAudioStatus,
  turnOnRestCountdownAudio,
} from "@/lib/rest-countdown-audio";

/**
 * 휴식 중에 비프음이 안 나는 상태면 알린다 (2026-12-22 사장님 신고).
 *
 * 아이폰은 다른 앱에 갔다 오면 소리를 끊고, 손가락이 닿기 전에는 다시 못 켜게 한다.
 * 조용히 실패하면 사용자는 10초·5초가 지난 줄도 모른다 — 그래서 켤 방법을 보여준다.
 * 소리가 멀쩡하면 아무것도 그리지 않는다.
 */
export function RestSoundNotice() {
  const status = useSyncExternalStore(
    subscribeRestCountdownAudioStatus,
    getRestCountdownAudioStatus,
    () => "idle" as const,
  );
  if (status !== "blocked") return null;
  return (
    <button
      type="button"
      onClick={turnOnRestCountdownAudio}
      className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-card-sm border border-warn/60 bg-surface-2 text-[12.5px] font-extrabold text-warn"
    >
      <span aria-hidden>🔇</span> 눌러서 소리 켜기
    </button>
  );
}
