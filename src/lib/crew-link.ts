/**
 * 크루 연결 RPC 래퍼 — 0038의 8개 RPC 중 화면이 쓰는 것만 감싼다.
 *
 * cancel_crew_request는 일부러 빼 뒀다. 화면에서 request_sent는 비활성
 * "요청됨"이라 취소 버튼이 없다(설계 §9). 쓰지 않는 코드를 미리 만들지 않는다 —
 * 나중에 취소 UI를 붙일 때 서버 RPC는 이미 있다.
 */
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSearchable } from "@/lib/domain/crew-link";
import type {
  CrewMember,
  CrewRelation,
  CrewRequest,
  CrewSearchResult,
} from "@/lib/domain/crew-link";
import { toSocialError } from "@/lib/social";

/** 닉네임 정확 일치 검색 — 없으면 null (에러 아님) */
export async function searchProfileByNickname(
  nickname: string,
): Promise<CrewSearchResult | null> {
  if (!isSearchable(nickname)) return null;
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("search_profile_by_nickname", {
    p_nickname: nickname,
  });
  if (error) throw toSocialError(error);
  const row = (data ?? [])[0] as
    | {
        id: string;
        nickname: string;
        avatar_url: string | null;
        relation: string;
        request_id: string | null;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    nickname: row.nickname,
    avatarUrl: row.avatar_url,
    relation: row.relation as CrewRelation,
    requestId: row.request_id,
  };
}

export async function getMyCrew(): Promise<CrewMember[]> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("get_my_crew");
  if (error) throw toSocialError(error);
  return (
    (data ?? []) as {
      id: string;
      nickname: string;
      avatar_url: string | null;
      total_xp: number;
      current_level: number;
      current_stage: number;
    }[]
  ).map((r) => ({
    id: r.id,
    nickname: r.nickname,
    avatarUrl: r.avatar_url,
    totalXp: r.total_xp,
    currentLevel: r.current_level,
    currentStage: r.current_stage,
  }));
}

export async function getIncomingCrewRequests(): Promise<CrewRequest[]> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("get_incoming_crew_requests");
  if (error) throw toSocialError(error);
  return (
    (data ?? []) as {
      request_id: string;
      requester_id: string;
      nickname: string;
      avatar_url: string | null;
      created_at: string;
    }[]
  ).map((r) => ({
    requestId: r.request_id,
    requesterId: r.requester_id,
    nickname: r.nickname,
    avatarUrl: r.avatar_url,
    createdAt: new Date(r.created_at),
  }));
}

export type CrewCandidate = {
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  state: "none" | "requested" | "crew";
};

/** 끝난 챌린지에서 함께했지만 아직 땀짝이 아닌 사람 (0184) */
export async function getChallengeCrewCandidates(challengeId: string): Promise<CrewCandidate[]> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("get_challenge_crew_candidates", {
    p_challenge_id: challengeId,
  });
  if (error) throw toSocialError(error);
  return (
    (data ?? []) as { user_id: string; nickname: string; avatar_url: string | null; requested: boolean }[]
  ).map((r) => ({
    userId: r.user_id,
    nickname: r.nickname,
    avatarUrl: r.avatar_url,
    state: r.requested ? "requested" : "none",
  }));
}

/** 요청 — 역방향 pending이 있으면 서버가 즉시 수락하고 'accepted'를 준다 */
export async function sendCrewRequest(
  targetId: string,
): Promise<"pending" | "accepted"> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("send_crew_request", {
    p_target_id: targetId,
  });
  if (error) throw toSocialError(error);
  return (data as { status: "pending" | "accepted" }).status;
}

export async function acceptCrewRequest(requestId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc("accept_crew_request", {
    p_request_id: requestId,
  });
  if (error) throw toSocialError(error);
}

export async function rejectCrewRequest(requestId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc("reject_crew_request", {
    p_request_id: requestId,
  });
  if (error) throw toSocialError(error);
}

export async function removeCrew(targetId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc("remove_crew", {
    p_target_id: targetId,
  });
  if (error) throw toSocialError(error);
}

/**
 * 이 사람과 **영구 크루**인가 — `is_crew_with` RPC 한 번.
 *
 * ⚠️ 왜 필요한가 (0095). 챌린지 참가자는 `shares_challenge_with` 덕분에 프로필
 *    조회가 **성공한다.** 그래서 프로필 시트의 "크루가 아니에요" 분기
 *    (`failure === "not_crew"`)를 안 타고, **크루 신청 버튼이 영영 안 나왔다.**
 *    조회 성공/실패로는 크루 여부를 알 수 없으므로 따로 묻는다.
 *
 * ⚠️ 실패하면 `null`을 준다 — "모른다"와 "크루가 아니다"는 다르다.
 *    모를 때 버튼을 그리면 이미 크루인 사람에게도 신청 버튼이 뜬다.
 */
export async function isCrewWith(userId: string): Promise<boolean | null> {
  try {
    // ⚠️ `getSupabaseBrowserClient()`도 **던진다**(env 미설정). RPC 오류만
    //    감싸면 테스트·미설정 환경에서 미처리 거부가 된다 — 2026-08-31에 겪었다.
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.rpc("is_crew_with", { uid: userId });
    if (error) return null;
    return data === true;
  } catch {
    return null;
  }
}
