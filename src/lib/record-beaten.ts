import {
  exerciseImprovementNote,
  exerciseMetric,
  recordBeatenSummary,
  type ExerciseImprovement,
} from "@/lib/domain/record-beaten";
import { getPreviousExerciseRecords, markRecordBeaten, type LocalExercise } from "@/lib/workout";

/**
 * 기록 갱신 판정과 저장 — 종목마다 **그 종목의 직전 기록**과 비교한다.
 * 기록 탭의 완료 처리와 챌린지의 바로 달리기(`run-session.ts`)가 같이 쓴다.
 * 인터벌 블록은 부르는 쪽이 미리 뺀다. 못 읽으면 던진다 — 완료를 막지 않게 부르는 쪽이 잡는다.
 */
export async function noteRecordBeaten(input: {
  userId: string;
  sessionId: string;
  exercises: readonly LocalExercise[];
}): Promise<string | null> {
  const previousByName = await getPreviousExerciseRecords(
    input.userId,
    input.exercises.map((ex) => ex.name),
    input.sessionId,
  );
  const improvements: ExerciseImprovement[] = [];
  for (const ex of input.exercises) {
    const previous = previousByName.get(ex.name);
    if (!previous) continue;
    const current = {
      name: ex.name,
      exerciseType: ex.exerciseType,
      measure: ex.measure,
      sets: ex.sets.map((set) => ({
        weightKg: set.weightKg,
        reps: set.reps,
        distanceKm: set.distanceKm,
        durationMin: set.durationMin,
        isCompleted: set.done,
      })),
    };
    const note = exerciseImprovementNote(previous, current);
    if (!note) continue;
    const before = exerciseMetric(previous);
    improvements.push({
      note,
      ratio: before > 0 ? (exerciseMetric(current) - before) / before : 0,
    });
  }
  const summary = recordBeatenSummary(improvements);
  if (summary) await markRecordBeaten(input.sessionId, summary);
  return summary;
}
