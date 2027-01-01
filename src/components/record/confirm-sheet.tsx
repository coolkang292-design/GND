"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export type ConfirmAsk = {
  title: string;
  body: string;
  /** 지우는 버튼 문구 — 무엇이 일어나는지 말한다 */
  confirmLabel: string;
  onConfirm: () => void;
  /** 큰 버튼 문구. 없으면 "그대로 두기" */
  keepLabel?: string;
  /** 큰 버튼을 누르거나 창을 닫았을 때 더 할 일 */
  onKeep?: () => void;
};

/**
 * 기록이 사라지거나 이상한 기록이 저장되기 전에 한 번 묻는다 (2026-12-30).
 *
 * ⚠️ `window.confirm`으로 되돌리지 마라 — 앱 안 브라우저는 창 없이 "아니오"를 돌려줘
 *    영영 못 지운다(`FinishConfirm`과 같은 이유).
 */
export function ConfirmSheet({ ask, onClose }: { ask: ConfirmAsk; onClose: () => void }) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const keep = () => {
    onClose();
    ask.onKeep?.();
  };
  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  return createPortal(
    <>
      <div className="fixed inset-0 z-[54] bg-black/70" aria-hidden onClick={keep} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-sheet-title"
        aria-describedby="confirm-sheet-body"
        onKeyDown={(e) => {
          if (e.key === "Escape") keep();
        }}
        className="fixed inset-x-0 bottom-0 z-[55] mx-auto w-full max-w-[480px] rounded-t-[22px] border-t border-line bg-surface px-5 pt-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
      >
        <h2 id="confirm-sheet-title" className="text-[20px] leading-tight font-black tracking-[-0.03em] break-keep">
          {ask.title}
        </h2>
        <p id="confirm-sheet-body" className="mt-2 text-[14px] break-keep text-muted">
          {ask.body}
        </p>
        <button
          ref={keepRef}
          type="button"
          onClick={keep}
          className="mt-5 h-14 w-full rounded-card bg-accent text-[16px] font-extrabold text-accent-ink active:bg-accent-press"
        >
          {ask.keepLabel ?? "그대로 두기"}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            ask.onConfirm();
          }}
          className="mt-2 h-12 w-full rounded-card text-[14px] font-bold text-warn"
        >
          {ask.confirmLabel}
        </button>
      </div>
    </>,
    document.body,
  );
}
