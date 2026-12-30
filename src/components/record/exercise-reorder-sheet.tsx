"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/icon";
import type { LocalExercise } from "@/lib/workout";

const ROW_HEIGHT_PX = 60;

/**
 * 운동 순서 시트 — 몇 번째에 무엇을 하는지 보고, 그 자리에서 바꾼다
 * (설계 2026-07-19, 번호·상태·위아래 버튼 2026-12-30).
 *
 * ⚠️ **끄는 동안에는 목록을 바꾸지 않는다.** 예전엔 한 칸 넘을 때마다 목록을 바꿨는데,
 *    그러면 끌던 줄이 화면에서 뽑혔다 다시 꽂히면서 손가락을 놓친다(`lostpointercapture`).
 *    지금은 그림만 밀어 두고 손을 뗄 때 한 번 옮긴다.
 */
export function ExerciseReorderSheet({
  exercises,
  currentKey = null,
  nextKey = null,
  onMove,
  onRemove,
  onClose,
}: {
  exercises: LocalExercise[];
  /** 지금 하는 종목 — 운동 중에만 넘긴다 */
  currentKey?: string | null;
  nextKey?: string | null;
  onMove: (from: number, to: number) => void;
  onRemove: (exKey: string) => void;
  onClose: () => void;
}) {
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const startYRef = useRef(0);

  const targetOf = (from: number, dy: number) =>
    Math.min(Math.max(from + Math.round(dy / ROW_HEIGHT_PX), 0), exercises.length - 1);
  const dragTo = drag ? targetOf(drag.from, drag.dy) : null;

  function shiftOf(index: number): number {
    if (!drag || dragTo === null) return 0;
    if (index === drag.from) return drag.dy;
    if (index > drag.from && index <= dragTo) return -ROW_HEIGHT_PX;
    if (index < drag.from && index >= dragTo) return ROW_HEIGHT_PX;
    return 0;
  }

  function statusOf(exercise: LocalExercise): string {
    const done = exercise.sets.filter((set) => set.done).length;
    const total = exercise.sets.length;
    if (total > 0 && done === total) return "끝냄";
    const sets = done > 0 ? `${done}/${total}세트` : `${total}세트`;
    if (exercise.key === currentKey) return `지금 · ${sets}`;
    if (exercise.key === nextKey) return `다음 · ${sets}`;
    return sets;
  }

  return createPortal(
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="운동 순서"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[82dvh] w-full max-w-[480px] flex-col rounded-t-[22px] border-t border-line bg-surface px-4 pt-4 shadow-card"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
      >
        <div className="mx-auto mb-3 h-1 w-10 flex-none rounded-full bg-line" />
        <h3 className="text-center text-base font-extrabold">운동 순서</h3>
        <p className="mt-1 mb-2 text-center text-[12px] text-muted">
          위에서부터 차례로 해요. 화살표를 누르거나 ≡를 끌어 바꾸세요
        </p>

        <ol className="overflow-x-hidden overflow-y-auto">
          {exercises.map((exercise, index) => {
            const finished = exercise.sets.length > 0 && exercise.sets.every((set) => set.done);
            const current = exercise.key === currentKey && !finished;
            const dragging = drag?.from === index;
            return (
              <li
                key={exercise.key}
                aria-current={current ? "step" : undefined}
                style={{
                  height: ROW_HEIGHT_PX,
                  transform: drag ? `translateY(${shiftOf(index)}px)` : undefined,
                  // 손을 뗀 뒤에는 새 자리에 그대로 선다 — 여기 전환을 걸면 한 번 튄다
                  transition: drag && !dragging ? "transform 0.15s" : "none",
                }}
                className={`flex items-center gap-1 border-t border-line first:border-t-0 ${
                  dragging ? "relative z-10 rounded-card-sm bg-surface-2 shadow-card" : ""
                }`}
              >
                <span
                  className={`mr-1.5 grid h-7 w-7 flex-none place-items-center rounded-full text-[13px] font-extrabold tabular-nums ${
                    current
                      ? "bg-accent text-accent-ink"
                      : "bg-surface-3 text-muted"
                  }`}
                >
                  {finished ? <Icon name="check" size={14} strokeWidth={2.6} /> : index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-bold ${finished ? "text-muted" : ""}`}>
                    {exercise.name}
                  </span>
                  <span className={`block text-[11.5px] font-bold ${current ? "text-accent" : "text-muted"}`}>
                    {statusOf(exercise)}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => onMove(index, index - 1)}
                  aria-label={`${exercise.name} 위로`}
                  className="grid h-11 w-9 flex-none place-items-center text-text disabled:opacity-25"
                >
                  <Icon name="chevron" size={17} className="-rotate-90" />
                </button>
                <button
                  type="button"
                  disabled={index === exercises.length - 1}
                  onClick={() => onMove(index, index + 1)}
                  aria-label={`${exercise.name} 아래로`}
                  className="grid h-11 w-9 flex-none place-items-center text-text disabled:opacity-25"
                >
                  <Icon name="chevron" size={17} className="rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(exercise.key)}
                  aria-label={`${exercise.name} 삭제`}
                  className="grid h-11 w-9 flex-none place-items-center text-muted"
                >
                  <Icon name="close" size={15} />
                </button>
                <button
                  type="button"
                  aria-label={`${exercise.name} 순서 이동`}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    startYRef.current = event.clientY;
                    setDrag({ from: index, dy: 0 });
                  }}
                  onPointerMove={(event) => {
                    if (drag) setDrag({ from: drag.from, dy: event.clientY - startYRef.current });
                  }}
                  onPointerUp={(event) => {
                    if (!drag) return;
                    const to = targetOf(drag.from, event.clientY - startYRef.current);
                    setDrag(null);
                    if (to !== drag.from) onMove(drag.from, to);
                  }}
                  onPointerCancel={() => setDrag(null)}
                  style={{ touchAction: "none" }}
                  className="flex h-11 w-9 flex-none cursor-grab items-center justify-center text-lg text-muted active:cursor-grabbing"
                >
                  ≡
                </button>
              </li>
            );
          })}
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="mt-3 h-12 flex-none rounded-card bg-accent text-sm font-extrabold text-accent-ink"
        >
          완료
        </button>
      </div>
    </>,
    document.body,
  );
}
