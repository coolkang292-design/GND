"use client";

import { UserAvatar } from "@/components/user-avatar";
import { Icon } from "@/components/ui/icon";
import type { ChallengeParticipantProfile } from "@/lib/challenge";
import { teamRoster } from "@/lib/domain/team-setup";
import type { TeamDecidedBy, TeamRanking, TeamStanding } from "@/lib/domain/team-score";
import type { ChallengeTeam, TeamAssignment } from "@/lib/team-challenge";
import { TEAM_COLOR } from "./team-colors";

type Profile = ChallengeParticipantProfile;

/** 점수 표시 — 소수 둘째 자리. 팀 점수는 센트 합이라 개인 점수를 더한 값과 정확히 같다 */
const pts = (n: number) => n.toFixed(2);

const DECIDED_LINE: Record<TeamDecidedBy, string> = {
  score: "팀원 점수를 모두 더한 팀 점수로 정해졌어요",
  participation: "팀 점수가 같아 평균 참여율로 정해졌어요",
  shared: "팀 점수와 평균 참여율이 모두 같아 공동 우승이에요",
};

const colorOf = (slot: number) => TEAM_COLOR[slot === 1 ? "red" : "blue"];

/**
 * 단체전 팀 점수판 (Issue #35 §4-4) — 진행 중(`live`)과 결과(`final`)가 같은 카드를 쓴다.
 *
 *   result = null          순위 비공개 방의 진행 중 → 팀 명단만, 점수는 잠금
 *                          (개인전 규칙과 같다 — 결정 D2)
 *   result.ok = false      계산 실패 → 0점 표를 그리지 않고 실패라고 말한다
 *   result.ok = true       팀 점수(팀원 점수의 합) · 팀원 점수 · MVP
 *
 * 팀원 줄에는 **자기 개인 점수를 그대로** 보인다 — 그 숫자가 팀 점수에 그대로 더해진다.
 * (2026-12-04 평균 → 합. 평균일 때는 "+26.67(기여)"처럼 3으로 나눈 몫을 따로 보여야 했다)
 */
export function TeamScoreboard({
  mode,
  teams,
  assignments,
  result,
  members,
  myUserId,
  onProfile,
}: {
  mode: "live" | "final";
  teams: readonly ChallengeTeam[];
  assignments: readonly TeamAssignment[];
  result: { ok: true; ranking: TeamRanking } | { ok: false; error: string } | null;
  members: readonly Profile[];
  myUserId: string;
  onProfile?: (p: Profile) => void;
}) {
  const profileOf = (id: string) => members.find((m) => m.id === id);
  const nameOf = (id: string) => profileOf(id)?.nickname ?? "탈퇴한 회원";
  const myTeamId = assignments.find((a) => a.userId === myUserId)?.teamId ?? null;

  if (result === null) {
    const roster = teamRoster({
      teamSize: Math.max(...teams.map((t) => t.locked_member_count ?? 0), 0),
      teams,
      assignments,
    });
    return (
      <section className="rounded-card border border-line bg-surface p-4 shadow-card" aria-label="팀 명단">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-extrabold">팀 대결</h2>
          <span className="flex items-center gap-1 text-xs text-muted">
            <Icon name="lock" size={13} /> 팀 점수는 종료일 공개
          </span>
        </div>
        <div className="mt-2.5 flex flex-col gap-2">
          {roster.teams.map((t) => {
            const c = colorOf(t.slot);
            return (
              <div key={t.id} className={`rounded-card-sm border ${c.border} ${c.weak} p-2.5`}>
                <p className={`text-[13px] font-extrabold ${c.text}`}>
                  {t.name}
                  {t.id === myTeamId && <span className="ml-1 text-[10.5px] text-text">· 내 팀</span>}
                </p>
                <ul className="mt-1">
                  {t.userIds.map((id) => (
                    <li key={id} className="truncate py-0.5 text-[12.5px] font-bold">
                      {nameOf(id)}
                      {id === myUserId && <span className="ml-0.5 text-faint">(나)</span>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  if (!result.ok) {
    return (
      <section role="alert" className="rounded-card border border-warn/40 bg-surface p-4 text-[12.5px] font-bold text-warn">
        팀 점수를 계산하지 못했어요. 새로고침해 주세요.
      </section>
    );
  }

  const { ranking } = result;
  const winners = ranking.teams.filter((t) => ranking.winnerTeamIds.includes(t.teamId));
  const shared = winners.length > 1;
  const leader = winners[0];
  const mvpNames = ranking.mvpUserIds.map(nameOf);
  const mvpScore =
    ranking.mvpUserIds.length > 0
      ? ranking.teams.flatMap((t) => t.members).find((m) => m.userId === ranking.mvpUserIds[0])
          ?.totalScore
      : undefined;

  function teamCard(t: TeamStanding) {
    const c = colorOf(t.slot);
    const mine = t.teamId === myTeamId;
    const won = ranking.winnerTeamIds.includes(t.teamId);
    return (
      <div
        key={t.teamId}
        data-testid={`team-standing-${t.slot}`}
        className={`rounded-card-sm border p-3 ${mine ? `${c.border} ${c.weak}` : "border-line bg-surface-2"}`}
      >
        <div className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 flex-none rounded-full ${c.bg}`} aria-hidden />
          <span className={`min-w-0 flex-1 truncate text-[14px] font-extrabold ${c.text}`}>{t.name}</span>
          {mine && <span className="text-[10.5px] font-extrabold text-text">내 팀</span>}
          {mode === "final" && won && <Icon name="trophy" size={15} className="text-gold" label="우승" />}
        </div>
        <p className="mt-1.5 leading-none">
          <strong className="text-[28px] font-black tabular-nums">{pts(t.teamScore)}</strong>
          <span className="ml-1 text-[12px] font-bold text-muted">점</span>
        </p>
        <p className="mt-1 text-[11px] text-muted">
          팀원 {t.memberCount}명 점수를 더했어요 · 평균 참여율 {t.averageParticipation.toFixed(1)}%
        </p>
        <ul className="mt-2 border-t border-line pt-1.5">
          {t.members.map((m) => {
            const p = profileOf(m.userId);
            const mvp = ranking.mvpUserIds.includes(m.userId);
            return (
              <li key={m.userId} className="flex items-center gap-1.5 py-1">
                <button
                  type="button"
                  onClick={() => p && onProfile?.(p)}
                  disabled={!p || !onProfile}
                  aria-label={`${nameOf(m.userId)} 프로필 보기`}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <UserAvatar
                    userId={m.userId}
                    src={p?.avatar_url ?? null}
                    className="grid h-6 w-6 flex-none place-items-center overflow-hidden rounded-full bg-surface-3 text-xs"
                  />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-bold">
                    {nameOf(m.userId)}
                    {m.userId === myUserId && <span className="ml-0.5 text-faint">(나)</span>}
                  </span>
                </button>
                {mvp && (
                  <span className="flex-none rounded bg-gold/20 px-1 text-[9.5px] font-extrabold text-gold">MVP</span>
                )}
                <span className="flex-none text-right font-mono text-[12px] leading-tight">
                  <b className="block">{pts(m.totalScore)}점</b>
                  {m.missing && <span className="block text-[9.5px] text-muted">기록 없음</span>}
                </span>
              </li>
            );
          })}
          {/* 시작 때 고정한 인원보다 적으면(탈퇴 등) 그 자리도 0점으로 나눈다 — 숨기지 않는다 */}
          {Array.from({ length: Math.max(0, t.memberCount - t.members.length) }, (_, i) => (
            <li key={`gone-${i}`} className="flex items-center justify-between py-1 text-[11.5px] text-faint">
              <span>떠난 자리</span>
              <span className="font-mono">0.00점</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <section className="rounded-card border border-line-strong bg-surface p-4 shadow-card" aria-label="팀 점수판">
      {mode === "final" ? (
        <div className="text-center">
          <p className="text-[12px] font-bold text-muted">단체전 결과</p>
          <p className="mt-1 text-[22px] font-black">
            {shared ? (
              "🤝 공동 우승!"
            ) : (
              <>
                🏆 <span className={colorOf(leader.slot).text}>{leader.name}</span> 승리!
              </>
            )}
          </p>
          <p className="mt-1 text-[11.5px] text-muted">{DECIDED_LINE[leader.decidedBy]}</p>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-extrabold">팀 점수 (현재)</h2>
          <span className="text-[11.5px] font-bold text-muted">
            {shared ? "동점이에요" : `${leader.name} 앞서는 중`}
          </span>
        </div>
      )}

      {/* 위아래로 쌓는다 — 두 칸이면 폰 폭에서 닉네임과 기여 점수가 겹쳐 잘린다 */}
      <div className="mt-3 flex flex-col gap-2">
        {[...ranking.teams].sort((a, b) => a.slot - b.slot).map(teamCard)}
      </div>

      <p className="mt-2.5 flex items-center gap-1.5 rounded-card-sm bg-surface-2 px-3 py-2 text-[12px] font-bold">
        <Icon name="award" size={15} className="flex-none text-gold" />
        {mvpNames.length === 0 ? (
          <span className="text-muted">MVP는 점수를 얻은 사람이 생기면 정해져요</span>
        ) : (
          <span>
            {mode === "final" ? "MVP" : "현재 MVP"} {mvpNames.join(" · ")}
            {mvpNames.length > 1 && " (공동)"}
            {mvpScore !== undefined && (
              <span className="ml-1 font-mono text-muted">개인 {pts(mvpScore)}점</span>
            )}
          </span>
        )}
      </p>
      <p className="mt-1.5 text-[10.5px] text-muted">
        팀 점수 = 팀원 점수를 모두 더한 값이에요. 내 점수가 그대로 팀 점수에 더해져요.
      </p>
    </section>
  );
}
