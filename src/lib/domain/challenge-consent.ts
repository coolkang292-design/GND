/**
 * 목표 동의 대기실의 상태 계산 (Issue #38, 2026-12-07).
 *
 * ⚠️ 서버 규칙과 같은 순서로 판정한다 — 화면이 서버보다 먼저 "동의할 수 있어요"라고 말하면
 *    누른 순간 거절당한다.
 *    - 동의 버튼: 전원 목표(`approve_challenge_goals`의 kpi 검사) + 단체전이면 정원·팀 배정
 *      (`challenge_consent_blocker`, 0158). 정원이 덜 찼을 때 받은 동의는 새 사람이 목표를
 *      저장하는 순간 지워지므로(단체전 리셋 트리거) 미리 누르게 하지 않는다.
 *    - 방장의 동의 요청: 단체전만(개인전은 동의 없이 자동 시작한다 — 0158 주석).
 * ⚠️ 색만으로 상태를 말하지 않는다 — 여기서 만든 문구를 화면이 같이 쓴다.
 */

export type ConsentPhase =
  /** 아직 목표를 안 정한 사람이 있다 */
  | "goals_pending"
  /** 목표는 다 정했지만 단체전 정원·팀 배정이 남았다 */
  | "roster_pending"
  /** 지금 동의를 받을 때다 */
  | "consent_open"
  /** 모두 동의했다 */
  | "all_agreed";

export type ConsentRoom = {
  joinedCount: number;
  goalCount: number;
  approvedCount: number;
  phase: ConsentPhase;
  /** 목표를 아직 안 정한 사람 (명단 순서) */
  pendingGoalIds: string[];
  /** 동의를 아직 안 한 사람 (명단 순서) — 목표를 안 정한 사람도 들어간다 */
  pendingConsentIds: string[];
  iApproved: boolean;
  /** 지금 동의 버튼을 누를 수 있나 */
  canApprove: boolean;
  /** 누를 수 없을 때의 이유 — 버튼 아래에 그대로 쓴다 */
  approveBlockedReason: string | null;
  /** 상단 "다음 할 일" 한 줄 */
  nextStep: string;
};

export function consentRoomState(input: {
  /** joined 참가자 전원 (명단 순서) */
  memberIds: readonly string[];
  goalUserIds: ReadonlySet<string>;
  approvedUserIds: ReadonlySet<string>;
  userId: string;
  teamMode: boolean;
  /**
   * 단체전: 정원·팀 배정·인원 맞추기가 다 됐나. 개인전은 무시한다.
   * `teamSetupChecks`의 roster·assigned·balanced 세 칸.
   */
  rosterReady: boolean;
  /** 단체전 정원·배정이 안 됐을 때 무엇이 남았는지 (예: "6명 모이기 4/6명") */
  rosterBlocker?: string | null;
}): ConsentRoom {
  const { memberIds, goalUserIds, approvedUserIds, userId, teamMode } = input;
  const joinedCount = memberIds.length;
  const pendingGoalIds = memberIds.filter((id) => !goalUserIds.has(id));
  const pendingConsentIds = memberIds.filter((id) => !approvedUserIds.has(id));
  const goalCount = joinedCount - pendingGoalIds.length;
  const approvedCount = joinedCount - pendingConsentIds.length;
  const iApproved = approvedUserIds.has(userId);

  const allGoals = joinedCount > 0 && pendingGoalIds.length === 0;
  const rosterOk = !teamMode || input.rosterReady;

  let phase: ConsentPhase;
  if (!allGoals) phase = "goals_pending";
  else if (!rosterOk) phase = "roster_pending";
  else if (pendingConsentIds.length === 0) phase = "all_agreed";
  else phase = "consent_open";

  const canApprove = phase === "consent_open" || phase === "all_agreed";

  let approveBlockedReason: string | null = null;
  if (phase === "goals_pending") {
    approveBlockedReason = `${pendingGoalIds.length}명이 아직 목표를 정하는 중이에요 — 모두 정하면 알려 드릴게요`;
  } else if (phase === "roster_pending") {
    approveBlockedReason = `팀 구성이 아직 끝나지 않았어요${input.rosterBlocker ? ` (${input.rosterBlocker})` : ""}`;
  }

  let nextStep: string;
  if (phase === "goals_pending") {
    nextStep = goalUserIds.has(userId)
      ? `다른 참가자 ${pendingGoalIds.length}명이 목표를 정하면 서로의 목표를 확인해요`
      : "내 목표를 정해 주세요";
  } else if (phase === "roster_pending") {
    nextStep = "방장이 팀 구성을 마치면 서로의 목표를 확인해요";
  } else if (phase === "consent_open") {
    nextStep = iApproved
      ? `나는 동의했어요 · ${pendingConsentIds.length}명의 동의를 기다리는 중`
      : "참가자별 목표를 확인하고 동의해 주세요";
  } else {
    nextStep = "모두 동의했어요 · 시작 준비 끝";
  }

  return {
    joinedCount,
    goalCount,
    approvedCount,
    phase,
    pendingGoalIds,
    pendingConsentIds,
    iApproved,
    canApprove,
    approveBlockedReason,
    nextStep,
  };
}

/** 방장 요청 버튼의 상태 — 서버가 알려 준 "다시 보낼 수 있는 시각"으로만 정한다 */
export function reminderAvailability(
  availableAt: string | null | undefined,
  now: Date,
): { canSend: boolean; label: string | null } {
  if (!availableAt) return { canSend: true, label: null };
  const at = new Date(availableAt);
  if (!Number.isFinite(at.getTime()) || at.getTime() <= now.getTime()) {
    return { canSend: true, label: null };
  }
  const minutes = Math.ceil((at.getTime() - now.getTime()) / 60000);
  const label =
    minutes >= 60 ? `${Math.ceil(minutes / 60)}시간 뒤 다시 보낼 수 있어요` : `${minutes}분 뒤 다시 보낼 수 있어요`;
  return { canSend: false, label };
}

/** 동의 요청 RPC 오류 → 화면 문구. 모르는 오류는 null(부르는 쪽 기본 문구). */
export function consentErrorMessage(raw: string): string | null {
  if (raw.includes("host_only")) return "동의 요청은 방장만 보낼 수 있어요";
  if (raw.includes("target_not_pending")) return "이미 동의했거나 이 챌린지 참가자가 아니에요";
  if (raw.includes("not_ready:kpi_incomplete")) return "아직 목표를 안 정한 사람이 있어요";
  if (raw.includes("not_ready:team")) return "팀 구성이 아직 끝나지 않았어요";
  if (raw.includes("not_ready")) return "아직 동의를 받을 수 있는 상태가 아니에요";
  if (raw.includes("invalid_status")) return "이미 시작했거나 끝난 챌린지예요";
  return null;
}

/**
 * 목표 저장 뒤 토스트 — **서버가 실제로 한 일**만 말한다.
 * ⚠️ 옛 문구 "다른 참가자가 목표를 정하면 동의가 이어서 완료돼요"는 거짓이었다(그런 코드가 없었다).
 * ⚠️ 단체전은 동의가 시작 조건이라 "M/D에 시작해요"를 확정적으로 말하지 않는다.
 */
export function goalSaveMessage(input: {
  saved: { changed: boolean; approved: boolean; allGoalsSet: boolean };
  consented: boolean;
  teamMode: boolean;
  /** 시작일이 미래면 "12/8" 같은 표기, 오늘이거나 지났으면 null */
  startLabel: string | null;
}): string {
  const { saved, consented, teamMode, startLabel } = input;
  const startLine = startLabel ? `${startLabel}에 시작하면 알려드릴게요 🏁` : "곧 시작해요 🏁";

  if (saved.approved) {
    return teamMode
      ? "목표를 정하고 동의했어요 — 모두 동의하면 시작해요 🏁"
      : `목표를 정하고 동의했어요 — ${startLine}`;
  }
  if (!saved.changed) {
    return "목표가 그대로예요 — 동의 상태도 그대로 남아 있어요";
  }
  if (!saved.allGoalsSet) {
    if (teamMode) {
      return "목표를 저장했어요 — 모두 목표를 정하면 알려 드릴게요. 그때 서로의 목표를 확인하고 동의해 주세요";
    }
    return `목표를 정했어요 — ${startLine}`;
  }
  // 전원 목표는 있는데 내 동의는 안 남았다(마지막 단계 동의가 없는 흐름)
  if (teamMode) return "목표를 저장했어요 — 아래에서 서로의 목표를 확인하고 동의해 주세요";
  return consented ? `목표를 정했어요 — ${startLine}` : "목표를 저장했어요";
}

/** 방장 요청 결과 → 토스트 */
export function remindResultMessage(r: { sent: number; targets: number; cooling: number }): string {
  if (r.targets === 0) return "동의를 기다리는 사람이 없어요";
  if (r.sent === 0) return "방금 요청을 받은 사람들이에요 — 6시간 뒤 다시 보낼 수 있어요";
  if (r.cooling > 0) return `${r.sent}명에게 요청했어요 · ${r.cooling}명은 최근에 받아서 건너뛰었어요`;
  return `${r.sent}명에게 동의를 요청했어요`;
}
