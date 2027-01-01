"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { AutoClosedRecap, CardioAnswer, PendingCardio } from "@/lib/domain/auto-close";
import { MAX_RUN_KM, MAX_RUN_MINUTES, parseKm } from "@/lib/domain/run-log";
import { amountFields, type AmountField } from "@/lib/domain/set-input";
import { durationSecondsOf } from "@/lib/domain/set-timer";
import type { LocalExercise, LocalSet } from "@/lib/workout";

const INPUT =
  "h-12 w-full min-w-0 rounded-[12px] border border-line-strong bg-surface-2 px-3 text-[16px] font-bold disabled:opacity-60";
const QUIET = "h-12 w-full rounded-card text-[14px] font-bold disabled:opacity-60";
const MAIN =
  "h-14 w-full rounded-card bg-accent text-[16px] font-extrabold text-accent-ink active:bg-accent-press disabled:opacity-60";

/** 배경을 눌러도 Esc를 눌러도 닫히지 않는다 — 답하기 전에는 운동이 어중간한 채 남는다 */
function Sheet({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return createPortal(
    <>
      <div className="fixed inset-0 z-[54] bg-black/70" aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auto-closed-title"
        tabIndex={-1}
        className="fixed inset-x-0 bottom-0 z-[55] mx-auto max-h-[88dvh] w-full max-w-[480px] overflow-y-auto rounded-t-[22px] border-t border-line bg-surface px-5 pt-6 outline-none"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
      >
        <h2 id="auto-closed-title" className="text-[20px] leading-tight font-black tracking-[-0.03em] break-keep">
          {title}
        </h2>
        <p className="mt-2 text-[14px] break-keep text-muted">{body}</p>
        {children}
      </div>
    </>,
    document.body,
  );
}

function Choice({ on, label, name, busy, onClick }: {
  on: boolean; label: string; name?: string; busy: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={on}
      disabled={busy}
      onClick={onClick}
      className={`h-12 w-full flex-1 rounded-[12px] border text-[14px] font-bold disabled:opacity-60 ${
        on ? "border-accent bg-accent/15 text-accent" : "border-line-strong text-muted"
      }`}
    >
      {label}
    </button>
  );
}

type Typed = { did: boolean; minutes: string; km: string };
const BLANK: Typed = { did: true, minutes: "", km: "" };

/** 적은 글자 → 답. 아직 덜 적었으면 null */
function answerOf(item: PendingCardio, typed: Typed): CardioAnswer | null {
  if (!typed.did) return { setKey: item.setKey, did: false };
  const minutes = Number(typed.minutes);
  const km = !item.needsDistance || typed.km.trim() === "" ? 0 : parseKm(typed.km);
  if (!(minutes > 0) || minutes > MAX_RUN_MINUTES || km === null || km > MAX_RUN_KM) return null;
  return { setKey: item.setKey, did: true, seconds: minutes * 60, km };
}

const isTime = (field: AmountField) => field.key === "durationSec" || field.key === "durationMin";

function EditField({ name, field, set, cardio, busy, onChange }: {
  name: string; field: AmountField; set: LocalSet; cardio: boolean; busy: boolean;
  onChange: (patch: Partial<LocalSet>) => void;
}) {
  const perUnit = cardio ? 60 : 1;
  const unit = isTime(field) ? (cardio ? "분" : "초") : field.unit;
  const [text, setText] = useState(() =>
    String(isTime(field) ? Math.round(durationSecondsOf(set) / perUnit) : set[field.key]),
  );
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] text-muted">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${name} ${field.label}`}
        value={text}
        disabled={busy}
        onChange={(e) => {
          const next = e.target.value;
          if (!/^[\d.,]*$/.test(next)) return;
          setText(next);
          const value = parseKm(next); // 숫자 읽는 규칙은 거리와 같다(쉼표도 소수점)
          if (value === null) return;
          if (!isTime(field)) return onChange({ [field.key]: field.key === "reps" ? Math.round(value) : value });
          const seconds = Math.round(value * perUnit);
          onChange({ durationSec: seconds, durationMin: Math.floor(seconds / 60) });
        }}
        className={INPUT}
      />
      {unit}
    </label>
  );
}

/** 종료를 안 눌러 닫힌 운동 — 본인이 확인해야 기록이 된다 (설계 2027-01-02) */
export function AutoClosedSheet({
  recap, exercises, busy, error, onSave, onEditSet, onDiscard, onStillGoing,
}: {
  recap: AutoClosedRecap;
  exercises: readonly LocalExercise[];
  busy: boolean;
  error: string | null;
  onSave: (answer: { cardio: CardioAnswer[]; intervalDone: boolean | null }) => void;
  onEditSet: (setKey: string, patch: Partial<LocalSet>) => void;
  onDiscard: () => void;
  onStillGoing: () => void;
}) {
  // ⚠️ 시계 값이나 목표를 미리 채우지 마라 — 안 뛴 거리가 기록이 된다
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [intervalDone, setIntervalDone] = useState<boolean | null>(null);
  const [editing, setEditing] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const answers = recap.pendingCardio.map((item) => answerOf(item, typed[item.setKey] ?? BLANK));
  const cardio = answers.filter((answer): answer is CardioAnswer => answer !== null);
  const ready =
    cardio.length === answers.length &&
    (recap.intervalMinutes === null || intervalDone !== null) &&
    (recap.doneSetCount > 0 || intervalDone === true || cardio.some((answer) => answer.did));
  const change = (key: string, patch: Partial<Typed>) =>
    setTyped((all) => ({ ...all, [key]: { ...BLANK, ...all[key], ...patch } }));

  return (
    <Sheet
      title="종료를 안 눌러서 운동을 닫아 뒀어요"
      body="맞는지 봐 주세요. 저장하면 운동한 날의 기록이 돼요."
    >
      <p className="mt-4 rounded-[14px] bg-surface-2 px-4 py-3 text-[16px] font-extrabold">
        {recap.doneSetCount > 0
          ? `완료한 ${recap.doneSetCount}세트 · ${Math.floor(recap.strengthSeconds / 60)}분`
          : "완료를 누른 세트는 없어요"}
      </p>

      {recap.pendingCardio.map((item) => {
        const value = typed[item.setKey] ?? BLANK;
        return (
          <fieldset key={item.setKey} className="mt-4">
            <legend className="text-[15px] font-extrabold">{item.name}, 얼마나 했어요?</legend>
            {/* 좁은 폰에서 한 줄에 셋을 두면 "안 했어요"가 세로로 찌그러진다 — 버튼은 아랫줄 */}
            <div className="mt-2 space-y-2">
              {value.did && (
                <div className="flex gap-2">
                  <input
                    type="text" inputMode="numeric" autoComplete="off" placeholder="분"
                    aria-label={`${item.name} 시간 분`} value={value.minutes} disabled={busy}
                    onChange={(e) => /^\d{0,3}$/.test(e.target.value) && change(item.setKey, { minutes: e.target.value })}
                    className={INPUT}
                  />
                  {item.needsDistance && (
                    <input
                      type="text" inputMode="decimal" autoComplete="off" placeholder="km (몰라도 돼요)"
                      aria-label={`${item.name} 거리 km`} value={value.km} disabled={busy}
                      onChange={(e) => /^[\d.,]*$/.test(e.target.value) && change(item.setKey, { km: e.target.value })}
                      className={INPUT}
                    />
                  )}
                </div>
              )}
              <Choice
                on={!value.did} label="안 했어요" name={`${item.name} 안 했어요`} busy={busy}
                onClick={() => change(item.setKey, { did: !value.did })}
              />
            </div>
          </fieldset>
        );
      })}

      {recap.intervalMinutes !== null && (
        <fieldset className="mt-4">
          <legend className="text-[15px] font-extrabold">{`인터벌 ${recap.intervalMinutes}분, 끝까지 했나요?`}</legend>
          <div className="mt-2 flex gap-2">
            <Choice on={intervalDone === true} label="끝까지 했어요" busy={busy} onClick={() => setIntervalDone(true)} />
            <Choice
              on={intervalDone === false} label="안 했어요" name="인터벌 안 했어요" busy={busy}
              onClick={() => setIntervalDone(false)}
            />
          </div>
        </fieldset>
      )}

      {editing &&
        exercises.map((ex) =>
          ex.sets.map((set, index) => {
            if (!set.done) return null;
            const name = `${ex.name} ${index + 1}세트`;
            return (
              <div key={set.key} className="mt-3">
                <p className="text-[13px] font-bold">{name}</p>
                <div className="mt-1 flex items-center gap-2">
                  {amountFields(ex.exerciseType, ex.measure).map((field) => (
                    <EditField
                      key={field.key} name={name} field={field} set={set} busy={busy}
                      cardio={ex.exerciseType === "cardio"}
                      onChange={(patch) => onEditSet(set.key, patch)}
                    />
                  ))}
                  <button
                    type="button" aria-label={`${name} 빼기`} disabled={busy}
                    onClick={() => onEditSet(set.key, { done: false })}
                    className="h-12 shrink-0 px-2 text-[13px] font-bold text-warn disabled:opacity-60"
                  >
                    빼기
                  </button>
                </div>
              </div>
            );
          }),
        )}

      {error && <p role="alert" className="mt-4 text-[14px] font-bold break-keep text-warn">{error}</p>}

      <button
        type="button" disabled={busy || !ready} className={`mt-5 ${MAIN}`}
        onClick={() => onSave({ cardio, intervalDone: recap.intervalMinutes === null ? null : intervalDone })}
      >
        {busy ? "처리 중…" : "이대로 저장"}
      </button>
      {recap.doneSetCount > 0 && !editing && (
        <button type="button" disabled={busy} onClick={() => setEditing(true)} className={`mt-2 border border-line bg-surface-2 ${QUIET}`}>
          고치기
        </button>
      )}
      <button type="button" disabled={busy} onClick={onStillGoing} className={`mt-2 border border-line bg-surface-2 ${QUIET}`}>
        아직 운동 중이에요
      </button>
      {discarding ? (
        <div className="mt-2 flex items-center gap-2">
          <p className="flex-1 text-[13px] break-keep text-muted">지우면 되돌릴 수 없어요.</p>
          <button type="button" disabled={busy} onClick={onDiscard} className="h-12 px-3 text-[14px] font-bold text-warn disabled:opacity-60">
            정말 지울게요
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setDiscarding(true)} className={`mt-2 text-faint ${QUIET}`}>
          기록 안 남기기
        </button>
      )}
    </Sheet>
  );
}

/** 알림("아직 운동 중이에요?")으로 들어왔을 때 */
export function StillGoingSheet({ busy, onStillGoing, onFinish }: {
  busy: boolean;
  onStillGoing: () => void;
  onFinish: () => void;
}) {
  return (
    <Sheet title="아직 운동 중이에요?" body="한참 동안 누른 것이 없어서 물어봐요.">
      <button type="button" disabled={busy} onClick={onStillGoing} className={`mt-5 ${MAIN}`}>
        아직 하는 중
      </button>
      <button type="button" disabled={busy} onClick={onFinish} className={`mt-2 border border-line bg-surface-2 ${QUIET}`}>
        운동 끝내기
      </button>
    </Sheet>
  );
}
