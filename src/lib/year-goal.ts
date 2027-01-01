import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { foldYear, type YearGoal, type YearRecord } from "@/lib/domain/year-goal";

/** 올해 목표 읽고 쓰기 (0179 `year_goals`). 계산은 `domain/year-goal.ts`가 한다. */

/** 창에서 정하면 홈·기록 탭 카드가 바로 바뀌게 알린다 */
export const YEAR_GOAL_CHANGED_EVENT = "gnd:year-goal-changed";

export async function getYearGoal(userId: string, year: number): Promise<YearGoal | null> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("year_goals")
    .select("year, workout_days, distance_km, set_at")
    .eq("user_id", userId)
    .eq("year", year)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    year: data.year,
    workoutDays: data.workout_days,
    distanceKm: data.distance_km,
    setAt: new Date(data.set_at),
  };
}

/** 목표를 저장한다. 둘 다 `null`이면 "나중에"다 */
export async function saveYearGoal(
  userId: string,
  year: number,
  goal: { workoutDays: number | null; distanceKm: number | null },
): Promise<void> {
  const { error } = await getSupabaseBrowserClient().from("year_goals").upsert(
    {
      user_id: userId,
      year,
      workout_days: goal.workoutDays,
      distance_km: goal.distanceKm,
      set_at: new Date().toISOString(),
    },
    { onConflict: "user_id,year" },
  );
  if (error) throw error;
  window.dispatchEvent(new Event(YEAR_GOAL_CHANGED_EVENT));
}

export async function getYearRecord(userId: string, year: number): Promise<YearRecord> {
  type Row = {
    completed_at: string;
    workout_exercises:
      | {
          exercise_name: string;
          exercise_type: string;
          workout_sets: { distance_meters: number | null; is_completed: boolean }[] | null;
        }[]
      | null;
  };
  // 한국 시간으로 그해의 시작과 끝. 하루 경계는 `foldYear`가 다시 본다
  const { data, error } = await getSupabaseBrowserClient()
    .from("workout_sessions")
    .select(
      "completed_at, workout_exercises(exercise_name, exercise_type, workout_sets(distance_meters, is_completed))",
    )
    .eq("user_id", userId)
    .eq("status", "completed")
    .is("deleted_at", null)
    .gte("completed_at", `${year}-01-01T00:00:00+09:00`)
    .lt("completed_at", `${year + 1}-01-01T00:00:00+09:00`);
  if (error) throw error;
  return foldYear(
    ((data ?? []) as Row[]).map((r) => ({
      completedAt: new Date(r.completed_at),
      exercises: (r.workout_exercises ?? []).map((e) => ({
        name: e.exercise_name,
        type: e.exercise_type,
        sets: (e.workout_sets ?? []).map((s) => ({
          distanceMeters: s.distance_meters === null ? null : Number(s.distance_meters),
          completed: s.is_completed,
        })),
      })),
    })),
    year,
  );
}
