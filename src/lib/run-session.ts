import { getMyGroups } from "@/lib/crew";
import { settleOtherDayPlans } from "@/lib/day-plan-store";
import { completeAutoClosedWorkout, isAutoClosed, reportWorkoutActivity } from "@/lib/auto-close";
import { autoCloseTimes } from "@/lib/domain/auto-close";
import { errorText } from "@/lib/domain/error-text";
import {
  buildRunExercise,
  pausedSecondsFor,
  runCloseBasis,
  type RunKind,
  type RunState,
} from "@/lib/domain/run-log";
import { dayKey, resolveTimeZone } from "@/lib/domain/time";
import { compressImage } from "@/lib/image";
import { noteRecordBeaten } from "@/lib/record-beaten";
import { loadPraiseNote } from "@/lib/workout-praise";
import type { PraiseNote } from "@/lib/domain/workout-praise";
import { claimWorkoutStamp } from "@/lib/stamps";
import {
  awardWorkoutPhotoXp,
  cancelWorkout,
  createDraftSession,
  finalizeWorkoutVerification,
  finishWorkout,
  getMyActiveSession,
  getSessionById,
  localId,
  saveSessionExercises,
  startWorkout,
  uploadWorkoutImage,
  type VerificationSource,
} from "@/lib/workout";

/**
 * 챌린지 화면에서 바로 하는 걷기·달리기 — 기록 탭과 **같은 서버 심부름**을 같은 순서로 부른다.
 * 새 저장 규칙은 없다: 세션 → 시작 → 운동 저장 → 사진 → 완료 → 인증 확정.
 *
 * ⚠️ 기록 탭의 임시저장(`gnd-workout-draft`)을 건드리지 않는다. 담아 둔 오늘 계획이 지워지면 안 된다.
 *    대신 기록 탭의 "진행 중이던 운동 복구"는 여기 적힌 세션을 건너뛴다(`isRunSession`).
 */
const runKey = (userId: string) => `gnd-run:${userId}`;

export function loadRun(userId: string): RunState | null {
  try {
    const raw = window.localStorage.getItem(runKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<RunState>;
    if (typeof v.sessionId !== "string" || !Number.isFinite(v.startedAtMs)) return null;
    return {
      sessionId: v.sessionId,
      startedAtMs: v.startedAtMs as number,
      kind: v.kind === "walk" ? "walk" : "run",
      pausedSeconds: Number.isFinite(v.pausedSeconds) ? (v.pausedSeconds as number) : 0,
      pausedAtMs: Number.isFinite(v.pausedAtMs) ? (v.pausedAtMs as number) : null,
      phase: v.phase === "form" ? "form" : "running",
      logged: v.logged === true,
      autoCloseExtendedAtMs: Number.isFinite(v.autoCloseExtendedAtMs)
        ? (v.autoCloseExtendedAtMs as number)
        : null,
    };
  } catch {
    return null;
  }
}

export function saveRun(userId: string, run: RunState | null): void {
  try {
    if (run) window.localStorage.setItem(runKey(userId), JSON.stringify(run));
    else window.localStorage.removeItem(runKey(userId));
  } catch {
    // 저장소를 못 써도 이 화면이 떠 있는 동안은 돈다
  }
}

/** 이 세션이 챌린지에서 시작한 달리기인가 — 기록 탭이 빈 운동으로 이어받지 않게 */
export function isRunSession(userId: string, sessionId: string): boolean {
  return loadRun(userId)?.sessionId === sessionId;
}

/**
 * 남아 있던 달리기가 지금 어떤 상태인가. 못 읽으면 `active` — 모를 때 지우지 않는다.
 * 서버가 아직 안 닫았어도 닫을 시각이 지났으면 `auto-closed`다(시계 값을 믿을 수 없다).
 */
export async function runStatus(run: RunState): Promise<"active" | "auto-closed" | "gone"> {
  try {
    const s = await getSessionById(run.sessionId);
    if (isAutoClosed(s)) return "auto-closed";
    if (s?.status !== "active") return "gone";
    const basis = runCloseBasis(run);
    return basis && Date.now() >= autoCloseTimes(basis).closeAtMs ? "auto-closed" : "active";
  } catch {
    return "active";
  }
}

/** 세션을 만들고 시작한다. 뛰고 와서 적는 기록도 저장 직전에 이걸 먼저 부른다 */
export async function beginRun(
  userId: string,
  kind: RunKind,
  logged: boolean,
): Promise<RunState> {
  // 먼저 묻는다 — 만들고 나서 막히면 빈 운동(draft)이 하나 남는다
  if (await getMyActiveSession(userId)) throw new Error("active_session_exists");
  const groups = await getMyGroups().catch(() => []);
  const session = await createDraftSession({
    groupId: groups[0]?.id ?? null,
    timezone: resolveTimeZone(),
  });
  const started = await startWorkout(session.id);
  const startedAtMs = started.started_at ? new Date(started.started_at).getTime() : Date.now();
  const run: RunState = {
    sessionId: session.id,
    kind,
    startedAtMs,
    pausedSeconds: 0,
    pausedAtMs: logged ? startedAtMs : null,
    phase: logged ? "form" : "running",
    logged,
  };
  saveRun(userId, run);
  return run;
}

export async function cancelRun(userId: string, run: RunState): Promise<void> {
  try {
    await cancelWorkout(run.sessionId);
  } catch (e) {
    // 서버가 먼저 닫아 둔 달리기다 — 폰에서만 치우면 된다
    if (!errorText(e).includes("invalid_status:cancelled")) throw e;
  }
  saveRun(userId, null);
}

export type RunPhoto = { file: File; source: VerificationSource };

export type RunResult = {
  sessionId: string;
  kind: RunKind;
  km: number;
  seconds: number;
  completedAtMs: number;
  xp: number | null;
  photoDone: boolean;
  /** 사진을 골랐는데 올리지 못했다 — 기록은 저장됐다 */
  photoFailed: boolean;
  /** 지난번보다 나아진 점 (`러닝을 1.2km 더, 5분 더 뛰었어요`). 없으면 null */
  recordNote: string | null;
  /** 땀샷 화면에서 건넬 말 */
  praise: PraiseNote;
};

/**
 * 저장하고 끝낸다. 운동 저장이나 완료가 실패하면 던진다(같은 세션으로 다시 누를 수 있다).
 * 사진 실패는 던지지 않는다 — 기록이 사진 때문에 사라지면 안 되고, 결과 화면에서 다시 올린다.
 */
export async function completeRun(input: {
  userId: string;
  run: RunState;
  kind: RunKind;
  km: number;
  seconds: number;
  photo: RunPhoto | null;
  /** 종료를 안 눌러 닫힌 달리기 — 적은 시간만큼 **그때** 운동한 것으로 저장한다 */
  closed?: boolean;
}): Promise<RunResult> {
  const { userId, run } = input;
  const closedEndMs = run.startedAtMs + input.seconds * 1_000;
  if (input.closed && closedEndMs > Date.now()) throw new Error("longer_than_elapsed");
  const doneAtMs = input.closed ? closedEndMs : Date.now();
  const exercises = [
    buildRunExercise({
      kind: input.kind,
      km: input.km,
      seconds: input.seconds,
      doneAtMs,
      key: localId(),
    }),
  ];
  const basis = input.closed ? runCloseBasis(run) : null;
  // 신호가 없던 달리기도 서버가 "닫을 때가 지났다"고 알아야 저장된다. 이미 닫혔으면 거절이 정상이다
  if (basis) await reportWorkoutActivity(run.sessionId, basis).catch(() => undefined);
  await saveSessionExercises(run.sessionId, exercises);

  let stored = false;
  if (input.photo) {
    try {
      await uploadWorkoutImage({
        userId,
        sessionId: run.sessionId,
        blob: await compressImage(input.photo.file),
        source: input.photo.source,
        clientCapturedAt: input.photo.source === "camera" ? new Date() : null,
      });
      stored = true;
    } catch {
      stored = false;
    }
  }

  const saveClosed = () =>
    completeAutoClosedWorkout(run.sessionId, closedEndMs, input.seconds);
  const xp = input.closed
    ? await saveClosed()
    : await finishWorkout(
        run.sessionId,
        pausedSecondsFor(run, input.seconds, Date.now()),
      ).catch(async (e) => {
        // 적는 사이 서버가 먼저 닫았다 — 시간은 이미 본인이 확인했으니 그대로 저장한다
        if (!errorText(e).includes("invalid_status:cancelled") || closedEndMs > Date.now()) throw e;
        if (!isAutoClosed(await getSessionById(run.sessionId))) throw e;
        return saveClosed();
      });
  // 여기부터는 이미 끝난 운동이다 — 아래가 실패해도 다시 저장하게 만들지 않는다
  saveRun(userId, null);

  let photoDone = false;
  let photoXp = 0;
  if (stored) {
    try {
      photoDone = (await finalizeWorkoutVerification(run.sessionId)) !== null;
    } catch {
      photoDone = false;
    }
    // 완료보다 먼저 올린 사진이라 완료 심부름이 사진 XP를 주지 않는다 — 따로 청구한다
    if (photoDone) {
      try {
        const award = await awardWorkoutPhotoXp(run.sessionId);
        photoXp = award.awarded ? (award.xpAwarded ?? 10) : 0;
      } catch {
        photoXp = 0;
      }
    }
  }
  const [record, praise] = await Promise.allSettled([
    noteRecordBeaten({ userId, sessionId: run.sessionId, exercises }),
    loadPraiseNote({ userId, sessionId: run.sessionId, completedAtMs: doneAtMs, exercises }),
    claimWorkoutStamp(run.sessionId),
    settleOtherDayPlans({
      userId,
      planDate: dayKey(new Date(run.startedAtMs), resolveTimeZone()),
      excludeId: null,
      regular: exercises,
      intervalBlock: null,
    }),
  ]);

  return {
    sessionId: run.sessionId,
    kind: input.kind,
    km: input.km,
    seconds: input.seconds,
    completedAtMs: doneAtMs,
    xp: photoXp > 0 ? (xp.xpAwarded ?? 0) + photoXp : (xp.xpAwarded ?? null),
    photoDone,
    photoFailed: input.photo !== null && !photoDone,
    recordNote: record.status === "fulfilled" ? record.value : null,
    praise: praise.status === "fulfilled" ? praise.value : { nickname: null, praises: [] },
  };
}
