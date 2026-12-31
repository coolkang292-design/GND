import { getMyProfile } from "@/lib/crew";
import { durationSecondsOf } from "@/lib/domain/set-timer";
import { resolveTimeZone } from "@/lib/domain/time";
import { pickPraises, type PraiseNote } from "@/lib/domain/workout-praise";
import { getPraiseHistory } from "@/lib/praise-history";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { LocalExercise } from "@/lib/workout";

/** 칭찬 때문에 땀샷 화면이 늦어지면 안 된다 */
const TIMEOUT_MS = 1500;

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
    orElse(getPraiseHistory(getSupabaseBrowserClient(), userId, names, sessionId), null),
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
