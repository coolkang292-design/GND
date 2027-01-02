"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/icon";

/**
 * 안 한 세트가 남았는데 끝낼 때 한 번 묻는다.
 *
 * ⚠️ `window.confirm`으로 되돌리지 마라 (2026-12-30). 앱 안 브라우저는 창 없이 "아니오"를
 *    돌려주고, 창을 닫은 뒤에는 아이폰이 카메라를 안 열어 줄 수 있다. 여기 버튼을 누르는
 *    것이 새 누름이라 그 자리에서 카메라가 열린다.
 */
export function FinishConfirm({
  incomplete,
  withPhoto,
  onConfirm,
  onClose,
}: {
  incomplete: number;
  withPhoto: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  return createPortal(
    <>
      <div className="fixed inset-0 z-[54] bg-black/70" aria-hidden onClick={onClose} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="finish-confirm-title"
        aria-describedby="finish-confirm-body"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        className="fixed inset-x-0 bottom-0 z-[55] mx-auto w-full max-w-[480px] rounded-t-[22px] border-t border-line bg-surface px-5 pt-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
      >
        <h2 id="finish-confirm-title" className="text-[22px] leading-tight font-black tracking-[-0.03em] break-keep">
          안 한 세트가 {incomplete}개 남았어요
        </h2>
        <p id="finish-confirm-body" className="mt-2 text-[14px] break-keep text-muted">
          한 것만 기록되고, 오늘 계획은 비워져요. 이대로 끝낼까요?
        </p>
        <button
          type="button"
          onClick={onConfirm}
          className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-card bg-accent text-[16px] font-extrabold text-accent-ink active:bg-accent-press"
        >
          {withPhoto && <Icon name="camera" size={19} />}
          {withPhoto ? "끝내고 땀샷 인증" : "이대로 끝내기"}
        </button>
        <button
          ref={keepRef}
          type="button"
          onClick={onClose}
          className="mt-2 h-12 w-full rounded-card text-[14px] font-bold text-muted"
        >
          계속 운동하기
        </button>
      </div>
    </>,
    document.body,
  );
}
