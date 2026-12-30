"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { GOAL_TYPE_META, goalLabel } from "@/lib/challenge";
import type { RankedEntry } from "@/lib/domain/challenge-ranking";
import { ACTIVITY_RULE_TEXT, buildTieBreakExplanation } from "@/lib/domain/goal-score-v2";
import type { UserGoal } from "@/lib/types";

const pt = (n: number) => `${n.toFixed(2)}점`;
const pct = (rate: number) => `${(rate * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** 소수 둘째 자리까지, 뒤의 0은 뗀다 */
function num(n: number): string {
  return String(Math.round(n * 100) / 100);
}

// 표시 전용: 점수 계산에 관여하지 않으며, 게이지만 0~100%로 제한한다.
function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const bounded = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bounded)} className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
      <div className="h-full rounded-full bg-accent-fill" style={{ width: `${bounded}%` }} />
    </div>
  );
}

/**
 * v2 결과 설명 — "내 점수는 이렇게 만들어졌어요" + 목표별 점수 + (동점일 때만) 승부 이유.
 *
 * ⚠️ 여기서 점수를 계산하지 않는다. 모든 숫자·문구는 `rankForChallenge`가 만든 `v2.breakdown`과
 *    `buildTieBreakExplanation`에서 온다. 화면이 따로 계산하면 순위와 설명이 갈린다.
 */
export function ScoreExplanation({
  me,
  all,
  myGoals,
  nameOf,
  plannedDays,
}: {
  me: RankedEntry;
  all: readonly RankedEntry[];
  myGoals: readonly UserGoal[];
  nameOf: (userId: string) => string;
  /** 계획한 운동일 수 — 참여 점수 설명용 */
  plannedDays: number;
}) {
  const [open, setOpen] = useState(false);
  const v2 = me.v2;
  if (!v2) return null;
  const b = v2.breakdown;
  const tie = buildTieBreakExplanation(
    v2,
    all.flatMap((r) => (r.v2 ? [r.v2] : [])),
    nameOf,
  );
  const hasAuto = b.goals.some((g) => g.auto);
  const labelOf = (type: string) => {
    const g = myGoals.find((x) => x.goal_type === type);
    return g ? goalLabel(g.goal_type, g.qualifier) : type;
  };

  return (
    <div className="flex flex-col gap-3">
      <section data-testid="score-explanation" className="rounded-card border border-line bg-surface px-4 py-4 shadow-card">
        <h3 className="text-[15px] font-extrabold">내 점수는 이렇게 만들어졌어요</h3>
        <div className="mt-3 flex items-center justify-between gap-2 rounded-card-sm border border-accent/50 bg-accent/10 p-3">
          <span className="flex items-center gap-2 text-[13px] font-extrabold"><Icon name="trophy" size={24} className="text-accent" />총점</span>
          <span className="font-mono text-[26px] font-extrabold text-accent">{pt(v2.totalScore)}</span>
        </div>
        <dl className="mt-3 grid grid-cols-1 gap-2">
          <div>
            <dt className="flex justify-between text-[13.5px] font-extrabold">
              <span className="flex items-center gap-2"><Icon name="target" size={18} className="text-accent" />목표 달성</span>
              <span className="font-mono" data-testid="pts-achievement">+{pt(b.achievementPoints)}</span>
            </dt>
            <dd className="text-[12px] text-muted">
              설정한 평가 항목의 평균 달성률은 {num(b.achievementRate)}%예요.
              <ProgressBar percent={b.achievementRate} label="평균 목표 달성률" />
            </dd>
          </div>
          <div>
            <dt className="flex justify-between text-[13.5px] font-extrabold">
              <span className="flex items-center gap-2"><Icon name="calendar" size={18} className="text-accent" />운동 참여</span>
              <span className="font-mono" data-testid="pts-participation">+{pt(b.participationPoints)}</span>
            </dt>
            {/*
              ⚠️ 운동일을 참여율에서 거꾸로 계산하지 마라 (2026-11-20). 참여율은 100%에서 멈추므로
                 계획 13일에 17일을 해도 13일로 보였다. 실제 일수는 `b.workoutDays`에 이미 있다.
                 점수(+pt)는 그대로 `participationPoints` — 여기서는 표시 문구만 바꾼다.
            */}
            <dd className="text-[12px] text-muted" data-testid="participation-detail">
              실제 {num(b.workoutDays)}일 / 계획 {plannedDays}일 · 참여점수 {num(b.participationPoints)}점
              {b.workoutDays > plannedDays && " (계획을 넘겨도 참여점수는 만점에서 멈춰요)"}
              {plannedDays > 0 && <ProgressBar percent={b.workoutDays / plannedDays * 100} label="운동 계획 참여율" />}
            </dd>
          </div>
          <div>
            <dt className="flex justify-between text-[13.5px] font-extrabold">
              <span className="flex items-center gap-2"><Icon name="award" size={18} className="text-gold" />목표 완료 보너스</span>
              <span className="font-mono" data-testid="pts-bonus">+{pt(b.completionBonus)}</span>
            </dt>
            <dd className="text-[12px] text-muted">
              {b.completedGoalCount > 0
                ? `100% 완료한 목표가 ${b.completedGoalCount}개예요.`
                : "100% 완료한 목표가 아직 없어요."}
            </dd>
          </div>
        </dl>
        <p className="mt-3 border-t border-line pt-3 text-[12.5px] font-bold" data-testid="base-sum">
          세 점수를 더해 기본 점수 {pt(v2.baseScore)}을 받았어요.
        </p>
        <div className="mt-3">
          <p className="flex justify-between text-[13.5px] font-extrabold">
            <span className="flex items-center gap-2"><Icon name="flame" size={18} className="text-accent" />운동 활동 점수</span>
            <span className="font-mono" data-testid="pts-activity">+{pt(b.activity.total)}</span>
          </p>
          <p className="text-[12px] text-muted" data-testid="activity-detail">
            운동한 날 {num(b.workoutDays)}일 +{num(b.activity.days)} · 운동 {num(b.workoutSessions)}회 +{num(b.activity.sessions)} · 운동 시간 {num(b.workoutMinutes)}분 +{num(b.activity.minutes)}
          </p>
          <p className="text-[11.5px] text-muted">{ACTIVITY_RULE_TEXT}이에요. 목표를 다 채운 뒤에도 운동할수록 계속 올라요.</p>
        </div>
        <p className="mt-3 border-t border-line pt-3 text-[12.5px] font-bold" data-testid="total-sum">
          기본 점수와 활동 점수를 더해 총점 {pt(v2.totalScore)}이에요.
          {v2.tieBonusUnits > 0 && ` 동점 가산 +${(v2.tieBonusUnits / 1_000_000).toFixed(6)}점이 더해져 최종 ${v2.finalScore.toFixed(6)}점이에요.`}
        </p>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mt-3 flex h-11 w-full items-center justify-center gap-1 rounded-[12px] border border-accent/60 text-[13.5px] font-extrabold text-accent"
        >
          내 목표별 점수 확인하기
          <Icon name="chevron" size={15} className={open ? "rotate-90" : ""} />
        </button>

        {open && (
          <ul data-testid="goal-breakdown" className="mt-3 flex flex-col gap-3">
            {b.goals.map((g) => {
              const unit = GOAL_TYPE_META[g.type]?.unit ?? "";
              return (
                <li key={g.type} className="rounded-[12px] bg-surface-2 px-3 py-2.5">
                  <p className="text-[13px] font-extrabold">
                    {g.auto ? "유산소 주간 횟수" : labelOf(g.type)}
                    {g.auto && (
                      <span className="ml-1.5 text-[10.5px] font-bold text-muted">추가 평가 항목</span>
                    )}
                  </p>
                  {g.auto && (
                    <p className="text-[11px] text-muted">유산소 목표에 포함된 추가 평가 항목이에요. 설정 목표 수에는 세지 않아요.</p>
                  )}
                  <p className="mt-1 text-[12px] text-muted">
                    목표 {num(g.target)}
                    {unit} · 달성 {num(g.actual)}
                    {unit} · 달성률 {pct(g.rate)}
                  </p>
                  <ProgressBar percent={g.rate * 100} label={`${g.auto ? "유산소 주간 횟수" : labelOf(g.type)} 달성률`} />
                  <p className="mt-1 text-[12px] font-bold">점수 기여 {pt(g.points)}{g.completed ? " · 100% 달성" : ""}</p>
                </li>
              );
            })}
            <li className="px-1 text-[11.5px] text-muted">
              설정한 목표는 {b.configuredGoalCount}개예요
              {hasAuto ? " (추가 평가 항목은 빼고 센 값이에요)" : ""}. 목표를 더 많이 채울수록 완료 보너스로 기본 점수에 반영돼요.
            </li>
          </ul>
        )}
      </section>

      {tie && (
        <section data-testid="tie-break-card" className="rounded-card border border-gold/50 bg-surface px-4 py-4 shadow-card">
          <h3 className="text-[15px] font-extrabold">{tie.title}</h3>
          <ul className="mt-2 flex flex-col gap-1 text-[12.5px]">
            {tie.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
