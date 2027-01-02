"use client";

import { useEffect, useState } from "react";
import { YearGoalSheet } from "@/components/year-goal/year-goal-sheet";
import { Icon } from "@/components/ui/icon";
import { useHoldSetupGuide } from "@/lib/guide-hold";
import { getYearGoal, getYearRecord, YEAR_GOAL_CHANGED_EVENT } from "@/lib/year-goal";
import {
  formatGoalKm,
  paceLine,
  progressPercent,
  totalsOf,
  yearOf,
  type YearGoal,
  type YearRecord,
} from "@/lib/domain/year-goal";

/**
 * 올해 목표와 지금까지 — 홈, 그리고 기록 탭의 운동 완료 화면 (2027-01-01).
 *
 * 스스로 조회한다. 두 화면이 같은 카드를 쓰고, 이 조회가 실패해도 카드만 안 그리면 된다.
 * 조회가 끝나기 전에는 그리지 않는다 — 0으로 채운 막대는 "아무것도 안 했다"는 거짓말이다.
 */
export function YearGoalCard({ userId }: { userId: string }) {
  const [now] = useState(() => new Date());
  const [loaded, setLoaded] = useState<{ goal: YearGoal | null; record: YearRecord } | null>(null);
  const [open, setOpen] = useState(false);
  useHoldSetupGuide(open);

  useEffect(() => {
    let cancelled = false;
    function load() {
      const year = yearOf(now);
      Promise.all([getYearGoal(userId, year), getYearRecord(userId, year)])
        .then(([goal, record]) => {
          if (!cancelled) setLoaded({ goal, record });
        })
        .catch((error) => console.error("[year-goal] 조회 실패", error));
    }
    load();
    window.addEventListener(YEAR_GOAL_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(YEAR_GOAL_CHANGED_EVENT, load);
    };
  }, [userId, now]);

  if (!loaded) return null;
  const { goal, record } = loaded;
  const done = totalsOf(record);

  return (
    <>
      <YearGoalView
        year={yearOf(now)}
        goal={goal}
        record={record}
        now={now}
        onEdit={() => setOpen(true)}
      />
      {open && (
        <YearGoalSheet
          userId={userId}
          now={now}
          done={done}
          goal={goal}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function YearGoalView({
  year,
  goal,
  record,
  now,
  onEdit,
}: {
  year: number;
  goal: YearGoal | null;
  record: YearRecord;
  now: Date;
  onEdit: () => void;
}) {
  if (!goal || goal.workoutDays === null) {
    return (
      <button
        type="button"
        onClick={onEdit}
        className="flex w-full items-center gap-3 rounded-card border border-line bg-surface p-4 text-left"
      >
        <Icon name="target" size={22} className="flex-none text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-extrabold">{year}년 목표 정하기</span>
          <span className="mt-0.5 block text-[12px] text-muted">지금 정해도 늦지 않다</span>
        </span>
        <Icon name="chevron" size={16} className="flex-none text-faint" />
      </button>
    );
  }
  const done = totalsOf(record);
  return (
    <section
      aria-label={`${year}년 목표`}
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-extrabold">{year}년 목표</h2>
        <button
          type="button"
          onClick={onEdit}
          className="tap-44 text-[13px] font-bold text-muted"
        >
          수정
        </button>
      </div>
      <Bar
        label="올해 운동한 날"
        done={done.days}
        goal={goal.workoutDays}
        text={`${done.days}`}
        unit="일"
      />
      {goal.distanceKm !== null && (
        <Bar
          label="올해 걷고 달린 거리"
          done={done.km}
          goal={goal.distanceKm}
          text={formatGoalKm(done.km)}
          unit="km"
        />
      )}
      <p className="mt-3 text-[13px] font-bold text-accent">{paceLine(goal, record, now)}</p>
    </section>
  );
}

function Bar({
  label,
  done,
  goal,
  text,
  unit,
}: {
  label: string;
  done: number;
  goal: number;
  text: string;
  unit: string;
}) {
  const percent = progressPercent(done, goal);
  return (
    <div className="mt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] text-muted">{label}</span>
        <span className="text-[13px] text-muted tabular-nums">
          <strong className="text-[18px] font-black text-text">{text}</strong> /{" "}
          {goal.toLocaleString("ko-KR")}
          {unit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3"
      >
        <div
          className="h-full rounded-full bg-accent-fill"
          // 조금이라도 했으면 보이게 한다 — 1월의 1%는 안 그려진 것처럼 보인다
          style={{ width: `${done > 0 ? Math.max(2, percent) : 0}%` }}
        />
      </div>
    </div>
  );
}
