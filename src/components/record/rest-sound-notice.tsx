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
  if (status === "starting") {
    return (
      <p
        role="status"
        className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-card-sm border border-line bg-surface-2 text-[12.5px] font-extrabold text-muted"
      >
        <span aria-hidden>🔈</span> 소리 켜는 중…
      </p>
    );
  }
  if (status !== "blocked" && status !== "failed") return null;
  return (
    <div className="mt-2.5">
      <button
        type="button"
        onClick={turnOnRestCountdownAudio}
        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-card-sm border border-warn/60 bg-surface-2 text-[12.5px] font-extrabold text-warn active:bg-surface-3"
      >
        <span aria-hidden>🔇</span>
        {status === "failed" ? "안 켜졌어요 · 다시 눌러 보기" : "눌러서 소리 켜기"}
      </button>
      {status === "failed" && (
        <p className="mt-1.5 text-center text-[11.5px] text-muted">
          계속 안 되면 앱을 완전히 닫았다 열어 주세요. 운동 기록은 남아 있어요
        </p>
      )}
    </div>
  );
}
