import type { SupabaseClient } from "@supabase/supabase-js";

import { isIntervalBlockIndex } from "@/lib/domain/tabata";
import { describeWorkout, pickGainPraise, type PastExercise, type PraiseHistory, type PraiseSet } from "@/lib/domain/workout-praise";
import type { LastWorkout } from "@/lib/domain/quest-praise";
import type { ExerciseType } from "@/lib/types";

/**
 * 칭찬의 재료(지난 기록) 읽기 — 운동 완료 화면(브라우저)과 퀘스트 알림(서버)이 같이 쓴다.
 * ⚠️ 서버는 관리자 권한으로 부른다. `user_id` 조건을 빼면 남의 기록으로 칭찬한다.
 */
/** 서버가 한 번에 주는 최대 줄 수. 꽉 찼으면 옛 기록이 잘린 것이다 */
const PAGE = 1000;

type SetRow = {
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  is_completed: boolean;
};

type ExerciseRow = {
  session_id: string;
  exercise_name: string;
  exercise_type: ExerciseType;
  measure: "reps" | "time" | null;
  sort_order: number | null;
  workout_sessions: { completed_at: string; tabata_minutes: number | null; interval_start_index: number | null };
  workout_sets: SetRow[] | null;
};

/** 내 지난 운동 날짜 전부와, 오늘 한 종목들의 지난 기록 전부. 방금 끝낸 운동은 뺀다 */
export async function getPraiseHistory(
  supabase: SupabaseClient,
  userId: string,
  names: string[],
  excludeSessionId: string,
): Promise<PraiseHistory> {
  const [sessions, exercises] = await Promise.all([
    supabase
      .from("workout_sessions")
      .select("completed_at")
      .eq("user_id", userId)
      .eq("status", "completed")
      .is("deleted_at", null)
      .not("completed_at", "is", null)
      .neq("id", excludeSessionId)
      .order("completed_at", { ascending: false })
      .limit(PAGE),
    names.length === 0
      ? { data: [], error: null }
      : supabase
          .from("workout_exercises")
          .select(
            "session_id, exercise_name, exercise_type, measure, sort_order, workout_sessions!inner(completed_at, tabata_minutes, interval_start_index), workout_sets(weight_kg, reps, distance_meters, duration_seconds, is_completed)",
          )
          .in("exercise_name", names)
          .eq("workout_sessions.user_id", userId)
          .eq("workout_sessions.status", "completed")
          .is("workout_sessions.deleted_at", null)
          .not("workout_sessions.completed_at", "is", null)
          .neq("session_id", excludeSessionId)
          // 잘리더라도 "지난번"은 맞아야 한다 — 최신부터 받는다
          .order("workout_sessions(completed_at)", { ascending: false })
          .limit(PAGE),
  ]);
  if (sessions.error) throw sessions.error;
  if (exercises.error) throw exercises.error;

  const rows = (exercises.data ?? []) as unknown as ExerciseRow[];
  return {
    completedAtMs: (sessions.data ?? []).map((row) => Date.parse(row.completed_at as string)),
    exercises: rows.map((row): PastExercise => ({
      sessionId: row.session_id,
      completedAtMs: Date.parse(row.workout_sessions.completed_at),
      name: row.exercise_name,
      exerciseType: row.exercise_type,
      measure: row.measure,
      intervalBlock: isIntervalBlockIndex(
        row.workout_sessions.tabata_minutes,
        row.sort_order,
        row.workout_sessions.interval_start_index,
      ),
      sets: doneSets(row.workout_sets),
    })),
    truncated: (sessions.data?.length ?? 0) >= PAGE || rows.length >= PAGE,
  };
}

function doneSets(rows: SetRow[] | null): PraiseSet[] {
  return (rows ?? [])
    .filter((set) => set.is_completed)
    .map((set) => ({
      weightKg: Number(set.weight_kg ?? 0),
      reps: set.reps ?? 0,
      distanceKm: Number(set.distance_meters ?? 0) / 1000,
      durationSec: set.duration_seconds ?? 0,
    }));
}

/** 이미 끝낸 운동 하나 — 무엇을 했는지와(`describeWorkout`), 필요하면 성과 칭찬까지(`pickGainPraise`) */
export async function loadLastWorkout(
  supabase: SupabaseClient,
  session: {
    userId: string;
    sessionId: string;
    tabataMinutes: number | null;
    intervalStartIndex: number | null;
  },
  /** 성과는 지난 기록까지 읽어야 해서, 쓸 때만 켠다 */
  withGain: boolean,
): Promise<LastWorkout> {
  const { data, error } = await supabase
    .from("workout_exercises")
    .select(
      "exercise_name, exercise_type, measure, sort_order, workout_sets(weight_kg, reps, distance_meters, duration_seconds, is_completed)",
    )
    .eq("session_id", session.sessionId)
    .order("sort_order");
  if (error) throw error;
  const rows = (data ?? []) as unknown as Omit<ExerciseRow, "session_id" | "workout_sessions">[];
  const exercises = rows
    .filter((row) => !isIntervalBlockIndex(session.tabataMinutes, row.sort_order, session.intervalStartIndex))
    .map((row) => ({
      name: row.exercise_name,
      exerciseType: row.exercise_type,
      measure: row.measure,
      sets: doneSets(row.workout_sets),
    }))
    .filter((exercise) => exercise.sets.length > 0);
  const what = describeWorkout(exercises, session.tabataMinutes);
  if (!withGain || exercises.length === 0) return { what, gain: null };
  const names = [...new Set(exercises.map((exercise) => exercise.name))];
  const history = await getPraiseHistory(supabase, session.userId, names, session.sessionId);
  return { what, gain: pickGainPraise({ sessionId: session.sessionId, exercises, history }) };
}
