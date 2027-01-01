"use client";

import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/challenge/bottom-sheet";
import { saveYearGoal, getYearRecord } from "@/lib/year-goal";
import {
  clampDays,
  clampKm,
  daysFromWeekly,
  formatGoalKm,
  GOAL_EXAMPLES,
  kmFromMonthly,
  MONTHLY_KM_CHOICES,
  totalsOf,
  WEEKLY_CHOICES,
  yearOf,
  type YearGoal,
  type YearTotals,
} from "@/lib/domain/year-goal";

const CHIP = "h-11 flex-1 rounded-card-sm border text-[14px] font-extrabold";
const ON = "border-accent bg-accent-weak text-accent";
const OFF = "border-line bg-surface-2 text-text";
const STEP =
  "h-11 w-11 flex-none rounded-full border border-line-strong bg-surface-2 text-xl font-bold";

/**
 * 올해 목표 정하기 (2027-01-01).
 *
 * "올해 며칠?"은 어렵고 "일주일에 며칠?"은 쉽다 — 쉬운 쪽을 묻고 올해 숫자로 바꿔 보여 준다.
 * 숫자를 −/+나 타자로 고치면 칸의 불이 꺼진다(칸과 숫자가 다른 말을 하지 않게).
 * 타자로 지워서 빈칸(`""`)이면 저장을 막는다 — 옛 숫자가 모르는 사이에 저장되지 않게.
 */
export function YearGoalSheet({
  userId,
  now,
  done,
  goal,
  onClose,
  onLater,
}: {
  userId: string;
  now: Date;
  /** 올해 이미 한 것 — 중간에 들어온 사람의 목표는 여기에 남은 기간을 더한다 */
  done: YearTotals;
  /** 고치는 중이면 지금 목표 */
  goal: YearGoal | null;
  onClose: () => void;
  /** 저절로 뜬 창에만 있다 — 다시 묻지 않는다 */
  onLater?: () => void;
}) {
  const year = yearOf(now);
  const editing = goal?.workoutDays != null;
  const start = GOAL_EXAMPLES[1];
  const [weekly, setWeekly] = useState<number | null>(editing ? null : start.weekly);
  const [monthly, setMonthly] = useState<number | null>(
    editing ? (goal.distanceKm === null ? 0 : null) : start.monthlyKm,
  );
  const [days, setDays] = useState<number | "">(
    () => goal?.workoutDays ?? daysFromWeekly(start.weekly, done.days, now),
  );
  const [km, setKm] = useState<number | "" | null>(() =>
    editing ? goal.distanceKm : kmFromMonthly(start.monthlyKm, done.km, now),
  );
  const [lastYear, setLastYear] = useState<YearTotals | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getYearRecord(userId, year - 1)
      .then((r) => {
        if (!cancelled) setLastYear(totalsOf(r));
      })
      .catch(() => {
        // 참고로 보여 주는 한 줄이라 없어도 된다
      });
    return () => {
      cancelled = true;
    };
  }, [userId, year]);

  function pickWeekly(n: number) {
    setWeekly(n);
    setDays(daysFromWeekly(n, done.days, now));
  }
  function pickMonthly(n: number) {
    setMonthly(n);
    setKm(kmFromMonthly(n, done.km, now));
  }

  const blank = days === "" || km === "";

  async function save() {
    if (days === "" || km === "") return;
    setBusy(true);
    setFailed(false);
    try {
      await saveYearGoal(userId, year, { workoutDays: days, distanceKm: km });
      onClose();
    } catch (error) {
      console.error("[year-goal] 저장 실패", error);
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      titleId="year-goal-title"
      onClose={onClose}
      header={
        <div>
          <h2 id="year-goal-title" className="text-[22px] font-black tracking-tight">
            {year}년, 얼마나 흘릴래?
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            {lastYear && lastYear.days > 0
              ? `작년엔 ${lastYear.days}일${lastYear.km >= 1 ? `, ${formatGoalKm(lastYear.km)}km` : ""} 했다`
              : "비슷한 걸 고르면 숫자는 알아서 채워진다"}
          </p>
        </div>
      }
      footer={
        <div>
          {failed && (
            <p role="alert" className="mb-2 text-center text-[13px] font-bold text-danger">
              저장하지 못했어요. 다시 눌러 주세요.
            </p>
          )}
          {blank && (
            <p role="status" className="mb-2 text-center text-[13px] font-bold text-muted">
              빈칸에 숫자를 적으면 저장할 수 있어요
            </p>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy || blank}
            className="h-[52px] w-full rounded-card-sm bg-accent text-[16px] font-black text-accent-ink disabled:opacity-60"
          >
            {busy ? "저장하는 중" : "이걸로 간다"}
          </button>
          {onLater && (
            <button
              type="button"
              onClick={onLater}
              className="mt-1 h-11 w-full text-[13px] font-bold text-muted"
            >
              나중에 정할게
            </button>
          )}
        </div>
      }
    >
      <div role="group" aria-label="목표 예시" className="grid grid-cols-3 gap-2">
        {GOAL_EXAMPLES.map((ex) => {
          const on = weekly === ex.weekly && monthly === ex.monthlyKm;
          return (
            <button
              key={ex.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                pickWeekly(ex.weekly);
                pickMonthly(ex.monthlyKm);
              }}
              className={`rounded-card-sm border px-1.5 py-2.5 text-center ${on ? ON : OFF}`}
            >
              <span className="block text-[15px] font-black">{ex.name}</span>
              <span className="mt-1 block text-[11px] leading-snug break-keep text-muted">
                {ex.hint}
              </span>
              <span className="mt-1.5 block text-[12px] leading-snug font-bold">
                주 {ex.weekly}일
                <br />월 {ex.monthlyKm}km
              </span>
            </button>
          );
        })}
      </div>

      <section aria-label="운동 일수" className="mt-5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[14px] font-extrabold">일주일에 며칠 할래?</h3>
          <p className="text-[11px] text-muted">숫자를 눌러 직접 적어도 된다</p>
        </div>
        <div className="mt-2 flex gap-1.5">
          {WEEKLY_CHOICES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={weekly === n}
              onClick={() => pickWeekly(n)}
              className={`${CHIP} ${weekly === n ? ON : OFF}`}
            >
              {n}일
            </button>
          ))}
        </div>
        <Amount
          label="올해 운동"
          value={days}
          unit="일"
          step={5}
          clamp={(n) => clampDays(n, year)}
          onChange={(n) => {
            setWeekly(null);
            setDays(n);
          }}
        />
      </section>

      <section aria-label="걷고 달린 거리" className="mt-5">
        <h3 className="text-[14px] font-extrabold">한 달에 몇 km 걷고 달릴래?</h3>
        <div className="mt-2 flex gap-1.5">
          {MONTHLY_KM_CHOICES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={monthly === n}
              onClick={() => pickMonthly(n)}
              className={`${CHIP} ${monthly === n ? ON : OFF}`}
            >
              {n === 0 ? "안 해" : n}
            </button>
          ))}
        </div>
        {km === null ? (
          <p className="mt-3 text-center text-[13px] text-muted">거리 목표 없이 간다</p>
        ) : (
          <Amount
            label="올해 거리"
            value={km}
            unit="km"
            step={10}
            clamp={clampKm}
            onChange={(n) => {
              setMonthly(null);
              setKm(n);
            }}
          />
        )}
      </section>
    </BottomSheet>
  );
}

function Amount({
  label,
  value,
  unit,
  step,
  clamp,
  onChange,
}: {
  label: string;
  /** `""` = 타자로 지운 빈칸 */
  value: number | "";
  unit: string;
  step: number;
  clamp: (n: number) => number;
  onChange: (n: number | "") => void;
}) {
  const [typing, setTyping] = useState(false);
  // 적는 중에는 쉼표를 뺀다 — 넣으면 가운데를 고칠 때 커서가 끝으로 튄다
  const text = value === "" ? "" : typing ? `${value}` : value.toLocaleString("ko-KR");

  function type(raw: string) {
    const n = Number(raw.replace(/\D/g, ""));
    // 넘치는 숫자는 적는 자리에서 바로 한도로 바꾼다. 저장할 때 몰래 바꾸지 않는다
    onChange(n > 0 ? clamp(n) : "");
  }

  return (
    <div className="mt-3 flex items-center justify-between">
      <button
        type="button"
        aria-label={`${label} 줄이기`}
        onClick={() => onChange(clamp((value || 0) - step))}
        className={STEP}
      >
        −
      </button>
      <label className="flex cursor-text items-baseline justify-center gap-1 whitespace-nowrap">
        <span className="text-[13px] text-muted">{label}</span>
        <input
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          aria-label={`${label} (${unit})`}
          value={text}
          onFocus={(e) => {
            setTyping(true);
            e.currentTarget.select();
          }}
          onBlur={() => setTyping(false)}
          onChange={(e) => type(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          style={{ width: `${Math.max(2, text.replace(",", "").length) + (text.includes(",") ? 0.8 : 0.4)}ch` }}
          // `!`: globals.css가 모든 입력칸을 16px로 못 박는다(iOS 확대 방지). 16px보다 크면 확대되지 않는다
          className={`h-11 rounded-none border-b-2 border-line-strong bg-transparent p-0 text-center leading-none font-black tracking-tight tabular-nums outline-none focus:border-accent ${text.length > 5 ? "text-[24px]!" : "text-[32px]!"}`}
        />
        <span className="text-[15px] font-extrabold">{unit}</span>
      </label>
      <button
        type="button"
        aria-label={`${label} 늘리기`}
        onClick={() => onChange(clamp((value || 0) + step))}
        className={STEP}
      >
        +
      </button>
    </div>
  );
}
