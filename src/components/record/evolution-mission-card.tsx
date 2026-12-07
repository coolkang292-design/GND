"use client";

import type React from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import type { CardRow, CardTile } from "@/lib/domain/evolution-card-model";
import type { GateCondition } from "@/lib/domain/evolution-gate";
import { missionBarRatio, type EvolutionMission } from "@/lib/domain/evolution-mission";

/**
 * 진화 미션 — 챌린지가 없는 날 기록 화면에서 "다음 진화까지 무엇이 남았고 오늘 무엇을 하면 되는지"를
 * **인포그래픽**으로 보여 준다 (사용자 지시 2026-11-22 카드 · 2026-12-08 "단순 텍스트가 아니라
 * 인포그래픽으로 가독성을 높게").
 *
 *   [채운 조건 링 n/N]  다음 단계 이름
 *   조건 게이지 — 조건마다 작은 링(채운 만큼 라임, 채웠으면 ✓) · 지금 값 / 목표
 *   오늘의 성장 목표 — 종목마다 한 줄 "지금 → 목표" 막대 (회색 = 지금 기록, 라임 = 오늘 더 넘을 만큼)
 *
 * 퀘스트 카드가 이미 같은 종목을 담고 있어서 길게 늘어놓지 않는다 — 첫 화면에서 퀘스트와 함께
 * 보이도록 짧게 (사용자 결정 2026-12-08 "카드를 짧게 요약").
 *
 * 판정은 서버 값이다(`buildEvolutionMission`). ⚠️ 그림은 글자를 **대신하지 않고 곁든다** — 숫자는
 * 언제나 글자로도 있다(색만으로 말하지 않는다). 긴 설명 문장은 쓰지 않는다.
 */

const KEY_ICON: Record<GateCondition["key"], IconName> = {
  xp: "spark",
  stage_xp: "spark",
  days: "calendar",
  weeks: "clock",
  recent: "flame",
  growth_count: "growth",
  growth_average: "pr",
  steady: "repeat",
};

const KIND_ICON: Record<"w" | "r" | "t" | "c", IconName> = { w: "dumbbell", r: "body", t: "timer", c: "shoe" };

/** 원형 게이지 — `frac`(0~1)만큼 라임 호를 그린다. 0이면 호를 안 그린다(점처럼 보이지 않게) */
function Ring({
  frac,
  size,
  stroke,
  children,
  label,
}: {
  frac: number;
  size: number;
  stroke: number;
  children: React.ReactNode;
  label: string;
}) {
  const r = 32 - stroke / 2 - 1;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, frac));
  return (
    <div className="relative flex-none" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth={stroke} className="stroke-line" />
        {f > 0 && (
          <circle
            cx="32"
            cy="32"
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            className="stroke-accent"
            strokeDasharray={`${c * f} ${c}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/** 게이지 칸은 좁다(한 줄 4칸) — 긴 이름은 줄여 쓴다. 자세한 이름은 진화 카드(내 정보)에 있다 */
const SHORT_LABEL: Partial<Record<GateCondition["key"], string>> = {
  xp: "레벨",
  stage_xp: "경험치",
  weeks: "운동 기간",
  recent: "최근 운동",
};

type CondCell = {
  key: GateCondition["key"];
  label: string;
  met: boolean;
  /** 0~1, 모르면 null(호를 안 그린다) */
  frac: number | null;
  now: string;
  goal: string;
};

/** 남은 조건(막대 %)과 채운 조건(✓)을 한 줄의 게이지 칸으로 */
function cellsOf(rows: readonly CardRow[], tiles: readonly CardTile[]): CondCell[] {
  return [
    ...rows.map((row): CondCell => {
      const [now, goal] = row.known ? row.valueText.split(" → ") : ["확인 중", ""];
      return { key: row.key, label: SHORT_LABEL[row.key] ?? row.label, met: false, frac: row.known ? row.percent / 100 : null, now, goal };
    }),
    ...tiles.map((t): CondCell => ({
      key: t.key,
      label: SHORT_LABEL[t.key] ?? t.label,
      met: true,
      frac: 1,
      now: t.value,
      goal: t.badge ?? "채움",
    })),
  ];
}

/** 조건 한 칸 — 작은 링(가운데 아이콘·✓) · 이름 · 지금 값 · 목표 */
function CondGauge({ cell }: { cell: CondCell }) {
  return (
    <li data-testid={`mission-cond-${cell.key}`} data-met={cell.met ? "true" : "false"} className="flex min-w-0 flex-col items-center text-center">
      <Ring
        frac={cell.frac ?? 0}
        size={46}
        stroke={7}
        label={`${cell.label} ${cell.met ? "채움" : `${cell.now}, 목표 ${cell.goal}`}`}
      >
        {cell.met ? (
          <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-accent-ink">
            <Icon name="check" size={14} />
          </span>
        ) : (
          <Icon name={KEY_ICON[cell.key]} size={17} className="text-muted" />
        )}
      </Ring>
      <p className={`mt-1 w-full truncate text-[11.5px] font-bold ${cell.met ? "text-accent" : "text-muted"}`}>{cell.label}</p>
      <p className="w-full truncate text-[13.5px] font-black leading-tight">{cell.now}</p>
      {cell.goal && (
        <p className={`w-full truncate text-[11px] font-bold ${cell.met ? "text-accent/80" : "text-muted"}`}>
          {cell.met ? cell.goal : `/ ${cell.goal}`}
        </p>
      )}
    </li>
  );
}

export function EvolutionMissionCard({
  mission,
  onAdd,
  busy = false,
  testId = "evolution-mission-card",
}: {
  mission: EvolutionMission;
  /** 오늘 제안 종목을 목표 세트까지 담는다. 없으면(이미 목록에 담김 등) 버튼을 안 낸다 */
  onAdd?: () => void;
  busy?: boolean;
  testId?: string;
}) {
  const cells = cellsOf(mission.rows, mission.metTiles);
  const exercises = mission.ready ? [] : mission.exercises;
  return (
    <section
      data-testid={testId}
      aria-label="진화 미션"
      className="rounded-card border border-accent/45 bg-surface p-4 shadow-card"
    >
      {/* 머리 — 채운 조건 링 + 다음 단계 */}
      <div className="flex items-center gap-3">
        <Ring
          frac={mission.total > 0 ? mission.metCount / mission.total : 0}
          size={58}
          stroke={7}
          label={`조건 ${mission.total}개 중 ${mission.metCount}개 채움`}
        >
          {mission.ready ? (
            <Icon name="trophy" size={22} className="text-accent" />
          ) : (
            <p className="font-mono text-[14px] font-black leading-none">
              <span className="text-accent">{mission.metCount}</span>
              <span className="text-muted">/{mission.total}</span>
            </p>
          )}
        </Ring>
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-[12.5px] font-extrabold text-accent">
            <Icon name="trophy" size={13} />
            진화 미션
          </p>
          <h3 className="text-[20px] font-black leading-tight break-keep" data-testid="evolution-mission-headline">
            {mission.nextStageName}까지
          </h3>
          <p className="text-[12.5px] font-bold text-muted">
            {mission.ready ? "운동을 마치면 진화해요" : `조건 ${mission.total}개 중 ${mission.metCount}개 채움`}
          </p>
        </div>
      </div>

      {/* 조건 게이지 — 남은 것 먼저, 채운 것(✓) 뒤 */}
      {cells.length > 0 && (
        <ul
          className={`mt-3 grid gap-x-1.5 gap-y-3 ${cells.length === 4 || cells.length > 6 ? "grid-cols-4" : "grid-cols-3"}`}
          data-testid="evolution-mission-rows"
        >
          {cells.map((cell) => (
            <CondGauge key={cell.key} cell={cell} />
          ))}
        </ul>
      )}

      {/* 오늘의 성장 목표 — 한 줄에 종목 · 지금→목표 막대 · 목표 값 */}
      {exercises.length > 0 && (
        <div className="mt-3.5 border-t border-line pt-3" data-testid="evolution-mission-today">
          <p className="flex items-center gap-1.5 text-[14px] font-black">
            <Icon name="growth" size={15} className="text-accent" />
            오늘의 성장 목표
            {mission.goalPct !== null && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11.5px] font-black text-accent">
                종목마다 +{mission.goalPct}%
              </span>
            )}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {exercises.map((e) => {
              const ratio = missionBarRatio(e);
              return (
                <li key={`${e.exerciseKey}-${e.kind}`} data-testid="evolution-mission-exercise">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-extrabold">
                      <Icon name={KIND_ICON[e.kind]} size={15} className="flex-none text-muted" />
                      <span className="truncate">{e.exerciseKey}</span>
                    </span>
                    <span className="flex-none text-[12.5px] font-bold">
                      <span className="text-muted">{e.fromText}</span>
                      <span className="mx-1 text-muted">→</span>
                      <span className="font-black text-accent">{e.toText}</span>
                    </span>
                  </div>
                  {/* 막대 전체 = 오늘 목표. 회색 = 지금 기록, 라임 = 오늘 더 넘을 만큼 */}
                  <div
                    className="mt-1 flex h-2 overflow-hidden rounded-full bg-line"
                    role="img"
                    aria-label={`지금 ${e.fromText}, 목표 ${e.toText}`}
                  >
                    <div className="h-full bg-muted/55" style={{ width: `${ratio * 100}%` }} />
                    <div className="h-full flex-1 bg-accent" />
                  </div>
                </li>
              );
            })}
          </ul>
          {onAdd && (
            <button
              type="button"
              data-testid="evolution-mission-add"
              disabled={busy}
              onClick={onAdd}
              className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-accent text-[16px] font-black text-accent active:bg-accent/10 disabled:opacity-60"
            >
              {busy ? "담는 중…" : "이 목표로 목록 담기"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
