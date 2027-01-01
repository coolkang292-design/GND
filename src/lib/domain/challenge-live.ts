/**
 * 챌린지 "지금 운동 중" 순수 함수 (사용자 지시 2027-01-01).
 *
 * *"챌린지에서 서로 친구가 아니더라도 챌린지 메뉴 안에서는 누가 운동중인지 표시"*
 *
 * 재료는 `get_challenge_activity`(0095) 그대로다. 비공개 운동·차단한 사이·참가자가 아닌
 * 사람은 서버가 이미 뺀다. 여기서는 끝내기를 깜빡한 운동만 더 거른다 — 피드와 같은 6시간.
 */
import { ACTIVE_MAX_MS } from "./social";

export interface LiveRow {
  session_id: string;
  user_id: string;
  nickname: string | null;
  avatar_url: string | null;
  status: "active" | "completed";
  started_at: string | null;
  is_mine: boolean;
}

export interface LiveParticipant {
  sessionId: string;
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  startedAt: Date;
  isMine: boolean;
}

/** 지금 진짜 운동 중인 행인가 */
export function isLiveRow(
  row: Pick<LiveRow, "status" | "started_at">,
  nowMs: number,
): boolean {
  if (row.status !== "active" || !row.started_at) return false;
  const started = Date.parse(row.started_at);
  return Number.isFinite(started) && nowMs - started < ACTIVE_MAX_MS;
}

/** 사람당 하나(가장 최근). 나는 맨 뒤 — 보러 온 것은 다른 사람이다. */
export function liveParticipants(rows: readonly LiveRow[], nowMs: number): LiveParticipant[] {
  const byUser = new Map<string, LiveParticipant>();
  for (const r of rows) {
    if (!isLiveRow(r, nowMs)) continue;
    const startedAt = new Date(r.started_at!);
    const prev = byUser.get(r.user_id);
    if (prev && prev.startedAt >= startedAt) continue;
    byUser.set(r.user_id, {
      sessionId: r.session_id,
      userId: r.user_id,
      nickname: r.nickname ?? "참가자",
      avatarUrl: r.avatar_url,
      startedAt,
      isMine: r.is_mine,
    });
  }
  return [...byUser.values()].sort(
    (a, b) =>
      Number(a.isMine) - Number(b.isMine) || b.startedAt.getTime() - a.startedAt.getTime(),
  );
}
