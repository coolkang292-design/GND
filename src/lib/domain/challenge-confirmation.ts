import type { UserGoal } from "@/lib/types";
import type { GoalContribution } from "@/lib/challenge";
import type { GoalType } from "@/lib/domain/goal-score";

/** One active, joined challenge; independently verified after the session is saved. */
export type ActiveChallengeContext = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  photoRequired: boolean;
  /** 계획 점수는 공개 설정이 확인된 챌린지만 표시한다. 구형 자료는 숨김. */
  liveRanking?: boolean;
  /** 함께 모으는 방 — 목표가 없어도 사진이 있어야 거리가 더해진다 (0169) */
  together?: boolean;
  /** 1km당 이 초까지의 달리기만 거리로 센다 (0172). 없으면 기준 없음 */
  paceLimit?: number | null;
  goals: UserGoal[];
};

/**
 * 함께 모으는 방들의 페이스 기준 (0172). 기준 없는 방에도 들어가 있으면 null —
 * 그 방에는 걷기·느린 달리기도 더해지므로 "안 더해져요"라고 말하면 거짓이다.
 */
export function togetherPaceLimit(
  contexts: readonly Pick<ActiveChallengeContext, "together" | "paceLimit">[],
): number | null {
  const limits = contexts.filter((c) => c.together).map((c) => c.paceLimit ?? null);
  if (limits.length === 0 || limits.includes(null)) return null;
  return Math.max(...(limits as number[]));
}

/** 곧 시작할, 사진이 있어야 거리가 더해지는 방 */
export type UpcomingPhotoRoom = { startDate: string; paceLimit: number | null };

/**
 * 참가해 둔 함께 모으는 방 중 아직 시작 전인 사진 필수 방 (2026-12-27).
 *
 * 기록 탭은 진행 중인 방만 봐서, 시작 전에 연습하는 사람에게 "사진 (안 올려도 돼요)"라고 했다.
 * 리부트랩 랩장이 이걸 보고 사진이 선택인 줄 알았다. 여럿이면 가장 먼저 시작하는 방을 말한다.
 */
export function upcomingPhotoRoom(
  rooms: readonly {
    status: string;
    myStatus: string | null;
    photoRequired: boolean;
    together: boolean;
    startDate: string;
    paceLimit: number | null;
  }[],
): UpcomingPhotoRoom | null {
  const [first] = rooms
    .filter((r) => r.status === "setup" && r.myStatus === "joined" && r.together && r.photoRequired)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return first ? { startDate: first.startDate, paceLimit: first.paceLimit } : null;
}

export type ChallengeConfirmation =
  | { status: "checking" }
  | { status: "unavailable" }
  | {
      status: "confirmed";
      totals: {
        type: GoalType;
        label: string;
        value: number;
        unit: string;
        target: number;
      }[];
    };

/**
 * Photo-proof gate applies to any active challenge whose server scoring excludes
 * unverified sessions — even if a single-session estimate says delta=0. A second
 * workout on the same day can satisfy a distinct-exercise daily threshold.
 */
export function hasPendingChallengeProof(
  entries: readonly { context: Pick<ActiveChallengeContext, "photoRequired" | "goals" | "together">; gains: readonly GoalContribution[]; distanceKm?: number }[],
  photoDone: boolean,
): boolean {
  return !photoDone && entries.some(({ context, distanceKm }) =>
    context.photoRequired &&
    // 함께 모으는 방은 거리만 센다 — 보탤 거리가 없으면 사진을 조르지 않는다
    (context.together ? (distanceKm ?? 0) > 0 : context.goals.length > 0));
}

/** A confirmation is per-challenge; never treat a successful sibling as confirmation. */
export function challengeConfirmationLabel(
  photoRequired: boolean,
  photoDone: boolean,
  status: ChallengeConfirmation["status"],
): "pending" | "checking" | "unavailable" | "confirmed" {
  if (photoRequired && !photoDone) return "pending";
  return status;
}
