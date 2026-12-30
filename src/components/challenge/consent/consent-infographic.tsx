"use client";

import { UserAvatar } from "@/components/user-avatar";
import { Icon } from "@/components/ui/icon";
import { goalIcon } from "@/components/challenge/goal-consent-step";
import type { TEAM_COLOR } from "@/components/challenge/team/team-colors";
import { GOAL_TYPE_META, goalLabel, type ChallengeParticipantProfile } from "@/lib/challenge";
import type { GoalScorePreview } from "@/lib/domain/challenge-goal-preview";
import type { UserGoal } from "@/lib/types";

/**
 * 동의 화면 인포그래픽 조각들 (사용자 요청 2026-12-07 "텍스트만 말고 인포그래픽 형태로 가독성을 높이고 싶다").
 *
 * ⚠️ 그림은 글자를 **대신하지 않고 곁든다** — 숫자·상태는 언제나 글자로도 있다(색만으로 말하지 않는다).
 * ⚠️ 점수 조각은 `buildGoalScorePreview`(= 점수 엔진)의 값만 쓴다. 활동 점수는 운동한 만큼 붙어
 *    미리 알 수 없어서 막대에 넣지 않는다.
 */

type Profile = ChallengeParticipantProfile;
type TeamColor = (typeof TEAM_COLOR)["red"];

const fmt = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });

/** 동의 현황 — 팀별 얼굴(✓ = 동의) + 사람 수만큼 칸이 있는 막대 */
export function ConsentMeter({
  groups,
  approvals,
  profileOf,
  userId,
}: {
  groups: readonly { key: string; label: string; color: TeamColor | null; ids: readonly string[] }[];
  approvals: ReadonlySet<string>;
  profileOf: (id: string) => Profile | undefined;
  userId: string;
}) {
  const all = groups.flatMap((g) => g.ids);
  const agreed = all.filter((id) => approvals.has(id)).length;
  const teams = groups.filter((g) => g.color);
  return (
    <div className="rounded-card-sm bg-surface-2 px-3 pt-3 pb-3" data-testid="consent-meter">
      <div className="flex items-end justify-between">
        <p className="text-[12px] font-extrabold text-muted">동의 현황</p>
        <p className="font-mono text-[13px] font-extrabold text-muted">
          <span className="text-[26px] leading-none text-accent">{agreed}</span> / {all.length}명
        </p>
      </div>

      {/* 팀 대 팀 얼굴판 */}
      <div className="mt-2.5 flex items-stretch gap-2">
        {teams.map((g, i) => (
          <div key={g.key} className="contents">
            {i > 0 && (
              <span aria-hidden className="self-center font-mono text-[15px] font-black italic text-accent">
                VS
              </span>
            )}
            <div className={`min-w-0 flex-1 rounded-card-sm border ${g.color!.border} ${g.color!.weak} px-2 py-2`}>
              <p className={`text-center text-[11px] font-extrabold ${g.color!.text}`}>
                {g.label} · {g.ids.filter((id) => approvals.has(id)).length}/{g.ids.length}
              </p>
              <ul className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                {g.ids.map((id) => {
                  const ok = approvals.has(id);
                  const p = profileOf(id);
                  return (
                    <li key={id} className="relative" aria-label={`${p?.nickname ?? "참가자"} ${ok ? "동의함" : "동의 대기"}`}>
                      <UserAvatar
                        userId={id}
                        src={p?.avatar_url ?? null}
                        className={`grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-surface text-sm ${
                          ok ? "ring-2 ring-good" : "opacity-55 ring-1 ring-line"
                        } ${id === userId ? "outline outline-2 outline-offset-1 outline-accent/60" : ""}`}
                      />
                      <span
                        aria-hidden
                        className={`absolute -right-1 -bottom-1 grid h-4 w-4 place-items-center rounded-full text-[9px] font-black ${
                          ok ? "bg-good text-shade" : "border border-line bg-surface text-muted"
                        }`}
                      >
                        {ok ? "✓" : "…"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ))}
      </div>

      {/* 사람 수만큼 칸 — 동의한 칸이 차오른다 */}
      <div className="mt-3 flex gap-1" aria-hidden>
        {all.map((id, i) => (
          <span
            key={id}
            className={`h-2 flex-1 rounded-full ${i < agreed ? "bg-accent-fill" : "bg-surface-3"}`}
          />
        ))}
      </div>
    </div>
  );
}

/** 목표 종류 순서 — 사람마다 같은 종류가 같은 칸에 오게 해서 나란히 비교되게 한다 */
const GOAL_ORDER = Object.keys(GOAL_TYPE_META);
const orderOf = (t: string) => {
  const i = GOAL_ORDER.indexOf(t);
  return i < 0 ? GOAL_ORDER.length : i;
};

/** 목표 타일 — 아이콘 · 큰 숫자 · 이름 */
export function GoalTiles({ goals: raw }: { goals: readonly UserGoal[] }) {
  const goals = [...raw].sort((a, b) => orderOf(a.goal_type) - orderOf(b.goal_type));
  return (
    <ul
      className={`grid gap-1.5 ${goals.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}
      data-testid="goal-tiles"
    >
      {goals.map((g) => (
        <li key={g.id} className="flex flex-col items-center rounded-card-sm bg-surface px-1.5 py-2 text-center">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-accent/15 text-accent">
            <Icon name={goalIcon(g.goal_type)} size={17} />
          </span>
          <span className="mt-1 font-mono text-[18px] leading-none font-black">
            {Number(g.target_value).toLocaleString()}
            <span className="ml-0.5 text-[11px] font-bold text-muted">{g.unit ?? ""}</span>
          </span>
          <span className="mt-1 line-clamp-2 text-[10.5px] leading-tight font-bold text-muted">
            {goalLabel(g.goal_type, g.qualifier)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 주 N회 계획 — 7칸 중 N칸 */
export function WeekDots({ days }: { days: number }) {
  const n = Math.max(0, Math.min(7, Math.round(days)));
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11.5px] font-bold text-muted">주 {n}회 운동</span>
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < n ? "bg-accent-fill" : "bg-surface-3"}`} />
        ))}
      </span>
    </div>
  );
}

/** 다 채웠을 때 기본 점수 — 목표 달성 · 꾸준함 · 완료 보너스를 한 막대에 */
export function ScoreBar({ preview }: { preview: GoalScorePreview }) {
  const total = preview.achievement + preview.participation + preview.bonus;
  const pct = (v: number) => `${total > 0 ? (v / total) * 100 : 0}%`;
  const parts = [
    { k: "목표", v: preview.achievement, bar: "bg-accent-fill", dot: "bg-accent-fill" },
    { k: "꾸준함", v: preview.participation, bar: "bg-good", dot: "bg-good" },
    { k: "보너스", v: preview.bonus, bar: "bg-gold", dot: "bg-gold" },
  ].filter((p) => p.v > 0);
  return (
    <div data-testid="score-bar">
      <div className="flex items-end justify-between">
        <span className="text-[11.5px] font-bold text-muted">다 채우면 기본 점수</span>
        <span className="font-mono text-[20px] leading-none font-black text-accent">
          {fmt(preview.baseTotal)}
          <span className="ml-0.5 text-[11px] text-muted">점</span>
        </span>
      </div>
      <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        {parts.map((p) => (
          <span key={p.k} className={p.bar} style={{ width: pct(p.v) }} />
        ))}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-2.5 text-[10.5px] font-bold text-muted">
        {parts.map((p) => (
          <span key={p.k} className="inline-flex items-center gap-1">
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${p.dot}`} />
            {p.k} {p.k === "보너스" ? "+" : ""}
            {fmt(p.v)}
          </span>
        ))}
        {preview.extraDay && <span>+ 운동한 만큼 활동 점수</span>}
      </p>
    </div>
  );
}
