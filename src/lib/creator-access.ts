import "server-only";
import { notFound, redirect } from "next/navigation";
import { CREATOR_BASE_PATH } from "@/lib/domain/creator-return";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { Challenge } from "@/lib/types";

export { CREATOR_BASE_PATH };
export { challengeStatusLabel } from "@/lib/domain/creator-studio";

export type HostChallenge = Pick<
  Challenge,
  "id" | "name" | "status" | "start_date" | "end_date" | "invite_code" | "created_by" | "recruit_image_url" | "recruit_note"
  | "goal_style" | "donation_enabled" | "donation_per_km" | "community_goal_km" | "donation_sponsor" | "pace_limit_seconds"
>;

/**
 * Server-side gate for every Creator Studio page. Host-only links and
 * conditional rendering are not security boundaries.
 *
 * - No session → `/login?next=<this page>` (사용자 결정 2026-10-24, §9-③).
 *   After login the server checks again, so a non-host still gets 404.
 * - 방장 또는 함께 운영하는 사람(`challenge_managers`, 0170)만 들어온다. 이 화면들은 읽기 전용이다.
 * - Neither of those, cancelled, or missing → 404 (do not disclose existence).
 */
export async function requireCreatorUser(returnPath: string) {
  const db = await getSupabaseServerClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user) redirect(`/login?next=${encodeURIComponent(returnPath)}`);
  return { db, user };
}

export async function requireHostChallenge(id: string, returnPath: string) {
  const { db, user } = await requireCreatorUser(returnPath);
  const { data, error } = await db
    .from("challenges")
    .select("id,name,status,start_date,end_date,invite_code,created_by,recruit_image_url,recruit_note,goal_style,donation_enabled,donation_per_km,community_goal_km,donation_sponsor,pace_limit_seconds")
    .eq("id", id)
    .maybeSingle();
  if (error || !data || data.status === "cancelled") notFound();
  if (data.created_by !== user.id) {
    const { data: manager, error: managerError } = await db
      .from("challenge_managers")
      .select("challenge_id")
      .eq("challenge_id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (managerError || !manager) notFound();
  }
  return { db, user, challenge: data as HostChallenge };
}
