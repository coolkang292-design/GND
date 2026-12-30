"use client";

import { useEffect, useRef } from "react";

import { IDLE_LIMIT_SECONDS } from "@/lib/domain/idle-guard";

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, "0");
  const ss = String(safe % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

/**
 * 무동작 정지 알림 (설계 2026-08-01).
 *
 * 배경을 눌러도, Esc를 눌러도 닫히지 않는다. 그냥 닫을 수 있으면 정지 자체가
 * 무의미해진다 — 반드시 [이어서 운동]이나 [운동 종료] 중 하나를 골라야 한다.
 */
export function IdlePauseModal({
  pausedSeconds,
  manual = false,
  busy,
  onResume,
  onFinish,
  onFinishWithoutPhoto,
  onCancel,
}: {
  /** 지금까지 멈춰 있던 시간(초) */
  pausedSeconds: number;
  manual?: boolean;
  busy: boolean;
  onResume: () => void;
  onFinish: () => void;
  /** 있으면 `onFinish`가 카메라까지 연다 — 사진 없이 끝내는 길을 따로 둔다 */
  onFinishWithoutPhoto?: () => void;
  /** 이번 운동 기록을 통째로 버린다. 확인창은 부모가 띄운다. */
  onCancel?: () => void;
}) {
  const resumeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    resumeRef.current?.focus();
  }, []);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/70" aria-hidden />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-pause-title"
        aria-describedby="idle-pause-body"
        className="fixed inset-x-4 top-1/2 z-50 -translate-y-1/2 rounded-card border border-warn bg-surface p-5 text-center shadow-card"
      >
        <div className="text-4xl">⏸️</div>
        <h2 id="idle-pause-title" className="mt-2 text-lg font-extrabold">
          {manual ? "전체 운동 일시정지 중" : "운동 시간을 멈췄어요"}
        </h2>
        <p id="idle-pause-body" className="mt-1.5 text-[12.5px] leading-5 text-muted">
          {manual
            ? "일시정지 중에는 전체 운동시간과 진행 중인 종목의 시간이 함께 멈춥니다."
            : `${Math.round(IDLE_LIMIT_SECONDS / 60)}분 동안 아무 기록이 없어서 시간 카운팅을 정지했어요. 멈춘 시간은 오늘 운동 시간에 포함되지 않아요.`}
        </p>
        <p className="mt-3 font-mono text-3xl font-extrabold text-warn">
          {formatDuration(pausedSeconds)}
        </p>
        <p className="mt-0.5 text-[11px] text-faint">멈춰 있는 시간</p>

        <button
          ref={resumeRef}
          type="button"
          onClick={onResume}
          disabled={busy}
          className="mt-5 h-12 w-full rounded-card bg-accent text-sm font-extrabold text-accent-ink disabled:opacity-60"
        >
          ▶ 이어서 운동
        </button>
        <button
          type="button"
          onClick={onFinish}
          disabled={busy}
          className="mt-2 h-12 w-full rounded-card border border-line bg-surface-2 text-sm font-bold disabled:opacity-60"
        >
          {busy ? "처리 중…" : onFinishWithoutPhoto ? "끝내고 사진 찍기" : "운동 종료하고 기록"}
        </button>
        {onFinishWithoutPhoto && (
          <button
            type="button"
            onClick={onFinishWithoutPhoto}
            disabled={busy}
            className="mt-2 h-11 w-full rounded-card text-[13px] font-bold text-muted disabled:opacity-60"
          >
            사진 없이 끝내기
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="mt-2 h-11 w-full rounded-card text-[13px] font-bold text-faint disabled:opacity-60"
          >
            운동 취소 (기록 안 남김)
          </button>
        )}
      </div>
    </>
  );
}
