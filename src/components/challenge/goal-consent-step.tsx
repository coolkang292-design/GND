"use client";

import { GOAL_TYPE_META, goalLabel, type GoalDraft } from "@/lib/challenge";
import { RecommendationCard } from "@/components/challenge/goal-recommendation-card";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  CONSENT_LABEL,
  TIE_FINAL,
  addGoalAdvice,
  bonusChips,
  goalPointGuide,
  mustKnow,
  scoreBarSplit,
  scoreCards,
  scoreFormula,
  stageGuide,
  tieRules,
} from "@/lib/domain/challenge-rules-copy";
import {
  buildGoalScorePreview,
  extraGoalMissExample,
  type GoalRecommendation,
} from "@/lib/domain/challenge-goal-preview";
import { formatMonthDay, inclusiveDays } from "@/lib/domain/challenge-time";

/**
 * 참여 전 **최종 확인** (사용자 지시 2026-11-11, 2026-12-05 개편).
 *
 * 2026-12-05 사용자 지적: "규칙만 설명하고, 내 목표를 다 채우면 몇 점인지·보너스가 몇 점인지를
 * 처음 보는 사람은 모르겠다." 그래서 순서를 뒤집었다 —
 *
 *   ① 내 목표를 다 채우면 **몇 점** (큰 숫자) = 목표 80 + 꾸준함 20 + 보너스
 *   ② 내 목표 한 줄마다 **몇 점짜리**인지 · 자동으로 붙은 줄 표시
 *   ③ 완료 보너스 칸이 몇 개 찼는지 (+ 안 찼으면 추천 목표 바로 추가)
 *   ④ 더 높은 점수 = 운동을 더 하면 오르는 활동 점수 (v2)
 *   ⑤ 목표를 더 걸면 — 이득과 위험을 **내 숫자로**
 *   ⑥ 계산 규칙·동점은 `점수 규칙 자세히 보기`에 접는다 · 약속과 동의는 접지 않는다
 *
 * ⚠️ 숫자는 `challenge-goal-preview.ts`(= 점수 엔진)에서만 읽는다. 여기서 더하지 마라.
 * ⚠️ 새 규칙(v2) setup은 목표 3줄 이상이 조건이라 이 화면에서는 보너스가 늘 최대다.
 *    그때 "목표 추가 +3점"을 보이면 거짓이다 — 추천 카드는 보너스가 덜 찼을 때만 보인다.
 * ⚠️ 이 화면은 2026-09-18에 한 번 없어졌다. **마지막 단계로만** 되살렸고, 앞 단계에는 계산 용어를
 *    쓰지 않는다(`goal-setup-flow.test.tsx`의 부정 단언).
 */
export function goalIcon(type: GoalDraft["type"]): IconName {
  if (type === "workout_days") return "calendar";
  if (type.startsWith("weight_") || type === "volume") return "dumbbell";
  if (type.startsWith("cardio_") || type === "cycle_time") return "shoe";
  if (type.startsWith("bodyweight_")) return "body";
  return "interval";
}

const fmt = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-2 text-[13px] font-extrabold">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function GoalConsentStep({
  goals,
  startDate,
  endDate,
  photoRequired,
  scoringVersion = 1,
  singleGoalOk = false,
  weeklyDays,
  agreed,
  onAgreedChange,
  recommendation = null,
  onAddRecommended,
}: {
  goals: readonly GoalDraft[];
  startDate: string;
  endDate: string;
  photoRequired: boolean;
  /** 이 챌린지의 점수·동점 규칙 버전 (1=기존, 2=랭킹 v2) */
  scoringVersion?: number;
  /** 목표 1개로도 참가할 수 있는 방(기부 챌린지) */
  singleGoalOk?: boolean;
  /** 주 N회 계획 — 계획한 날 수와 "하루 평균 몇 점"을 계산하는 데 쓴다 */
  weeklyDays?: number;
  agreed: boolean;
  onAgreedChange: (next: boolean) => void;
  /** 다음에 더할 목표 — 보너스가 덜 찼을 때만 카드로 보인다 */
  recommendation?: (GoalRecommendation & { title: string; value: string }) | null;
  onAddRecommended?: () => void;
}) {
  const periodDays = inclusiveDays(startDate, endDate);
  const advice = addGoalAdvice(scoringVersion);
  const tie = tieRules(scoringVersion);
  const split = scoreBarSplit();
  const bonus = bonusChips();
  const stages = stageGuide(scoringVersion);
  const guide = goalPointGuide({
    goals,
    weeklyDays: weeklyDays ?? 0,
    periodDays,
    scoringVersion,
  });
  const preview = buildGoalScorePreview({
    goals,
    weeklyDays: weeklyDays ?? 0,
    periodDays,
    scoringVersion,
  });
  const miss = extraGoalMissExample(goals);
  const pointsByType = new Map(preview?.rows.map((r) => [r.type, r]) ?? []);
  const detailCount = preview ? preview.chosenCount - 1 : Math.max(0, goals.length - 1);

  return (
    <div className="flex flex-col gap-4" data-testid="goal-consent-step">
      {/* ① 내 목표를 다 채우면 — 큰 숫자 하나 */}
      {preview && (
        <section
          aria-label="내 목표를 모두 달성하면 받는 점수"
          data-testid="goal-score-preview"
          className="rounded-card border border-accent/60 bg-accent/10 px-3.5 py-3"
        >
          <p className="text-[12px] font-bold text-muted">
            {formatMonthDay(startDate)} ~ {formatMonthDay(endDate)} · {periodDays}일
          </p>
          <p className="mt-0.5 text-[14px] font-extrabold">내 목표를 모두 달성하면</p>
          <p className="mt-1 font-mono text-[44px] leading-none font-extrabold text-accent">
            <span data-testid="preview-base-total">{fmt(preview.baseTotal)}</span>
            <span className="ml-1 text-[18px]">점</span>
          </p>
          <ul className="mt-3 grid grid-cols-3 gap-1.5 text-center" data-testid="preview-parts">
            <li className="rounded-card-sm bg-surface px-1 py-2">
              <span className="block font-mono text-[18px] font-extrabold">{fmt(preview.achievement)}</span>
              <span className="block text-[11px] font-bold text-muted">목표 달성</span>
            </li>
            <li className="rounded-card-sm bg-surface px-1 py-2">
              <span className="block font-mono text-[18px] font-extrabold">{fmt(preview.participation)}</span>
              <span className="block text-[11px] font-bold text-muted">꾸준함</span>
            </li>
            <li className="rounded-card-sm bg-surface px-1 py-2">
              <span className="block font-mono text-[18px] font-extrabold text-gold">+{fmt(preview.bonus)}</span>
              <span className="block text-[11px] font-bold text-muted">완료 보너스</span>
            </li>
          </ul>
          {preview.extraDay ? (
            <p className="mt-2 flex items-center gap-1.5 text-[12px] font-bold">
              <Icon name="flame" size={18} className="flex-none text-accent" />
              여기에 운동한 만큼 활동 점수가 계속 더해져요
            </p>
          ) : null}
          <p className="mt-1 text-[11px] leading-4 text-muted">
            목표를 모두 100% 채우고 계획한 {preview.plannedDays}일을 다 운동했을 때의 점수예요.
          </p>
        </section>
      )}

      {/* ② 내 목표 — 한 줄마다 몇 점짜리인지 */}
      <Section id="consent-my-goals" title="내가 정한 목표">
        <p className="-mt-1 mb-2 text-[11.5px] text-muted" data-testid="consent-goal-count">
          기본 1개 + 세부 {detailCount}개
          {preview && preview.autoCount > 0 ? ` · 자동 연동 ${preview.autoCount}개` : ""}
        </p>
        <ul className="grid grid-cols-2 gap-2">
          {goals.map((g) => {
            const r = pointsByType.get(g.type);
            return (
              <li
                key={g.type}
                className="flex flex-col justify-between rounded-card-sm border border-line bg-surface-2 px-3 py-2.5"
              >
                <span className="flex items-center gap-1.5 text-[12px] font-bold leading-4 text-muted">
                  <Icon name={goalIcon(g.type)} size={19} className="shrink-0 text-accent" />
                  {goalLabel(g.type, g.qualifier)}
                </span>
                {r?.auto && (
                  <span className="mt-1 self-start rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-bold text-muted">
                    자동 연동
                  </span>
                )}
                <span className="mt-1 font-mono text-[20px] font-extrabold leading-6">
                  {g.target.toLocaleString("ko-KR")}
                  <span className="ml-0.5 text-[12px] font-bold text-muted">
                    {GOAL_TYPE_META[g.type].unit}
                  </span>
                </span>
                {r && (
                  <span className="mt-0.5 text-[11.5px] font-bold text-accent" data-testid="goal-row-points">
                    다 채우면 {fmt(r.points)}점
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      {/* ③ 완료 보너스 칸 */}
      {preview && (
        <Section id="consent-bonus" title="완료 보너스">
          <div className="flex items-center gap-2" aria-hidden>
            {Array.from({ length: preview.bonusSlotsMax }, (_, i) => (
              <span
                key={i}
                className={`flex-1 rounded-card-sm border py-1.5 text-center font-mono text-[14px] font-extrabold ${
                  i < preview.bonusSlotsFilled
                    ? "border-gold/60 bg-gold/15 text-gold"
                    : "border-line bg-surface-2 text-faint"
                }`}
              >
                +{bonus.per}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[12px] font-bold" data-testid="consent-bonus-status">
            {preview.bonusMaxed
              ? `보너스 최대 +${fmt(preview.bonus)}점을 받을 수 있는 목표예요`
              : `지금 목표로 +${fmt(preview.bonus)}점 · 목표 하나를 더 채우면 +${bonus.per}점 더`}
          </p>
          <p className="text-[11px] text-muted">100% 채운 목표마다 +{bonus.per}점 · 최대 {bonus.max}개까지</p>
          {!preview.bonusMaxed && recommendation && onAddRecommended && (
            <RecommendationCard title="목표 하나 더 추가해 볼까요?" rec={recommendation} onAdd={onAddRecommended} />
          )}
        </Section>
      )}

      {/* ④ 더 높은 점수 — 목표를 늘리는 게 아니라 운동을 더 하는 것 (v2 활동 점수) */}
      {preview?.extraDay && (
        <Section id="consent-more" title="더 높은 점수에 도전하려면?">
          <div
            className="flex items-center justify-between gap-3 rounded-card-sm border border-line bg-surface-2 px-3 py-2.5"
            data-testid="consent-extra-day"
          >
            <span className="min-w-0">
              <span className="block text-[13px] font-extrabold">하루 더 운동하기</span>
              <span className="block text-[11.5px] text-muted">
                운동한 날 {preview.extraDay.days}일 · {preview.extraDay.sessions}회 · {preview.extraDay.minutes}분
              </span>
            </span>
            <span className="flex-none font-mono text-[20px] font-extrabold text-accent">
              +{fmt(preview.extraDay.points)}점
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
            목표를 다 채운 뒤에도 운동할수록 점수가 계속 올라가요. 목표를 늘리지 않아도 돼요.
          </p>
        </Section>
      )}

      {/* ⑤ 목표를 더하면 — 좋은 점 / 조심할 점 (내 숫자로) */}
      <Section id="consent-add" title="목표를 더 추가하면?">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-card-sm border border-accent/50 bg-accent/10 px-3 py-2.5">
            <p className="text-[12px] font-extrabold text-accent">좋은 점</p>
            {preview?.bonusMaxed ? (
              <>
                <p className="mt-1 font-mono text-[18px] font-extrabold">+0점</p>
                <p className="text-[11.5px] leading-4 text-muted">보너스는 이미 최대예요</p>
              </>
            ) : (
              <>
                <p className="mt-1 font-mono text-[18px] font-extrabold">+{bonus.per}점</p>
                <p className="text-[11.5px] leading-4 text-muted">100% 채운 목표마다</p>
              </>
            )}
          </div>
          <div className="rounded-card-sm border border-warn/50 bg-warn/10 px-3 py-2.5">
            <p className="text-[12px] font-extrabold text-warn">조심할 점</p>
            <p className="mt-1 text-[14px] font-extrabold">평균이 내려가요</p>
            {miss ? (
              <p className="text-[11.5px] leading-4 text-muted" data-testid="consent-miss-example">
                못 채우면 {fmt(miss.before)}점 → {fmt(miss.after)}점
              </p>
            ) : (
              <p className="text-[11.5px] leading-4 text-muted">못 채운 목표도 들어가요</p>
            )}
          </div>
        </div>
        <p className="mt-2 text-[11.5px] text-muted">채울 수 있는 만큼만 · 보너스 최대 {bonus.max}개</p>
      </Section>

      {/* ⑥ 계산 규칙·동점 — 접어 둔다 */}
      <details className="rounded-card-sm border border-line bg-surface-2 px-3 py-2" data-testid="consent-rules-details">
        <summary className="cursor-pointer text-[12.5px] font-bold">점수 규칙 자세히 보기</summary>
        <div className="mt-3 flex flex-col gap-4">
          <Section id="consent-score" title="점수는 이렇게 계산돼요">
            <div className="grid grid-cols-2 gap-2" data-testid="consent-score-tiles">
              <div className="rounded-card-sm border border-accent/50 bg-accent/10 p-3">
                <p className="text-[12px] font-bold">목표 달성</p>
                <p className="font-mono text-[20px] font-extrabold text-accent">{split.achievement}<span className="ml-1 text-[12px]">점</span></p>
                <p className="text-[11px] text-muted">목표 달성률 평균</p>
              </div>
              <div className="rounded-card-sm border border-line bg-surface p-3">
                <p className="text-[12px] font-bold">꾸준함</p>
                <p className="font-mono text-[20px] font-extrabold">{split.participation}<span className="ml-1 text-[12px]">점</span></p>
                <p className="text-[11px] text-muted">계획한 운동 일수</p>
              </div>
            </div>
            <ol className="mt-2.5 flex flex-col gap-1.5" data-testid="consent-stages">
              {stages.map((st) => (
                <li
                  key={st.when}
                  className="flex items-start gap-2 rounded-card-sm border border-line bg-surface px-3 py-2"
                >
                  <span className="flex-none rounded-full bg-accent px-2 py-0.5 text-[11px] font-extrabold text-accent-ink">
                    {st.when}
                  </span>
                  <span className="text-[12px] font-bold leading-5">{st.text}</span>
                </li>
              ))}
            </ol>
            <ul className="mt-2 flex flex-col gap-2">
              {scoreCards(scoringVersion).map((c) => (
                <li key={c.title}>
                  <p className="text-[12px] font-extrabold">{c.title}</p>
                  <p className="text-[11.5px] leading-5 text-muted">{c.body}</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11.5px] font-bold text-accent">{scoreFormula(scoringVersion)}</p>
            <p className="mt-2 text-[11.5px] leading-5">
              <span className="font-extrabold text-accent">목표를 더하면 </span>
              {advice.good}
            </p>
            <p className="mt-1 text-[11.5px] leading-5">
              <span className="font-extrabold text-warn">조심할 점 </span>
              {advice.careful}
            </p>
          </Section>

          {guide.rows.length > 0 && (
            <Section id="consent-per-workout" title="내 목표로는 이렇게 올라요">
              {weeklyDays ? (
                <p className="text-[12px] font-bold text-muted">
                  계획 {guide.plannedDays}일 · 하루 평균 (예시){" "}
                  <span className="font-mono text-[15px] font-extrabold text-accent" data-testid="per-day-points">
                    +{guide.perDay}점
                  </span>
                </p>
              ) : null}
              <ul className="mt-2 grid grid-cols-2 gap-2" data-testid="per-goal-points">
                {guide.rows.map((r) => (
                  <li
                    key={r.type}
                    className="flex min-w-0 flex-col gap-1 rounded-card-sm border border-line bg-surface px-3 py-2"
                  >
                    <span className="min-w-0 break-keep text-[12px] font-bold leading-4">
                      {r.label}
                      <span className="block text-muted">{r.amount}</span>
                    </span>
                    <span className="flex-none font-mono text-[14px] font-extrabold text-accent">+{r.points}점</span>
                  </li>
                ))}
              </ul>
              {/* 위 숫자는 목표 달성 몫만 센 예시다(goalPointGuide) — 꾸준함·보너스·활동 점수는 들어 있지 않다 */}
              <p className="mt-2 text-[11.5px] leading-5 text-muted">
                위 숫자는 &lsquo;목표 달성&rsquo; 점수만 센 예시예요. 100% 채운 목표는 더 오르지 않고, 대신 보너스 +{bonus.per}점이 붙어요.
              </p>
            </Section>
          )}

          <Section id="consent-tie" title="점수가 같으면?">
            <ol className="flex flex-col gap-1 text-[11.5px] leading-5">
              {tie.breakers.map((t, i) => (
                <li key={t} className="flex gap-2">
                  <span className="flex-none font-extrabold text-accent">{i + 1}.</span>
                  <span>{t}</span>
                </li>
              ))}
            </ol>
            <p className="mt-1.5 text-[11.5px] text-muted">
              {tie.steps.join(" → ")} · {tie.intro} · {TIE_FINAL}
            </p>
          </Section>
        </div>
      </details>

      {/* 약속 — 접지 않는다 */}
      <Section id="consent-know" title="꼭 알아두세요">
        <ul className="flex flex-col gap-1.5 text-[12px] leading-5">
          {mustKnow({ photoRequired, startDate, scoringVersion, singleGoalOk }).map((line) => (
            <li
              key={line}
              className="flex gap-2 rounded-card-sm border border-line bg-surface-2 px-3 py-2"
            >
              <span aria-hidden className="flex-none text-accent">
                •
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </Section>

      {/* 최종 동의 */}
      <label className="flex cursor-pointer items-start gap-2.5 rounded-card border border-accent/50 bg-accent/10 px-3.5 py-3">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => onAgreedChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 flex-none accent-[var(--accent,#c8ff3d)]"
        />
        <span className="text-[13px] font-extrabold leading-5">{CONSENT_LABEL}</span>
      </label>
    </div>
  );
}
