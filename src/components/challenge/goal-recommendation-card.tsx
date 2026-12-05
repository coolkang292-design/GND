"use client";

import type { GoalRecommendation } from "@/lib/domain/challenge-goal-preview";

const fmt = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });

/**
 * 다음에 더할 목표 하나 + "이 목표 추가하러 가기" (2026-12-05).
 *
 * 누르면 그 목표의 설정 화면이 **값이 채워진 채로** 열린다. 여기서는 아무것도 저장하지 않는다.
 * ⚠️ 점수 차이(`delta`)는 실제 점수 엔진으로 잰 값이다. 0이면 "+0점"을 그대로 쓴다 — 보너스 한도.
 * ⚠️ 이득만 말하지 않는다. 못 채우면 평균이 내려간다는 줄을 지우지 마라.
 */
export function RecommendationCard({
  title,
  rec,
  onAdd,
}: {
  title: string;
  rec: GoalRecommendation & { title: string; value: string };
  onAdd: () => void;
}) {
  return (
    <section
      data-testid="goal-recommendation"
      aria-label="추천 목표"
      className="mt-3 rounded-card border border-accent/60 bg-accent/10 p-3.5"
    >
      <p className="text-[13px] font-extrabold">{title}</p>
      <div className="mt-2 flex items-center justify-between gap-3 rounded-card-sm bg-surface px-3 py-2.5">
        <span className="min-w-0">
          <span className="block text-[11.5px] font-bold text-muted">추천 목표 예시</span>
          <span className="block text-[14px] font-extrabold">{rec.title}</span>
          <span className="block text-[12px] text-muted">{rec.value}</span>
        </span>
        <span
          className={`flex-none font-mono text-[18px] font-extrabold ${rec.delta > 0 ? "text-accent" : "text-muted"}`}
          data-testid="goal-recommendation-delta"
        >
          +{fmt(rec.delta)}점
        </span>
      </div>
      <p className="mt-2 text-[12px] font-bold" data-testid="goal-recommendation-compare">
        다 채우면 {fmt(rec.before)}점 → <span className="text-accent">{fmt(rec.after)}점</span>
      </p>
      <p className="mt-0.5 text-[11px] leading-4 text-muted">
        못 채운 목표는 평균을 낮춰요 · 숫자는 다음 화면에서 바꿀 수 있어요
      </p>
      <button
        type="button"
        onClick={onAdd}
        className="mt-2.5 h-11 w-full rounded-card-sm bg-accent text-[14px] font-extrabold text-accent-ink"
      >
        이 목표 추가하러 가기
      </button>
    </section>
  );
}
