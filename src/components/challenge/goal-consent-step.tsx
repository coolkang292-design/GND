"use client";

import { GOAL_TYPE_META, goalLabel, type GoalDraft } from "@/lib/challenge";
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
import { formatMonthDay, inclusiveDays } from "@/lib/domain/challenge-time";

/**
 * 참여 전 **최종 확인** (사용자 지시 2026-11-11) — 글이 아니라 **그림**으로 먼저 말한다.
 *
 *   내 목표   → 큰 숫자 타일
 *   점수      → 80 : 20 막대 + "+3" 보너스 칩
 *   목표 추가 → 좋은 점 / 조심할 점 두 칸
 *   동점      → ①→②→③→④ 사다리
 *   약속      → 짧은 한 줄씩
 * 긴 설명은 `자세히 보기`에 접어 둔다(사용자 지적: "텍스트가 너무 많아 보인다").
 *
 * ⚠️ 이 화면은 2026-09-18에 한 번 없어졌다. **마지막 단계로만** 되살렸고, 앞 단계에는 계산 용어를
 *    쓰지 않는다(`goal-setup-flow.test.tsx`의 부정 단언).
 * ⚠️ 숫자·순서는 `challenge-rules-copy.ts`(= `goal-score.ts` 상수) 한 곳에서 읽는다.
 */
function goalIcon(type: GoalDraft["type"]): IconName {
  if (type === "workout_days") return "calendar";
  if (type.startsWith("weight_") || type === "volume") return "dumbbell";
  if (type.startsWith("cardio_") || type === "cycle_time") return "shoe";
  if (type.startsWith("bodyweight_")) return "body";
  return "interval";
}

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
  weeklyDays,
  agreed,
  onAgreedChange,
}: {
  goals: readonly GoalDraft[];
  startDate: string;
  endDate: string;
  photoRequired: boolean;
  /** 이 챌린지의 점수·동점 규칙 버전 (1=기존, 2=랭킹 v2) */
  scoringVersion?: number;
  /** 주 N회 계획 — "하루 평균 몇 점"을 계산하는 데 쓴다. 없으면 그 줄은 빼고 목표별 안내만 보인다 */
  weeklyDays?: number;
  agreed: boolean;
  onAgreedChange: (next: boolean) => void;
}) {
  const advice = addGoalAdvice(scoringVersion);
  const tie = tieRules(scoringVersion);
  const split = scoreBarSplit();
  const bonus = bonusChips();
  const stages = stageGuide(scoringVersion);
  const guide = goalPointGuide({
    goals,
    weeklyDays: weeklyDays ?? 0,
    periodDays: inclusiveDays(startDate, endDate),
    scoringVersion,
  });

  return (
    <div className="flex flex-col gap-4" data-testid="goal-consent-step">
      {/* ① 내 목표 — 큰 숫자 타일 */}
      <Section id="consent-my-goals" title="내가 정한 목표">
        <p className="-mt-1 mb-2 text-[11.5px] text-muted">
          {formatMonthDay(startDate)} ~ {formatMonthDay(endDate)}
        </p>
        <ul className="grid grid-cols-2 gap-2">
          {goals.map((g) => (
            <li
              key={g.type}
              className="flex flex-col justify-between rounded-card-sm border border-line bg-surface-2 px-3 py-2.5"
            >
              <span className="flex items-center gap-1.5 text-[12px] font-bold leading-4 text-muted">
                <Icon name={goalIcon(g.type)} size={19} className="shrink-0 text-accent" />
                {goalLabel(g.type, g.qualifier)}
              </span>
              <span className="mt-1 font-mono text-[20px] font-extrabold leading-6">
                {g.target.toLocaleString("ko-KR")}
                <span className="ml-0.5 text-[12px] font-bold text-muted">
                  {GOAL_TYPE_META[g.type].unit}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      {/* ② 점수 — 막대 + 보너스 칩 */}
      <Section id="consent-score" title="점수는 이렇게 계산돼요">
        <div className="grid grid-cols-2 gap-2" data-testid="consent-score-tiles">
          <div className="rounded-card-sm border border-accent/50 bg-accent/10 p-3">
            <Icon name="target" size={23} className="text-accent" />
            <p className="mt-1 text-[12px] font-bold">목표 달성</p>
            <p className="font-mono text-[24px] font-extrabold text-accent">{split.achievement}<span className="ml-1 text-[12px]">점</span></p>
            <p className="text-[11px] text-muted">목표 달성률 평균</p>
          </div>
          <div className="rounded-card-sm border border-line bg-surface-2 p-3">
            <Icon name="calendar" size={23} className="text-accent" />
            <p className="mt-1 text-[12px] font-bold">꾸준함</p>
            <p className="font-mono text-[24px] font-extrabold">{split.participation}<span className="ml-1 text-[12px]">점</span></p>
            <p className="text-[11px] text-muted">계획한 운동 일수</p>
          </div>
        </div>
        <div
          role="img"
          aria-label={`기본 배점: 목표 달성 ${split.achievement}점, 꾸준함 ${split.participation}점`}
          className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-3"
        >
          <span className="bg-accent" style={{ width: `${split.achievement}%` }} />
          <span className="bg-muted" style={{ width: `${split.participation}%` }} />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className={`rounded-card-sm border border-line bg-surface-2 p-3 ${scoringVersion === 2 ? "" : "col-span-2"}`}>
            <Icon name="award" size={23} className="text-gold" />
            <p className="mt-1 text-[12px] font-bold">목표 완료 보너스</p>
            <p className="font-mono text-[24px] font-extrabold text-gold">+{bonus.per}<span className="ml-1 text-[12px]">점씩</span></p>
            <p className="text-[11px] text-muted">100% 완료 · 최대 {bonus.max}개</p>
          </div>
          {scoringVersion === 2 && (
            <div className="rounded-card-sm border border-line bg-surface-2 p-3">
              <Icon name="flame" size={23} className="text-accent" />
              <p className="mt-1 text-[12px] font-bold">활동 점수</p>
              <p className="text-[19px] font-extrabold text-accent">계속 +</p>
              <p className="text-[11px] text-muted">운동 일수 · 횟수 · 시간</p>
            </div>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 rounded-card-sm bg-surface-3 p-3">
          <span className="flex items-center gap-2 text-[12px] font-bold"><Icon name="trophy" size={22} />기본 점수 최대</span>
          <span className="font-mono text-[22px] font-extrabold">{guide.baseMax}점</span>
        </div>
        {/* 순위가 무엇으로 정해지는지 — 활동 점수는 진행 중에도 총점에 더한다(2026-11-20 결정, 11/16을 되돌림) */}
        <ol className="mt-2.5 flex flex-col gap-1.5" data-testid="consent-stages">
          {stages.map((st) => (
            <li
              key={st.when}
              className="flex items-start gap-2 rounded-card-sm border border-line bg-surface-2 px-3 py-2"
            >
              <span className="flex-none rounded-full bg-accent px-2 py-0.5 text-[11px] font-extrabold text-accent-ink">
                {st.when}
              </span>
              <span className="text-[12px] font-bold leading-5">{st.text}</span>
            </li>
          ))}
        </ol>
        <details className="mt-2 rounded-card-sm border border-line bg-surface-2 px-3 py-2">
          <summary className="cursor-pointer text-[12px] font-bold text-muted">
            자세히 보기
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {scoreCards(scoringVersion).map((c) => (
              <li key={c.title}>
                <p className="text-[12px] font-extrabold">{c.title}</p>
                <p className="text-[11.5px] leading-5 text-muted">{c.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11.5px] font-bold text-accent">{scoreFormula(scoringVersion)}</p>
        </details>
      </Section>

      {/* ②-2 내 목표로는 이렇게 올라요 — 운동 한 번이 몇 점인지 내 숫자로 말한다 (사용자 지시 2026-11-17) */}
      {guide.rows.length > 0 && (
        <Section id="consent-per-workout" title="내 목표로는 이렇게 올라요">
          {weeklyDays ? (
            <div className="rounded-card-sm border border-accent/50 bg-accent/10 px-3 py-2.5">
              <p className="text-[12px] font-bold text-muted">계획 {guide.plannedDays}일 · 하루 평균 (예시)</p>
              <p className="mt-0.5 font-mono text-[22px] font-extrabold text-accent" data-testid="per-day-points">
                +{guide.perDay}점
              </p>
            </div>
          ) : null}
          <details className="mt-2 rounded-card-sm border border-line bg-surface-2 p-3">
            <summary className="cursor-pointer text-[12px] font-bold">운동별 예상 점수 보기</summary>
          <ul className="mt-2 grid grid-cols-2 gap-2" data-testid="per-goal-points">
            {guide.rows.map((r) => (
              <li
                key={r.type}
                className="flex min-w-0 flex-col gap-1 rounded-card-sm border border-line bg-surface px-3 py-2"
              >
                <Icon name={goalIcon(r.type)} size={19} className="text-accent" />
                <span className="min-w-0 text-[12px] font-bold leading-4">
                  {r.label}
                  <span className="block text-muted">{r.amount}</span>
                </span>
                <span className="flex-none font-mono text-[14px] font-extrabold text-accent">
                  +{r.points}점
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11.5px] leading-5 text-muted">
            목표를 100% 채우면 그 목표는 더 오르지 않아요. 목표를 다 채울 때마다 보너스 +{bonus.per}점이 따로 붙고,
            기본 점수는 최대 {guide.baseMax}점이에요. 위 예시는 목표 달성 점수 기여분이며 실제 운동별 총점이 아니에요.
          </p>
          </details>
        </Section>
      )}

      {/* ③ 목표를 더하면 — 좋은 점 / 조심할 점 */}
      <Section id="consent-add" title="목표를 더 추가하면?">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-card-sm border border-accent/50 bg-accent/10 px-3 py-2.5">
            <p className="text-[12px] font-extrabold text-accent">좋은 점</p>
            <p className="mt-1 font-mono text-[18px] font-extrabold">+{bonus.per}점</p>
            <p className="text-[11.5px] leading-4 text-muted">
              100% 채운 목표마다
            </p>
          </div>
          <div className="rounded-card-sm border border-warn/50 bg-warn/10 px-3 py-2.5">
            <p className="text-[12px] font-extrabold text-warn">조심할 점</p>
            <p className="mt-1 text-[14px] font-extrabold">평균이 내려가요</p>
            <p className="text-[11.5px] leading-4 text-muted">못 채운 목표도 들어가요</p>
          </div>
        </div>
        <p className="mt-2 text-[11.5px] text-muted">채울 수 있는 만큼만 · 보너스 최대 {bonus.max}개</p>
        <details className="mt-2 rounded-card-sm border border-line bg-surface-2 px-3 py-2">
          <summary className="cursor-pointer text-[12px] font-bold text-muted">
            자세히 보기
          </summary>
          <p className="mt-2 text-[11.5px] leading-5">
            <span className="font-extrabold text-accent">좋은 점 </span>
            {advice.good}
          </p>
          <p className="mt-1.5 text-[11.5px] leading-5">
            <span className="font-extrabold text-warn">조심할 점 </span>
            {advice.careful}
          </p>
        </details>
      </Section>

      {/* ④ 동점 — 사다리 */}
      <Section id="consent-tie" title="점수가 같으면?">
        <ol className="flex items-start justify-between gap-1">
          {tie.steps.map((label, i) => (
            <li key={label} className="flex flex-1 flex-col items-center gap-1 text-center">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-accent font-mono text-[13px] font-extrabold text-accent-ink">
                {i + 1}
              </span>
              <span className="text-[11px] font-bold leading-4">{label}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-center text-[11.5px] text-muted">
          {tie.intro} · {TIE_FINAL}
        </p>
        <details className="mt-2 rounded-card-sm border border-line bg-surface-2 px-3 py-2">
          <summary className="cursor-pointer text-[12px] font-bold text-muted">
            자세히 보기
          </summary>
          <ol className="mt-2 flex flex-col gap-1 text-[11.5px] leading-5">
            {tie.breakers.map((t, i) => (
              <li key={t} className="flex gap-2">
                <span className="flex-none font-extrabold text-accent">{i + 1}.</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </details>
      </Section>

      {/* ⑤ 약속 */}
      <Section id="consent-know" title="꼭 알아두세요">
        <ul className="flex flex-col gap-1.5 text-[12px] leading-5">
          {mustKnow({ photoRequired, startDate, scoringVersion }).map((line) => (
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
