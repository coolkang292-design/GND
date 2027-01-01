import type { AutoCloseBasis } from "@/lib/domain/auto-close";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { WorkoutSession } from "@/lib/types";
import type { WorkoutXpResult } from "@/lib/workout";

/** 마지막 동작을 알린다 — 묻는/닫는 시각은 서버가 정한다 (0185) */
export async function reportWorkoutActivity(sessionId: string, basis: AutoCloseBasis): Promise<void> {
  const { error } = await getSupabaseBrowserClient().rpc("report_workout_activity", {
    p_session_id: sessionId,
    p_kind: basis.kind,
    p_anchor: new Date(basis.anchorMs).toISOString(),
    p_target_seconds: basis.targetSeconds === null ? null : Math.round(basis.targetSeconds),
  });
  if (error) throw error;
}

/** "아직 운동 중이에요" — 자동으로 닫힌 운동을 다시 연다 */
export async function reopenAutoClosedWorkout(sessionId: string): Promise<WorkoutSession> {
  const { data, error } = await getSupabaseBrowserClient().rpc("reopen_auto_closed_workout", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data as WorkoutSession;
}

/** 확인한 기록을 운동한 날로 저장한다. 세트를 먼저 저장해 두어야 한다 */
export async function completeAutoClosedWorkout(
  sessionId: string,
  endedAtMs: number,
  durationSeconds: number,
): Promise<WorkoutXpResult> {
  const { data, error } = await getSupabaseBrowserClient().rpc("complete_auto_closed_workout", {
    p_session_id: sessionId,
    p_ended_at: new Date(endedAtMs).toISOString(),
    p_duration_seconds: Math.round(durationSeconds),
  });
  if (error) throw error;
  return data as WorkoutXpResult;
}

/** 자동으로 닫혔고 아직 본인이 확인하지 않은 운동인가 */
export function isAutoClosed(session: WorkoutSession | null): boolean {
  return (
    session?.status === "cancelled" && !!session.auto_closed_at && !session.auto_close_confirmed_at
  );
}
