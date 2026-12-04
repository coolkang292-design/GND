/**
 * 단체전 대기실 — 슬롯 배치와 "시작하려면 남은 일" 체크리스트.
 *
 * ⚠️ 체크 순서·조건은 서버 `team_start_blocker`(0157)와 **같다.** 서버가 진짜 문지기이고,
 *    이 함수는 같은 판단을 미리 화면에 보여 주는 안내다. 한쪽을 바꾸면 다른 쪽도 바꿔라
 *    (형제 함수 한쪽만 고친 0045→0047 사고).
 *
 *   roster   joined가 팀당 인원 × 2
 *   assigned 팀 없는 joined가 0
 *   balanced 팀이 정확히 2개, 각 팀 인원 = 팀당 인원
 *   goals    joined 전원 목표 있음
 *   consent  joined 전원 목표 확인(동의) — 단체전은 **자동 시작도** 이걸 요구한다
 */

export type SetupTeam = { id: string; slot: number; name: string };
export type SetupAssignment = { userId: string; teamId: string | null };

export type RosterTeam = SetupTeam & {
  userIds: string[];
  emptySlots: number;
  full: boolean;
};

export function teamRoster(input: {
  teamSize: number;
  teams: readonly SetupTeam[];
  assignments: readonly SetupAssignment[];
}): { teams: RosterTeam[]; unassigned: string[] } {
  const sorted = [...input.teams].sort((a, b) => a.slot - b.slot);
  const known = new Set(sorted.map((t) => t.id));
  const teams = sorted.map((t) => {
    const userIds = input.assignments.filter((a) => a.teamId === t.id).map((a) => a.userId);
    return {
      ...t,
      userIds,
      emptySlots: Math.max(0, input.teamSize - userIds.length),
      full: userIds.length >= input.teamSize,
    };
  });
  const unassigned = input.assignments
    .filter((a) => a.teamId === null || !known.has(a.teamId))
    .map((a) => a.userId);
  return { teams, unassigned };
}

export type TeamSetupKey = "roster" | "assigned" | "balanced" | "goals" | "consent";

export type TeamSetupCheck = {
  key: TeamSetupKey;
  ok: boolean;
  label: string;
  detail: string;
};

export function teamSetupChecks(input: {
  teamSize: number;
  teams: readonly SetupTeam[];
  /** joined 참가자 전원 */
  assignments: readonly SetupAssignment[];
  goalUserIds: ReadonlySet<string>;
  approvedUserIds: ReadonlySet<string>;
}): { checks: TeamSetupCheck[]; ready: boolean; firstBlocker: TeamSetupKey | null } {
  const { teamSize } = input;
  const need = teamSize * 2;
  const joined = input.assignments.map((a) => a.userId);
  const total = joined.length;
  const roster = teamRoster(input);

  const goalsDone = joined.filter((u) => input.goalUserIds.has(u)).length;
  const approved = joined.filter((u) => input.approvedUserIds.has(u)).length;
  const balancedOk =
    roster.teams.length === 2 && roster.teams.every((t) => t.userIds.length === teamSize);

  const checks: TeamSetupCheck[] = [
    {
      key: "roster",
      ok: total === need,
      label: `${need}명 모이기`,
      detail: `${total}/${need}명`,
    },
    {
      key: "assigned",
      ok: roster.unassigned.length === 0,
      label: "모두 팀 정하기",
      detail:
        roster.unassigned.length === 0 ? "완료" : `팀 없는 사람 ${roster.unassigned.length}명`,
    },
    {
      key: "balanced",
      ok: balancedOk,
      label: `${teamSize}:${teamSize} 맞추기`,
      detail: roster.teams.map((t) => `${t.name} ${t.userIds.length}명`).join(" · "),
    },
    {
      key: "goals",
      ok: total > 0 && goalsDone === total,
      label: "모두 목표 정하기",
      detail: `${goalsDone}/${total}명`,
    },
    {
      key: "consent",
      ok: total > 0 && approved === total,
      label: "모두 목표 확인하기",
      detail: `${approved}/${total}명`,
    },
  ];

  const firstBlocker = checks.find((c) => !c.ok)?.key ?? null;
  return { checks, ready: firstBlocker === null, firstBlocker };
}
