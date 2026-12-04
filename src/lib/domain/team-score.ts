/**
 * 단체전(팀 대결) 순위 — 개인 V2 점수를 **새로 계산하지 않고** 받아서 팀으로 묶기만 한다.
 *
 * 설계: docs/superpowers/specs/2026-12-04-team-challenge-mvp-review.md §4-3 (Issue #35)
 *
 *   팀 점수 = Σ 팀원 총점(센트) ÷ 시작 때 고정한 인원(locked_member_count)
 *   동점    → 팀 평균 참여율 → 그래도 같으면 공동 우승
 *   MVP     = 팀에 배정된 사람 중 개인 총점 최고(동률이면 공동, 모두 0점이면 없음)
 *
 * ⚠️ 비교는 **반올림 전 값**으로 한다. 평균을 소수 둘째 자리로 깎은 뒤 비교하면
 *    33.3333…(100÷3)과 33.33(99.99÷3)이 같아진다. 그래서 평균을 만들지 않고
 *    `합 × 상대 분모`를 정수끼리 교차 비교한다(센트 정수라 오차가 없다).
 *
 * ⚠️ 개인 동점 가산점(tieBonusUnits)은 팀 점수에 넣지 않는다. 그건 "총점이 같은 개인끼리"
 *    줄을 세우려고 붙인 값이라 팀 합계에 들어가면 동점 그룹 크기에 따라 팀 점수가 흔들린다.
 *
 * ⚠️ 데이터 조회가 **실패**했을 때 빈 배열을 넣어 0점 결과를 만들지 마라(지시서 §5).
 *    부르는 쪽이 조회 에러를 그대로 던져야 한다. 이 함수는 받은 것만 믿는다.
 */
import { allocateCents, toCents } from "./goal-score-v2";

/** 개인 순위 결과(`RankedEntry`)에서 팀 점수가 읽는 칸만 — RankedEntry를 그대로 넣을 수 있다 */
export type TeamRankInput = {
  userId: string;
  /** 참여율 0~100 */
  participation: number;
  v2: { breakdown: { totalScoreCents: number } } | null;
};

export type TeamInput = {
  id: string;
  /** 1 = 레드, 2 = 블루 (화면 순서·색) */
  slot: number;
  name: string;
  /** 시작할 때 고정한 인원. 시작 전이면 null → 지금 배정된 인원으로 나눈다 */
  lockedMemberCount: number | null;
};

export type TeamMemberInput = { userId: string; teamId: string };

export type TeamMemberScore = {
  userId: string;
  /** 개인 총점(점, 소수 둘째 자리) — 개인전과 같은 값 */
  totalScore: number;
  totalScoreCents: number;
  /** 참여율 0~100 */
  participation: number;
  /** 이 사람이 팀 점수에 더한 몫(점). 팀원 몫의 합 = 표시된 팀 점수 */
  contribution: number;
  /** 명단에는 있는데 개인 점수가 없다(0점 처리) */
  missing: boolean;
};

/** 순위가 무엇으로 정해졌나 — 화면 문구용 */
export type TeamDecidedBy = "score" | "participation" | "shared";

export type TeamStanding = {
  teamId: string;
  slot: number;
  name: string;
  rank: number;
  /** 분모 — 고정 인원(시작 후) 또는 지금 배정 인원(시작 전) */
  memberCount: number;
  /** 팀원 총점 합(센트) */
  scoreSumCents: number;
  /** 표시용 팀 점수(점, 소수 둘째 자리). 순위는 이 값이 아니라 반올림 전 값으로 정했다 */
  averageScore: number;
  /** 표시용 평균 참여율(소수 둘째 자리) */
  averageParticipation: number;
  decidedBy: TeamDecidedBy;
  /** 개인 총점 높은 순 */
  members: TeamMemberScore[];
};

export type TeamRanking = {
  /** 순위 순(같은 순위면 slot 순) */
  teams: TeamStanding[];
  /** 1위 팀들 — 2개 이상이면 공동 우승 */
  winnerTeamIds: string[];
  /** MVP — 2명 이상이면 공동 MVP, 모두 0점이면 빈 배열 */
  mvpUserIds: string[];
  /** 명단에는 있는데 개인 점수가 없던 사람(0점 처리됨) — 부르는 쪽이 경고를 띄울 수 있게 */
  missingUserIds: string[];
  /** 개인 점수는 있는데 어느 팀에도 없는 사람 — 팀 점수·MVP에서 빠졌다 */
  unassignedUserIds: string[];
};

type Work = {
  team: TeamInput;
  denom: number;
  sumCents: number;
  /** 참여율 합(센트 정수) — 동점 비교용 */
  partSumCents: number;
  members: Omit<TeamMemberScore, "contribution">[];
};

/** a/b와 c/d를 정수 교차곱으로 비교한다. 분모 0은 값 0으로 본다 */
function compareFraction(an: number, ad: number, bn: number, bd: number): number {
  const left = ad === 0 ? 0 : an * (bd === 0 ? 1 : bd);
  const right = bd === 0 ? 0 : bn * (ad === 0 ? 1 : ad);
  return left - right;
}

export function rankTeams(input: {
  ranked: readonly TeamRankInput[];
  teams: readonly TeamInput[];
  members: readonly TeamMemberInput[];
}): TeamRanking {
  const { ranked, teams, members } = input;

  const byUser = new Map<string, TeamRankInput>();
  for (const r of ranked) {
    if (r.v2 === null) throw new Error("team_score_requires_v2");
    byUser.set(r.userId, r);
  }

  const teamIds = new Set(teams.map((t) => t.id));
  const seen = new Set<string>();
  for (const m of members) {
    if (!teamIds.has(m.teamId)) throw new Error(`team_not_found:${m.teamId}`);
    if (seen.has(m.userId)) throw new Error(`duplicate_member:${m.userId}`);
    seen.add(m.userId);
  }

  const missingUserIds: string[] = [];
  const work: Work[] = teams.map((team) => {
    const roster = members.filter((m) => m.teamId === team.id);
    if (team.lockedMemberCount !== null && roster.length > team.lockedMemberCount) {
      throw new Error(`roster_exceeds_locked_count:${team.id}`);
    }
    const denom = team.lockedMemberCount ?? roster.length;
    const scored = roster.map((m) => {
      const r = byUser.get(m.userId);
      if (!r) missingUserIds.push(m.userId);
      const cents = r?.v2?.breakdown.totalScoreCents ?? 0;
      return {
        userId: m.userId,
        totalScore: cents / 100,
        totalScoreCents: cents,
        participation: r?.participation ?? 0,
        missing: !r,
      };
    });
    return {
      team,
      denom,
      sumCents: scored.reduce((s, m) => s + m.totalScoreCents, 0),
      partSumCents: scored.reduce((s, m) => s + toCents(m.participation), 0),
      members: scored,
    };
  });

  const byScore = (a: Work, b: Work) => compareFraction(b.sumCents, b.denom, a.sumCents, a.denom);
  const byPart = (a: Work, b: Work) => compareFraction(b.partSumCents, b.denom, a.partSumCents, a.denom);
  const sorted = [...work].sort((a, b) => byScore(a, b) || byPart(a, b) || a.team.slot - b.team.slot);

  const standings: TeamStanding[] = [];
  sorted.forEach((w, i) => {
    const prev = sorted[i - 1];
    const sameAsPrev = prev !== undefined && byScore(prev, w) === 0 && byPart(prev, w) === 0;
    const rank = sameAsPrev ? standings[i - 1].rank : i + 1;

    const scoreTies = sorted.filter((o) => o !== w && byScore(o, w) === 0);
    const decidedBy: TeamDecidedBy =
      scoreTies.length === 0 ? "score" : scoreTies.some((o) => byPart(o, w) !== 0) ? "participation" : "shared";
    // "participation"인데 같은 점수·같은 참여율 팀도 있으면(3팀 이상) 그 팀과는 공동이다 — 2팀 MVP에선 안 생긴다

    const averageCents = w.denom === 0 ? 0 : toCents(w.sumCents / w.denom / 100);
    const shares = allocateCents(
      w.members.map((m) => (w.denom === 0 ? 0 : m.totalScoreCents / w.denom / 100)),
      averageCents,
    );
    const membersOut: TeamMemberScore[] = w.members
      .map((m, k) => ({ ...m, contribution: shares[k] / 100 }))
      .sort((a, b) => b.totalScoreCents - a.totalScoreCents || a.userId.localeCompare(b.userId));

    standings.push({
      teamId: w.team.id,
      slot: w.team.slot,
      name: w.team.name,
      rank,
      memberCount: w.denom,
      scoreSumCents: w.sumCents,
      averageScore: averageCents / 100,
      averageParticipation: w.denom === 0 ? 0 : toCents(w.partSumCents / w.denom / 100) / 100,
      decidedBy,
      members: membersOut,
    });
  });

  const assigned = standings.flatMap((t) => t.members);
  const topCents = assigned.reduce((mx, m) => Math.max(mx, m.totalScoreCents), 0);
  const mvpUserIds =
    topCents > 0 ? assigned.filter((m) => m.totalScoreCents === topCents).map((m) => m.userId) : [];

  return {
    teams: standings,
    winnerTeamIds: standings.filter((t) => t.rank === 1).map((t) => t.teamId),
    mvpUserIds,
    missingUserIds,
    unassignedUserIds: ranked.map((r) => r.userId).filter((id) => !seen.has(id)),
  };
}
