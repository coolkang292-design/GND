import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Challenge } from "@/lib/types";
import { rankTeams, type TeamRankInput, type TeamRanking } from "@/lib/domain/team-score";

/**
 * 단체전(3:3) 데이터 통로 — 서버 RPC는 0157, 표는 0156.
 *
 * 설계: docs/superpowers/specs/2026-12-04-team-challenge-mvp-review.md (Issue #35)
 *
 * ⚠️ 규칙(정원·배정·시작 조건)은 **서버가 강제한다.** 여기 함수는 부르기만 한다.
 *    화면이 버튼을 숨겨도 RPC를 직접 부르면 서버가 막는다 — 화면 검사는 안내용이다.
 */

export type ChallengeTeam = {
  id: string;
  challenge_id: string;
  /** 1 = 레드, 2 = 블루 */
  slot: 1 | 2;
  name: string;
  color: "red" | "blue";
  /** 시작할 때 고정한 인원. 시작 전에는 null */
  locked_member_count: number | null;
};

/** 참가자 한 명의 팀 배정 (joined만) */
export type TeamAssignment = { userId: string; teamId: string | null };

export function isTeamChallenge(c: Pick<Challenge, "competition_mode">): boolean {
  return c.competition_mode === "team";
}

/**
 * 단체전을 만들 수 있는 사람인가 — 베타 스위치(0156) + 허용 목록 + 익명 아님.
 * 실패하면 false다: 이 값은 **만들기 화면에 선택지를 보일지**만 정한다.
 * 만드는 순간 서버가 다시 확인한다(`team_beta_only`).
 */
export async function canCreateTeamChallenge(): Promise<boolean> {
  try {
    const { data, error } = await getSupabaseBrowserClient().rpc("can_create_team_challenge");
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}

/** 단체전 방 만들기 — 레드·블루 두 팀이 같이 생기고 방장은 레드에 들어간다 */
export async function createTeamChallengeRoom(input: {
  name: string;
  startDate: string;
  endDate: string;
  teamSize?: number;
  photoRequired?: boolean;
}): Promise<Challenge> {
  const { data, error } = await getSupabaseBrowserClient().rpc("create_team_challenge_room", {
    p_name: input.name.trim(),
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_photo_required: input.photoRequired ?? true,
    p_team_size: input.teamSize ?? 3,
  });
  if (error) throw error;
  return data as Challenge;
}

/** 이 챌린지의 두 팀 (RLS: 참가자만) — slot 순 */
export async function getChallengeTeams(
  challengeId: string,
  /** 서버(순위 알림)는 관리자 클라이언트를 넘긴다 — 안 넘기면 브라우저 */
  client?: SupabaseClient,
): Promise<ChallengeTeam[]> {
  const { data, error } = await (client ?? getSupabaseBrowserClient())
    .from("challenge_teams")
    .select("id, challenge_id, slot, name, color, locked_member_count")
    .eq("challenge_id", challengeId)
    .order("slot", { ascending: true });
  if (error) throw error;
  return (data ?? []) as ChallengeTeam[];
}

/** joined 참가자의 팀 배정 (RLS: 같은 챌린지 참가자만) */
export async function getChallengeTeamAssignments(
  challengeId: string,
  client?: SupabaseClient,
): Promise<TeamAssignment[]> {
  const { data, error } = await (client ?? getSupabaseBrowserClient())
    .from("challenge_participants")
    .select("user_id, team_id")
    .eq("challenge_id", challengeId)
    .eq("status", "joined");
  if (error) throw error;
  return ((data ?? []) as { user_id: string; team_id: string | null }[]).map((r) => ({
    userId: r.user_id,
    teamId: r.team_id,
  }));
}

/** 방장이 한 명을 팀에 넣거나(teamId) 빼기(null) — setup 동안만 */
export async function assignChallengeTeam(
  challengeId: string,
  userId: string,
  teamId: string | null,
): Promise<void> {
  const { error } = await getSupabaseBrowserClient().rpc("assign_challenge_team", {
    p_challenge_id: challengeId,
    p_user_id: userId,
    p_team_id: teamId,
  });
  if (error) throw error;
}

/** 방장이 joined 전원을 무작위로 번갈아 배정 */
export async function randomizeChallengeTeams(challengeId: string): Promise<void> {
  const { error } = await getSupabaseBrowserClient().rpc("randomize_challenge_teams", {
    p_challenge_id: challengeId,
  });
  if (error) throw error;
}

/** 방장이 팀 이름 바꾸기 (1~20자, 앞뒤 공백은 서버가 지운다) */
export async function renameChallengeTeam(teamId: string, name: string): Promise<void> {
  const { error } = await getSupabaseBrowserClient().rpc("rename_challenge_team", {
    p_team_id: teamId,
    p_name: name,
  });
  if (error) throw error;
}

/**
 * 개인 순위 결과 + 팀·배정 → 팀 순위. 화면(진행 중 점수판·결과)이 같이 쓰는 한 입구.
 *
 * ⚠️ 계산이 실패하면 0점 표를 만들지 않고 실패를 돌려준다(설계 §4-3 — 조회·계산 실패를
 *    0점으로 숨기지 않는다). 화면은 "팀 점수를 계산하지 못했어요"를 그린다.
 */
export function teamRankingFor(input: {
  ranked: readonly TeamRankInput[];
  teams: readonly ChallengeTeam[];
  assignments: readonly TeamAssignment[];
}): { ok: true; ranking: TeamRanking } | { ok: false; error: string } {
  try {
    return {
      ok: true,
      ranking: rankTeams({
        ranked: input.ranked,
        teams: input.teams.map((t) => ({
          id: t.id,
          slot: t.slot,
          name: t.name,
          lockedMemberCount: t.locked_member_count,
        })),
        members: input.assignments
          .filter((a): a is { userId: string; teamId: string } => a.teamId !== null)
          .map((a) => ({ userId: a.userId, teamId: a.teamId })),
      }),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
