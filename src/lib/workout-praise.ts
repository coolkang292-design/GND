import { getMyProfile } from "@/lib/crew";
import { isIntervalBlockIndex } from "@/lib/domain/tabata";
import { durationSecondsOf } from "@/lib/domain/set-timer";
import { resolveTimeZone } from "@/lib/domain/time";
import { pickPraises, type PastExercise, type PraiseHistory, type PraiseNote } from "@/lib/domain/workout-praise";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ExerciseType } from "@/lib/types";
import type { LocalExercise } from "@/lib/workout";

/** 서버가 한 번에 주는 최대 줄 수. 꽉 찼으면 옛 기록이 잘린 것이다 */
const PAGE = 1000;
/** 칭찬 때문에 땀샷 화면이 늦어지면 안 된다 */
const TIMEOUT_MS = 1500;

type ExerciseRow = {
  session_id: string;
  exercise_name: string;
  exercise_type: ExerciseType;
  measure: "reps" | "time" | null;
  sort_order: number | null;
  workout_sessions: { completed_at: string; tabata_minutes: number | null; interval_start_index: number | null };
  workout_sets:
    | {
        weight_kg: number | null;
        reps: number | null;
        distance_meters: number | null;
        duration_seconds: number | null;
        is_completed: boolean;
      }[]
    | null;
};

/** 내 지난 운동 날짜 전부와, 오늘 한 종목들의 지난 기록 전부. 방금 끝낸 운동은 뺀다 */
async function getPraiseHistory(
  userId: string,
  names: string[],
  excludeSessionId: string,
): Promise<PraiseHistory> {
  const supabase = getSupabaseBrowserClient();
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
      sets: (row.workout_sets ?? [])
        .filter((set) => set.is_completed)
        .map((set) => ({
          weightKg: Number(set.weight_kg ?? 0),
          reps: set.reps ?? 0,
          distanceKm: Number(set.distance_meters ?? 0) / 1000,
          durationSec: set.duration_seconds ?? 0,
        })),
    })),
    truncated: (sessions.data?.length ?? 0) >= PAGE || rows.length >= PAGE,
  };
}

/** 실패하거나 늦으면 `fallback` — 완료 화면은 칭찬을 기다리지 않는다 */
async function orElse<T, F>(work: Promise<T>, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<F>((resolve) => {
        timer = setTimeout(() => resolve(fallback), TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    console.warn("[praise] 읽지 못해 빼고 보여 준다", error);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 방금 끝낸 운동에 건넬 말. **던지지 않는다** — 이름과 지난 기록은 따로 기다려서,
 * 한쪽을 못 읽거나 1.5초를 넘겨도 다른 쪽은 보여 준다. 읽기만 한다(저장·알림 없음).
 */
export async function loadPraiseNote(input: {
  userId: string;
  sessionId: string;
  completedAtMs: number;
  /** 인터벌 블록은 부르는 쪽이 뺀다 */
  exercises: readonly LocalExercise[];
  /** 인터벌을 했으면 그 길이 */
  intervalMinutes?: number | null;
}): Promise<PraiseNote> {
  const { userId, sessionId, completedAtMs } = input;
  const exercises = input.exercises
    .map((exercise) => ({
      name: exercise.name,
      exerciseType: exercise.exerciseType,
      measure: exercise.measure,
      sets: exercise.sets
        .filter((set) => set.done)
        .map((set) => ({
          weightKg: set.weightKg,
          reps: set.reps,
          distanceKm: set.distanceKm,
          durationSec: durationSecondsOf(set),
        })),
    }))
    .filter((exercise) => exercise.sets.length > 0);
  const names = [...new Set(exercises.map((exercise) => exercise.name))];
  const [nickname, history] = await Promise.all([
    orElse(getMyProfile(userId).then((profile) => profile?.nickname ?? null), null),
    orElse(getPraiseHistory(userId, names, sessionId), null),
  ]);
  return {
    nickname,
    praises: pickPraises({
      sessionId,
      completedAtMs,
      timeZone: resolveTimeZone(),
      exercises,
      intervalMinutes: input.intervalMinutes,
      history,
    }),
  };
}
