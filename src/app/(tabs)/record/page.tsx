"use client";
/*
  ⚠️ React Compiler 검사 4종을 이 파일에서 끈다 (이슈 #33, 2026-11-28) — 새로 생긴 문제가 아니라
  **예전부터 있던 것이 이제야 보이는 것**이다.

  main(aced5e6)에서도 `pnpm lint`가 이 파일에 0건이었던 이유: 검사기가 이 파일을 읽다가 내부 오류로
  멈췄다(`react-hooks/invariant`를 켜면 `[PruneHoistedContexts] Unexpected hoisted function`이 보인다).
  이슈 #33 수정으로 그 멈춤이 사라지자 검사기가 처음 끝까지 읽고 옛 패턴 9건(선언 전 함수 사용 3 ·
  렌더 중 `Date.now` 2 · 렌더 중 ref 읽기 3 · 수동 메모 1)을 냈다. 앱 빌드는 React Compiler를 쓰지 않아
  (next.config) 동작과는 무관하다. 6000줄 화면의 옛 패턴을 버그 수정에 섞어 고치지 않는다 — 별도 정리 작업.
  새로 쓴 코드는 이 4종 밖의 규칙(set-state-in-effect 등)으로 계속 검사받는다.
*/
/* eslint-disable react-hooks/immutability, react-hooks/purity, react-hooks/refs, react-hooks/preserve-manual-memoization */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import { useRouter } from "next/navigation";
import { AFTER_WORKOUT_PATH } from "@/lib/domain/landing";
import { ProtectRecordsCard } from "@/components/record/protect-records-card";
import { AuthFailureNotice } from "@/components/auth-failure-notice";
import { useAuth } from "@/components/auth-provider";
import { CalendarView } from "@/components/record/calendar-view";
import { YearGoalCard } from "@/components/year-goal/year-goal-card";
import { CoachCard } from "@/components/record/coach-card";
import { ExerciseCard } from "@/components/record/exercise-card";
import { IntervalBlockCard } from "@/components/record/interval-block-card";
import {
  ExercisePicker,
  type ConfiguredPick,
} from "@/components/record/exercise-picker";
import { RecordEmptyState, StartOptions } from "@/components/record/record-empty-state";
import { TodayFeedNotice } from "@/components/record/today-feed-notice";
import { TodayPlanNotice } from "@/components/record/today-plan-notice";
import { ExerciseReorderSheet } from "@/components/record/exercise-reorder-sheet";
import { IdlePauseModal } from "@/components/record/idle-pause-modal";
import { AutoClosedSheet, StillGoingSheet } from "@/components/record/auto-closed-sheet";
import { completeAutoClosedWorkout, isAutoClosed, reopenAutoClosedWorkout, reportWorkoutActivity } from "@/lib/auto-close";
import { autoClosedRecap, settleAutoClosed, type CardioAnswer } from "@/lib/domain/auto-close";
import { draftBasis, hasLocalRecord, overdueKey, restoreAction, sameWorkoutKey } from "@/lib/domain/auto-close-restore";
import { useAutoCloseReport } from "@/hooks/use-auto-close-report";
import { RoutineSaveSheet } from "@/components/record/routine-save-sheet";
import {
  RoutineLoadSheet,
  type RoutineLoadChoice,
} from "@/components/record/routine-load-sheet";
import {
  buildRoutineReplacement,
  decideRoutineLoad,
  routineLoadSummary,
} from "@/lib/domain/routine-load";
import { noteTrail } from "@/lib/domain/bug-trail";
import { notifyUrlChange, openUrl, useLocationSearch } from "@/lib/url-state";
import { ZeroWeightSheet } from "@/components/record/zero-weight-sheet";
import { shouldAskBodyweight } from "@/lib/domain/zero-weight";
import { TabataSheet } from "@/components/record/tabata-sheet";
import { ExerciseGuideSheet } from "@/components/record/exercise-guide-sheet";
import { EffortFeedbackSheet } from "@/components/record/effort-feedback-sheet";
import { guideForExercise } from "@/lib/domain/exercise-guides";
import {
  applyProgramLoadIfUnchanged,
  initialProgramLoad,
  restSecondsForExercise,
  shouldDeferAutoFinishForEffort,
  shouldAskEffort,
  type EffortFeedback,
} from "@/lib/domain/program-load";
import { RestBar } from "@/components/record/rest-bar";
import {
  ActiveSessionOverlay,
  type OverlayExerciseImage,
} from "@/components/record/active-session-overlay";
import { imageIdForAddedExercise } from "@/lib/domain/exercise-images";
import { ActivePhotoButton } from "@/components/record/active-photo-button";
import { LiveCrewStrip } from "@/components/record/live-crew-strip";
import { SessionPhotoManager } from "@/components/record/session-photo-manager";
import { VerificationPhoto } from "@/components/record/verification-photo";
import type { PhotoAttempt } from "@/hooks/use-proof-upload";
import { WorkoutPhotoPrompt } from "@/components/record/workout-photo-prompt";
import { FinishCameraInput } from "@/components/record/finish-camera-input";
import { ConfirmSheet, type ConfirmAsk } from "@/components/record/confirm-sheet";
import { FinishConfirm } from "@/components/record/finish-confirm";
import { useFinishCamera, type FinishShot } from "@/hooks/use-finish-camera";
import { shouldShowPhotoPrompt } from "@/lib/domain/photo-prompt";
import { loadPhotoPrompt } from "@/lib/photo-prompt";
import {
  applyMyWeights,
  referenceLabel,
  shouldApplyCopy,
  type CopyReference,
} from "@/lib/domain/workout-copy";
import { useIdleGuard, type IdleGuardSnapshot } from "@/hooks/use-idle-guard";
import { useRestCountdown } from "@/hooks/use-rest-countdown";
import {
  accumulatedPausedSeconds,
  activeElapsedSeconds,
  shouldGuardIdle,
} from "@/lib/domain/idle-guard";
import { summarizeVolume, type VolumeSummary } from "@/lib/domain/volume";
import { formatWorkoutLog } from "@/lib/domain/workout-log";
import { MAX_WORKOUT_PHOTOS } from "@/lib/domain/workout-photos";
import type { PraiseNote } from "@/lib/domain/workout-praise";
import { recordAmount, workoutRecap, type WorkoutRecap } from "@/lib/domain/workout-recap";
import { loadPraiseNote } from "@/lib/workout-praise";
import {
  applyLastRecordedSetsToExercises,
  buildEffortMessage,
  canLoadLastRecord,
  mergeImportedExercises,
} from "@/lib/domain/workout-import";
import {
  listOverMergedPlan,
  planExercisesKey,
  toDraftExercises,
  toPlanExercises,
  type PlanExercise,
  type PlanSyncMark,
} from "@/lib/domain/workout-plan";
import { cardioKindOf } from "@/lib/domain/cardio-kind";
import { noteRecordBeaten } from "@/lib/record-beaten";
import { RunPanel } from "@/components/run/run-panel";
import { RUN_KIND, doneDistanceKm, isZeroDistance } from "@/lib/domain/run-log";
import { unusualRecord } from "@/lib/domain/unusual-record";
import { isTogetherChallenge } from "@/lib/domain/challenge-donation";
import { isRunSession, loadRun } from "@/lib/run-session";
import { nextRoutineSlotLevel, routineSlotLimit } from "@/lib/domain/routines";
import {
  deleteRoutine,
  getMyRoutines,
  renameRoutine,
  saveRoutine,
  updateRoutineExercises,
  ROUTINE_DUPLICATE_NAME,
  ROUTINE_SLOT_LIMIT,
  type WorkoutRoutine,
} from "@/lib/routines";
import {
  getChallengeGoals,
  getMyChallenges,
  goalCategories,
  sessionGoalContribution,
  toPeriodSessionRow,
  type GoalContribution,
  type FinishedDraftExercise,
} from "@/lib/challenge";
import { getLevelRewards, getProgressSummary } from "@/lib/progression";
import {
  INTERVAL_COPY,
  TABATA_EXERCISE_COUNT,
  asTabataMinutes,
  canMoveAcrossIntervalBlock,
  completeIntervalBlock,
  hasIntervalFollowUps,
  intervalFollowUpLine,
  intervalPlanLine,
  intervalBlockNames,
  intervalBlockPending,
  isBeforeIntervalBlock,
  isBlockOnlyCopyOfPlan,
  cardNumberIndex,
  isIntervalBlockExercise,
  isIntervalBlockIndex,
  moveIntervalBlock,
  routineTabataMinutes,
  normalizeIntervalStartIndex,
  reorderWithIntervalBlock,
  splitIntervalPlan,
  startIndexAfterRemoval,
  tabataDraftExercises,
  tabataPickFromNames,
  tabataResumeFromSession,
  withoutIntervalBlock,
  type TabataMinutes,
} from "@/lib/domain/tabata";
import {
  followUpsNotInList,
  isGeneralPlan,
  pickCompanionIntervalPlan,
} from "@/lib/domain/day-plan";
import {
  decideGeneralPull,
  decideGeneralPush,
  decideIntervalPull,
  decideIntervalPush,
  hasPendingPlanWrites,
  inferIntervalLink,
  intervalPayload,
  intervalPayloadKey,
  pendingIntervalRemoval,
  removeIntervalBlockFromDraft,
  replaceGeneralPart,
  replaceIntervalPart,
  restoreIntervalBlock,
  restoreRemovedExercise,
  splitQuestDraft,
  withoutIntervalPart,
  type IntervalPush,
  type IntervalRemovalSnapshot,
} from "@/lib/domain/quest-plan-sync";
import { SITUATIONS } from "@/lib/domain/recommended-exercises";
import {
  overtakeSuggestionKind,
  pickSuggestionKindWhenReady,
  shouldApplySuggestion,
  suggestionCopy,
  type SuggestionKind,
} from "@/lib/domain/workout-suggestion";
import { getLatestRankDropGoalType } from "@/lib/social";
import { takeCalendarView } from "@/lib/record-view";
import { moveItem } from "@/lib/domain/reorder";
import {
  getRestCountdownTogglePlan,
  nextRestSeconds,
} from "@/lib/domain/rest-countdown";
import { nextUpSet } from "@/lib/domain/next-up";
import {
  exerciseSetProgress,
  workoutProgress,
} from "@/lib/domain/workout-progress";
import {
  ensurePendingFocus,
  focusAfterAddSet,
  focusAfterComplete,
  focusAfterReorder,
  followFocus,
  nextExerciseIndex,
  clampSetFocus,
} from "@/lib/domain/focus-exercise";
import {
  amountFields,
  propagateAmount,
  timedField,
  type AmountFieldKey,
} from "@/lib/domain/set-input";
import {
  durationSecondsOf,
  goalReachedBeep,
  measuredBaseSeconds,
  setTimerSeconds,
  stopFinishesSet,
  timedMeasureKey,
  timerTargetSecondsFor,
} from "@/lib/domain/set-timer";
import {
  restoreSetTimer,
  setTimerFocusKey,
} from "@/lib/domain/set-timer-restore";
import {
  buildSpreadOffer,
  type SpreadOffer,
} from "@/lib/domain/set-spread";
import {
  previousHintFor,
  type PreviousHint,
  type PreviousSet,
} from "@/lib/domain/previous-set";
import { bottomOffset, MINIMIZED_BAR } from "@/lib/domain/floating-bars";
import {
  lastSetCheer,
  workoutCompletionMessage,
} from "@/lib/domain/workout-complete-message";
import {
  canReplaceExercise,
  cardioAutoStartDelayMs,
  cardioAutoStartReady,
  COMPLETION_AUTO_FINISH_MS,
  STAMP_REVEAL_DURATION_MS,
  overlayMode,
  replaceExercise,
  shouldAutoFinishAfterRest,
  shouldRestAfterCompletion,
  skipExercise,
} from "@/lib/domain/session-flow";
import { dayKey, resolveTimeZone, DEFAULT_TIMEZONE } from "@/lib/domain/time";
import { getMyBadgeMetrics } from "@/lib/badges";
import { loadCatalogCache, sameCatalog, saveCatalogCache } from "@/lib/catalog-cache";
import { TodayStatusCard } from "@/components/record/today-status-card";
import { Icon } from "@/components/ui/icon";
import { RecordPoster } from "@/components/record/record-poster";
import { WorkoutMoodScreen } from "@/components/record/workout-mood-screen";
import { WorkoutWeekStampCelebration } from "@/components/record/workout-week-stamp-celebration";
import { claimWorkoutStamp, type StampAward } from "@/lib/stamps";
import type { StampVariant } from "@/lib/domain/workout-stamps";
import {
  achievementMomentLine,
  completedWorkoutFeedPath,
  feedPathAfterProof,
} from "@/lib/domain/achievement-moment";
import { ChallengeWorkoutResultCard, ChallengePlanFeedback, type DayPlanSession } from "@/components/record/challenge-workout-feedback";
import { applyChallengePlanAddition } from "@/lib/domain/challenge-plan-addition";
import { formatMonthDay } from "@/lib/domain/challenge-time";
import { hasPendingChallengeProof, togetherPaceLimit, upcomingPhotoRoom, type ActiveChallengeContext, type UpcomingPhotoRoom } from "@/lib/domain/challenge-confirmation";
import { CompletionDetails } from "@/components/record/completion-details";
import { pickNextWorkoutPhoto } from "@/lib/completion-hero-pick";
import { workoutKind } from "@/lib/domain/workout-photo-pick";
import { captionForEffort, normalizeCaption } from "@/lib/domain/session-caption";
import type { EffortLevel } from "@/lib/domain/workout-analysis";
import { CumulativeStatsCard } from "@/components/record/cumulative-stats-card";
import { weeklyBars } from "@/lib/domain/today-status";
import {
  currentStreak,
  daysSinceLastWorkout,
  streakStage,
  workoutDayKeys,
} from "@/lib/domain/streak";
import { errorText } from "@/lib/domain/error-text";
import { XpResultModal } from "@/components/record/xp-result-modal";
import { buildXpEvents, summarizeXpEvents, type XpEvent } from "@/lib/domain/xp-events";
import { shareOrCopyText, shareResultToast } from "@/lib/share";
import {
  playRestCountdownBeep,
  prepareRestCountdownAudio,
} from "@/lib/rest-countdown-audio";
import { getMyGroups } from "@/lib/crew";
import type {
  BodyPart,
  CatalogExercise,
  ExerciseType,
  UserGoal, WorkoutSession } from "@/lib/types";
import {
  createWorkoutPlan,
  deleteWorkoutPlan,
  getWorkoutPlanById,
  getWorkoutPlansByDate,
  updateWorkoutPlan,
  type WorkoutPlan,
} from "@/lib/workout-plan";
import {
  addToDayPlan,
  consolidateDayPlans,
  isPastPlanLocked,
  settleOtherDayPlans,
  settlePlanAfterWorkout,
} from "@/lib/day-plan-store";
import { DailyQuestCard } from "@/components/record/daily-quest-card";
import { EvolutionMissionCard } from "@/components/record/evolution-mission-card";
import { getMyEvolutionMission, missionPicks } from "@/lib/evolution-mission";
import type { EvolutionMission } from "@/lib/domain/evolution-mission";
import {
  dailyQuestCopy,
  planQuestCopy,
  shouldAutoSetQuest,
  type QuestFocus,
} from "@/lib/domain/daily-quest";
import { shouldShowTodayCards } from "@/lib/domain/record-layout";
import {
  focusForGoalType,
  pickChallengeExercises,
  pickChallengeFocus,
  shouldUseChallengeFocus,
} from "@/lib/challenge-quest";
import { useMyCharacterFullSrc } from "@/lib/character-variant";
import {
  cancelWorkout,
  clearDraft,
  clearSetTimer,
  awardWorkoutPhotoXp,
  finalizeWorkoutVerification,
  listSessionPhotoRows,
  finishWorkout,
  createCustomExercise,
  createDraftSession,
  defaultSets,
  emptyDraft,
  expireStaleSuggestion,
  getCompletedSessions,
  getExerciseCatalog,
  getLastCompletedWeightVolume,
  getLastRecordedSets,
  getProgramLoadEvidence,
  getMyActiveSession,
  getPreviousExerciseRecords,
  getSessionById,
  getSessionCopySource,
  getSessionExerciseStructure,
  getCompletedSessionMinutes,
  getTodayCompletedSessions,
  type TodayCompletedSession,
  getSuggestionFacts,
  hasCompletedHistory,
  loadDraft,
  loadIntervalSyncMark,
  loadPlanSyncMark,
  loadSetTimer,
  localId,
  newSet,
  saveDraft,
  saveIntervalSyncMark,
  savePlanSyncMark,
  saveSetTimer,
  getSessionExerciseNames,
  saveSessionExercises,
  setLiveWorkoutExerciseNames,
  startWorkout,
  toVolumeSets,
  type CalendarSession,
  type LocalExercise,
  type LocalSet,
  type WorkoutDraft,
  updateSessionCaption,
} from "@/lib/workout";

/**
 * 4분 인터벌 구성 종목 — **상황별 추천의 `interval` 칸과 같은 목록을 쓴다.**
 * 두 벌로 적으면 한쪽만 고쳐져 "같은 인터벌인데 종목이 다르다"가 된다.
 *
 * ⚠️ 이걸 `workout-suggestion.ts`로 옮기지 마라. 그 모듈은 브리핑 **서버**
 *    라우트가 import한다 — `recommended-exercises`가 `@/lib/challenge`를 통해
 *    `getSupabaseBrowserClient`를 끌어오므로 서버가 브라우저 클라이언트를 안게 된다.
 */
const INTERVAL_SUGGESTION_NAMES: readonly string[] =
  SITUATIONS.find((s) => s.key === "interval")?.names ?? [];

/**
 * 지난 기록을 아직 못 받았을 때 쓰는 빈 Map — **모듈 상수여야 한다.**
 * 렌더마다 `new Map()`을 만들면 참조가 매번 달라져 이것을 의존성에 쓰는 곳이
 * 무한히 다시 돈다.
 */
const EMPTY_PREVIOUS: ReadonlyMap<string, PreviousSet[]> = new Map();

/** 사용자가 누른 자리에서 기다리던 계획 쓰기를 기다리는 상한 (`flushPlanSyncBounded`) */
const PLAN_FLUSH_WAIT_MS = 1500;
/** 고친 것을 모아서 쓰는 간격 — 이슈 #33 TASK-03의 500~800ms 안 */
const PLAN_PUSH_DEBOUNCE_MS = 600;
/** 앱 복귀 때 겹쳐 오는 focus·visibilitychange를 한 번의 챌린지 다시 읽기로 합치는 창 */
const CHALLENGE_RELOAD_COALESCE_MS = 2000;

/** 오늘 계획 자동 저장 상태 (이슈 #33 TASK-03) */
type PlanSaveState = "idle" | "saving" | "saved" | "offline" | "error";

/** 서버 저장이 성공하면 띄울 안내 (TASK-04). `localMessage`는 계획에 쓸 것이 없을 때(제안·내 방법 목록) */
type PlanNotice = { message: string; localMessage?: string; undo?: () => void };

type ToastAction = { label: string; onClick: () => void };

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** 서버가 거절한 것이 아니라 닿지 못한 것인가 — 브라우저마다 문구가 다르다 */
function isNetworkFailure(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text);
}

/** 토스트 내용 — 실행 취소 같은 버튼이 붙을 수 있다 */
function ToastBody({
  toast,
  onDone,
}: {
  toast: { msg: string; action?: ToastAction };
  onDone: () => void;
}) {
  const { action } = toast;
  return (
    <>
      <span>{toast.msg}</span>
      {action && (
        <button
          type="button"
          onClick={() => {
            action.onClick();
            onDone();
          }}
          className="ml-3 font-extrabold text-accent"
        >
          {action.label}
        </button>
      )}
    </>
  );
}

/** 목록 위 자동 저장 상태 (이슈 #33 TASK-03). 저장할 것이 없으면(`idle`) 아무것도 안 그린다 */
function PlanSaveStatus({
  state,
  onRetry,
}: {
  state: PlanSaveState;
  onRetry: () => void;
}) {
  if (state === "idle") return null;
  if (state === "error") {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="text-[11.5px] font-extrabold text-warn"
        data-testid="plan-save-status"
      >
        저장하지 못했어요. 다시 시도
      </button>
    );
  }
  const text =
    state === "saving" ? "저장 중..." : state === "offline" ? "변경 사항 저장 대기 중" : "저장 완료";
  return (
    <p
      className={`text-[11.5px] font-bold ${state === "saved" ? "text-accent" : "text-muted"}`}
      data-testid="plan-save-status"
      aria-live="polite"
    >
      {text}
    </p>
  );
}

/** 불러올 수 있는 루틴 — DB 루틴과 추천 루틴이 같이 만족하는 모양 (`addRoutine` 주석) */
type LoadableRoutine = {
  name: string;
  exercises: PlanExercise[];
  tabataMinutes: number | null;
};

export default function RecordPage() {
  const { userId, loading, configured } = useAuth();

  if (!configured) {
    return (
      <p className="pt-10 text-center text-sm text-muted">
        Supabase 설정(.env.local)이 필요해요.
      </p>
    );
  }
  if (loading) {
    return <p className="pt-10 text-center text-sm text-muted">불러오는 중…</p>;
  }
  if (!userId) {
    return (
      <div className="pt-10">
        <AuthFailureNotice />
      </div>
    );
  }
  return <WorkoutScreen userId={userId} />;
}

/** 저장이 끝난 운동의 사진 찍기 화면. `resume` = 원래 가던 길(도장 → 결과) */
type PhotoPromptMoment = {
  /** 종료 버튼이 연 카메라로 찍은 사진 */
  shot: FinishShot | null;
  sessionId: string;
  durationMinutes: number;
  required: boolean;
  recap: WorkoutRecap;
  praise: PraiseNote;
  backdrop: string;
  resume: () => void;
};

type CompletedResult = {
  sessionId: string;
  /** Only group-visible completed workouts have an in-app feed destination. */
  feedPath: string | null;
  completedAtMs: number;
  durationMinutes: number;
  summary: VolumeSummary;
  logText: string; // 완료 시점에 미리 생성 — draft가 비워진 뒤에도 공유 가능
  recordNote: string | null; // 기록 갱신 문구 (원본 세션 초과 시)
  /** All active, joined challenges, snapshotted before clearing the workout draft. */
  challengeResults: { context: ActiveChallengeContext; gains: GoalContribution[]; distanceKm: number; skippedKm: number }[];
  /** 완료 카드 사진 번호 — 완료 순간 한 번 뽑는다. 렌더마다 뽑으면 사진이 바뀐다 (2026-09-29) */
  /** 한 운동의 갈래에 맞춰 뽑은 배경 사진 */
  backdrop: string;
  /** 곧 시작할 방에서라면 사진이 꼭 필요했을 기록인가 — 그 방의 시작일 */
  photoFrom: string | null;
};

/** 예정표에서 연 타바타의 미리 채움 (0059) */
type TabataPrefill = {
  picked: CatalogExercise[];
  minutes: TabataMinutes;
  /**
   * 완료하면 지울 예정표 id — **예정표에서 연 경우에만** 있다 (0059).
   * 지난 기록에서 되살린 타바타는 지울 계획이 없으므로 생략한다.
   */
  planId?: string;
  /** 열자마자 종목 고르기 화면을 편다 (상황별 추천에서 옴) */
  openPicker?: boolean;
  /**
   * 인터벌이 끝난 뒤 같은 세션에서 이어서 할 종목 (설계 2026-09-29).
   * 계획의 5번째부터다(`splitIntervalPlan`). 없으면 순수 인터벌.
   */
  followUps?: PlanExercise[];
  /**
   * 이미 시작한 운동 안에서 인터벌 **차례**가 되어 연 시트 (설계 2026-11-22).
   * 코스·구성은 목록이 정했고, 세션은 이미 있다.
   */
  inSession?: boolean;
};

/** 취소한다. 서버가 먼저 닫아 둔 운동이면 이미 취소된 것이다 */
async function cancelUnlessClosed(sessionId: string, settled = ["cancelled"]): Promise<void> {
  try {
    await cancelWorkout(sessionId);
  } catch (e) {
    if (!settled.some((status) => errorText(e).includes(`invalid_status:${status}`))) throw e;
  }
}

function errorMessage(e: unknown): string {
  // ⚠️ `String(e)`로 되돌리지 마라 (2026-08-09 실측). Supabase가 던지는
  //    `PostgrestError`는 `Error`가 아니라 평범한 객체라 `오류: [object Object]`가
  //    떴다 — 화면에도, **버그 신고에도** 그대로 실린다. `error-text.ts` 주석 참조.
  const msg = errorText(e);
  if (msg.includes("active_session_exists"))
    return "이미 진행 중인 운동이 있어요";
  if (msg.includes("invalid_status"))
    return "세션 상태가 맞지 않아요. 새로고침해 주세요";
  if (msg.includes("not_auto_closed"))
    return "다른 곳에서 이미 정리한 운동이에요. 앱을 다시 열어 주세요";
  if (msg.includes("session_not_found")) return "세션을 찾을 수 없어요";
  if (msg.includes("duplicate key")) return "이미 같은 이름의 운동이 있어요";
  // 인터넷이 끊기면 영어 오류와 코드 위치가 화면을 덮었다
  if (/failed to fetch|fetch failed|networkerror|load failed/i.test(msg))
    return "인터넷 연결이 불안정해요. 잠시 뒤 다시 눌러 주세요";
  return `오류: ${msg}`;
}

/**
 * 목표 비프를 "이 시계에서 냈다"고 적는 이름표. 울리는 자리와 되살리는 자리가
 * **같은 모양**을 써야 한다 — 갈라지면 되살린 직후 한 번 더 운다.
 */
/** `focus` 자리 세트의 시계 주인 표기 — 되살리기와 화면이 같은 모양을 쓴다 */
function timerKeyAt(
  exercises: LocalExercise[],
  focus: { exerciseIndex: number; setIndex: number },
  active = true,
): string {
  const exercise = exercises[focus.exerciseIndex];
  return setTimerFocusKey(exercise?.key, exercise?.sets[focus.setIndex]?.key, active);
}

function goalBeepKey(focusKey: string, startedAtMs: number): string {
  return `${focusKey}:${startedAtMs}`;
}

function WorkoutScreen({ userId }: { userId: string }) {
  const router = useRouter();
  // 임시저장 복구: 렌더 전 lazy 초기화 (§10 새로고침 복구)
  //
  // ⚠️ 어제 담긴 **제안**은 여기서 걸러 낸다 (2026-08-16). 사용자가 직접 담은 것은
  //    스탬프가 없어서 그대로 살아남는다 — `expireStaleSuggestion` 주석 참조.
  const [draft, setDraftState] = useState(() =>
    expireStaleSuggestion(
      loadDraft(userId),
      dayKey(new Date(), resolveTimeZone()),
    ),
  );
  const draftRef = useRef(draft);
  const setDraft = useCallback((action: SetStateAction<WorkoutDraft>) => {
    const nextDraft =
      typeof action === "function" ? action(draftRef.current) : action;
    draftRef.current = nextDraft;
    setDraftState(nextDraft);
  }, []);
  // 프로그램 등록을 마치고 `달력에서 계획 확인하기`로 온 경우에만 달력으로 연다.
  // 이펙트로 바꾸면 운동 탭이 한 번 그려졌다가 튄다 — 초기값으로 정한다.
  const [subTab, setSubTab] = useState<"workout" | "calendar">(() =>
    takeCalendarView() ? "calendar" : "workout",
  );
  // 다시 방문하면 이 폰에 남긴 종목 목록으로 바로 시작한다 (2026-11-29, `catalog-cache.ts`).
  // 오늘 계획 첫 읽기가 종목 목록을 기다리므로(`runFirstPull`), 목록이 늦으면 계획 카드도 늦었다.
  // 서버 목록은 아래 로드 이펙트가 늘 새로 받아 내용이 다를 때만 바꾼다.
  const [catalog, setCatalog] = useState<CatalogExercise[]>(
    () => loadCatalogCache(userId) ?? [],
  );
  /** 서버 목록을 한 번이라도 받았는가 — 그 뒤의 목록만 보관본으로 남긴다 */
  const catalogFreshRef = useRef(false);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [prevVolume, setPrevVolume] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  /**
   * 운동 중 '바꾸기'로 피커를 연 경우의 대상 종목 키 (2026-08-09).
   * `null`이면 평소의 '운동 추가'다. 반드시 `closePicker`로 비운다.
   */
  const [replaceTargetKey, setReplaceTargetKey] = useState<string | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [confirmAsk, setConfirmAsk] = useState<ConfirmAsk | null>(null);
  /**
   * 종료를 안 눌러 닫힌 운동 (설계 2027-01-02). `asking` 확인 화면 · `saved` 저장 뒤 완료 화면까지.
   * 그동안은 무동작 정지창·운동 중 화면을 띄우지 않는다.
   */
  const [autoClosed, setAutoClosed] = useState<"asking" | "saved" | null>(null);
  /** 열었을 때 이미 닫을 시각이 지난 운동 — 답을 듣기 전에는 시계를 저절로 켜지 않는다 */
  const [overdueAtOpen] = useState(() =>
    overdueKey({ draft, timer: loadSetTimer(userId), nowMs: Date.now() }),
  );
  const [autoClosedError, setAutoClosedError] = useState<string | null>(null);
  const autoClosedRef = useRef(autoClosed);
  useEffect(() => {
    autoClosedRef.current = autoClosed;
  }, [autoClosed]);
  /** 알림("아직 운동 중이에요?")으로 들어왔다 */
  const [stillGoing, setStillGoing] = useState(false);
  const checkRequestedRef = useRef(false);
  /**
   * 자세 안내를 연 종목 이름 (계획 2026-08-12).
   *
   * 이름만 들고 있다가 렌더에서 한 번 조회한다 — 안내 객체를 상태에 담으면
   * 카드와 오버레이 양쪽에서 조회가 중복되고, 데이터를 고쳐도 열려 있는 시트가
   * 옛 내용을 붙들고 있게 된다.
   */
  const [guideExerciseName, setGuideExerciseName] = useState<string | null>(
    null,
  );
  /**
   * 노력 피드백을 물을 세트 (계획 2026-08-12). null이면 안 묻는 중이다.
   *
   * 세트 자체가 아니라 **좌표**를 들고 있는다 — 시트가 열려 있는 동안 사용자가
   * 무게를 고치면 draft가 바뀌는데, 세트 객체를 붙들고 있으면 옛 값에 답이 붙는다.
   */
  const [effortAsk, setEffortAsk] = useState<{
    exKey: string;
    setIndex: number;
    isLastSet: boolean;
    /**
     * 이 시트 때문에 3초 자동 종료를 **미뤘는가**.
     *
     * ⚠️ `isLastSet`으로 대신하지 마라. 그건 "이 **종목**의 마지막 세트"라
     * 다른 종목에 세트가 남아 있어도 참이다. 그걸로 자동 종료를 재개하면
     * 프로그램 첫 종목을 끝낸 것만으로 "이대로 완료할까요?"가 뜬다.
     * 미뤘을 때만 재개하는 것이 유일하게 맞는 조건이다.
     */
    resumeAutoFinish: boolean;
  } | null>(null);
  /**
   * 큰 팝업을 접어 뒀는가 (2026-08-04, 설계 ②).
   *
   * **저장하지 않는다.** 열림 여부의 진실은 `active`이고 이건 잠깐 접어 둔
   * 상태일 뿐이다. localStorage에 넣으면 draft 버전을 올려야 하고 승격 코드가
   * 또 는다. 새로고침하면 다시 펴지는데, 운동 중이라는 사실이 더 중요하다.
   */
  const [minimized, setMinimized] = useState(false);
  /**
   * 오버레이에서 **지금 세트의 어느 칸을 실제로 건드렸나** (설계 2026-08-24 §2.3).
   *
   * ⚠️ **값 비교로 대신할 수 없다.** 담기 단계는 세트마다 다른 값을 **일부러**
   * 넣는 자리라(피라미드·드롭세트), "뒤 세트와 값이 다르다"만으로 물으면 매 세트
   * 거짓 알림이 된다. 사용자가 스테퍼·빠른칩·'한 번 더'로 바꾼 것만 여기 담긴다.
   *
   * 종목·세트 번호를 같이 든다 — 초점이 옮겨간 뒤 옛 흔적이 다음 세트에 붙는 것을
   * 막는다. 안 맞으면 그냥 무시되므로 따로 비울 일이 없다.
   */
  const [touchedAmounts, setTouchedAmounts] = useState<{
    exKey: string;
    setIndex: number;
    keys: AmountFieldKey[];
  } | null>(null);
  /**
   * 휴식 화면에 띄울 **"남은 세트도 이렇게 할까요?" 제안** (설계 2026-08-24 §2.4).
   *
   * ⚠️ **`운동 완료` 시점에 굳힌다.** `toggleDone()`이 `advanceSetFocus()`로 초점을
   * 이미 다음 세트로 옮기므로, 휴식 화면에서 `touchedAmounts`를 읽으면 늦는다.
   * 그래서 **어느 종목 몇 번째 세트에서 나왔는지**를 같이 든다 — 화면의
   * `focusedExercise`로는 대상을 못 찾는다.
   *
   * ⚠️ **localStorage에 넣지 않는다.** 새로고침하면 배너 하나를 놓치지만, draft
   * 버전을 올리면 승격 코드가 는다 — `minimized`와 같은 판단이다.
   */
  const [spreadOffer, setSpreadOffer] = useState<{
    /** 어느 세션에서 나온 제안인가 — 지난 운동의 배너가 되살아나지 않게 */
    sessionId: string;
    exKey: string;
    fromIndex: number;
    offer: SpreadOffer;
  } | null>(null);
  /**
   * 팝업이 보여줄 **한 종목**의 위치 (2026-08-04, 사용자 지적으로 추가).
   *
   * 파생하지 않고 상태로 든다 — "미완료 첫 세트가 있는 종목"으로 매번 계산하면
   * 뒤 종목으로 옮겨 기록하는 순간 앞 종목에 미완료가 남아 화면이 튕겨 돌아간다.
   */
  /*
    새로고침·앱 재시작 전에 돌던 세트 시계 (2026-09-23).

    아이폰은 화면이 꺼진 채 오래 두면 페이지를 버렸다가 다시 연다. 시작 시각이
    React 상태에만 있으면 그때 30분 잰 트레드밀이 통째로 사라진다.

    ⚠️ **이펙트로 되살리지 않는다** — `react-hooks/set-state-in-effect`. draft와
       같은 lazy 초기화로 **첫 렌더에서 한 번** 판정한다.
    ⚠️ **초점도 같이 옮긴다.** 시계는 **보고 있는 세트**의 것일 때만 보이므로,
       초점이 0으로 돌아간 채면 두 번째 종목의 시계는 되살려도 화면에 안 붙는다.
  */
  const [restoredTimer] = useState(() =>
    restoreSetTimer({
      saved: loadSetTimer(userId),
      sessionId: draft.sessionId,
      sessionActive: draft.sessionId !== null && draft.startedAtMs !== null,
      exercises: draft.exercises,
      nowMs: Date.now(),
    }),
  );
  /*
    첫 초점 — 돌던 시계가 있으면 그 세트, 없으면 **안 끝낸 첫 세트** (2026-09-23).

    예전엔 새로고침하면 무조건 `0:0`이었다. 첫 종목을 이미 끝냈으면 끝난 세트가
    뜨고 `✓ 운동 완료`가 눌러도 아무 일이 없다 — `afterListChange` 주석의 그
    증상이다. 트레드밀을 뛰다 페이지가 다시 열리면 정확히 이 자리에 떨어졌다.
  */
  const [initialFocus] = useState(() =>
    restoredTimer
      ? {
          exerciseIndex: restoredTimer.exerciseIndex,
          setIndex: restoredTimer.setIndex,
        }
      : ensurePendingFocus(draft.exercises, { exerciseIndex: 0, setIndex: 0 }),
  );
  /**
   * 팝업이 보여줄 종목·세트 번호.
   *
   * ⚠️ **한 상태로 둔다** (2026-12-30). 목록을 바꾸는 경로가 `followFocus(전, 후, 지금)`을
   *    갱신 함수로 넘기므로, 둘로 나누면 연달아 바꿀 때 종목과 세트가 어긋난다.
   */
  const [focusPos, setFocusPos] = useState(initialFocus);
  /**
   * 세트 시계가 시작된 시각 — 안 돌면 `null` (사장님 지시 2026-08-28
   * *"시작 하면 운동시간이 카운팅되고 마침 하면 그 시간이 기록"*).
   *
   * ⚠️ **남은 초를 세지 않고 시작 시각만 들고 있는다.** 남은 초를 상태로 두면
   * 백그라운드에서 틱이 밀릴 때 시계가 멈춘다 — `use-rest-countdown.ts`가 이미
   * 같은 이유로 종료 시각을 든다(*"90초 휴식이 5분이 됐다"*).
   */
  const [timer, setTimer] = useState<{
    startedAtMs: number;
    /** 어느 세트의 시계인가 — 초점이 옮겨가면 저절로 무효가 된다 */
    focusKey: string;
    /**
     * 시작할 때 잡아 둔 목표 초 (2026-08-28, B안).
     *
     * ⚠️ **시작 시점에 굳힌다.** 세트의 `durationSec`는 시계가 도는 동안
     * 화면상 값이 잰 초로 바뀌므로, 매 렌더 다시 읽으면 목표가 잰 시간을
     * 따라다녀서 **영영 도달하지 않는다.**
     */
    targetSec: number;
    pauseBaselineSeconds: number;
    /**
     * 켜기 전에 이미 잰 초 — 이어서 재기 (2026-11-28). 켤 때 굳힌다.
     * `measuredBaseSeconds()`가 정한다: 잰 적 없는 세트는 0이다.
     */
    baseSeconds: number;
  } | null>(() =>
    restoredTimer
      ? {
          startedAtMs: restoredTimer.startedAtMs,
          focusKey: timerKeyAt(draft.exercises, restoredTimer),
          targetSec: restoredTimer.targetSec,
          pauseBaselineSeconds: restoredTimer.pauseBaselineSeconds,
          baseSeconds: restoredTimer.baseSeconds,
        }
      : null,
  );
  const [tabataOpen, setTabataOpen] = useState(false);
  /** 인터벌 음원이 도는 중인가 — 그동안 근력 오버레이를 내린다 */
  const [intervalPlaying, setIntervalPlaying] = useState(false);
  /** 오늘 계획 전부 — 인터벌·프로그램 회차 카드를 그린다 (2026-10-13) */
  const [todayPlansAll, setTodayPlansState] = useState<WorkoutPlan[]>([]);
  /** 최신 오늘 계획 — 저장 줄(비동기) 안에서 읽는다. `setDraft`와 같은 방식으로 바로 갱신한다 */
  const todayPlansRef = useRef<WorkoutPlan[]>([]);
  const setTodayPlans = useCallback(
    (action: WorkoutPlan[] | ((current: WorkoutPlan[]) => WorkoutPlan[])) => {
      const next = typeof action === "function" ? action(todayPlansRef.current) : action;
      todayPlansRef.current = next;
      setTodayPlansState(next);
    },
    [],
  );
  /*
    [빼기]로 뺀 인터벌 계획은 DB에서 지워지기 전에도 **화면에서는 이미 없다** (이슈 #33 BUG-01).
    지우기가 늦거나 실패해도(오프라인) 퀘스트 카드·짝 인터벌(`companionIntervalPlan`)·인터벌 카드가
    그 계획을 다시 집지 않는다. 지우기는 저장 줄이 다시 시도한다(`pushPlanNow` ③).
  */
  const removingIntervalPlanId = pendingIntervalRemoval(draft);
  const todayPlans = removingIntervalPlanId
    ? todayPlansAll.filter((plan) => plan.id !== removingIntervalPlanId)
    : todayPlansAll;
  /** 예정표에서 연 타바타 — 종목·코스를 채운 채 열고, 완료하면 그 계획을 지운다 */
  const [tabataPrefill, setTabataPrefill] = useState<TabataPrefill | null>(
    null,
  );
  const tabataMinutesRef = useRef<number | null>(null);
  /**
   * 인터벌 차례에 시트를 닫고 목록으로 돌아온 블록 — 같은 블록에서는 시트를 다시 자동으로
   * 열지 않는다(사람이 `인터벌 시작`을 눌러야 한다). 키가 `세션:시작위치`라서 **새 운동이면
   * 저절로 풀린다** — effect 안에서 되돌리는 setState가 필요 없다.
   */
  const [deferredBlockKey, setDeferredBlockKey] = useState<string | null>(null);
  const [pastSessions, setPastSessions] = useState<CalendarSession[]>([]);
  const [pastLoading, setPastLoading] = useState(false);
  const [pastLoaded, setPastLoaded] = useState(false);
  /**
   * 완료한 운동이 하나라도 있나 — 빈 화면의 '최근 운동 불러오기' 노출 판정.
   *
   * ⚠️ `pastSessions.length > 0`으로 대신할 수 없다. 그건 **피커를 연 뒤에만**
   * 채워지므로(`loadPastSessions`의 `pastLoaded` 가드), 빈 화면에서는 항상
   * `[]`라 버튼이 영영 안 뜬다. 그렇다고 마운트에서 목록을 통째로 받으면
   * 이력이 쌓일수록 커지는 무한 질의가 된다 — 필요한 건 1비트다.
   */
  const [hasHistory, setHasHistory] = useState(false);
  /**
   * 오늘 상태 카드의 재료 (2026-08-19). `null` = 아직 안 왔다 —
   * 빈 배열(`[]`)과 구별해야 **기록이 0건인 사람에게 카드가 번쩍이지 않는다.**
   */
  const [sessionMinutes, setSessionMinutes] = useState<
    { completedAt: Date; durationMinutes: number | null }[] | null
  >(null);
  /**
   * 누적 무게·거리·시간 (2026-08-21 사용자 요청).
   *
   * ⚠️ **서버가 합산한다** — `get_my_badge_metrics`(0036 RPC)가 원천이다. 세트를
   * 전부 내려받아 브라우저에서 더하지 않는다: 오래 한 사람은 수천 행이고, 그걸
   * 기록 탭을 열 때마다 하게 된다.
   *
   * ⚠️ 실패하면 `null`로 남긴다 — 카드만 안 그린다. 0으로 채우면 "아무것도 안 했다"가 된다.
   */
  const [cumulative, setCumulative] = useState<{
    totalMinutes: number;
    volumeKg: number;
    distanceMeters: number;
  } | null>(null);
  /** 오늘 `workout_plans`에 행이 있나 — 제안 분기용 (2026-08-16) */
  const [todayPlanExists, setTodayPlanExists] = useState(false);
  /** 오늘 이미 완료한 세션이 있나 */
  const [didWorkoutToday, setDidWorkoutToday] = useState(false);
  /** 오늘 완료한 세션 목록 (2026-11-11) — 같은 날 추가 기록해도 앞 운동이 안 사라지게 */
  const [todaySessions, setTodaySessions] = useState<TodayCompletedSession[]>(
    [],
  );
  const refreshTodaySessions = useCallback(async () => {
    try {
      setTodaySessions(
        await getTodayCompletedSessions(userId, new Date(), resolveTimeZone()),
      );
    } catch {
      // 목록만 안 뜬다 — 기록은 그대로 된다
    }
  }, [userId]);
  /** 가장 최근 완료 세션이 인터벌이었나 */
  const [lastSessionWasInterval, setLastSessionWasInterval] = useState(false);
  /** 가입일 (`"YYYY-MM-DD"`) — 신규 걷기 창 판정 */
  const [signedUpDayKey, setSignedUpDayKey] = useState("1970-01-01");
  /**
   * ⚠️⚠️ **제안 재료가 다 왔는가.** 이게 없으면 기능이 조용히 틀린다.
   *
   * 재료는 **시차를 두고 따로 도착한다** — `hasHistory`가 먼저 오고
   * `lastSessionWasInterval`은 그 뒤에 온다. 그 사이의 순간값으로 판단하면
   * 마지막 운동이 인터벌인 사람에게 `repeat`이 나오고, 그러면 계획서가
   * "있을 수 없다"고 적어 둔 상황 — `repeat` 경로에 인터벌 세션이 들어가는 것 —
   * 이 실제로 벌어진다. 2026-08-16 개발 서버 확인에서 잡았다.
   *
   * ⚠️ 실패하면 **false로 남긴다.** 못 읽었으면 제안을 안 하는 쪽이 맞다 —
   *    틀린 제안을 하느니 아무 말도 안 하는 게 낫다.
   */
  const [factsReady, setFactsReady] = useState(false);
  /** 오늘 계획 조회가 끝났는가. 이게 true면 종목 목록(catalog)도 이미 와 있다 */
  const [plansReady, setPlansReady] = useState(false);
  /** 피커를 어느 화면으로 열지 — 기본은 진입 허브 */
  const [pickerMode, setPickerMode] = useState<
    "hub" | "past" | "routine" | "search"
  >(
    "hub",
  );
  // ── 나만의 루틴 (0056) ────────────────────────────────────────────
  /**
   * null = 루틴 기능을 쓸 수 없다 (0056 미적용이거나 조회 실패).
   *
   * ⚠️ 빈 배열로 두면 안 된다. `[]`는 "루틴이 0개"라는 정상 상태라서 탭과
   * 저장 버튼이 멀쩡히 뜨고, 누르면 Postgres 오류 문구가 그대로 보인다
   * (2026-08-02 개발 서버 확인에서 사용자가 잡았다).
   */
  const [routines, setRoutines] = useState<WorkoutRoutine[] | null>(null);
  const [routinesLoading, setRoutinesLoading] = useState(true);
  const [routineSaveOpen, setRoutineSaveOpen] = useState(false);
  /** 교체할지 추가할지 묻는 중인 루틴 (2026-11-27). null이면 시트가 닫혀 있다 */
  const [routineLoadAsk, setRoutineLoadAsk] = useState<LoadableRoutine | null>(null);
  /**
   * 내 챌린지 목표 원본 (2026-08-04). 피커의 '챌린지 미반영' 판정과 완료 화면의
   * 기여 표시가 **같은 목표 묶음**을 쓴다 — 두 번 조회하면 갈라진다.
   */
  const [challengeGoals, setChallengeGoals] = useState<UserGoal[] | null>(null);
  const challengeCategories = useMemo(
    () =>
      challengeGoals && challengeGoals.length > 0
        ? goalCategories(challengeGoals)
        : null,
    [challengeGoals],
  );
  const [challengePhotoRequired, setChallengePhotoRequired] = useState(false);
  /** 챌린지 화면에서 시작한 달리기가 남아 있나 — 있으면 여기서도 이어 볼 수 있게 한다 (0169) */
  const [hasSavedRun, setHasSavedRun] = useState(() => loadRun(userId) !== null);
  /**
   * 챌린지 조회가 한 번 **성공**했는가 (2026-11-22). `challengeGoals`는 챌린지가 없어도 못 읽어도
   * `null`이라 "없다"와 "아직 모른다"를 못 가른다 — 모르는 동안 진화 미션을 깜빡 보였다가
   * 챌린지 퀘스트로 바뀌면 안 된다.
   */
  const [challengeLoaded, setChallengeLoaded] = useState(false);
  /** 챌린지가 없는 날의 진화 미션 — 못 읽으면 null(기록 화면은 그대로) */
  const [evolutionMission, setEvolutionMission] = useState<EvolutionMission | null>(null);
  const [activeChallengeContexts, setActiveChallengeContexts] = useState<ActiveChallengeContext[]>([]);
  /** 곧 시작할 사진 필수 방 — "사진은 선택"이라고 잘못 배우지 않게 미리 말한다 */
  const [upcomingRoom, setUpcomingRoom] = useState<UpcomingPhotoRoom | null>(null);
  /** 완료 화면에서 인증사진을 올렸는가 — 기여 문구가 "쌓여요"→"쌓였어요"로 바뀐다 */
  const [resultPhotoDone, setResultPhotoDone] = useState(false);
  /**
   * 완료 화면이 든 사진 수 (0103). 0이면 예전 `VerificationPhoto`,
   * 1장 이상이면 `SessionPhotoManager`(추가·삭제·순서)로 그린다.
   */
  const [resultPhotoCount, setResultPhotoCount] = useState(0);
  /** 결과 화면이 이미 떠 있을 때 땀샷이 올라가면 사진 목록을 새로 읽게 한다 */
  const [photoReloads, setPhotoReloads] = useState(0);
  function finishPhotoUploaded(sessionId: string) {
    // 닫은 뒤 늦게 끝났는데 그새 다른 운동을 시작했으면 그 운동의 사진 수가 아니다
    const current = draftRef.current.sessionId;
    if (current !== null && current !== sessionId) return;
    setFailedPhoto(null);
    setResultPhotoDone(true);
    setResultPhotoCount((n) => n + 1); // 운동 중에 찍은 사진에 더해진다
    setPhotoReloads((n) => n + 1);
  }
  /**
   * 완료 화면에서 고른 오늘 한마디 (2026-08-30) — `workout_sessions.title`.
   *
   * 저장은 `WorkoutMoodScreen`이 한다. 여기 상태는 기록 포스터에 보이는 말이다.
   */
  const [resultCaption, setResultCaption] = useState<string | null>(null);
  /** 결과보다 먼저 오늘 기분을 묻는다. 포스터에서 다시 열 수도 있다 (2026-12-30) */
  const [moodOpen, setMoodOpen] = useState(false);
  /** 땀샷 화면에서 칭찬을 못 본 사람에게 기분 화면에서 보여 줄 것. 봤으면 null */
  const [moodPraise, setMoodPraise] = useState<PraiseNote | null>(null);
  /** 포스터 배경이 될 내 땀샷 */
  const [resultPhotoUrl, setResultPhotoUrl] = useState<string | null>(null);

  /**
   * 강도 한 번으로 크루 피드 한마디까지 (2026-09-29 사용자 결정).
   * ⚠️ 이미 고른 한마디는 덮어쓰지 않는다. 건너뛰면(null) 아무것도 안 한다.
   * ⚠️ 저장 실패는 조용히 되돌린다 — 한마디 줄의 "기분 남기기"로 다시 고를 수 있다.
   */
  async function fillCaptionFromEffort(sessionId: string, effort: EffortLevel | null) {
    const next = captionForEffort(effort);
    if (next === null || resultCaption !== null) return;
    setResultCaption(next);
    try {
      await updateSessionCaption(sessionId, next);
    } catch {
      setResultCaption(null);
    }
  }
  /**
   * 따라하기로 담았을 때 **원본(친구)이 든 무게** — 참고 표시 전용 (2026-08-31).
   *
   * ⚠️ `LocalExercise`에 넣지 않는다. 그 타입은 `workout_plans.exercises`로
   *    직렬화되고 서버 RPC가 키 존재를 `?&`로 검사한다(0066·0069·0070·0073).
   *    화면에만 쓰는 값은 화면에만 둔다.
   */
  const [copyReference, setCopyReference] = useState<CopyReference[]>([]);
  /** 0kg 되묻기 — 열려 있는 질문과, 종목별로 이미 물어봤는지 */
  const [zeroWeightAsk, setZeroWeightAsk] = useState<{
    exKey: string;
    name: string;
  } | null>(null);
  const [zeroWeightAsked, setZeroWeightAsked] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [slotLimit, setSlotLimit] = useState(routineSlotLimit(1, []));
  const [nextSlotLevel, setNextSlotLevel] = useState<number | null>(null);
  const [result, setResult] = useState<CompletedResult | null>(null);
  const [xpEvents, setXpEvents] = useState<XpEvent[]>([]);
  const [xpDetailsOpen, setXpDetailsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 저장에 실패한 운동 — 그 운동을 다시 저장할 때까지 버튼이 "다시 저장"이다 */
  const [finishErrorId, setFinishErrorId] = useState<string | null>(null);
  const finishSaveError = finishErrorId !== null && finishErrorId === draft.sessionId;
  /** 안 한 세트가 있는데 끝내려 한다 — 앱 안에서 한 번 묻는다 */
  const [finishAsk, setFinishAsk] = useState<{ incomplete: number; withPhoto: boolean } | null>(null);
  /** Only server-confirmed newly earned colors trigger an overlay impact. */
  const [stampMoment, setStampMoment] = useState<{
    sessionId: string; dateKey: string; variant: StampVariant;
  } | null>(null);
  /** Preserve today's authoritative color even if the read-only calendar query fails. */
  const [resultStampAward, setResultStampAward] = useState<StampAward | null>(null);
  const finishRevealRef = useRef<(() => void) | null>(null);
  /**
   * 저장이 끝난 뒤, 도장보다 먼저 보여 주는 사진 찍기 화면 (2026-12-30).
   * 닫히면 `resume`이 원래 가던 길(도장 → 결과)을 잇는다. ref는 두 번 잇지 않게 하는 문이다.
   */
  const [photoPrompt, setPhotoPrompt] = useState<PhotoPromptMoment | null>(null);
  const photoPromptRef = useRef<PhotoPromptMoment | null>(null);
  /** 사진 화면에서 못 올린 사진 — 결과 화면이 이어받는다 */
  const [failedPhoto, setFailedPhoto] = useState<{ sessionId: string; attempt: PhotoAttempt } | null>(null);
  function closePhotoPrompt() {
    const moment = photoPromptRef.current;
    if (!moment) return;
    photoPromptRef.current = null;
    setPhotoPrompt(null);
    moment.resume();
  }
  const finishCamera = useFinishCamera((sessionId, answer) => {
    // 저장이 아직이면 답은 훅이 들고 있고, 저장이 끝난 `handleFinish`가 읽는다
    const moment = photoPromptRef.current;
    if (moment?.sessionId !== sessionId) return;
    if (answer === "none") {
      closePhotoPrompt(); // 찍다 말았다 — 또 조르지 않고 결과로 간다
      return;
    }
    const next = { ...moment, shot: answer };
    photoPromptRef.current = next;
    setPhotoPrompt(next);
  });
  /** 운동 중에 찍어 아직 올라가는 사진 수 */
  const pendingPhotosRef = useRef(0);
  const finishingRef = useRef(false); // 종료 재진입 방지
  const [loadingExerciseKey, setLoadingExerciseKey] = useState<string | null>(
    null,
  );
  const [toast, setToast] = useState<{ msg: string; action?: ToastAction } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 축하 화면 → 결과 화면 자동 전환 타이머 (B안). 언마운트·취소 시 반드시 끈다 */
  const autoFinishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const active = draft.sessionId !== null && draft.startedAtMs !== null;
  /*
    세트 시계의 주인 (2026-08-28).

    ⚠️ **이펙트로 초기화하지 않는다.** `setState`를 이펙트에서 부르면
    `react-hooks/set-state-in-effect`에 걸리고 연쇄 렌더가 난다. 대신 시계가
    **자기 세트를 들고 다니게** 해서, 초점이 옮겨가면 값 자체가 무효가 된다.

    안 그러면 1세트를 37초 버티고 넘어간 뒤 2세트 화면이 `00:37`부터 세기
    시작해서, 20초 버틴 2세트가 57초로 기록된다.
  */
  const setFocus = clampSetFocus(draft.exercises, focusPos);
  const timerFocusKey = timerKeyAt(draft.exercises, setFocus, active);
  /**
   * 이 시계에서 목표 비프를 이미 냈는가 — 안 두면 목표를 넘긴 뒤 매 초 운다.
   *
   * 되살린 시계가 이미 목표를 지났으면 **낸 것으로 치고 시작한다** (2026-09-23).
   * 화면을 켰을 뿐인데 "삐"가 나면 방금 목표에 닿은 것으로 오해한다.
   */
  const cardioAutoDeadlineRef = useRef<{ key: string; endsAtMs: number } | null>(null);
  const goalBeepedRef = useRef<string | null>(
    restoredTimer?.goalAlreadyPassed
      ? goalBeepKey(
          timerKeyAt(draft.exercises, restoredTimer),
          restoredTimer.startedAtMs,
        )
      : null,
  );
  /*
    지금 세션의 제안만 살아 있는 것으로 본다 (설계 2026-08-24 §2.4).

    ⚠️ **`handleFinish`·`handleCancel`에서 지우는 방식으로 바꾸지 마라.** 리셋
    경로는 지금도 둘이고 앞으로 더 늘 수 있다(자동 종료·세션 만료) — 한 군데를
    빠뜨리면 **다음 운동을 시작한 순간 지난 운동의 배너가 되살아난다.**
    세션 id를 대조하면 그 사고가 구조적으로 불가능하다.
    (effect에서 `setState`로 지우는 방법은 `react-hooks/set-state-in-effect`가 막는다.)
  */
  const liveSpreadOffer =
    spreadOffer && spreadOffer.sessionId === draft.sessionId
      ? spreadOffer
      : null;
  /*
    종목 이름 → **지난번 완료 세트들** (설계 2026-08-24 §3.9).

    ⚠️ **`sessionId`를 같이 든다.** 안 그러면 운동을 마치고 곧바로 같은 종목을
    다시 담았을 때, 방금 끝낸 세션을 뺀 옛 자료가 "지난번"으로 남는다.
    `liveSpreadOffer`와 같은 방식이다.

    ⚠️ **draft(localStorage)에 넣지 않는다.** 넣으면 draft 버전을 올려야 하고
    승격 코드가 는다. 새로고침 때 아래 effect가 다시 받는다.

    **없음(`Map`에 키 없음)과 빈 배열은 다르다.** 없음은 "아직 못 받았다"이고
    빈 배열은 "받아 봤는데 완료 기록이 없다(첫 기록)"이다. 이걸 합치면 자료가
    도착하기 전 한 순간 `첫 기록이에요`가 번쩍인다.
  */
  const [previousSets, setPreviousSets] = useState<{
    sessionId: string;
    byName: Map<string, PreviousSet[]>;
  } | null>(null);
  const previousByName =
    previousSets && previousSets.sessionId === draft.sessionId
      ? previousSets.byName
      : EMPTY_PREVIOUS;
  /** 이미 조회를 띄운 이름 — 같은 종목을 두 번 요청하지 않는다 */
  const previousRequested = useRef<{ sessionId: string | null; names: Set<string> }>(
    { sessionId: null, names: new Set() },
  );
  /**
   * 담긴 종목 이름들 — 배열은 렌더마다 새 참조라 의존성으로 못 쓴다.
   * ⚠️ 구분자로 이어 붙이지 마라. 종목 이름에 그 문자가 들어갈 수 있다.
   */
  const exerciseNamesKey = JSON.stringify(draft.exercises.map((ex) => ex.name));

  // Exercise rows are only saved when the workout finishes. Publish names
  // separately while active so crew can see what is being worked on.
  // Keep writes serialized: an earlier slow request must not overwrite a
  // later selection. Do not block the athlete's workout if social sync fails.
  const liveNamesSyncQueue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    const sessionId = draft.sessionId;
    if (!active || !sessionId) return;
    const names = Array.from(new Set(JSON.parse(exerciseNamesKey) as string[]))
      .map((name) => name.trim())
      .filter(Boolean);
    if (names.length === 0) return; // avoid erasing a snapshot on draft recovery

    const timer = setTimeout(() => {
      liveNamesSyncQueue.current = liveNamesSyncQueue.current
        .catch(() => undefined)
        .then(() => setLiveWorkoutExerciseNames(sessionId, names));
      void liveNamesSyncQueue.current.catch(() => undefined);
    }, 400);

    return () => clearTimeout(timer);
  }, [active, draft.sessionId, exerciseNamesKey]);

  /*
    운동 중인 종목들의 **지난번 완료 세트**를 받아 둔다 (설계 2026-08-24 §3.9).

    ⚠️ **호출 자리를 셋으로 나누지 마라.** 운동 시작·종목 추가/교체·새로고침 복구
    세 경우가 전부 "담긴 이름이 바뀌었다"로 같다. `handleStart`·`addPicked`·복구에
    각각 심으면 새 경로가 생길 때마다 빠뜨린다.

    ⚠️ **아직 안 받은 이름만 요청한다.** `getPreviousExerciseRecords`는 쿼리 2번으로
    이름 여러 개를 한 번에 처리하므로, 종목을 하나 더 담아도 그 하나만 나간다.

    ⚠️ **실패해도 운동을 막지 않는다.** 지난 기록은 참고지 필수가 아니다. 요청
    이력에서만 빼서 다음 기회에 다시 받는다.
  */
  useEffect(() => {
    const sessionId = draft.sessionId;
    if (!active || !sessionId) return;

    if (previousRequested.current.sessionId !== sessionId) {
      previousRequested.current = { sessionId, names: new Set() };
    }
    const requested = previousRequested.current.names;
    const names = Array.from(
      new Set((JSON.parse(exerciseNamesKey) as string[]).filter(Boolean)),
    ).filter((name) => !requested.has(name));
    if (names.length === 0) return;
    names.forEach((name) => requested.add(name));

    /*
      ⚠️ **`cancelled` 플래그를 도로 넣지 마라** (2026-08-24 개발 서버에서 잡음).

      처음엔 cleanup에서 `cancelled = true`로 결과를 버렸다. 그런데 이 effect는
      요청을 띄우기 **전에** 이름을 `requested`에 표시한다 — StrictMode가 개발에서
      effect를 두 번 실행하면 ① 1회차가 표시하고 fetch 시작 ② cleanup이 결과를
      버리도록 표시 ③ 2회차는 이미 표시돼 있어 건너뜀. **아무도 채우지 않는다.**
      새로고침으로 세션을 복구하면 지난 기록이 영영 안 떴다.

      버려도 안전한 이유가 없으니 그냥 받는다. 결과는 `sessionId`로 묶여 있고,
      화면은 `draft.sessionId`와 대조해서 쓴다(`previousByName`) — 옛 세션 응답이
      늦게 와도 화면에 못 들어간다.
    */
    void getPreviousExerciseRecords(userId, names, sessionId)
      .then((records) => {
        setPreviousSets((current) => {
          const byName =
            current && current.sessionId === sessionId
              ? new Map(current.byName)
              : new Map<string, PreviousSet[]>();
          for (const name of names) {
            // 기록이 없으면 **빈 배열**을 넣는다 — "못 받았다"와 구분해야
            // `첫 기록이에요`를 자료 도착 전에 띄우지 않는다
            byName.set(
              name,
              (records.get(name)?.sets ?? [])
                .filter((set) => set.isCompleted)
                .map((set) => ({
                  weightKg: set.weightKg,
                  reps: set.reps,
                  distanceKm: set.distanceKm,
                  durationMin: set.durationMin,
                })),
            );
          }
          return { sessionId, byName };
        });
      })
      .catch(() => {
        names.forEach((name) => requested.delete(name));
      });
  }, [active, draft.sessionId, exerciseNamesKey, userId]);

  const clearAutoFinish = useCallback(() => {
    if (autoFinishTimer.current) {
      clearTimeout(autoFinishTimer.current);
      autoFinishTimer.current = null;
    }
  }, []);

  /**
   * 하단 토스트. `action`이 있으면(실행 취소 등) 누를 시간을 주려고 더 오래 남긴다 (이슈 #33 TASK-04).
   */
  const showToast = useCallback((msg: string, action?: ToastAction) => {
    setToast({ msg, action });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), action ? 5000 : 2500);
  }, []);
  const {
    remainingSeconds: restRemaining,
    lastRestEndsAtMs,
    startRest,
    extendRest,
    adjustRest,
    stopRest,
    cancelRestForSource,
  } = useRestCountdown(active, () => {
    /**
     * 휴식이 끝난 순간 (2026-08-04, 사용자 신고로 추가).
     *
     * 담은 세트를 전부 끝냈으면 **인증 사진 화면으로 자연스럽게 넘어간다.**
     * 전에는 여기서 토스트만 띄웠고, 모드가 입력으로 되돌아가 이미 완료한
     * 세트가 `현재 세트 1 / 1`로 다시 떴다.
     *
     * ⚠️ 남은 세트가 있으면 절대 자동으로 끝내지 않는다. 미완료 0건일 때만이라
     * `handleFinish`의 확인창도 뜨지 않는다.
     */
    const pending = draftRef.current.exercises.reduce(
      (count, exercise) =>
        count + exercise.sets.filter((set) => !set.done).length,
      0,
    );
    if (shouldAutoFinishAfterRest({ pendingSetCount: pending })) {
      // `handleFinish`는 함수 선언이라 호이스팅되고, 훅이 최신 클로저를
      // ref로 잡으므로 여기서 바로 불러도 옛 상태를 보지 않는다.
      void handleFinish();
      return;
    }
    showToast("숨 돌렸죠? 다음 세트 갑니다 🔥");
  });

  // ── 무동작 감지 (설계 2026-08-01) ────────────────────────────────
  const handleIdleChange = useCallback(
    (next: IdleGuardSnapshot) => {
      setDraft((d) => ({ ...d, ...next }));
    },
    [setDraft],
  );
  const { paused, nowMs, markActivity, resumeFromPause, pauseManually, totalPausedSeconds } =
    useIdleGuard({
      active,
      guarded: shouldGuardIdle({
        exercises: draft.exercises,
        // 인터벌 **블록이 남아 있는 동안만** 끈다 (2026-09-29). 예전에는 인터벌
        // 세션 내내 껐는데, 이어하기는 사람이 세트를 누르는 일반 운동이다.
        // 음원이 도는 동안(`intervalPlaying`)도 끈다 — 앞 종목을 건너뛰고 인터벌을 시작해도
        // 화면을 안 만지는 것이 무동작 정지로 잡히면 안 된다 (2026-11-22)
        isTabata: intervalBlockPending(draft) || intervalPlaying,
      }),
      lastRestEndsAtMs,
      snapshot: {
        pausedSeconds: draft.pausedSeconds,
        pausedAtMs: draft.pausedAtMs,
        lastActivityMs: draft.lastActivityMs,
        pauseReason: draft.pauseReason,
      },
      onChange: handleIdleChange,
    });

  // 마지막 동작을 서버에 알린다 — 종료를 안 눌러도 규칙대로 닫히게 (0185)
  const closeBasis = useMemo(
    () => draftBasis({ draft, timer: timer ? loadSetTimer(userId) : null, lastRestEndsAtMs }),
    [draft, timer, userId, lastRestEndsAtMs],
  );
  useAutoCloseReport({ sessionId: autoClosed === null ? draft.sessionId : null, basis: closeBasis });

  // 화면을 떠나면 자동 전환 타이머를 끈다 — 남아 있으면 다른 탭에서 운동이 끝난다
  useEffect(() => clearAutoFinish, [clearAutoFinish]);

  // 자동 임시저장 (§10)
  useEffect(() => {
    saveDraft(userId, draft);
  }, [userId, draft]);

  // 카탈로그·크루·직전 볼륨 로드
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cat, groups, prev] = await Promise.all([
          getExerciseCatalog(),
          getMyGroups(),
          getLastCompletedWeightVolume(userId),
        ]);
        if (cancelled) return;
        catalogFreshRef.current = true;
        // 보관본과 같으면 그대로 둔다 — 새 배열로 바꾸면 목록을 쓰는 곳이 괜히 다시 돈다
        setCatalog((current) => (sameCatalog(current, cat) ? current : cat));
        saveCatalogCache(userId, cat);
        setGroupId(groups[0]?.id ?? null);
        setPrevVolume(prev);
      } catch {
        if (!cancelled) showToast("데이터를 불러오지 못했어요");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, showToast]);

  /**
   * 운동 탭 목록 = **오늘 계획 한 줄** (사용자 결정 2026-10-05).
   *
   * 신고: "달력에서 운동을 추가하면 운동 탭에서 안 보이고, 운동 탭에서 추가한 운동이
   * 달력에서 안 보인다." 운동 탭 목록은 이 폰(draft)에만, 달력은 DB 계획만 읽었고,
   * 운동 탭은 화면을 처음 열 때 계획을 **한 번 복사**해 올 뿐이었다(2026-08-12
   * 자동 담기). 달력에서 돌아올 때 다시 읽는 것도 인터벌 계획뿐이었다(2026-08-13).
   *
   * 이제 두 방향 모두 맞춘다.
   * - **읽기(pull)** — 화면을 처음 열 때, 그리고 달력에서 운동 탭으로 **돌아올 때마다**.
   *   달력이 고쳤으면 목록을 바꾸고, 지웠거나 옮겼으면 비우고, 빈 목록이면 오늘 계획을
   *   담는다. 판정은 `decidePlanPull`.
   * - **쓰기(push)** — 목록이 바뀌면 0.6초 모아서 계획에 쓴다. 묶인 계획이 없으면
   *   오늘 계획을 만든다. 판정은 `decidePlanPush`. 달력 탭을 누르면 기다리던 쓰기를
   *   **먼저 내보내고** 넘어간다 — 달력은 열 때 조회하므로 그 전에 써야 보인다.
   *
   * ⚠️ 읽기·쓰기를 **한 줄로 세운다**(`planSyncChainRef`). 만들기 둘이 겹치면 오늘
   *    계획이 둘 생기고, 쓰는 중에 읽으면 방금 쓴 것을 "달력이 고쳤다"로 읽는다.
   * ⚠️ 처음 읽기가 끝나기 전에는 쓰지 않는다(`planSyncReadyRef`). 다른 기기에서
   *    고친 계획을 이 폰의 옛 목록으로 덮게 된다.
   * ⚠️ 실패해도 조용히 지나간다. 계획을 못 맞춘 것이 기록 자체를 막으면 안 된다.
   */
  const planSyncMarkRef = useRef<PlanSyncMark | null | undefined>(undefined);
  const planSyncChainRef = useRef<Promise<void>>(Promise.resolve());
  const planSyncTimerRef = useRef<number | null>(null);
  const planSyncReadyRef = useRef(false);
  /**
   * 계획으로 운동을 시작하는 중 (`handleLoadPlan`의 `startNow`, 2026-10-13).
   * 그동안 pull은 목록에 손대지 않는다 — `decidePlanPull`의 `starting` 참조.
   */
  const startingPlanRef = useRef(false);
  /** 사용자가 누른 계획 불러오기가 도는 중 — 쓰기를 기다리는 1.5초 사이 두 번째 탭을 막는다 */
  const loadingPlanRef = useRef(false);

  function planSyncMark(): PlanSyncMark | null {
    if (planSyncMarkRef.current === undefined) {
      planSyncMarkRef.current = loadPlanSyncMark(userId);
    }
    return planSyncMarkRef.current;
  }

  function rememberPlanSync(mark: PlanSyncMark | null) {
    planSyncMarkRef.current = mark;
    savePlanSyncMark(userId, mark);
  }

  /** 인터벌 계획과 마지막으로 맞춘 표식 (이슈 #33) — 일반 계획 표식과 따로 둔다 */
  const intervalSyncMarkRef = useRef<PlanSyncMark | null | undefined>(undefined);
  function intervalSyncMark(): PlanSyncMark | null {
    if (intervalSyncMarkRef.current === undefined) {
      intervalSyncMarkRef.current = loadIntervalSyncMark(userId);
    }
    return intervalSyncMarkRef.current;
  }
  function rememberIntervalSync(mark: PlanSyncMark | null) {
    intervalSyncMarkRef.current = mark;
    saveIntervalSyncMark(userId, mark);
  }
  function syncMarks() {
    return { general: planSyncMark(), interval: intervalSyncMark() };
  }

  /**
   * 자동 저장 상태 (이슈 #33 TASK-03). **서버가 성공을 돌려준 뒤에만** `saved`다.
   * - `saving` 고친 것을 모으는 중(0.6초)이거나 서버에 쓰는 중 → "저장 중..."
   * - `offline` 연결이 없다 — 고친 값은 이 폰에 남아 있고 다시 연결되면 자동으로 쓴다
   * - `error` 서버가 거절했다 — 고친 값은 이 폰에 남아 있다. [다시 시도]
   */
  const [planSave, setPlanSave] = useState<PlanSaveState>("idle");
  const planSaveRef = useRef<PlanSaveState>("idle");
  function setPlanSaveState(next: PlanSaveState) {
    planSaveRef.current = next;
    setPlanSave(next);
  }
  /**
   * 서버 저장이 성공하면 띄울 안내 (TASK-04). 사용자 동작(인터벌 빼기·운동 추가·삭제)이 넣고,
   * 저장이 끝나면 꺼낸다. 한 번의 저장에 둘 이상 쌓였으면(연속 입력) 하나하나 띄우지 않고
   * 상단 저장 상태만 바꾼다.
   */
  const planNoticesRef = useRef<PlanNotice[]>([]);
  function queuePlanNotice(notice: PlanNotice) {
    planNoticesRef.current = [...planNoticesRef.current, notice];
  }

  function enqueuePlanSync(task: () => Promise<void>): Promise<void> {
    const next = planSyncChainRef.current.then(task).catch((error) => {
      console.warn("[plan-sync] 오늘 계획 맞추기 실패", error);
    });
    planSyncChainRef.current = next;
    return next;
  }

  /**
   * 목록을 오늘 계획에 쓴다 — 일반 계획(G)과 인터벌 계획(I)을 **각자의 출처에** (이슈 #33).
   *
   * 순서: ① 인터벌 계획 만들기·고치기 → ② 일반 계획 → ③ [빼기]한 인터벌 계획 지우기.
   * 더하는 쪽이 먼저, 지우는 쪽이 마지막이다. 인터벌을 뺄 때 I의 이어하기는 ②에서 G로 먼저
   * 옮겨 쓰고, 그게 성공한 뒤에야 ③이 I를 지운다. 어느 단계든 실패하면 거기서 멈추고 던진다 —
   * 남은 단계는 draft(이 폰 저장소)에 그대로 남아 다음 저장에서 다시 계산된다. 각 쓰기는 그 계획의
   * **전체 모습**을 쓰므로 여러 번 다시 해도 결과가 같다(부분 저장 뒤 복구).
   *
   * 돌려주는 값: 서버에 무엇이든 썼는가.
   */
  async function pushPlanNow(): Promise<boolean> {
    // 내 방법으로 고른 날은 오늘 계획에 합치지 않는다 (퀘스트·계획과 분리)
    if (isCustomListNow()) return false;
    let wrote = false;
    const intervalPush = decideIntervalPush(draftRef.current, intervalSyncMark());
    if (intervalPush.kind !== "none") {
      await pushIntervalNow(intervalPush);
      wrote = true;
    }
    if (await pushGeneralNow()) wrote = true;
    const removal = pendingIntervalRemoval(draftRef.current);
    if (removal) {
      await removeIntervalPlanNow(removal);
      wrote = true;
    }
    return wrote;
  }

  /** ① 인터벌 계획 만들기·고치기 */
  async function pushIntervalNow(push: Exclude<IntervalPush, { kind: "none" }>) {
    const minutes = asTabataMinutes(push.tabataMinutes);
    if (!minutes) return;
    const todayKey = dayKey(new Date(), resolveTimeZone());
    const json = intervalPayloadKey(minutes, push.exercises);
    if (push.kind === "create") {
      // 앞선 만들기가 성공했는데 연결만 잃었을 수 있다(응답 전에 화면을 떠남) — 같은 내용의 오늘
      // 인터벌 계획이 이미 있으면 그것을 잇는다. 안 그러면 다시 시도할 때마다 인터벌 카드가 하나씩 는다
      const existing = (await getWorkoutPlansByDate(userId, todayKey)).find(
        (plan) =>
          plan.tabataMinutes &&
          !plan.programEnrollmentId &&
          intervalPayloadKey(plan.tabataMinutes, plan.exercises) === json,
      );
      const plan =
        existing ??
        (await createWorkoutPlan({
          userId,
          planDate: todayKey,
          sourceSessionId: null,
          exercises: push.exercises,
          tabataMinutes: minutes,
        }));
      setDraft((current) => {
        if (current.tabataMinutes !== null && current.intervalPlanId === null) {
          return { ...current, intervalPlanId: plan.id };
        }
        // 만드는 사이에 블록을 뺐다 — 만든 계획을 지울 차례로 적는다(아무도 안 쓰는 카드를 남기지 않는다)
        return current.intervalRemovalPlanId ? current : { ...current, intervalRemovalPlanId: plan.id };
      });
      rememberIntervalSync({ planId: plan.id, updatedAt: plan.updatedAt, json });
      setTodayPlans((current) => [...current.filter((item) => item.id !== plan.id), plan]);
      return;
    }
    const known =
      todayPlansRef.current.find((plan) => plan.id === push.planId) ??
      (await getWorkoutPlanById(push.planId));
    if (!known || known.planDate !== todayKey || !known.tabataMinutes) {
      // 다른 기기·달력에서 지웠거나 옮겼다 — 지운 쪽이 이긴다(되살리지 않는다). 목록에서도 뺀다
      setDraft((current) =>
        current.intervalPlanId === push.planId ? withoutIntervalPart(current) : current,
      );
      rememberIntervalSync(null);
      showToast("달력에서 바뀐 인터벌 계획이라 목록에서 뺐어요");
      return;
    }
    const plan = await updateWorkoutPlan({
      planId: push.planId,
      // 넘기지 않으면 null로 덮인다 — 원본 세션 연결을 잃지 않는다
      sourceSessionId: known.sourceSessionId,
      exercises: push.exercises,
      tabataMinutes: minutes,
    });
    rememberIntervalSync({ planId: plan.id, updatedAt: plan.updatedAt, json });
    setTodayPlans((current) => current.map((item) => (item.id === plan.id ? plan : item)));
  }

  /** ③ [빼기]한 인터벌 계획 지우기 — 지난 계획 잠금(0116)은 기록으로 남는 것이라 끝난 것으로 본다 */
  async function removeIntervalPlanNow(planId: string) {
    try {
      await deleteWorkoutPlan(planId);
    } catch (error) {
      if (!isPastPlanLocked(error)) throw error;
    }
    setDraft((current) =>
      current.intervalRemovalPlanId === planId
        ? { ...current, intervalRemovalPlanId: null }
        : current,
    );
    if (intervalSyncMark()?.planId === planId) rememberIntervalSync(null);
    setTodayPlans((current) => current.filter((plan) => plan.id !== planId));
  }

  /** ② 일반 계획 — 목록의 일반 부분만 쓴다(`decideGeneralPush`). 썼으면 true */
  async function pushGeneralNow(): Promise<boolean> {
    const d = draftRef.current;
    const push = decideGeneralPush(d, planSyncMark());
    if (push.kind === "none") return false;
    if (push.kind === "create") {
      // 그날 일반 계획이 있으면 붙이고 없으면 만든다 (2026-10-13) — 예전엔 언제나
      // 새 행을 만들어, 달력에 계획이 둘이 되고 운동 탭은 하나만 보였다
      const result = await addToDayPlan({
        userId,
        planDate: dayKey(new Date(), resolveTimeZone()),
        sourceSessionId: d.sourceSessionId,
        exercises: push.exercises,
      });
      // 쓰는 사이에 달력에서 다른 계획을 불러왔으면 덮지 않는다
      if (draftRef.current.scheduledPlanId !== null) {
        if (result.created) await deleteWorkoutPlan(result.plan.id);
        return true;
      }
      if (result.overflowCount > 0) {
        showToast("한 계획에는 운동을 50개까지 담을 수 있어요");
      }
      // 새로 만들었어도 빈 이름·중복·50개 초과는 걸러져 들어간다. 그때는 목록도 계획과
      // 같게 바꾼다 — 목록에만 남은 종목은 달력에 없고, 다음 쓰기에서 또 걸러진다
      const dropped = result.skippedCount + result.overflowCount > 0;
      if (result.created && !dropped) {
        setDraft((current) => ({ ...current, scheduledPlanId: result.plan.id }));
        rememberPlanSync({
          planId: result.plan.id,
          updatedAt: result.plan.updatedAt,
          // 계획(DB에서 돌아온 값)이 아니라 목록 기준으로 적는다 — `decidePlanPush`는
          // 목록을 같은 함수로 바꿔 이 값과 비교한다. 다르면 곧바로 한 번 더 쓴다
          json: planExercisesKey(push.exercises),
        });
        setTodayPlans(result.dayPlans);
        return true;
      }
      // 합쳤다(또는 걸러졌다) — 목록의 **일반 부분**을 그 계획으로 바꾼다. 달력 오늘 칸과 같은 목록이 된다.
      // 인터벌 블록·I의 이어하기는 자리째 그대로 둔다(`replaceGeneralPart`, 이슈 #33)
      //
      // ⚠️ 쓰는 동안(왕복) 목록이 바뀌었으면 통째로 갈지 않는다. 그 사이 친 값이 사라지고
      //    카드가 다시 그려진다. 그렇다고 목록을 그대로 두면 다음 쓰기(update)가 목록만으로
      //    계획을 덮어, 합치기로 들어온 원래 계획 종목이 지워진다. 그래서 계획 위에 지금
      //    목록을 얹고(`listOverMergedPlan`), 표식은 **계획 기준**으로 적는다 — 얹은 목록이
      //    계획과 다르므로 0.6초 뒤 쓰기가 그것을 계획에 써서 둘을 같게 만든다
      const changedMeanwhile = draftRef.current.exercises !== d.exercises;
      const general = changedMeanwhile
        ? listOverMergedPlan(
            result.plan.exercises,
            splitQuestDraft(draftRef.current).general,
            (item) => toDraftExercises([item], localId)[0],
          )
        : toDraftExercises(result.plan.exercises, localId);
      setDraft((current) => ({
        ...replaceGeneralPart(current, general),
        scheduledPlanId: result.plan.id,
        sourceSessionId: result.plan.sourceSessionId,
      }));
      rememberPlanSync({
        planId: result.plan.id,
        updatedAt: result.plan.updatedAt,
        // 그대로 갈았으면 adopt·불러오기와 같이 담은 목록 기준 — 프로그램 반복 미리
        // 채움 때문에 계획과 다를 수 있다. 얹었으면 계획 기준(위 ⚠️)
        json: changedMeanwhile
          ? planExercisesKey(result.plan.exercises)
          : planExercisesKey(toPlanExercises(general)),
      });
      setTodayPlans(result.dayPlans);
      // 넘침 안내를 덮지 않는다 — 못 담은 것이 있다는 쪽이 더 알아야 할 일이다
      if (!result.created && result.overflowCount === 0) {
        showToast("오늘 계획에 합쳤어요");
      }
      return true;
    }
    if (push.kind === "update") {
      const plan = await updateWorkoutPlan({
        planId: push.planId,
        sourceSessionId: d.sourceSessionId,
        exercises: push.exercises,
        tabataMinutes: null,
      });
      rememberPlanSync({
        planId: plan.id,
        updatedAt: plan.updatedAt,
        json: planExercisesKey(push.exercises),
      });
      setTodayPlans((current) => current.map((item) => (item.id === plan.id ? plan : item)));
      return true;
    }
    await deleteWorkoutPlan(push.planId);
    // 일반 부분이 비었을 때만 묶음을 푼다 — 인터벌 부분은 남아 있을 수 있다(이슈 #33)
    setDraft((current) =>
      current.scheduledPlanId === push.planId && splitQuestDraft(current).general.length === 0
        ? { ...current, scheduledPlanId: null, sourceSessionId: null }
        : current,
    );
    rememberPlanSync(null);
    // 지운 계획을 화면에서도 바로 뺀다 — 안 빼면 "목록은 비었는데 달력에 계획이 있는 날"
    // (`emptyListPlan`)로 읽혀 방금 지운 계획이 퀘스트 카드로 되살아나 보인다 (T18)
    setTodayPlans((current) => current.filter((plan) => plan.id !== push.planId));
    return true;
  }

  /**
   * 저장 상태를 함께 관리하는 쓰기 — 동기화 줄에는 이것을 세운다 (이슈 #33 TASK-03·04).
   * 실패는 다시 던진다(줄이 경고로 남긴다). 고친 값은 draft에 남아 있으니 잃는 것이 없다.
   */
  async function pushPlanTracked(): Promise<void> {
    const before = planSaveRef.current;
    const notices = planNoticesRef.current;
    planNoticesRef.current = [];
    if (isCustomListNow() || !hasPendingPlanWrites(draftRef.current, syncMarks())) {
      // 계획에 쓸 것이 없다 — 앱이 담아 준 제안·내 방법 목록처럼 이 폰 목록만 바뀐 경우
      if (before === "saving") setPlanSaveState("idle");
      showLocalNotice(notices);
      return;
    }
    setPlanSaveState(isOffline() ? "offline" : "saving");
    let wrote = false;
    try {
      wrote = await pushPlanNow();
    } catch (error) {
      const offline = isOffline() || isNetworkFailure(error);
      setPlanSaveState(offline ? "offline" : "error");
      if (!offline && before !== "error") {
        showToast("변경 사항을 저장하지 못했어요. 다시 시도해 주세요.");
      }
      throw error;
    }
    if (!hasPendingPlanWrites(draftRef.current, syncMarks())) {
      setPlanSaveState(wrote || before !== "idle" ? "saved" : "idle");
    } else if (planSyncTimerRef.current === null && wrote) {
      // 쓰는 사이에 남은 것이 생겼는데 기다리는 쓰기가 없다 — 한 번 더 쓴다
      setPlanSaveState("saving");
      schedulePlanPush();
    } else if (planSyncTimerRef.current === null) {
      // 쓸 수 없는 모양(값이 깨짐 등)이라 아무것도 못 썼다 — 저장됐다고 말하지 않는다
      setPlanSaveState("idle");
    }
    if (!wrote) return;
    if (notices.length === 1) {
      const [notice] = notices;
      showToast(notice.message, notice.undo ? { label: "실행 취소", onClick: notice.undo } : undefined);
    } else if (before === "error" || before === "offline") {
      showToast("오늘 운동 계획이 저장됐어요.");
    }
  }

  /** 계획에 쓸 것이 없을 때의 안내 — 지운 것은 여전히 되돌릴 수 있다 */
  function showLocalNotice(notices: PlanNotice[]) {
    if (notices.length !== 1) return;
    const [notice] = notices;
    if (!notice.localMessage) return;
    showToast(
      notice.localMessage,
      notice.undo ? { label: "실행 취소", onClick: notice.undo } : undefined,
    );
  }

  /** 0.6초 모아서 쓴다 — 무게·반복을 칠 때마다 쓰지 않게 */
  function schedulePlanPush() {
    if (planSyncTimerRef.current !== null) {
      window.clearTimeout(planSyncTimerRef.current);
    }
    planSyncTimerRef.current = window.setTimeout(() => {
      planSyncTimerRef.current = null;
      void enqueuePlanSync(pushPlanTracked);
    }, PLAN_PUSH_DEBOUNCE_MS);
  }

  /** 기다리던 쓰기를 지금 내보내고, 줄에 선 것이 다 끝날 때까지 기다린다 */
  function flushPlanSync(): Promise<void> {
    if (planSyncTimerRef.current !== null) {
      window.clearTimeout(planSyncTimerRef.current);
      planSyncTimerRef.current = null;
      void enqueuePlanSync(pushPlanTracked);
    } else if (
      planSyncReadyRef.current &&
      pendingIntervalRemoval(draftRef.current) !== null
    ) {
      // 기다리는 쓰기는 없지만 못 끝낸 인터벌 지우기가 남았다(오프라인 등) — 지금 다시 시도한다
      void enqueuePlanSync(pushPlanTracked);
    }
    return planSyncChainRef.current;
  }

  /**
   * `flushPlanSync`를 1.5초까지만 기다린다 — 사용자가 누른 자리(달력 탭·계획 불러오기)용.
   * 네트워크가 늦어도 버튼이 멈춰 보이면 사용자는 안 눌린 줄 안다. 시간이 지나도
   * 쓰기는 줄에서 계속 돈다 — 기다리기만 그만둔다.
   * ⚠️ 동기화 줄 안에서는 부르지 않는다 — 1.5초마다 교착을 빠져나올 뿐 같은 문제다.
   */
  function flushPlanSyncBounded(): Promise<void> {
    return Promise.race([
      flushPlanSync(),
      new Promise<void>((resolve) =>
        window.setTimeout(resolve, PLAN_FLUSH_WAIT_MS),
      ),
    ]);
  }

  async function pullPlanNow() {
    const todayKey = dayKey(new Date(), resolveTimeZone());
    // 오늘 일반 계획이 둘 이상이면 먼저 하나로 합친다 (2026-10-13 이전에 생긴 중복)
    const todayPlans = await consolidateDayPlans(userId, todayKey);
    setTodayPlanExists(todayPlans.length > 0);
    setTodayPlans(todayPlans);

    // 내 방법으로 고른 날은 계획을 목록에 다시 채우지 않는다 — 카드(`todayPlans`)만 갱신했다
    if (isCustomListNow()) return;

    // 이 기능 전에 담긴 목록(옛 draft)이 오늘 인터벌 계획의 온전한 복사본이면 연결한다 (이슈 #33).
    // 이 폰에 남아 있던 "인터벌을 지워도 되살아나는" 목록이 여기서 출처를 얻는다
    const link = inferIntervalLink(draftRef.current, todayPlans);
    if (link && link.plan.tabataMinutes) {
      setDraft((current) => ({
        ...current,
        intervalPlanId: link.plan.id,
        intervalFollowUpKeys: link.followUpKeys,
        // 인터벌 계획 자체에 묶였던 옛 목록이면 묶음을 푼다 — 일반 부분은 일반 계획으로 간다
        scheduledPlanId:
          current.scheduledPlanId === link.plan.id ? null : current.scheduledPlanId,
      }));
      rememberIntervalSync({
        planId: link.plan.id,
        updatedAt: link.plan.updatedAt,
        json: intervalPayloadKey(link.plan.tabataMinutes, link.plan.exercises),
      });
    }

    // 연결된 인터벌 계획 — 다른 기기·달력이 지웠거나 고쳤는가
    const linked = draftRef.current.intervalPlanId;
    if (linked && draftRef.current.tabataMinutes !== null) {
      const intervalPlan =
        todayPlans.find((plan) => plan.id === linked) ?? (await getWorkoutPlanById(linked));
      const intervalPull = decideIntervalPull({
        draft: draftRef.current,
        todayKey,
        plan: intervalPlan,
        mark: intervalSyncMark(),
        starting: startingPlanRef.current,
      });
      if (intervalPull.kind === "dropped") {
        setDraft((current) => withoutIntervalPart(current));
        rememberIntervalSync(null);
        showToast("달력에서 바뀐 인터벌 계획이라 목록에서 뺐어요");
      } else if (intervalPull.kind === "adopt" && intervalPull.plan.tabataMinutes) {
        adoptIntervalPlan(intervalPull.plan);
      }
    }

    const d = draftRef.current;
    const generalPlanId = d.scheduledPlanId;
    const bound = generalPlanId
      ? (todayPlans.find((plan) => plan.id === generalPlanId) ??
        (await getWorkoutPlanById(generalPlanId)))
      : null;

    const pull = decideGeneralPull({
      draft: d,
      todayKey,
      // [빼기]한 인터벌 계획은 이미 없는 것으로 본다
      todayPlans: todayPlans.filter((plan) => plan.id !== pendingIntervalRemoval(d)),
      bound,
      mark: planSyncMark(),
      // 위 조회를 기다리는 사이에 시작이 걸렸을 수 있다 — 판정 직전에 읽는다.
      // 카드(`todayPlans`)는 위에서 이미 갈았다 — 시작 중이어도 카드는 최신이어야 한다
      starting: startingPlanRef.current,
    });
    const withInterval = d.tabataMinutes !== null;
    if (pull.kind === "adopt") {
      const exercises = toDraftExercises(pull.plan.exercises, localId);
      setDraft((current) => ({
        ...replaceGeneralPart(current, exercises),
        sourceSessionId: pull.plan.sourceSessionId,
        suggestedForDayKey: null,
      }));
      rememberPlanSync({
        planId: pull.plan.id,
        updatedAt: pull.plan.updatedAt,
        // 담은 목록 기준으로 적는다 — 프로그램 반복 미리 채움 때문에 계획과 다를 수
        // 있는데, 계획 기준으로 적으면 그 차이 때문에 곧바로 한 번 더 쓴다
        json: planExercisesKey(toPlanExercises(exercises)),
      });
      showToast("달력에서 고친 계획을 반영했어요");
      return;
    }
    if (pull.kind === "clear") {
      setDraft((current) =>
        withInterval
          ? // 인터벌 부분은 남긴다 — 일반 계획만 지워졌다 (이슈 #33)
            {
              ...replaceGeneralPart(current, []),
              scheduledPlanId: null,
              sourceSessionId: null,
              effortMessage: null,
            }
          : {
              ...current,
              exercises: [],
              scheduledPlanId: null,
              sourceSessionId: null,
              effortMessage: null,
              program: null,
            },
      );
      rememberPlanSync(null);
      // `special`(시작 전 목록이 인터벌·프로그램 계획에 묶여 있음)은 알리지 않는다 —
      // 그 계획은 위 카드로 그대로 보인다
      if (pull.next) {
        await handleLoadPlan(pull.next, { fromSync: true });
      } else if (pull.reason === "deleted") {
        showToast("달력에서 지운 계획이라 운동 목록을 비웠어요");
      } else if (pull.reason === "moved") {
        showToast("다른 날로 옮긴 계획이라 운동 목록에서 뺐어요");
      }
      return;
    }
    if (pull.kind === "load") await handleLoadPlan(pull.plan, { fromSync: true });
    // 앱이 담아 준 제안 대신 오늘 달력 계획을 퀘스트로 (2026-11-26) — `loadPlanNow`가 목록을
    // 계획으로 통째로 갈고 제안 표식(`suggestedForDayKey`)을 지운다
    if (pull.kind === "swap") {
      const ok = await handleLoadPlan(pull.plan, { fromSync: true });
      if (ok) showToast("오늘 달력 계획으로 퀘스트를 바꿨어요");
    }
    // 연결 없이 직접 담은 목록 — 오늘 계획에 합친다 (push의 create가 그 일을 한다).
    // ⚠️ 직접 부른다 — pull은 이미 `enqueuePlanSync` 줄 안에서 돈다. 다시 줄에
    //    세우면 자기 뒤에 서서 교착한다
    // ⚠️ 쓰기 실패는 여기서 삼킨다. 처음 읽기에서 던지면 `planSyncReadyRef`가 영영 안
    //    서서, 그 뒤로 목록을 고쳐도 계획에 쓰지 않는다. 목록은 그대로 남고, 다음
    //    0.6초 쓰기나 다음 읽기가 다시 합친다
    if (pull.kind === "absorb") {
      try {
        await pushPlanTracked();
      } catch (error) {
        console.warn("[plan-sync] 직접 담은 목록을 오늘 계획에 합치지 못했어요", error);
      }
    }
  }

  /** 다른 기기·달력이 고친 인터벌 계획으로 목록의 인터벌 부분을 갈아 끼운다 */
  function adoptIntervalPlan(plan: WorkoutPlan) {
    const minutes = asTabataMinutes(plan.tabataMinutes);
    if (!minutes) return;
    const { block, followUps } = splitIntervalPlan(plan.exercises);
    const picked = tabataPickFromNames(
      block.map((exercise) => exercise.name),
      catalog,
    );
    // 종목을 못 찾으면 갈아 끼우지 않는다 — 블록이 깨진다. 다음 저장이 이 폰 목록으로 맞춘다
    if (picked.length !== TABATA_EXERCISE_COUNT) return;
    const next = replaceIntervalPart(draftRef.current, {
      tabataMinutes: minutes,
      block: tabataDraftExercises(picked, localId, minutes),
      followUps: toDraftExercises(followUps, localId),
    });
    setDraft(next);
    const payload = intervalPayload(next);
    rememberIntervalSync({
      planId: plan.id,
      updatedAt: plan.updatedAt,
      json: payload
        ? intervalPayloadKey(payload.tabataMinutes, payload.exercises)
        : intervalPayloadKey(minutes, plan.exercises),
    });
    showToast("달력에서 고친 인터벌 계획을 반영했어요");
  }

  // 처음 읽기 — 종목 목록(catalog)이 온 뒤 한 번. 이 플래그가 서면
  // `applySuggestion`이 종목을 고를 수 있다는 뜻이기도 하다.
  const autoLoadTriedRef = useRef(false);
  const firstPullRunningRef = useRef(false);

  /**
   * 처음 읽기. 성공해야 동기화가 선다(`planSyncReadyRef`).
   *
   * ⚠️ 실패하면 **다시 시도할 수 있어야 한다** (2026-10-14 신고). 예전엔 처음 한 번만
   *    돌았다 — 읽기가 실패하면(그날 계획 행 하나를 못 읽는 등) 준비 플래그가 영영 안
   *    서서 탭을 오가도, 앱을 내렸다 올려도 다시 읽지 않았다. 달력은 열 때마다 새로
   *    읽어 회복되는데, 운동 탭은 앱을 완전히 끄기 전까지 오늘 계획이 비어 있었다.
   */
  function runFirstPull() {
    if (firstPullRunningRef.current) return;
    firstPullRunningRef.current = true;
    void enqueuePlanSync(async () => {
      try {
        await pullPlanNow();
        setPlansReady(true);
        planSyncReadyRef.current = true;
        // 앱을 다시 열었는데 지난번에 못 쓴 것이 남아 있으면(오프라인·강제 종료) 바로 다시 쓴다 (이슈 #33 T03·T08).
        // 예전엔 목록을 한 번 더 고쳐야 쓰기가 돌았다. 읽기는 이 폰에 안 보낸 수정을 덮지 않는다(`decideGeneralPull`)
        if (hasPendingPlanWrites(draftRef.current, syncMarks())) {
          void enqueuePlanSync(pushPlanTracked);
        }
      } finally {
        firstPullRunningRef.current = false;
      }
    });
  }

  useEffect(() => {
    if (autoLoadTriedRef.current || catalog.length === 0) return;
    autoLoadTriedRef.current = true;
    runFirstPull();
    // pullPlanNow는 렌더마다 새로 만들어진다. 한 번만 시도하도록 ref로 막는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, catalog.length]);

  /** 운동 탭이 보일 때 오늘 계획을 다시 맞춘다 — 처음 읽기가 실패했으면 그것부터 */
  function repullPlans() {
    if (!autoLoadTriedRef.current) return;
    if (planSyncReadyRef.current) {
      void enqueuePlanSync(pullPlanNow);
      // 못 쓴 것이 남아 있으면(오프라인·실패, 앱을 다시 띄움) 읽은 뒤 다시 쓴다.
      // 읽기는 이 폰에 안 보낸 수정을 덮지 않는다(`decideGeneralPull`) — 그래서 순서가 읽기 → 쓰기다
      if (hasPendingPlanWrites(draftRef.current, syncMarks())) {
        void enqueuePlanSync(pushPlanTracked);
      }
    } else runFirstPull();
  }

  // 달력에서 운동 탭으로 돌아올 때마다 다시 읽는다 (예전엔 인터벌 계획만 읽었다).
  // ⚠️ 조회는 사용자가 탭을 누르거나 앱을 다시 띄울 때만 돈다 — 주기 실행이 아니다.
  useEffect(() => {
    if (subTab !== "workout") return;
    repullPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  // 앱을 내렸다가 다시 띄울 때도 다시 읽는다 (2026-10-14). 홈 화면 앱은 며칠씩 메모리에
  // 남아, 그 사이 날이 바뀌거나 달력·다른 기기에서 계획이 바뀌어도 운동 탭이 몰랐다
  // 리스너가 처음 렌더의 함수를 붙잡지 않게 최신 것을 담아 둔다
  const repullRef = useRef<() => void>(() => {});
  useEffect(() => {
    repullRef.current = repullPlans;
  });
  useEffect(() => {
    if (subTab !== "workout") return;
    const onShow = () => {
      if (document.visibilityState === "visible") repullRef.current();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [subTab]);

  // 목록이 바뀌면 0.6초 모아서 쓴다 — 무게·반복을 칠 때마다 쓰지 않게.
  // 쓸 것이 생겼으면 그 자리에서 "저장 중..."으로 바꾼다 — 저장 완료는 서버가 답한 뒤에만 (TASK-03)
  useEffect(() => {
    if (!planSyncReadyRef.current) return;
    if (!isCustomListNow() && hasPendingPlanWrites(draft, syncMarks())) {
      // 이펙트 안에서 바로 상태를 바꾸지 않는다(연쇄 렌더) — 다음 틱에 바꾼다
      queueMicrotask(() => setPlanSaveState(isOffline() ? "offline" : "saving"));
    }
    schedulePlanPush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  // 다시 연결되면 못 쓴 것을 자동으로 다시 쓴다 (T08). 끊기면 "저장 대기 중"으로 바꾼다 (T07)
  const retryPlanSyncRef = useRef<() => void>(() => {});
  useEffect(() => {
    retryPlanSyncRef.current = () => {
      if (!planSyncReadyRef.current) return;
      void enqueuePlanSync(pushPlanTracked);
    };
  });
  useEffect(() => {
    const onOnline = () => {
      if (planSaveRef.current === "offline" || planSaveRef.current === "error") {
        retryPlanSyncRef.current();
      }
    };
    const onOffline = () => {
      if (planSaveRef.current === "saving") setPlanSaveState("offline");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // 다른 하단 탭으로 떠나거나 앱을 내릴 때 기다리던 쓰기를 버리지 않는다
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushPlanSync();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flushPlanSync();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * 이력이 있는 사용자인가 (2026-08-06) — 빈 화면의 보조 CTA 노출 판정.
   *
   * `head: true` 개수 질의라 행을 하나도 안 받는다. 실패하면 `false`로 남긴다 —
   * 못 읽었을 때 버튼을 띄우면 눌러도 빈 목록이 나온다.
   */
  //
  // 다섯 조회를 **한꺼번에** 보낸다 (2026-11-29). 예전엔 하나가 끝나야 다음 것을 보내서
  // 가장 느린 것 하나가 아니라 다섯의 합만큼 걸렸다. 서로의 값을 쓰지 않으므로 순서가 필요 없다.
  // 각자 끝나는 대로 자기 카드만 채우고, 하나가 실패해도 나머지는 그대로다.
  useEffect(() => {
    let cancelled = false;
    const history = hasCompletedHistory(userId)
      .then((has) => {
        if (!cancelled) setHasHistory(has);
      })
      .catch(() => {
        // 기록 자체는 막지 않는다
      });
    // ⚠️ 실패하면 `null`로 남긴다 — 카드만 안 그린다. 기록은 그대로 된다.
    getCompletedSessionMinutes(userId)
      .then((rows) => {
        if (!cancelled) setSessionMinutes(rows);
      })
      .catch(() => {
        // 카드가 안 뜰 뿐이다
      });
    getMyBadgeMetrics()
      .then((m) => {
        if (!cancelled)
          setCumulative({
            totalMinutes: m.total_minutes,
            volumeKg: m.weight_volume_kg,
            distanceMeters: m.cardio_distance_m,
          });
      })
      .catch(() => {
        // 누적 카드만 안 뜬다
      });
    getTodayCompletedSessions(userId, new Date(), resolveTimeZone())
      .then((today) => {
        if (!cancelled) setTodaySessions(today);
      })
      .catch(() => {
        // 오늘 한 운동 목록만 안 뜬다
      });
    // ⚠️ 제안 판단(`pickSuggestionKindWhenReady`)은 `hasHistory`도 읽는다. 예전엔 줄 서서 돌아
    //    `hasHistory`가 언제나 먼저 섰다. 동시에 보내면 그 순서가 사라지므로 **이력 조회가
    //    끝난 뒤에** 문을 연다 — 먼저 열면 이력 있는 사람에게 첫 방문 제안이 뜬다.
    //    이력 조회가 실패해도 예전처럼 `false`로 두고 연다.
    Promise.all([getSuggestionFacts(userId), history])
      .then(([facts]) => {
        if (cancelled) return;
        setDidWorkoutToday(facts.didWorkoutToday);
        setLastSessionWasInterval(facts.lastSessionWasInterval);
        setSignedUpDayKey(facts.signedUpDayKey);
        // ⚠️ 세 값을 **다 세운 뒤에** 연다. 먼저 열면 반쯤 채워진 상태로 판단한다.
        setFactsReady(true);
      })
      .catch(() => {
        // 못 읽으면 제안이 안 뜰 뿐이다 — 기록은 그대로 된다
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /**
   * 내 루틴 + 슬롯 한도 (0056).
   *
   * 한도는 `level_definitions`(보상 표)와 현재 레벨로 계산한다 — 레벨 12·27을
   * 코드에 박지 않는다. 서버 트리거도 같은 표를 읽으므로 화면과 서버가
   * 갈라지지 않는다. 조회에 실패해도 루틴 기능만 조용히 비고 기록은 막지 않는다.
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [mine, rewards, progress] = await Promise.all([
          getMyRoutines(userId),
          getLevelRewards(),
          getProgressSummary(),
        ]);
        if (cancelled) return;
        const level = progress.currentLevel;
        setRoutines(mine);
        setSlotLimit(routineSlotLimit(level, rewards));
        setNextSlotLevel(nextRoutineSlotLevel(level, rewards));
      } catch {
        // 0056 적용 전이면 테이블이 없어 실패한다. routines를 null로 남겨
        // 루틴 탭·저장 버튼을 아예 감춘다 — 기록 자체는 막지 않는다.
        if (!cancelled) setRoutines(null);
      } finally {
        if (!cancelled) setRoutinesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /**
   * 진행 중인 챌린지에서 내 목표가 덮는 분류 (2026-08-04, 사용자 요청).
   *
   * 신고 0783ca35는 목표가 맨몸·유산소뿐인데 웨이트 스쿼트를 100회 기록하고서야
   * 챌린지 %가 안 오른다는 걸 알았다. 피커가 고르는 자리에서 말해 주려면
   * 여기서 미리 목표를 읽어 둬야 한다.
   *
   * 실패하면 null로 남긴다 — 모를 때 경고하면 멀쩡한 운동을 말리게 된다.
   */
  useEffect(() => {
    let cancelled = false;
    let loadGeneration = 0;
    const loadContexts = async () => {
      const generation = ++loadGeneration;
      try {
        const mine = await getMyChallenges(userId);
        const active = mine.filter(
          (c) => c.status === "active" && c.myStatus === "joined",
        );
        const loaded = await Promise.allSettled(
          active.map(async (challenge): Promise<ActiveChallengeContext> => ({
            id: challenge.id,
            name: challenge.name,
            startDate: challenge.start_date,
            endDate: challenge.end_date,
            photoRequired: Boolean(challenge.photo_required),
            liveRanking: challenge.live_ranking === true,
            together: isTogetherChallenge(challenge),
            paceLimit: challenge.pace_limit_seconds ?? null,
            goals: (await getChallengeGoals(challenge.id)).filter((g) => g.user_id === userId),
          })),
        );
        if (cancelled || generation !== loadGeneration) return;
        const contexts = loaded
          .filter((entry): entry is PromiseFulfilledResult<ActiveChallengeContext> => entry.status === "fulfilled")
          .map((entry) => entry.value);
        setActiveChallengeContexts(contexts);
        setUpcomingRoom(
          upcomingPhotoRoom(
            mine.map((c) => ({
              status: c.status,
              myStatus: c.myStatus,
              photoRequired: Boolean(c.photo_required),
              together: isTogetherChallenge(c),
              startDate: c.start_date,
              paceLimit: c.pace_limit_seconds ?? null,
            })),
          ),
        );
        // 일부라도 못 읽었으면 "챌린지 없음"으로 단정하지 않는다
        setChallengeLoaded(!loaded.some((entry) => entry.status === "rejected"));
        // Keep the picker/category warnings aware of every joined active challenge.
        setChallengeGoals(loaded.some((entry) => entry.status === "rejected") || contexts.length === 0 ? null : contexts.flatMap((c) => c.goals));
        // Legacy calendar indicator: true if any active challenge needs photo proof.
        setChallengePhotoRequired(contexts.some((c) => c.photoRequired));
      } catch {
        // 챌린지가 없거나 못 읽어도 기록은 그대로 돼야 한다
      }
    };
    // 앱으로 돌아오면 `focus`와 `visibilitychange`가 거의 동시에 둘 다 온다 — 예전엔 한 번 돌아올 때
    // 챌린지 목록 + 챌린지마다 목표를 **두 벌** 읽었다 (2026-11-29). 둘 중 하나만 오는 환경
    // (데스크톱 창 전환 = focus만, 홈 화면 앱 = visibility만)도 있어 리스너는 둘 다 두고,
    // 2초 안에 다시 온 요청만 합친다. 처음 읽기는 언제나 간다.
    let lastLoadStartMs = Number.NEGATIVE_INFINITY;
    const requestLoad = () => {
      const now = Date.now();
      if (now - lastLoadStartMs < CHALLENGE_RELOAD_COALESCE_MS) return;
      lastLoadStartMs = now;
      void loadContexts();
    };
    const onVisible = () => { if (document.visibilityState === "visible") requestLoad(); };
    const onFocus = () => { requestLoad(); };
    requestLoad();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  /**
   * 세션 상태 대사(對査): 로컬 draft ↔ 서버 상태 (§10 복구). 무엇을 할지는 `restoreAction`이 정한다.
   *
   * ⚠️ **서버를 못 읽으면 아무것도 비우지 않는다** — 헬스장에서 통신이 끊긴 채 열면 기록이 사라진다.
   */
  const reconcilingRef = useRef<Promise<void> | null>(null);
  const reconcile = useCallback(
    (returning: boolean): Promise<void> => {
      // 끝내는 중에는 서버가 이미 `completed`라 여기서 비우면 완료 화면이 사라진다
      const settling = () =>
        finishingRef.current || photoPromptRef.current !== null || finishRevealRef.current !== null;
      const run = async () => {
        // 확인받는 중이다 — 여기서 다시 열거나 비우면 보고 있는 화면과 서버가 어긋난다
        if (settling() || autoClosedRef.current !== null) return;
        const local = returning ? draftRef.current : loadDraft(userId);
        if (!local.sessionId) {
          if (returning) return;
          const s = await getMyActiveSession(userId).catch(() => null);
          if (!s?.started_at || draftRef.current.sessionId) return;
          // 챌린지 화면에서 시작한 달리기다 — 빈 운동으로 이어받지 않는다. 위의 달리기 카드가 이어 보여 준다
          if (isRunSession(userId, s.id)) return;
          const startedAtMs = new Date(s.started_at).getTime();
          setDraft((d) => ({ ...d, sessionId: s.id, startedAtMs }));
          showToast("진행 중이던 운동을 이어서 기록해요");
          return;
        }
        // 시작을 누르는 중이다 — 서버는 아직 `draft`라 시작 시각을 지우게 된다
        if (returning && local.startedAtMs === null) return;
        let session: WorkoutSession | null;
        try {
          session = await getSessionById(local.sessionId);
        } catch {
          return;
        }
        const current = draftRef.current;
        if (settling() || current.sessionId !== local.sessionId) return;
        // 로그인이 잠깐 풀려도 "없음"으로 온다 — 돌아올 때마다 묻는 쪽에서는 믿지 않는다
        if (returning && session === null) return;

        const action = restoreAction({
          session,
          hasLocalRecord: hasLocalRecord(current),
          basis: draftBasis({ draft: current, timer: loadSetTimer(userId), lastRestEndsAtMs: null }),
          nowMs: Date.now(),
        });
        const resumeAt = (s: WorkoutSession | null) => {
          if (!s?.started_at) return;
          const startedAtMs = new Date(s.started_at).getTime();
          setDraft((d) => (d.startedAtMs === startedAtMs ? d : { ...d, startedAtMs }));
        };
        if (action === "to-draft") {
          setDraft((d) => ({ ...d, startedAtMs: null }));
        } else if (action === "clear") {
          // 다른 기기에서 완료·취소됐거나 삭제됨
          setDraft((d) => emptyDraft(d.restSeconds));
          if (isAutoClosed(session)) showToast("종료를 안 눌러서 자동으로 닫았어요");
        } else if (action === "confirm") {
          resumeAt(session);
          setAutoClosed("asking");
        } else if (action === "reopen") {
          try {
            resumeAt(await reopenAutoClosedWorkout(local.sessionId));
          } catch (error) {
            // 다른 기기에서 새 운동을 시작했다 — 이어 갈 수 없으니 기록만 확인받는다
            if (errorText(error).includes("active_session_exists")) setAutoClosed("asking");
          }
        } else {
          resumeAt(session);
          if (checkRequestedRef.current) setStillGoing(true);
        }
      };
      reconcilingRef.current ??= run().finally(() => {
        reconcilingRef.current = null;
        checkRequestedRef.current = false;
      });
      return reconcilingRef.current;
    },
    [userId, showToast, setDraft],
  );
  useEffect(() => {
    void reconcile(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reconcile(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reconcile]);

  // 경과 시간 틱은 useIdleGuard가 함께 돌린다 (nowMs) — 인터벌을 둘로 두지 않는다.

  const updateExercise = useCallback(
    (key: string, updater: (ex: LocalExercise) => LocalExercise) => {
      markActivity();
      setDraft((d) => ({
        ...d,
        exercises: d.exercises.map((ex) => (ex.key === key ? updater(ex) : ex)),
      }));
    },
    [markActivity, setDraft],
  );

  /**
   * 운동 중 **종목 바꾸기** — 피커에서 고른 첫 종목으로 갈아 끼운다 (2026-08-09).
   *
   * `replaceTargetKey`가 있으면 `addExercises`가 추가 대신 교체로 흐른다. 피커를
   * 한 벌만 쓰기 위한 장치다 — 교체 전용 피커를 따로 만들면 검색·필터·커스텀
   * 종목 만들기가 두 벌이 되어 시간이 지나며 갈린다.
   *
   * ⚠️ 여러 개를 골라도 **첫 번째만** 쓴다. 한 종목을 다른 한 종목으로 바꾸는
   * 것이 요구다 — 나머지를 뒤에 덧붙이면 "바꾸기"가 "바꾸고 추가하기"가 된다.
   */
  function replaceFocusedExercise(
    item: CatalogExercise,
    template: LocalSet[],
  ): boolean {
    const targetKey = replaceTargetKey;
    if (!targetKey) return false;

    let replaced = false;
    let previousName = "";
    const before = draftRef.current.exercises;
    let nextExercises: LocalExercise[] = before;
    setDraft((d) => {
      previousName = d.exercises.find((ex) => ex.key === targetKey)?.name ?? "";
      const out = replaceExercise(
        d.exercises,
        targetKey,
        (previousSetCount) => ({
          key: localId(),
          name: item.name,
          bodyPart: item.body_part,
          exerciseType: item.exercise_type,
          measure: item.measure,
          isCustom: item.is_custom,
          // 세트 **수**는 유지하고 값은 새로 시작한다 — 4세트 하려고 담아 뒀는데
          // 바꿨더니 1세트가 되면 계획이 사라진다.
          // 값은 그 운동을 **새로 추가할 때와 같다** (2026-12-30) — 예전엔 0회로 시작했다.
          sets: Array.from({ length: Math.max(1, previousSetCount) }, (_, i) => ({
            ...newSet(template[i] ?? template.at(-1) ?? {}),
            key: localId(),
            done: false,
          })),
        }),
      );
      replaced = out.replaced;
      nextExercises = out.exercises;
      // 사용자가 목록을 건드렸다 — 이제 본인 것이므로 자정 만료 대상이 아니다
      return { ...d, exercises: out.exercises, suggestedForDayKey: null };
    });

    markActivity();
    // 바꾸기 전 종목에서 재던 시간이 새 종목에 붙지 않게 시계도 여기서 꺼진다
    if (replaced) afterListChange(before, nextExercises);
    setReplaceTargetKey(null);
    closePicker();
    if (replaced) {
      showToast(
        previousName
          ? `'${previousName}' → '${item.name}'으로 바꿨어요`
          : `'${item.name}'으로 바꿨어요`,
      );
    } else {
      // 완료한 세트가 있으면 도메인이 막는다. 화면도 버튼을 숨기지만 둘 다 건다.
      showToast("이미 완료한 세트가 있어 바꿀 수 없어요");
    }
    return true;
  }

  /**
   * 종목 빼기 — 완료한 세트까지 통째로 뺀다 (사용자 결정 2026-08-09).
   */
  function handleSkipExercise(exKey: string) {
    const target = draftRef.current.exercises.find((ex) => ex.key === exKey);
    if (!target) return;
    // 인터벌 블록은 빼지 않는다 — `removeExercise`와 같은 이유 (2026-09-29)
    if (isIntervalBlockExercise(draftRef.current, exKey)) {
      showToast(INTERVAL_COPY.blockLocked);
      return;
    }
    // 블록 앞 종목도 못 뺀다 — 빼면 저장 순서가 당겨져 DB의 시작 위치와 어긋난다 (2026-11-22)
    if (isBeforeIntervalBlock(draftRef.current, exKey)) {
      showToast(INTERVAL_COPY.leadingLocked);
      return;
    }
    const name = target.name;
    const doneCount = target.sets.filter((set) => set.done).length;

    /*
      ⚠️ **완료한 세트나 재던 시간이 있으면 반드시 묻는다.** 건너뛰기는 종목을 통째로 빼므로
      (사용자 결정 2026-08-09) 이미 한 세트도 같이 사라진다 — 되돌릴 수 없다.
      잃을 것이 없을 때(doneCount === 0)는 묻지 않는다. 흔한 경우까지 확인창을
      띄우면 사람들이 읽지 않고 누르는 버릇이 든다.
    */
    askBeforeRemoving(target, () => skipNow(exKey, name, doneCount));
  }

  /** 사라질 기록이 있을 때만 묻는다. 없으면 바로 한다 */
  function askBeforeRemoving(target: LocalExercise, run: () => void) {
    const doneCount = target.sets.filter((set) => set.done).length;
    // 시작 전에는 되돌리기 안내가 따로 있다(`queuePlanNotice`)
    if (!active || (doneCount === 0 && !isTiming(target.key))) {
      run();
      return;
    }
    setConfirmAsk({
      title: `${target.name}, 오늘 기록에서 뺄까요?`,
      body:
        doneCount > 0
          ? `이미 끝낸 ${doneCount}세트도 함께 사라져요. 되돌릴 수 없어요.`
          : "지금 재고 있는 시간도 사라져요.",
      confirmLabel: "빼기",
      onConfirm: run,
    });
  }

  function skipNow(exKey: string, name: string, doneCount: number) {
    // 이 종목에 걸린 제안은 대상이 사라지므로 같이 치운다 (설계 2026-08-24 §2.4)
    if (liveSpreadOffer?.exKey === exKey) setSpreadOffer(null);

    let skipped = 0;
    const before = draftRef.current.exercises;
    let nextExercises: LocalExercise[] = before;
    setDraft((d) => {
      const out = skipExercise(d.exercises, exKey);
      skipped = out.skippedSets;
      nextExercises = out.exercises;
      return { ...d, exercises: out.exercises };
    });
    markActivity();
    // ⚠️ **초점을 반드시 다시 잡는다** — 이유는 `afterListChange` 주석
    afterListChange(before, nextExercises);
    if (skipped === 0) return;
    showToast(
      doneCount > 0
        ? `'${name}'을 뺐어요 (완료한 ${doneCount}세트도 함께)`
        : `'${name}'을 건너뛰었어요`,
    );
  }

  /** 선택한 운동 여러 개를 한 번에 추가 (다중 선택 피커) */
  function addExercises(items: CatalogExercise[]) {
    if (items.length === 0) return;
    // 운동 중 '바꾸기'로 연 피커면 추가가 아니라 교체다 (2026-08-09)
    if (
      replaceFocusedExercise(items[0], defaultSets(items[0].exercise_type, items[0].measure))
    )
      return;
    const added: LocalExercise[] = items.map((item) => ({
      key: localId(),
      name: item.name,
      bodyPart: item.body_part,
      exerciseType: item.exercise_type,
      measure: item.measure,
      isCustom: item.is_custom,
      sets: defaultSets(item.exercise_type, item.measure),
    }));
    markActivity();
    setDraft((d) => ({
      ...d,
      exercises: [...d.exercises, ...added],
      // 사용자가 목록을 건드렸다 — 이제 본인 것이므로 자정 만료 대상이 아니다.
      // ⚠️ `applySuggestion`의 walk 분기는 이 뒤에 스탬프를 다시 찍는다. 순서를
      //    뒤집으면 제안이 영영 만료되지 않는다.
      suggestedForDayKey: null,
    }));
    closePicker();
    announceAdded(
      items.length === 1 ? `'${items[0].name}' 추가됨` : `운동 ${items.length}개 추가됨`,
    );
  }

  /**
   * 운동 추가 안내 (TASK-04). 오늘 계획에 쓰는 목록이면 **서버 저장이 끝난 뒤** "오늘 계획에
   * 운동을 추가했어요"를 띄운다. 운동 중·내 방법 목록처럼 계획에 안 쓰는 목록이면 예전처럼 바로 알린다.
   */
  function announceAdded(localMessage: string) {
    const d = draftRef.current;
    if (d.startedAtMs !== null || d.program || isCustomListNow()) {
      showToast(localMessage);
      return;
    }
    queuePlanNotice({ message: "오늘 계획에 운동을 추가했어요.", localMessage });
  }

  /**
   * 추천 경로 — 세트·목표·무게까지 정해서 담는다 (2026-08-06).
   *
   * `addExercises`와 다른 점은 세트를 `defaultSets`가 아니라 **설정 화면이 준
   * 것**으로 쓴다는 것뿐이다. 그래서 두 함수를 합치지 않고 세트만 갈아 끼운다.
   */
  function addConfiguredExercises(picks: ConfiguredPick[]) {
    if (picks.length === 0) return;
    // ⚠️ 운동 중 '바꾸기'로 연 피커면 추가가 아니라 교체다. 2026-10-05부터 검색도
    //    이 경로로 오므로(피커의 `바로 추가`) 여기서 안 거르면 바꾸기가 추가가 된다.
    //    추천 경로는 그 전부터 이 분기가 없어서 바꾸기가 추가로 새고 있었다.
    if (replaceFocusedExercise(picks[0].item, picks[0].sets)) return;
    const added: LocalExercise[] = picks.map(({ item, sets }) => ({
      key: localId(),
      name: item.name,
      bodyPart: item.body_part,
      exerciseType: item.exercise_type,
      measure: item.measure,
      isCustom: item.is_custom,
      sets,
    }));
    markActivity();
    setDraft((d) => ({
      ...d,
      exercises: [...d.exercises, ...added],
      // 사용자가 목록을 건드렸다 — 이제 본인 것이므로 자정 만료 대상이 아니다.
      // ⚠️ 계획서는 이 경로를 빠뜨렸다. 여기서 안 지우면 제안 위에 추천으로 담은
      //    운동이 다음 날 아침에 **사용자 것까지 통째로** 지워진다.
      suggestedForDayKey: null,
    }));
    closePicker();
    announceAdded(
      picks.length === 1 ? `'${picks[0].item.name}' 추가됨` : `운동 ${picks.length}개 추가됨`,
    );
  }

  function addChallengeSuggestion(addition: FinishedDraftExercise): boolean {
    const current = draftRef.current;
    if (current.sessionId || current.tabataMinutes || current.program) return false;
    const exercises = applyChallengePlanAddition(current.exercises, addition, catalog);
    if (!exercises) {
      showToast("지금 계획에 추가할 수 없는 종목이에요. 운동 목록에서 직접 골라 주세요.");
      return false;
    }
    markActivity();
    setDraft({ ...current, exercises, suggestedForDayKey: null });
    showToast(addition.exerciseType === "cardio" && current.exercises.some((ex) => ex.name === addition.name && ex.exerciseType === "cardio")
      ? `${addition.name} 추가분을 기존 기록에 더했어요`
      : `${addition.name} 추가분을 계획에 담았어요`);
    return true;
  }

  async function loadLastExercise(exercise: LocalExercise) {
    if (loadingExerciseKey !== null) return;
    if (!canLoadLastRecord(active, exercise)) {
      showToast("이미 끝낸 세트가 있어서 이전 기록을 불러올 수 없어요");
      return;
    }
    if (isTiming(exercise.key)) {
      showToast("시간을 재는 중이에요. 멈춘 뒤에 불러와 주세요");
      return;
    }

    setLoadingExerciseKey(exercise.key);
    try {
      const recordedSets = await getLastRecordedSets(userId, exercise.name);
      if (!recordedSets) {
        showToast("아직 불러올 직전 기록이 없어요");
        return;
      }

      const current = draftRef.current;
      const applied = applyLastRecordedSetsToExercises({
        active: current.sessionId !== null && current.startedAtMs !== null,
        exercises: current.exercises,
        targetKey: exercise.key,
        recordedSets,
      });
      if (!applied.loaded) return;
      if (active) {
        markActivity();
        afterListChange(current.exercises, applied.exercises);
      }

      const nextDraft = {
        ...current,
        exercises: applied.exercises,
        effortMessage: buildEffortMessage([applied.loaded]),
      };
      setDraft(nextDraft);
      showToast(`${applied.loaded.name} 직전 기록을 불러왔어요`);
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setLoadingExerciseKey(null);
    }
  }

  /**
   * 지난 기록 목록을 한 번만 가져온다 — 운동 추가 시트와 타바타 시트가 같이 쓴다.
   *
   * 타바타 시트에서도 불러야 한다 (2026-08-05). 안 부르면 그쪽 '지난 기록' 탭이
   * "아직 완료한 운동이 없어요"로 남는다.
   */
  async function loadPastSessions() {
    if (pastLoaded || pastLoading) return;
    setPastLoading(true);
    try {
      setPastSessions(await getCompletedSessions(userId));
      setPastLoaded(true);
    } catch {
      showToast("지난 기록을 불러오지 못했어요");
    } finally {
      setPastLoading(false);
    }
  }

  /**
   * ⚠️ **피커를 닫는 길은 이것 하나다.** `setPickerOpen(false)`를 직접 부르지 마라 —
   * 운동 중 '바꾸기'로 연 경우 `replaceTargetKey`가 남아, **다음번에 그냥 운동을
   * 추가하려던 것이 교체로 바뀐다** (2026-08-09).
   */
  function closePicker() {
    setPickerOpen(false);
    setReplaceTargetKey(null);
  }

  /**
   * @param replaceKey 운동 중 '바꾸기'로 여는 경우 대상 종목 키. 그 밖에는 `null`.
   *   **항상 명시적으로 덮어쓴다** — 기본값 `null`이라 옛 값이 남을 수 없다.
   */
  /**
   * 퀘스트 카드 아래 **다른 방법 타일**을 고르면 퀘스트와 분리된 새 목록으로 시작한다 (사용자 지시
   * 2026-11-07). 단 **고르기 전에는 아무것도 바꾸지 않는다** — 선택 화면에서 뒤로 가거나 닫으면
   * 퀘스트 카드가 그대로다 (사용자 지시 2026-11-07 "뒤로 가기로 해서 퀘스트 카드는 유지").
   *
   * 여기서는 지금 목록의 키만 적어 두고 선택 화면을 연다. 새 운동이 **실제로 담기는 순간**
   * (아래 effect) 퀘스트·계획 목록을 비우고 내 방법 모드로 넘어간다.
   *
   * ⚠️ **오늘 계획(달력 행)은 지우지 않는다.** 목록과의 연결만 끊는다.
   * ⚠️ 이 날은 계획 자동 저장·불러오기를 끈다(`customToday`) — 비운 목록에 계획이 다시 채워지거나
   *    고른 운동이 계획에 합쳐지는 일을 막는다.
   */
  function startCustomList(mode: "hub" | "past" | "routine") {
    const d = draftRef.current;
    if (active || d.startedAtMs !== null) return;
    pendingCustomRef.current = { keys: new Set(d.exercises.map((exercise) => exercise.key)) };
    void openExercisePicker(mode);
  }

  async function openExercisePicker(
    mode: "hub" | "past" | "routine" | "search" = "hub",
    replaceKey: string | null = null,
  ) {
    setPickerMode(mode);
    setReplaceTargetKey(replaceKey);
    setPickerOpen(true);
    await loadPastSessions();
  }

  async function openTabataSheet(prefill: TabataPrefill | null = null) {
    setTabataPrefill(prefill);
    setTabataOpen(true);
    await loadPastSessions();
  }

  /**
   * 제안을 실제로 담는다 (2026-08-16).
   *
   * ⚠️⚠️ **`handleScheduleFromPast`를 쓰지 마라.** 그건 `workout_plans`에 행을
   *    만든다 — 달력에 `예정`이 찍혀서 "제안은 자정에 사라진다"가 거짓이 된다.
   *    draft에만 담는 길은 `addPastSession`이다.
   *
   * ⚠️ **인터벌만 목록에 담지 않는다.** 담으면 음원도 코스도 없는 맨몸 4개가 된다
   *    (`tabata.ts`의 `tabataResumeFromSession` 주석에 그 옛 버그가 적혀 있다).
   */
  async function applySuggestion(
    requested: SuggestionKind,
    /**
     * 순위 하락 알림이 겨냥한 목표의 분류 (2026-11-15). 있으면 **날짜 순번(`challengeFocus`)을
     * 대신한다** — 알림이 "유산소 거리"를 말했는데 오늘 순번이 맨몸이면 알림과 담긴 운동이
     * 따로 논다. 없으면(`null`) 평소 퀘스트 그대로다.
     */
    focusOverride: QuestFocus | null = null,
    /**
     * 사용자가 보조 버튼 "4분 인터벌 시작"으로 인터벌을 **직접** 골랐다. 자동 판정이 낸
     * `"interval"`(기록 없음·마지막이 인터벌)은 해당 없다 — 그건 챌린지 목표를 따른다.
     */
    explicitInterval = false,
  ): Promise<void> {
    const todayKey = dayKey(new Date(), resolveTimeZone());
    let kind: SuggestionKind = requested;
    const focus = focusOverride ?? challengeFocus;

    /*
      진행 중인 챌린지가 있으면 **그 목표에 쌓이는 운동**을 먼저 제안한다 (사용자 지시
      2026-11-06). 퀘스트 버튼 · 알림(`?suggest=1`) · 자동 세팅이 모두 이 함수를 지나므로
      세 길이 같은 퀘스트를 낸다.

      ⚠️ 이미 인터벌을 요청한 경우(보조 "4분 인터벌")는 그대로 인터벌이다 — 사용자가 고른 것을
         덮지 않는다. 오늘의 목표가 인터벌(타바타 횟수)이면 인터벌 시트를 연다.
    */
    if (focus && shouldUseChallengeFocus({ focus, requested, explicitInterval })) {
      if (focus.kind === "interval") {
        kind = "interval";
      } else {
        // 내가 해 온 그 분류의 종목(최근 순)을 우선 — 못 읽으면 추천 이름·카탈로그 순
        let recentNames: string[] = [];
        try {
          const sessions = await getCompletedSessions(userId);
          recentNames = sessions
            .filter((s) => s.tabataMinutes === null)
            .flatMap((s) => s.exerciseNames)
            .slice(0, 60);
        } catch {
          /* 이력을 못 읽어도 퀘스트는 나간다 */
        }
        const items = pickChallengeExercises(focus.kind, catalog, recentNames);
        if (items.length > 0) {
          addExercises(items);
          setDraft((current) => ({ ...current, suggestedForDayKey: todayKey }));
          return;
        }
        // 카탈로그에서 그 분류 종목을 못 찾으면 기존 퀘스트로 떨어진다
      }
    }

    if (kind === "interval") {
      const picked = tabataPickFromNames(INTERVAL_SUGGESTION_NAMES, catalog);
      if (picked.length === 0) {
        showToast("인터벌 종목을 찾지 못했어요");
        return;
      }
      setSubTab("workout");
      await openTabataSheet({ picked, minutes: 4 });
      return;
    }

    if (kind === "walk") {
      // 달리기만 세는 방의 참가자에게 걷기를 담아 주면 그 거리는 빠진다 (0172).
      // ⚠️ 자동 세팅은 챌린지를 다 읽기 전에 올 수 있다 — 그때는 여기서 직접 읽는다.
      let paceLimit = togetherPaceLimit(activeChallengeContexts);
      if (!challengeLoaded) {
        try {
          paceLimit = togetherPaceLimit(
            (await getMyChallenges(userId))
              .filter((c) => c.status === "active" && c.myStatus === "joined")
              .map((c) => ({ together: isTogetherChallenge(c), paceLimit: c.pace_limit_seconds })),
          );
        } catch {
          // 못 읽으면 원래대로 걷기를 담는다
        }
      }
      const walkName = paceLimit === null ? "걷기" : RUN_KIND.run.exerciseName;
      const walk = catalog.find((item) => item.name === walkName);
      if (!walk) {
        // ⚠️ 말없이 반환하지 않는다. 눌렀는데 아무 일도 안 일어나면 사용자는
        //    앱이 멈춘 줄 안다 — 인터벌 분기와 같은 규칙이다.
        //    (2026-08-16 확인: 카탈로그 104종에 '걷기'가 있다. 이름이 바뀌면 여기다.)
        showToast(`${walkName} 종목을 찾지 못했어요`);
        return;
      }
      addExercises([walk]);
      setDraft((current) => ({ ...current, suggestedForDayKey: todayKey }));
      return;
    }

    // repeat — 가장 최근 완료 세션을 draft에 병합한다.
    // ⚠️ `loadPastSessions()`는 상태만 채우고 값을 안 돌려준다. 같은 틱에 읽어야
    //    하므로 직접 부른다.
    const sessions = await getCompletedSessions(userId);
    const recent = sessions[0];
    if (!recent) return;
    // ⚠️⚠️ 지난 운동이 인터벌이면 **목록에 담지 않고** 시트로 보낸다.
    //
    //    계획서는 "`pickSuggestionKind`가 애초에 interval을 주므로 이 경로에
    //    인터벌 세션이 올 수 없다"고 적었는데, **그 보장은 거짓이었다.** 재료가
    //    시차를 두고 도착해서 `hasHistory`만 온 순간에는 `repeat`이 나온다 —
    //    2026-08-16 개발 서버 확인에서 실제로 이 경로로 들어왔다.
    //    `factsReady`로 그 창을 막았지만, 타이밍에 기대는 가정을 코드에 남기지
    //    않는다. 담기면 음원도 코스도 없는 맨몸 4개가 된다.
    if (recent.tabataMinutes !== null) {
      await applySuggestion("interval", null, true);
      return;
    }
    setPastSessions(sessions);
    setPastLoaded(true);
    // ⚠️ `addPastSession`은 `pastSessions`를 클로저로 읽는다. 위 `setPastSessions`는
    //    이번 틱에 그 클로저까지 갱신하지 못하지만, 위에서 인터벌을 이미 걸러 냈다.
    const ok = await addPastSession(recent.id);
    if (ok)
      setDraft((current) => ({ ...current, suggestedForDayKey: todayKey }));
  }

  async function addPastSession(
    sessionId: string,
    /**
     * 타바타 판정에 쓸 **출처를 밖에서 넣는 길** (2026-08-31).
     *
     * ⚠️⚠️ 안 넣으면 아래 `pastSessions`에서 찾는데, 그 목록은
     *    `getCompletedSessions(userId)`가 채워서 **내 세션만** 들어 있다.
     *    피드에서 온 **친구 세션은 거기 없으므로** 타바타인 줄 모르고 일반
     *    복사로 떨어진다 — `🔥 8분 타바타`가 맨몸운동 몇 개가 된다.
     *    `?copy=` 경로는 `getSessionCopySource`로 받아 여기 넘긴다.
     */
    tabataSource?: { tabataMinutes: number | null; exerciseNames: string[] },
    /**
     * 친구 운동을 따라할 때 **무게를 내 것으로 갈아 끼운다** (사용자 결정 2026-08-31).
     *
     * > "따라하기 = 친구의 운동 설계 복사 + 내 직전 중량 적용"
     *
     * ⚠️⚠️ 내 지난 기록을 부를 때는 **꺼야 한다.** 그건 이미 내 무게다 —
     *    켜면 같은 값을 한 번 더 조회할 뿐이다.
     */
    useMyWeights = false,
  ): Promise<boolean> {
    /*
      지난 **타바타**는 타바타로 되살린다 (2026-08-07, 사용자 지시).

      예전에는 여기서도 종목만 뽑아 담아서, 지난 타바타를 부르면 음원도 코스도
      없는 맨몸 운동 4개가 됐다. 예정표(0059)는 코스를 싣고 다니는데 이 경로만
      안 실어서 **같은 기록을 어디서 부르느냐에 따라 결과가 달랐다.**

      타바타가 아니거나 종목을 못 찾으면 `null`이라 아래 평소 경로로 흘러간다.
    */
    const resume = tabataResumeFromSession({
      session: tabataSource ?? pastSessions.find((s) => s.id === sessionId),
      catalog,
    });
    if (resume) {
      closePicker();
      setSubTab("workout");
      void openTabataSheet({ picked: resume.picked, minutes: resume.minutes });
      return true;
    }

    try {
      const items = await getSessionExerciseStructure(sessionId);
      if (items.length === 0) {
        showToast("불러올 운동 종목이 없어요");
        return false;
      }

      const byName = new Map(catalog.map((item) => [item.name, item]));
      const imported: LocalExercise[] = items.map((item) => ({
        key: localId(),
        name: item.name,
        bodyPart: byName.get(item.name)?.body_part ?? item.bodyPart ?? "코어",
        exerciseType: item.exerciseType,
        measure: item.measure,
        isCustom: byName.get(item.name)?.is_custom ?? false,
        sets: item.sets.map((set) => ({ ...set, done: false })),
      }));
      /*
        친구 운동이면 **설계만 가져오고 무게는 내 것**으로 바꾼다.

        ⚠️⚠️ 친구가 벤치 100kg을 들었다고 내 화면에 100kg이 채워지면 그건
           편의가 아니라 **다칠 수 있는 기본값**이다. 규칙은 `applyMyWeights`에
           있고 테스트가 지킨다 — ① 내 기록 있음 → 내 최근 무게 ② 없음 → 비움
           ③ 친구 무게는 참고로만.

        조회는 **무게 종목에만** 나간다. 맨몸·유산소·시간형은 갈아 끼울 무게가 없다.
      */
      let prepared = imported;
      if (useMyWeights && userId) {
        const weightNames = imported
          .filter((e) => e.exerciseType === "weight")
          .map((e) => e.name);
        const myLastByName = new Map<string, LocalSet[]>();
        await Promise.all(
          weightNames.map(async (name) => {
            try {
              const sets = await getLastRecordedSets(userId, name);
              if (sets && sets.length > 0) myLastByName.set(name, sets);
            } catch {
              /* 한 종목을 못 읽어도 나머지는 담는다 — 없으면 무게가 빌 뿐이다 */
            }
          }),
        );
        const applied = applyMyWeights({ imported, myLastByName });
        prepared = applied.exercises;
        setCopyReference(applied.reference);
      }

      const merged = mergeImportedExercises(draft.exercises, prepared);

      if (merged.added.length === 0) {
        showToast("이 기록의 운동은 이미 모두 추가되어 있어요");
        return false;
      }

      setDraft((current) => ({
        ...current,
        exercises: mergeImportedExercises(current.exercises, prepared)
          .exercises,
        effortMessage: buildEffortMessage(merged.added),
      }));
      const skipped =
        merged.skippedCount > 0 ? ` · 중복 ${merged.skippedCount}개 제외` : "";
      showToast(
        useMyWeights
          ? `${merged.added.length}개 담았어요 · 무게는 내 기록 기준이에요${skipped}`
          : `지난 기록에서 ${merged.added.length}개 추가했어요${skipped}`,
      );
      return true;
    } catch (error) {
      showToast(errorMessage(error));
      return false;
    }
  }

  // ── 나만의 루틴 (0056) ────────────────────────────────────────────

  /**
   * 루틴 불러오기는 **교체가 기본**이다 (2026-11-27, 회원 신고 → 작업지시서).
   *
   * 예전에는 '지난 기록' 탭과 같은 **병합**이었다. 이름이 겹치면 지금 목록이 이겨서
   * 데일리(스쿼트 3세트)를 불러도 풀(4세트)이 남았고, 퀘스트 아래 '내 루틴' 타일로 부르면
   * 겹치는 종목이 통째로 사라졌다 (개발 서버 재현 —
   * `docs/superpowers/plans/2026-11-27-routine-load-fix.md` §0).
   *
   * 어느 길로 갈지는 `decideRoutineLoad`가 정한다 — 빈 목록·퀘스트 제안·타일은 바로 교체,
   * 사용자가 담은 목록이면 묻고(`RoutineLoadSheet`), 운동 중이면 예전처럼 추가만.
   */
  /**
   * ⚠️ 매개변수 타입이 `WorkoutRoutine`이 아니라 **그보다 좁은 구조**다
   * (2026-09-03). 이 함수는 `name`·`exercises`·`tabataMinutes` 셋만 읽고
   * `id`·`userId`·타임스탬프를 한 번도 안 쓴다. 좁혀 두면 **DB에 없는 추천
   * 루틴**(`domain/preset-routines.ts`)도 가짜 id를 지어내지 않고 그대로
   * 태울 수 있다. `WorkoutRoutine`은 구조적으로 이 타입을 만족하므로
   * `onPickRoutine={addRoutine}`은 그대로 통과한다.
   */
  async function addRoutine(routine: LoadableRoutine): Promise<boolean> {
    /*
      인터벌 루틴은 **인터벌로 되살린다** (0074) — 교체·추가 판정보다 먼저다.
      `mergeRoutine` 안에도 같은 분기가 있지만, 인터벌 루틴이 묻는 시트를 거치면
      "그대로 불러오기"를 눌렀는데 시트가 하나 더 뜨는 셈이라 여기서 먼저 보낸다.
    */
    if (routine.tabataMinutes) return mergeRoutine(routine);

    const current = draftRef.current;
    // 퀘스트 아래 '내 루틴' 타일로 연 선택 화면 — "내 방법으로 시작"이라 언제나 교체
    const fromTile = pendingCustomRef.current !== null;
    const decision = decideRoutineLoad({
      draft: current,
      fromTile,
      hasUnboundTodayPlan: unboundTodayGeneralPlanId() !== null,
    });
    noteTrail(
      "action",
      "routine_load_requested",
      `${decision} from=${routineListSource(current)} before=${routineLoadSummary(current.exercises)}`,
    );
    if (decision === "ask") {
      // 고르는 시트는 선택 화면을 닫고 띄운다 — true를 돌려주면 피커가 닫힌다
      setRoutineLoadAsk(routine);
      noteTrail("action", "routine_load_conflict", routineLoadSummary(current.exercises));
      return true;
    }
    if (decision === "replace") {
      // 타일 길은 효과가 계획 묶음을 끊는다(내 방법 모드) — 오늘 계획에 묶지 않는다
      return replaceWithRoutine(routine, fromTile ? null : unboundTodayGeneralPlanId());
    }
    return mergeRoutine(routine);
  }

  /** 목록이 지금 어디서 왔나 — 흔적용 (이름·값은 남기지 않는다) */
  function routineListSource(d: WorkoutDraft): string {
    if (d.exercises.length === 0) return "empty";
    if (d.suggestedForDayKey !== null) return "suggestion";
    if (d.scheduledPlanId !== null) return "plan";
    return "user";
  }

  /**
   * 목록이 계획에 안 묶였는데 달력에 있는 **오늘 일반 계획** id. 없으면 null.
   * 내 방법 모드(`isCustomListNow`)면 계획과 주고받지 않으므로 없는 것으로 본다.
   */
  function unboundTodayGeneralPlanId(): string | null {
    if (draftRef.current.scheduledPlanId !== null || isCustomListNow()) return null;
    const todayKey = dayKey(new Date(), resolveTimeZone());
    return (
      todayPlans.find((plan) => plan.planDate === todayKey && isGeneralPlan(plan))?.id ??
      null
    );
  }

  /** 루틴 그대로 — 목록을 갈아 끼운다. 원본 루틴은 읽기만 한다 */
  function replaceWithRoutine(
    routine: LoadableRoutine,
    bindPlanId: string | null,
  ): boolean {
    const before = draftRef.current;
    // 묻는 사이에 운동이 시작됐으면 갈지 않는다 — 진행 중 기록 보호
    if (before.sessionId !== null || before.startedAtMs !== null) {
      void mergeRoutine(routine);
      return true;
    }
    const next = buildRoutineReplacement({
      draft: before,
      routine: routine.exercises,
      makeKey: localId,
      bindPlanId,
    });
    setDraft(next);
    noteTrail(
      "action",
      "routine_load_completed",
      `replace ${routineLoadSummary(before.exercises)}->${routineLoadSummary(next.exercises)}`,
    );
    showToast(`'${routine.name}' 루틴을 그대로 불러왔어요`);
    return true;
  }

  function confirmRoutineLoad(choice: RoutineLoadChoice) {
    const routine = routineLoadAsk;
    setRoutineLoadAsk(null);
    if (!routine) return;
    if (choice === "replace") {
      replaceWithRoutine(routine, unboundTodayGeneralPlanId());
      return;
    }
    void mergeRoutine(routine);
  }

  function cancelRoutineLoad() {
    setRoutineLoadAsk(null);
    noteTrail("action", "routine_load_cancelled");
  }

  /**
   * **현재 목록에 추가하기** — 예전 불러오기 그대로 (겹치는 이름은 지금 목록이 남는다).
   * 묻는 시트에서 '추가'를 골랐을 때와 운동 중 추가(`add-only`)가 이 길을 탄다.
   */
  async function mergeRoutine(routine: LoadableRoutine): Promise<boolean> {
    /*
      인터벌 루틴은 **인터벌로 되살린다** (0074, 사용자 지시 2026-08-13).
      지난 기록 경로(`handleScheduleFromPast`)와 같은 규칙이다 — 같은 운동을
      어디서 부르느냐에 따라 결과가 달라지면 안 된다.
    */
    const resume = tabataResumeFromSession({
      session: routine.tabataMinutes
        ? {
            tabataMinutes: routine.tabataMinutes,
            exerciseNames: routine.exercises.map((item) => item.name),
          }
        : undefined,
      catalog,
    });
    if (resume) {
      closePicker();
      setSubTab("workout");
      void openTabataSheet({ picked: resume.picked, minutes: resume.minutes });
      return true;
    }

    const imported = toDraftExercises(routine.exercises, localId);
    const merged = mergeImportedExercises(draft.exercises, imported);

    if (merged.added.length === 0) {
      noteTrail("action", "routine_load_failed", "add nothing-new");
      showToast("이 루틴의 운동은 이미 모두 추가되어 있어요");
      return false;
    }

    setDraft((current) => ({
      ...current,
      exercises: mergeImportedExercises(current.exercises, imported).exercises,
      effortMessage: buildEffortMessage(merged.added),
    }));
    noteTrail(
      "action",
      "routine_load_completed",
      `add +${merged.added.length} skip=${merged.skippedCount}`,
    );
    // 겹친 종목은 지금 목록 값이 남는다 — "중복 제외"만으로는 루틴 값이 들어온 줄 안다
    const skipped =
      merged.skippedCount > 0
        ? ` · 이미 있는 ${merged.skippedCount}개는 그대로 뒀어요`
        : "";
    showToast(
      `'${routine.name}'에서 ${merged.added.length}개 추가했어요${skipped}`,
    );
    return true;
  }

  function routineErrorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : "";
    if (message === ROUTINE_DUPLICATE_NAME) {
      return "같은 이름의 루틴이 이미 있어요";
    }
    if (message === ROUTINE_SLOT_LIMIT) {
      return `루틴 슬롯 ${slotLimit}개를 모두 썼어요`;
    }
    // 0056 미적용 등으로 테이블이 없을 때 PostgREST가 내는 문구를 그대로
    // 흘리면 사용자에게 "schema cache" 같은 말이 보인다.
    if (message.includes("workout_routines")) {
      return "루틴 기능을 아직 쓸 수 없어요. 잠시 후 다시 시도해 주세요";
    }
    return errorMessage(error);
  }

  async function handleSaveRoutine(name: string): Promise<boolean> {
    const exercises = toPlanExercises(draft.exercises);
    if (exercises.length === 0) {
      showToast("저장할 운동이 없어요");
      return false;
    }
    try {
      /*
        인터벌이면 **코스 분수도 함께 저장한다** (0074, 사용자 지시 2026-08-13).

        예전에는 맨몸 4종목만 남아서, 불러오면 음원도 코스도 없는 일반 운동이
        됐다. 예정표(0059)·지난 기록(2026-08-07)은 이미 코스를 싣고 다닌다.
      */
      const saved = await saveRoutine({
        userId,
        name,
        exercises,
        // 블록이 맨 앞이 아니면 분수를 싣지 않는다 — 루틴은 시작 위치를 모른다 (2026-11-22)
        tabataMinutes: routineTabataMinutes(draft.tabataMinutes, draft.intervalStartIndex),
      });
      setRoutines((current) => [saved, ...(current ?? [])]);
      showToast(`'${saved.name}' 루틴을 저장했어요`);
      return true;
    } catch (error) {
      showToast(routineErrorMessage(error));
      return false;
    }
  }

  /** 기존 루틴의 종목을 지금 담은 목록으로 갈아 끼운다 (2026-08-04) */
  async function handleOverwriteRoutine(routineId: string): Promise<boolean> {
    const exercises = toPlanExercises(draft.exercises);
    if (exercises.length === 0) {
      showToast("저장할 운동이 없어요");
      return false;
    }
    try {
      const updated = await updateRoutineExercises(routineId, exercises);
      setRoutines((current) =>
        (current ?? []).map((item) =>
          item.id === updated.id ? updated : item,
        ),
      );
      noteTrail("action", "routine_updated", routineLoadSummary(exercises));
      showToast(`'${updated.name}' 루틴의 운동을 바꿨어요`);
      return true;
    } catch (error) {
      showToast(routineErrorMessage(error));
      return false;
    }
  }

  async function handleRenameRoutine(
    routineId: string,
    name: string,
  ): Promise<boolean> {
    try {
      const renamed = await renameRoutine(routineId, name);
      setRoutines((current) =>
        (current ?? []).map((item) =>
          item.id === renamed.id ? renamed : item,
        ),
      );
      return true;
    } catch (error) {
      showToast(routineErrorMessage(error));
      return false;
    }
  }

  async function handleDeleteRoutine(routine: WorkoutRoutine): Promise<void> {
    try {
      await deleteRoutine(routine.id);
      setRoutines((current) =>
        (current ?? []).filter((item) => item.id !== routine.id),
      );
      showToast(`'${routine.name}' 루틴을 삭제했어요`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  async function handleCreateCustom(input: {
    name: string;
    bodyPart: BodyPart;
    exerciseType: ExerciseType;
    measure: "reps" | "time" | null;
  }): Promise<CatalogExercise | null> {
    try {
      const created = await createCustomExercise({ ...input, userId });
      setCatalog((c) => {
        const next = [...c, created];
        // 새로 만든 종목은 보관본에도 바로 넣는다 — 다음 방문에 목록이 늦어도 고를 수 있다.
        // 서버 목록을 아직 못 받았으면 남기지 않는다(보관본만으로 보관본을 덮지 않는다)
        if (catalogFreshRef.current) saveCatalogCache(userId, next);
        return next;
      });
      return created; // 피커가 선택 목록에 담는다 — 추가는 '선택한 n개 추가'로
    } catch (e) {
      showToast(errorMessage(e));
      return null;
    }
  }

  function updateSet(exKey: string, si: number, patch: Partial<LocalSet>) {
    updateExercise(exKey, (ex) => ({
      ...ex,
      sets: ex.sets.map((s, i) => (i === si ? { ...s, ...patch } : s)),
    }));
  }

  /**
   * 준비 카드의 입력 — **프로그램 운동에 한해** 뒤에 남은 세트에 함께 쓴다
   * (사용자 지시 2026-08-12).
   *
   * 2026-08-09에 "준비 카드에는 붙이지 않는다"고 정했던 근거는 **거기가 세트마다
   * 다르게 설계하는 자리**(피라미드·드롭세트)라는 것이었다. 공식 프로그램은
   * 처방이 전 세트에 같은 반복·휴식을 주므로 그 근거가 성립하지 않는다.
   * 그래서 **처방이 있는 종목만** 전파하고, 직접 담은 운동·일반 계획은
   * 예전처럼 세트별로 둔다.
   *
   * ⚠️ 여기서는 토스트를 띄우지 않는다. 오버레이는 **다른 세트가 안 보여서**
   *    말해 줘야 했지만, 준비 카드는 전 세트가 한 화면에 있어 값이 바뀌는 것이
   *    그대로 보인다. 입력칸은 글자마다 onChange가 나므로 토스트를 붙이면
   *    "20"을 치는 동안 두 번 뜬다.
   */
  function updateSetFromCard(
    exercise: LocalExercise,
    si: number,
    patch: Partial<LocalSet>,
  ) {
    if (!exercise.prescription) {
      updateSet(exercise.key, si, patch);
      return;
    }
    const fields = amountFields(exercise.exerciseType, exercise.measure);
    updateExercise(exercise.key, (ex) => {
      let sets = ex.sets.map((set, index) =>
        index === si ? { ...set, ...patch } : set,
      );
      for (const [key, value] of Object.entries(patch)) {
        if (typeof value !== "number") continue;
        if (!fields.some((field) => field.key === key)) continue;
        sets = propagateAmount(sets, si, key as AmountFieldKey, value).sets;
      }
      return { ...ex, sets };
    });
  }

  /**
   * 오버레이에서 값을 바꿨다 — **지금 세트만** 바꾸고, 건드린 칸을 기억한다
   * (설계 2026-08-24 §2.2, 사용자 지시 "운동완료를 누르기 전에 무게나 세트를
   * 변경을 하게 되면 적용시키는 걸로").
   *
   * ⚠️ **여기서 뒤 세트에 전파하지 마라.** 2026-08-09~2026-08-24 사이에는 스테퍼를
   * 누르는 즉시 `propagateAmount()`가 돌아 뒤 세트가 조용히 바뀌고 토스트가 떴다.
   * 이제는 `운동 완료` 때 제안을 만들고(`toggleDone`), 사용자가 휴식 화면 배너에서
   * `적용하기`를 눌러야 전파한다(`applySpreadOffer`).
   *
   * ⚠️ **`ExerciseCard`의 입력창에는 붙이지 않는다.** 거기는 담기 단계에서
   * 세트별로 다르게 설계하는 자리다 — `updateSetFromCard()`가 따로 있다.
   */
  function changeAmountInSet(
    exKey: string,
    si: number,
    key: AmountFieldKey,
    value: number,
  ) {
    updateSet(exKey, si, { [key]: value });
    setTouchedAmounts((current) => {
      if (current?.exKey !== exKey || current.setIndex !== si) {
        return { exKey, setIndex: si, keys: [key] };
      }
      return current.keys.includes(key)
        ? current
        : { ...current, keys: [...current.keys, key] };
    });
  }

  /**
   * 배너의 `적용하기` — 굳혀 둔 제안을 뒤 세트에 쓴다.
   *
   * ⚠️ **대상이 사라졌으면 조용히 넘어간다.** 배너를 답하기 전에 종목을 빼거나
   * (`handleSkipExercise`) 세트가 줄었을 수 있다. 그때 토스트로 실패를 알리면
   * 방금 자기가 뺀 종목 이야기를 듣게 된다.
   */
  function applySpreadOffer() {
    const pending = liveSpreadOffer;
    setSpreadOffer(null);
    if (!pending) return;

    const target = draftRef.current.exercises.find(
      (ex) => ex.key === pending.exKey,
    );
    if (!target || !target.sets[pending.fromIndex]) return;

    updateExercise(pending.exKey, (ex) => {
      let sets = ex.sets;
      for (const field of pending.offer.fields) {
        // 전파 규칙은 `propagateAmount`가 유일한 출처다 — 완료한 세트를 건너뛰는
        // 것도 거기 있다. 여기서 다시 짜면 두 벌이 갈라진다.
        sets = propagateAmount(sets, pending.fromIndex, field.key, field.value)
          .sets;
      }
      return { ...ex, sets };
    });
  }

  /**
   * 시간이 기록되는 종목의 `마침` — **잰 초를 굳히고, 남은 칸이 없으면 세트까지
   * 끝낸다** (사장님 지시 2026-08-28).
   *
   * 세 갈래가 한 함수에 있는 이유: `✓ 운동 완료`(하단 버튼)와 `✓ 마침`(홀드
   * 카드)과 `■ 정지`(유산소 카드)가 **같은 값을 같은 규칙으로** 굳혀야 한다.
   * 세 자리에 나눠 적으면 하나만 고쳤을 때 기록이 갈라진다.
   *
   * ⚠️ **`changeAmountInSet`이 아니라 `updateSet`을 쓴다.** 전자는 `touched`에
   * 표시를 남겨 완료 시 *"남은 2세트도 37초로 할까요?"* 배너를 띄운다. 실패
   * 지점까지 버틴 시간을 다음 세트의 **예정값**으로 미는 것은 뜻이 없다 —
   * 사람이 `±` 칩으로 직접 고친 경우에만 그 배너가 떠야 한다.
   */
  function finishTimedSet(exercise: LocalExercise, si: number) {
    const fields = amountFields(exercise.exerciseType, exercise.measure);
    const timed = timedField(fields);
    const running = timer !== null && timer.focusKey === timerFocusKey;

    if (timed && running) {
      updateSet(exercise.key, si, {
        durationSec: setTimerSeconds({
          startedAtMs: timer.startedAtMs,
          nowMs: Date.now(),
          pausedSeconds: draftRef.current.pausedSeconds,
          pausedAtMs: draftRef.current.pausedAtMs,
          pauseBaselineSeconds: timer.pauseBaselineSeconds,
          baseSeconds: timer.baseSeconds,
        }),
      });
      // 굳힌 세트로 적어 둔다 — 다시 재면 이 초에 이어서 센다 (2026-11-28).
      // 안 적으면 다시 잴 때 0부터 세어 앞 기록을 덮어쓴다.
      const set = exercise.sets[si];
      if (set) {
        const measuredKey = timedMeasureKey(exercise.key, set.key);
        setDraft((previous) => ({
          ...previous,
          timedMeasuredKeys: (previous.timedMeasuredKeys ?? []).includes(measuredKey)
            ? previous.timedMeasuredKeys
            : [...(previous.timedMeasuredKeys ?? []), measuredKey],
        }));
      }
    }
    setTimer(null);
    // 잰 값은 이제 draft에 있다. 운동을 끝내거나 취소하는 경로에서는 지우지
    // 않는다 — 남아 있어도 세션 id가 달라 되살아나지 않는다(`restoreSetTimer`).
    clearSetTimer(userId);

    // 유산소는 거리가 남아 있다 — 정지가 곧 완료면 넣을 기회가 사라진다.
    // 이때는 시간만 굳히고 화면에 머문다(하단 `✓ 운동 완료`가 마무리한다).
    if (timed && running && !stopFinishesSet(fields.length)) return;

    toggleDone(exercise.key, si);
  }

  /** "네, 맞아요"라고 답한 기록 — 숫자를 고치면 다시 묻는다 */
  const confirmedRecordsRef = useRef(new Set<string>());
  /** 사람이 하기 어려운 기록이면 묻는 창을 띄우고 true (2027-01-01) */
  function askUnusual(
    ex: LocalExercise,
    si: number,
    { onYes, onFix }: { onYes: () => void; onFix?: () => void },
  ): boolean {
    const set = ex.sets[si];
    const record = {
      name: ex.name,
      exerciseType: ex.exerciseType,
      measure: ex.measure,
      weightKg: set.weightKg,
      reps: set.reps,
      distanceKm: set.distanceKm,
      seconds: durationSecondsOf(set),
    };
    const odd = unusualRecord(record);
    const key = JSON.stringify([ex.key, set.key, record]);
    if (!odd || confirmedRecordsRef.current.has(key)) return false;
    clearAutoFinish();
    setToast(null); // 안내가 창 위에 겹쳐 글씨를 가린다
    setConfirmAsk({
      ...odd,
      keepLabel: "고칠게요",
      confirmLabel: "네, 맞아요",
      onKeep: onFix,
      onConfirm: () => {
        confirmedRecordsRef.current.add(key);
        onYes();
      },
    });
    return true;
  }

  /** 0km라고 이미 알려 준 세트 */
  const zeroKmWarnedRef = useRef<string | null>(null);
  function toggleDone(exKey: string, si: number) {
    if (!active) {
      showToast("운동을 먼저 시작하세요 💪");
      return;
    }
    const ex = draft.exercises.find((e) => e.key === exKey);
    const set = ex?.sets[si];
    if (!set) return;

    const willDone = !set.done;
    // 거리를 모으는 방에서 0km로 끝내면 아무것도 안 더해진다 — 한 번 알려 주고, 또 누르면 그대로 끝낸다.
    // ⚠️ `window.confirm`을 쓰지 마라: 앱 안 브라우저는 창 없이 "아니오"를 돌려줘 영영 못 끝낸다 (0169)
    if (
      willDone &&
      inTogether &&
      zeroKmWarnedRef.current !== `${exKey}:${set.key}` &&
      isZeroDistance({
        isDistanceCardio: ex.exerciseType === "cardio" && cardioKindOf(ex.name) === "distance",
        distanceKm: set.distanceKm,
      })
    ) {
      zeroKmWarnedRef.current = `${exKey}:${set.key}`;
      showToast("거리가 0km예요. 거리를 적어 주세요. 그대로 끝내려면 한 번 더 눌러요");
      return;
    }
    if (willDone && askUnusual(ex, si, { onYes: () => toggleDone(exKey, si) })) return;
    const sourceKey = `${exKey}:${set.key}`;
    const restPlan = getRestCountdownTogglePlan(ex.exerciseType, willDone);
    if (restPlan.prepareAudio) prepareRestCountdownAudio();
    // 기기 완료 시각 (0112) — AI 코치가 세트 간격을 읽는다. 완료를 풀면 지운다
    updateSet(exKey, si, {
      done: willDone,
      doneAtMs: willDone ? Date.now() : null,
    });
    /*
      "남은 세트도 이렇게 할까요?" 제안을 **여기서 굳힌다** (설계 2026-08-24 §2.4).

      ⚠️ **`advanceSetFocus()`보다 앞이어야 한다.** 초점이 다음 세트로 옮겨간 뒤에
      `touchedAmounts`를 읽으면 이미 늦다 — 비우면 배너가 읽을 게 없고, 안 비우면
      옛 흔적이 다음 세트에 붙는다.

      `ex.sets`를 그대로 쓴다. 방금 건 `done`은 판정에 안 쓰이고(대상은 **뒤** 세트다),
      `draftRef`는 바로 위 `updateSet`을 아직 반영하지 않았을 수 있다.
    */
    if (willDone) {
      const touched =
        touchedAmounts?.exKey === exKey && touchedAmounts.setIndex === si
          ? touchedAmounts.keys
          : [];
      const offer = buildSpreadOffer({
        sets: ex.sets,
        fromIndex: si,
        touched,
        fields: amountFields(ex.exerciseType, ex.measure),
      });
      const sessionId = draftRef.current.sessionId;
      setSpreadOffer(
        offer && sessionId ? { sessionId, exKey, fromIndex: si, offer } : null,
      );
      setTouchedAmounts(null);
    }
    // 그 종목을 다 끝냈으면 다음 종목으로 옮겨 준다 (설계 ②).
    // 해제(willDone=false)에는 움직이지 않는다 — 되돌리는 중에 화면이 튀면 안 된다.
    if (willDone) {
      const after = draftRef.current.exercises.map((exercise) =>
        exercise.key === exKey
          ? {
              ...exercise,
              sets: exercise.sets.map((set, index) =>
                index === si ? { ...set, done: true } : set,
              ),
            }
          : exercise,
      );
      const checked = {
        exerciseIndex: after.findIndex((exercise) => exercise.key === exKey),
        setIndex: si,
      };
      setFocusPos((focus) => focusAfterComplete(after, focus, checked));
    }

    // 0kg 웨이트 세트면 그 자리에서 되묻는다 (2026-08-04) — 데이터로 추측해
    // 자동으로 옮기지 않는 이유는 domain/zero-weight.ts 주석에 있다.
    if (
      shouldAskBodyweight({
        exerciseType: ex.exerciseType,
        weightKg: set.weightKg,
        reps: set.reps,
        willDone,
        alreadyAsked: zeroWeightAsked.has(exKey),
      })
    ) {
      setZeroWeightAsked((current) => new Set(current).add(exKey));
      setZeroWeightAsk({ exKey, name: ex.name });
    }
    /**
     * 마지막 세트에는 휴식을 걸지 않는다 (2026-08-04, 사용자 결정 = B안).
     *
     * 더 할 세트가 없는데 타이머를 돌릴 이유가 없다. 무엇보다 유산소는 애초에
     * 휴식이 안 걸려서(`shouldStartRestCountdown`), "휴식이 끝나면 넘어간다"에
     * 기대면 **유산소로 끝낸 날은 자동 전환이 영영 안 온다.**
     * 대신 축하 화면을 3초 보여주고 결과·인증 사진 화면으로 넘어간다.
     */
    const pendingAfter = draftRef.current.exercises.reduce(
      (count, exercise) =>
        count +
        exercise.sets.filter((set, index) => {
          const isToggled = exercise.key === exKey && index === si;
          return isToggled ? !willDone : !set.done;
        }).length,
      0,
    );
    const restAllowed = shouldRestAfterCompletion({
      pendingSetCountAfter: pendingAfter,
    });
    // 끝낸 순간 초점이 다음 종목으로 넘어가 휴식 카드의 "제대로 끝냈어요"는 안 보인다 (2026-12-31).
    // 전부 끝낸 날은 축하 화면이 말하므로 할 종목이 남았을 때만 띄운다.
    if (
      willDone &&
      pendingAfter > 0 &&
      ex.sets.every((other, index) => index === si || other.done)
    ) {
      showToast("이 종목, 제대로 끝냈어요 🔥");
    }

    if (restPlan.timerAction === "start" && restAllowed) {
      // 종목별 휴식 (계획 2026-08-12) — 처방이 있으면 그것이 전역 설정을 이긴다.
      // 복합 120~150초·고립 75초라 전역 값만 쓰면 프로그램 회복 시간이 무시된다.
      startRest(
        sourceKey,
        restSecondsForExercise(ex.prescription, draft.restSeconds),
      );
    } else if (restPlan.timerAction === "cancel") {
      cancelRestForSource(sourceKey);
    }

    const willAskEffort = shouldAskEffort({
      hasPrescription: ex.prescription !== undefined,
      setIndex: si,
      setCount: ex.sets.length,
      willDone,
      alreadyAnswered: set.effortFeedback != null,
    });
    const deferAutoFinish = shouldDeferAutoFinishForEffort({
      pendingSetCountAfter: pendingAfter,
      willAskEffort,
    });
    if (willDone && pendingAfter === 0 && !deferAutoFinish) {
      stopRest(); // 앞 세트의 휴식이 돌고 있으면 축하 화면을 가린다
      scheduleAutoFinish();
    } else {
      clearAutoFinish();
    }

    // 첫·마지막 세트에만 체감을 묻는다 (계획 2026-08-12). 판정 규칙은
    // `shouldAskEffort`에 있다 — 여기서 조건을 다시 쓰면 두 벌이 갈라진다.
    if (willAskEffort) {
      setEffortAsk({
        exKey,
        setIndex: si,
        isLastSet: si === ex.sets.length - 1,
        resumeAutoFinish: deferAutoFinish,
      });
    }
  }

  /**
   * 체감을 세트에 적고, 첫 세트였으면 **남은 미완료 세트**의 무게를 제안한다.
   *
   * ⚠️ 이미 완료한 세트는 건드리지 않는다 — 이미 한 운동의 기록을 바꾸는 것이다.
   * ⚠️ 마지막 세트 답은 무게를 바꾸지 않는다. 오늘은 끝났고, 이 값은 다음 회차
   *    `initialProgramLoad()`가 읽을 근거로 DB에 남는다.
   */
  function answerEffort(feedback: EffortFeedback) {
    const ask = effortAsk;
    if (!ask) return;
    setEffortAsk(null);
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((exercise) => {
        if (exercise.key !== ask.exKey) return exercise;
        const step = exercise.prescription?.loadStepKg ?? 0;
        const answered = exercise.sets[ask.setIndex];
        const delta =
          !ask.isLastSet && feedback === "too_light"
            ? step
            : !ask.isLastSet && feedback === "too_heavy"
              ? -step
              : 0;
        return {
          ...exercise,
          sets: exercise.sets.map((set, index) => {
            if (index === ask.setIndex)
              return { ...set, effortFeedback: feedback };
            if (set.done || delta === 0) return set;
            return {
              ...set,
              weightKg: Math.max(
                0,
                (answered?.weightKg ?? set.weightKg) + delta,
              ),
            };
          }),
        };
      }),
    }));
    markActivity();
    resumeDeferredAutoFinish(ask.resumeAutoFinish);
  }

  /**
   * 피드백 때문에 미뤄 뒀던 3초 자동 종료를 되살린다.
   *
   * `stopRest()`도 함께 부른다 — 앞 세트의 휴식이 돌고 있으면 축하 화면을 가린다.
   * 미루지 않았으면 아무것도 하지 않는다.
   */
  function resumeDeferredAutoFinish(resume: boolean) {
    if (!resume) return;
    stopRest();
    scheduleAutoFinish();
  }

  /**
   * 되묻기에 "맨몸으로 바꾸기"로 답했을 때 — 담아 둔 종목의 유형을 바꾼다.
   *
   * 이름은 그대로 둔다. `workout_exercises`는 카탈로그 FK가 아니라 이름·유형을
   * 각각 text로 저장하므로 맨몸인 '스쿼트'가 그대로 표현된다. 카탈로그의
   * '맨몸 스쿼트'로 갈아 끼우는 방법도 있지만 이름 매칭이라 부서지기 쉽다.
   */
  function switchToBodyweight(exKey: string) {
    updateExercise(exKey, (ex) => ({
      ...ex,
      exerciseType: "bodyweight",
      measure: "reps",
      // 맨몸은 무게 칸을 안 그린다 — 남겨 두면 다음에 다시 되묻게 된다
      sets: ex.sets.map((s) => ({ ...s, weightKg: 0 })),
    }));
    setZeroWeightAsk(null);
    showToast("맨몸 운동으로 바꿨어요 — 챌린지 맨몸 실적에 들어가요");
  }

  function addSet(exKey: string) {
    // 운동 중이면 초점도 정한다 — 지나온 종목에 더하면 그 세트가 다음이다 (`focusAfterAddSet`).
    // ⚠️ 안 하면 "다음 운동: A"라면서 화면은 B가 떠서, A를 하고 누른 완료가 B에 찍힌다 (2026-11-22)
    if (active) {
      const before = draftRef.current.exercises;
      const exIndex = before.findIndex((ex) => ex.key === exKey);
      setFocusPos((focus) => focusAfterAddSet(before, focus, exIndex));
    }
    updateExercise(exKey, (ex) => {
      const last = ex.sets.at(-1);
      // 새 세트는 직전값 복사 (§10)
      return {
        ...ex,
        sets: [
          ...ex.sets,
          newSet(
            last
              ? {
                  weightKg: last.weightKg,
                  reps: last.reps,
                  distanceKm: last.distanceKm,
                  durationMin: last.durationMin,
                }
              : {},
          ),
        ],
      };
    });
  }

  function removeSet(exKey: string) {
    const target = draftRef.current.exercises.find((ex) => ex.key === exKey);
    const last = target?.sets.at(-1);
    if (!target || !last || target.sets.length <= 1) return;
    const run = () => {
      markActivity();
      const before = draftRef.current.exercises;
      // 묻는 사이에 목록이 바뀌었을 수 있어 세트를 key로 찾는다
      const after = before.map((ex) =>
        ex.key === exKey && ex.sets.length > 1
          ? { ...ex, sets: ex.sets.filter((set) => set.key !== last.key) }
          : ex,
      );
      setDraft((d) => ({ ...d, exercises: after }));
      afterListChange(before, after);
    };
    if (!last.done && !isTiming(exKey, last.key)) {
      run();
      return;
    }
    setConfirmAsk({
      title: `${target.name} ${target.sets.length}세트를 지울까요?`,
      body: last.done ? "이미 끝낸 세트예요. 지우면 되돌릴 수 없어요." : "지금 재고 있는 시간도 사라져요.",
      confirmLabel: "세트 지우기",
      onConfirm: run,
    });
  }

  /** 이 종목(또는 이 세트)의 시간을 재는 중인가 — 화면에 안 보이는 세트의 시계도 센다 */
  function isTiming(exKey: string, setKey?: string): boolean {
    if (!timer) return false;
    const exercise = draftRef.current.exercises.find((ex) => ex.key === exKey);
    return Boolean(
      exercise?.sets.some(
        (set) =>
          (setKey === undefined || set.key === setKey) &&
          timer.focusKey === setTimerFocusKey(exKey, set.key, true),
      ),
    );
  }

  /**
   * 종목 목록을 바꾼 뒤 **초점과 시계를 정리한다** (2026-08-09 신고 "운동완료 버튼이 안눌림",
   * 2026-12-30에 key 기준으로 바꿈).
   *
   * ⚠️ **종목·세트 배열을 줄이거나 자리를 바꾸는 모든 경로가 이걸 불러야 한다.** 안 부르면
   * 같은 순번이 **다른 종목**을 가리켜, 끝낸 세트가 떠서 `이 세트 완료`가 안 눌리거나 1세트를
   * 건너뛴다. 지금 부르는 곳: `handleSkipExercise` · `replaceFocusedExercise` ·
   * `removeExercise` · `removeSet` · `moveExercise`.
   */
  function afterListChange(before: LocalExercise[], after: LocalExercise[]) {
    setFocusPos((focus) => followFocus(before, after, focus));
    // 재던 세트가 사라졌으면 시계도 끈다 — 남겨 두면 새로고침 때 되살아날 수 있다
    const alive = after.some((ex) =>
      ex.sets.some((set) => timer?.focusKey === setTimerFocusKey(ex.key, set.key, true)),
    );
    if (timer && !alive) {
      setTimer(null);
      clearSetTimer(userId);
    }
  }

  /** 순서 시트에서 옮긴 종목들 — 시트를 닫을 때 어디를 볼지 정하는 데 쓴다 */
  const movedKeysRef = useRef(new Set<string>());

  function openReorder() {
    movedKeysRef.current = new Set();
    setReorderOpen(true);
  }

  function closeReorder() {
    setReorderOpen(false);
    if (!active) return;
    const movedKeys = movedKeysRef.current;
    const exercises = draftRef.current.exercises;
    setFocusPos((focus) =>
      focusAfterReorder(exercises, focus, { timing: timer !== null, movedKeys }),
    );
  }

  function moveExercise(from: number, to: number) {
    const current = draftRef.current;
    if (current.tabataMinutes !== null && !active) {
      // 시작 전: 블록은 덩어리로 움직이고, 블록을 건너가면 시작 위치가 같이 바뀐다 (2026-11-22)
      const moved = reorderWithIntervalBlock(
        current.exercises,
        current.intervalStartIndex,
        from,
        to,
      );
      if (!moved) {
        showToast(INTERVAL_COPY.blockLocked);
        return;
      }
      setDraft((d) => ({
        ...d,
        exercises: moved.exercises,
        intervalStartIndex: moved.startIndex,
      }));
      return;
    }
    // 시작한 뒤: 블록은 자리를 옮기지 않고, 블록을 가로질러 옮기지도 않는다 —
    // 저장 순서(sort_order)가 DB에 적힌 시작 위치와 어긋난다 (2026-09-29, 11-22)
    if (
      !canMoveAcrossIntervalBlock(
        current.tabataMinutes,
        current.intervalStartIndex,
        from,
        to,
      )
    ) {
      showToast(INTERVAL_COPY.blockLocked);
      return;
    }
    const before = current.exercises;
    const after = moveItem(before, from, to);
    const moved = before[from];
    if (moved) movedKeysRef.current.add(moved.key);
    if (active) markActivity();
    setDraft((d) => ({ ...d, exercises: after }));
    afterListChange(before, after);
  }

  /**
   * `뛰고 왔어요`로 적은 종목을 오늘 목록에서 뺀다 — 이미 뛴 러닝이 "시작할 운동"으로 남지 않게.
   * 달력 계획은 `completeRun`이 같은 규칙으로 정리했다(`settleOtherDayPlans`).
   */
  function dropLoggedRun(name: string) {
    setDraft((d) => {
      if (d.startedAtMs !== null) return d;
      return d.exercises
        .filter((ex) => ex.name === name && !isIntervalBlockExercise(d, ex.key))
        .reduce(
          (next, ex) => ({
            ...next,
            exercises: next.exercises.filter((item) => item.key !== ex.key),
            ...(next.tabataMinutes !== null
              ? {
                  intervalStartIndex: startIndexAfterRemoval(
                    next.intervalStartIndex,
                    next.exercises.findIndex((item) => item.key === ex.key),
                  ),
                }
              : {}),
            intervalFollowUpKeys: (next.intervalFollowUpKeys ?? []).filter((key) => key !== ex.key),
          }),
          d,
        );
    });
  }

  function removeExercise(exKey: string) {
    // 블록이 빠지면 저장 순서가 밀려 이어하기가 0~3번(= 인터벌)으로 기록된다
    if (isIntervalBlockExercise(draftRef.current, exKey)) {
      // 시작 전에는 목록의 인터벌 카드에서 통째로 뺀다 (낱개로 빼면 4종목이 깨진다)
      showToast(active ? INTERVAL_COPY.blockLocked : INTERVAL_COPY.removeViaCard);
      return;
    }
    // 시작한 뒤에는 블록 앞 종목을 못 뺀다. 시작 전에는 뺀 만큼 블록 위치를 당긴다 (2026-11-22)
    if (active && isBeforeIntervalBlock(draftRef.current, exKey)) {
      showToast(INTERVAL_COPY.leadingLocked);
      return;
    }
    const removedIndex = draftRef.current.exercises.findIndex((ex) => ex.key === exKey);
    const removed = draftRef.current.exercises[removedIndex];
    if (!removed) return;
    askBeforeRemoving(removed, () => removeExerciseNow(exKey));
  }

  function removeExerciseNow(exKey: string) {
    const before = draftRef.current.exercises;
    const removedIndex = before.findIndex((ex) => ex.key === exKey);
    const removed = before[removedIndex];
    if (!removed) return;
    if (liveSpreadOffer?.exKey === exKey) setSpreadOffer(null);
    const wasFollowUp = (draftRef.current.intervalFollowUpKeys ?? []).includes(exKey);
    markActivity();
    const next = before.filter((ex) => ex.key !== exKey);
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.filter((ex) => ex.key !== exKey),
      ...(d.tabataMinutes !== null
        ? { intervalStartIndex: startIndexAfterRemoval(d.intervalStartIndex, removedIndex) }
        : {}),
      intervalFollowUpKeys: (d.intervalFollowUpKeys ?? []).filter((key) => key !== exKey),
      // 사용자가 목록을 건드렸다 — 이제 본인 것이므로 자정 만료 대상이 아니다
      suggestedForDayKey: null,
    }));
    // 시작 전에만 되돌리기를 준다 — 운동 중에는 세트 기록과 섞인다
    if (removed && !active) {
      queuePlanNotice({
        message: "오늘 계획에서 운동을 삭제했어요.",
        localMessage: "목록에서 운동을 뺐어요.",
        undo: () => {
          const restored = restoreRemovedExercise(draftRef.current, {
            exercise: removed,
            index: removedIndex,
            wasFollowUp,
          });
          if (restored) setDraft(restored);
        },
      });
    }
    // 접어 두고 카드에서 지운 뒤 다시 펴는 경로가 여기다 (사용자 질문 2026-08-09).
    afterListChange(before, next);
  }

  /**
   * 휴식 사전설정 증감 — **운동 중에도 열려 있다** (2026-08-04, 사용자 결정).
   *
   * 돌고 있는 휴식이 있으면 같이 옮긴다. 설정값만 바꾸고 진행 중인 휴식을 두면
   * "10초 줄였다"가 두 가지 뜻이 되어, 사용자는 눌러도 아무 일이 없다고 느낀다.
   * 클램프 규칙은 `nextRestSeconds`가, 하한 1초는 `adjustRest`가 갖는다.
   */
  /**
   * 휴식 프리셋 — 누르면 기본값이 바뀌고 **돌고 있는 휴식도 그 값으로 다시
   * 맞춰진다** (사용자 결정 2026-08-04). ±10초와 같은 규약이다.
   */
  function setRestSeconds(seconds: number) {
    markActivity();
    const current = draftRef.current.restSeconds;
    setDraft((d) => ({ ...d, restSeconds: seconds }));
    adjustRest(seconds - current);
  }

  function stepRest(delta: number) {
    markActivity();
    setDraft((d) => ({
      ...d,
      restSeconds: nextRestSeconds(d.restSeconds, delta),
    }));
    adjustRest(delta);
  }

  async function handleScheduleFromPast(
    sessionId: string,
    planDate: string,
    /** 그 세션이 타바타였으면 코스 분수 — 예정표도 타바타로 남는다 (0059) */
    tabataMinutes?: number | null,
  ): Promise<WorkoutPlan> {
    setBusy(true);
    try {
      const course = asTabataMinutes(tabataMinutes);
      /*
        인터벌은 **코스로 복사한다** (사용자 신고 2026-08-13).

        평소 복사는 완료 세트만 가져간다 — 안 한 운동을 계획에 담지 않으려는
        규칙이다. 그런데 인터벌은 횟수를 사람이 채우는 게 아니라 **코스가**
        정한다(4분 2회·8분 4회·16분 8회). 완료 여부로 거르면 세트가 완료로
        저장되지 않은 세션은 "복사할 종목이 없어요"로 막힌다 — 실제로 그렇게
        막혔다.

        지난 기록을 인터벌로 되살리는 경로(`tabataResumeFromSession`)와 같은
        규칙이다: **이름과 코스만 있으면 된다.**
      */
      const items = course ? [] : await getSessionExerciseStructure(sessionId);
      if (!course && items.length === 0) {
        throw new Error("복사할 종목이 없어요");
      }
      const byName = new Map(catalog.map((c) => [c.name, c]));
      let exercises: LocalExercise[] = items.map((it) => ({
        key: localId(),
        name: it.name,
        bodyPart: byName.get(it.name)?.body_part ?? it.bodyPart ?? "코어",
        exerciseType: it.exerciseType,
        measure: it.measure,
        isCustom: byName.get(it.name)?.is_custom ?? false,
        sets: it.sets,
      }));
      if (course) {
        // 이름만 있으면 코스가 세트를 만든다 — 위 주석 참조
        const logged = await getSessionExerciseNames(sessionId);
        // 섞인 세션의 5번째부터는 이어하기다 — 복사는 인터벌만 옮긴다 (설계 §10 한계)
        const picked = tabataPickFromNames(intervalBlockNames(logged), catalog);
        if (picked.length === 0) {
          throw new Error("복사할 종목이 없어요");
        }
        exercises = tabataDraftExercises(picked, localId, course);
      }
      const what = course ? `🔥 ${INTERVAL_COPY.session(course)}을` : "운동을";
      const savedText = `${what} ${Number(planDate.slice(5, 7))}월 ${Number(planDate.slice(8))}일 예정표로 저장했어요`;
      // 인터벌은 따로 둔다(코스로 열림). 일반 기록은 그날 계획에 붙인다 (2026-10-13)
      if (course) {
        const plan = await createWorkoutPlan({
          userId,
          planDate,
          sourceSessionId: sessionId,
          exercises: toPlanExercises(exercises),
          tabataMinutes: course,
        });
        showToast(savedText);
        return plan;
      }
      const planExercises = toPlanExercises(exercises);
      const result = await addToDayPlan({
        userId,
        planDate,
        sourceSessionId: sessionId,
        exercises: planExercises,
      });
      // 붙이기는 이름이 겹치는 종목을 건너뛴다 — 하나도 안 들어갔는데 "저장했어요"라고
      // 하면 사용자는 같은 운동이 두 번 담긴 줄 안다. 넘쳐서 못 담은 것은 먼저 알린다
      if (result.overflowCount > 0) {
        showToast("한 계획에는 운동을 50개까지 담을 수 있어요");
      } else if (
        !result.created &&
        result.skippedCount >= planExercises.length
      ) {
        showToast("이미 그 날 계획에 있는 운동이에요");
      } else {
        showToast(savedText);
      }
      return result.plan;
    } catch (e) {
      showToast(errorMessage(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }

  // ── 타바타 모드 (설계 2026-07-19) — 시작/자동완료/취소를 기존 세션 흐름에 위임 ──

  async function beginTabata(
    picked: CatalogExercise[],
    minutes: TabataMinutes,
  ): Promise<boolean> {
    if (active) {
      // 인터벌 **차례**에 연 시트는 새 세션을 만들지 않는다 — 이미 있는 세션에서 음원만 돈다 (2026-11-22)
      if (sheetPrefill?.inSession && intervalBlockPending(draftRef.current)) {
        // 자동으로 열린 시트였다면 이제 사람이 시작했다 — 시트를 `tabataPrefill`로 붙들어 재생 내내 연다
        setTabataPrefill(sheetPrefill);
        setTabataOpen(true);
        markActivity();
        setDraft((d) => ({ ...d, intervalStartedAtMs: Date.now() }));
        return true;
      }
      showToast("이미 운동 중이에요");
      return false;
    }
    if (
      draftRef.current.exercises.length > 0 &&
      // 계획의 인터벌 4종만 든 옛 복사본은 계획으로 갈아 끼워도 잃는 것이 없다 — 묻지 않는다
      !(staleCopyPlan !== null && tabataPrefill?.planId === staleCopyPlan.id) &&
      !window.confirm("준비 중인 운동 목록을 지우고 전신 인터벌을 시작할까요?")
    ) {
      return false;
    }
    // 예정표에서 연 타바타면 그 계획 id를 이어받는다 (2026-08-05). emptyDraft로
    // 갈아엎으면서 버리면 타바타를 완료해도 예정표가 그대로 남는다.
    const scheduledPlanId = tabataPrefill?.planId ?? null;
    // 인터벌 뒤 이어하기 (2026-09-29) — 블록 뒤에 붙인다. 순서가 곧 규칙이다
    // (`saveSessionExercises`가 이 순서로 sort_order를 넣는다).
    const followUps = toDraftExercises(tabataPrefill?.followUps ?? [], localId);
    setDraft((d) => ({
      ...emptyDraft(d.restSeconds),
      exercises: [...tabataDraftExercises(picked, localId, minutes), ...followUps],
      scheduledPlanId,
      // 인터벌 블록이 도는 동안은 무동작 감지 대상이 아니다 — 음원을 따라 하는
      // 동안 앱을 만지지 않는다. 이어하기 동안은 켜진다(`intervalBlockPending`).
      tabataMinutes: minutes,
    }));
    tabataMinutesRef.current = minutes;
    try {
      await handleStart();
    } finally {
      tabataMinutesRef.current = null; // 일반 운동 시작에 표식이 새지 않게
    }
    // 오늘 인터벌 카드는 여기서 내리지 않는다 (2026-10-13) — 운동 중에는 `!active`가
    // 가리고, 끝나면 pull이 지운 계획을 뺀다. 시트만 열고 닫은 사람에게는 그대로 보인다
    const began = draftRef.current.startedAtMs !== null;
    if (began) setDraft((d) => ({ ...d, intervalStartedAtMs: Date.now() }));
    return began;
  }

  async function completeTabata() {
    const current = draftRef.current;
    if (hasIntervalFollowUps(current)) {
      /*
        인터벌 뒤 이어하기 (설계 2026-09-29 §5) — 음원이 끝나도 운동을 끝내지 않는다.

        ① 블록 4종만 ✓
        ② 활동 시각을 새로 찍는다. 안 찍으면 음원 8분 동안 화면을 안 만진 것이
           곧바로 '무동작 정지'로 잡힌다 — 무동작 감지는 블록이 끝나는 이 순간 켜진다
        ③ 세트를 끝냈을 때와 **같은** 휴식 1회 — 같은 `startRest`, 같은 시간 규칙
           (처방이 없으면 평소 휴식 시간)
        ④ 초점을 첫 이어하기 종목으로

        시트는 `handleEnded`가 이 뒤에 닫는다. `onPlayingChange(false)`가 먼저
        불려 `intervalPlaying`이 false라 운동중 화면이 바로 뜬다.
      */
      const blockStart = current.intervalStartIndex;
      const exercises = completeIntervalBlock(current.exercises, blockStart);
      setDraft((d) => ({
        ...d,
        exercises: completeIntervalBlock(d.exercises, d.intervalStartIndex),
      }));
      markActivity();
      const lastBlock = splitIntervalPlan(exercises, blockStart).block.at(-1);
      const lastSet = lastBlock?.sets.at(-1);
      if (lastBlock && lastSet) {
        startRest(
          `${lastBlock.key}:${lastSet.key}`,
          restSecondsForExercise(undefined, current.restSeconds),
        );
      }
      setFocusPos((focus) => ensurePendingFocus(exercises, focus));
      showToast(INTERVAL_COPY.followUpStart);
      return;
    }
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((ex) => ({
        ...ex,
        sets: ex.sets.map((set) => ({ ...set, done: true })),
      })),
    }));
    await handleFinish();
  }

  async function cancelTabata() {
    const d = draftRef.current;
    try {
      if (d.sessionId) await cancelWorkout(d.sessionId);
    } catch {
      // 세션 취소 실패해도 로컬 초기화는 진행 — 다음 시작 시 대사로 복구됨
    }
    setDraft(emptyDraft(d.restSeconds));
  }

  // ── 운동 목록 안의 인터벌 (설계 2026-11-22) ──────────────────────────

  /**
   * 인터벌 시트가 고른 종목·코스를 **준비 목록에 인터벌 덩어리로 담는다** (시작하지 않는다).
   * 목록 맨 뒤에 붙고, 순서는 목록에서 옮긴다. 담긴 위치가 `intervalStartIndex`다.
   * 한 목록에 인터벌은 하나다.
   */
  function addIntervalToList(picked: CatalogExercise[], minutes: TabataMinutes): boolean {
    const current = draftRef.current;
    if (active) {
      showToast("운동 중에는 인터벌을 목록에 담을 수 없어요");
      return false;
    }
    // 계획의 인터벌 4종만 든 옛 복사본이면 계획 전체로 갈아 끼운다 (`staleCopyPlan`)
    const replacingStale =
      staleCopyPlan !== null && sheetPrefill?.planId === staleCopyPlan.id;
    if (current.tabataMinutes !== null && !replacingStale) {
      showToast(INTERVAL_COPY.alreadyInList);
      return false;
    }
    if (current.program) {
      showToast("프로그램 운동에는 인터벌을 담을 수 없어요");
      return false;
    }
    const block = tabataDraftExercises(picked, localId, minutes);
    // 계획에서 연 시트면 그 계획의 **이어하기 종목(웨이트 등)과 계획 id도 함께** 담는다 —
    // 안 담으면 인터벌 4종만 목록에 남고 웨이트가 사라진 것처럼 보였다 (2026-11-22).
    // 계획 id는 완료하면 그 계획이 정리되도록 묶는다(`beginTabata`와 같다). 인터벌 draft는 pull이 건드리지 않는다.
    const followUps = toDraftExercises(sheetPrefill?.followUps ?? [], localId);
    const planId = sheetPrefill?.planId ?? null;
    setDraft((d) => {
      // 계획에서 연 시트인데 목록이 **앱이 담아 준 제안**(`suggestedForDayKey`)뿐이면 그 제안은
      // 치우고 계획을 담는다 — 안 치우면 제안 3종이 계획 앞에 붙어 "계획과 다른 목록"이 된다
      // (B 계정 확인 2026-11-22). 사용자가 직접 담은 목록이면 뒤에 붙인다.
      const base =
        replacingStale || (planId !== null && d.suggestedForDayKey !== null) ? [] : d.exercises;
      return {
        ...d,
        exercises: [...base, ...block, ...followUps],
        tabataMinutes: minutes,
        intervalStartIndex: base.length,
        // 출처를 따로 기억한다 (이슈 #33) — 예전엔 목록 전체를 인터벌 계획에 묶어(`scheduledPlanId`)
        // 일반 부분이 갈 곳이 없었다. 계획에서 연 시트면 그 계획에, 아니면 새로 만든다(`null`)
        intervalPlanId: planId,
        intervalFollowUpKeys: followUps.map((exercise) => exercise.key),
        scheduledPlanId: replacingStale ? null : d.scheduledPlanId,
        suggestedForDayKey: null,
      };
    });
    if (planId) {
      const plan = todayPlansRef.current.find((item) => item.id === planId);
      const payload = intervalPayload(draftRef.current);
      if (plan && payload) {
        rememberIntervalSync({
          planId,
          updatedAt: plan.updatedAt,
          // 계획 그대로 담았으면 "맞춘 상태" — 다시 쓰지 않는다. 시트에서 코스를 바꿨으면 계획 기준으로
          // 적어 두어 다음 저장이 바뀐 코스를 계획에 쓴다
          json:
            asTabataMinutes(plan.tabataMinutes) === minutes
              ? intervalPayloadKey(payload.tabataMinutes, payload.exercises)
              : intervalPayloadKey(plan.tabataMinutes ?? minutes, plan.exercises),
        });
      }
    }
    showToast(`전신 인터벌 ${minutes}분을 담았어요`);
    return true;
  }

  /**
   * 오늘 **인터벌 계획을 지금 목록 뒤에 이어 담는다** (사용자 결정 2026-11-26 — 일반+인터벌 계획을
   * 퀘스트 하나로, 한 번에 이어서). 시트를 거치지 않는다: 퀘스트 카드가 이미 무엇을 할지 보여 줬고,
   * 몇 분을 할지는 인터벌 차례에 열리는 시트에서 다시 고를 수 있다.
   *
   * - 목록이 묶인 계획(일반)은 그대로 묶어 둔다 — 인터벌 계획은 끝낸 뒤 `settleOtherDayPlans`가 정리한다
   * - 이어하기 종목 중 목록에 이미 있는 이름은 빼고 붙인다(`followUpsNotInList`)
   * - 담기 전에 기다리던 계획 쓰기를 내보낸다 — 인터벌이 든 목록은 계획에 쓰지 않으므로
   *   (`decidePlanPush`), 0.6초 안에 고친 세트가 달력에 못 간다
   */
  async function mergeIntervalPlanIntoList(plan: WorkoutPlan): Promise<boolean> {
    const minutes = asTabataMinutes(plan.tabataMinutes);
    if (!minutes) return false;
    const { block, followUps } = splitIntervalPlan(plan.exercises);
    const picked = tabataPickFromNames(
      block.map((exercise) => exercise.name),
      catalog,
    );
    if (picked.length !== TABATA_EXERCISE_COUNT) {
      showToast("예정표의 전신 인터벌 종목을 운동 목록에서 찾지 못했어요");
      return false;
    }
    await flushPlanSyncBounded();
    // 기다리는 사이에 시작했거나 인터벌을 담았으면 손대지 않는다. 판정은 최신 목록(`draftRef`)으로 한다 —
    // 갱신 함수 안에서 정한 값은 React가 언제 부를지 몰라 돌려줄 답으로 못 쓴다
    const unchangeable = (d: typeof draftRef.current) =>
      d.startedAtMs !== null || d.tabataMinutes !== null || Boolean(d.program);
    if (unchangeable(draftRef.current)) return false;
    setDraft((d) => {
      if (unchangeable(d)) return d;
      const extra = toDraftExercises(
        followUpsNotInList(
          d.exercises.map((exercise) => exercise.name),
          followUps,
        ),
        localId,
      );
      return {
        ...d,
        exercises: [...d.exercises, ...tabataDraftExercises(picked, localId, minutes), ...extra],
        tabataMinutes: minutes,
        intervalStartIndex: d.exercises.length,
        // 이 블록·이어하기가 어느 계획에서 왔는지 남긴다 (이슈 #33) — 지우거나 고치면 그 계획에 반영한다
        intervalPlanId: plan.id,
        intervalFollowUpKeys: extra.map((exercise) => exercise.key),
        suggestedForDayKey: null,
      };
    });
    // 담은 모습 그대로를 "맞춘 상태"로 적는다 — 아무것도 안 고쳤으면 인터벌 계획에 다시 쓰지 않는다
    const payload = intervalPayload(draftRef.current);
    if (payload && draftRef.current.intervalPlanId === plan.id) {
      rememberIntervalSync({
        planId: plan.id,
        updatedAt: plan.updatedAt,
        json: intervalPayloadKey(payload.tabataMinutes, payload.exercises),
      });
    }
    return true;
  }

  /** 시작 전: 인터벌 덩어리를 위(-1)·아래(+1)로 한 칸 옮긴다 */
  function shiftIntervalBlock(direction: -1 | 1) {
    if (active) return;
    setDraft((d) => {
      if (d.tabataMinutes === null) return d;
      const start = normalizeIntervalStartIndex(d.intervalStartIndex);
      const moved = moveIntervalBlock(d.exercises, start, start + direction);
      return { ...d, exercises: moved.exercises, intervalStartIndex: moved.startIndex };
    });
  }

  /**
   * 시작 전: 인터벌 덩어리를 통째로 뺀다 (낱개로 빼면 4종목이 깨진다).
   *
   * 이슈 #33 BUG-01: 예전엔 이 폰 목록에서만 뺐다. 원본 인터벌 계획은 DB에 남아, 다른 메뉴를
   * 다녀오면 퀘스트가 "오늘 인터벌 계획"으로 다시 집었다. 이제 **삭제 의도를 적는다**
   * (`intervalRemovalPlanId`) — 이어하기는 일반 계획으로 옮겨 쓰고, 그 뒤 인터벌 계획을 지운다.
   * 지우기 전에도 화면은 그 계획을 다시 집지 않는다(`removingIntervalPlanId`).
   */
  function removeIntervalBlock() {
    if (active) return;
    let current = draftRef.current;
    if (current.tabataMinutes === null) return;
    // 이 기능 전에 담긴 목록이면 먼저 출처를 찾는다 — 못 찾으면 예전처럼 이 폰 목록에서만 뺀다
    const link = inferIntervalLink(current, todayPlansRef.current);
    if (link) {
      current = { ...current, intervalPlanId: link.plan.id, intervalFollowUpKeys: link.followUpKeys };
    }
    // 사용자가 목록을 고쳤다 — 이제 본인 것이다(제안 표식을 지운다). 안 지우면 일반 부분이 계획에
    // 안 써져, 인터벌 계획에서 옮겨 온 이어하기가 갈 곳이 없다
    const { draft: next, snapshot } = removeIntervalBlockFromDraft({
      ...current,
      suggestedForDayKey: null,
    });
    if (!snapshot) return;
    markActivity();
    setDraft(next);
    queuePlanNotice({
      message: "오늘 계획에서 인터벌을 삭제했어요.",
      localMessage: "목록에서 인터벌을 뺐어요.",
      undo: () => undoIntervalRemoval(snapshot),
    });
  }

  /** 인터벌 삭제 되돌리기 — 원본 계획까지 되살리고, 그 사이 고친 다른 운동은 그대로 둔다 */
  function undoIntervalRemoval(snapshot: IntervalRemovalSnapshot<LocalExercise>) {
    const restored = restoreIntervalBlock(draftRef.current, snapshot);
    if (!restored) {
      showToast("이미 다른 인터벌을 담았거나 운동을 시작해서 되돌릴 수 없어요");
      return;
    }
    setDraft(restored);
  }

  /**
   * 운동 중 **인터벌 차례** — 목록이 정한 코스·종목으로 인터벌 시트를 연다.
   * 세션은 이미 있으므로 새로 만들지 않는다(`beginTabata`의 `inSession` 길).
   * `manual`이면 사람이 카드의 `인터벌 시작`을 눌러 연 것이라 보류 표시를 푼다.
   */
  async function openIntervalInSession() {
    const prefill = inSessionIntervalPrefill();
    if (!prefill || tabataOpen) return;
    setDeferredBlockKey(null);
    await openTabataSheet(prefill);
  }

  /** 지금 draft의 인터벌 블록으로 만든 시트 채움 값. 코스·종목을 못 찾으면 null */
  function inSessionIntervalPrefill(): TabataPrefill | null {
    const minutes = asTabataMinutes(draft.tabataMinutes);
    if (!minutes) return null;
    const picked = tabataPickFromNames(
      intervalBlockNames(draft.exercises.map((ex) => ex.name), draft.intervalStartIndex),
      catalog,
    );
    return picked.length === TABATA_EXERCISE_COUNT
      ? { picked, minutes, inSession: true }
      : null;
  }

  /**
   * 예정표를 오늘 운동으로 가져온다.
   *
   * `startNow`면 **불러오기와 시작을 한 번에** 한다 (사용자 지시 2026-08-12).
   * 예전에는 `운동 준비하기` → `운동 시작` 두 번이었는데, 계획이 종목·세트·반복·
   * 휴식·무게를 이미 들고 있어 **그 사이에 준비할 내용물이 없었다.** 계획이 없는
   * 날에는 종목을 담는 행위가 곧 준비라 이 단계 자체가 없었다 — 계획 있는 날에만
   * 있던 빈 단계였다.
   *
   * ⚠️ 전신 인터벌은 `startNow`를 받지 않는다. 음원·코스를 시트에서 고르는 것이
   *    곧 시작이라, 여기서 세션을 먼저 열면 시트가 그 위에 뜬다.
   *
   * ⚠️⚠️ **인터벌 계획을 눌러도 바로 시작하지 않는다** (사용자 지시 2026-08-25).
   *    2026-08-13에 시트를 열자마자 자동 재생하게 했었는데, 그러면 계획에 적힌
   *    코스(4·8·16분)로 음악이 곧장 시작돼 **오늘 몇 분을 할지 고를 자리가
   *    없었다.** 계획을 짤 때와 실제로 몸을 쓰는 때의 컨디션은 다르다.
   *    시트를 고르는 화면(`setup`)으로 열고, 시작은 시트의 버튼이 한다.
   */
  async function handleLoadPlan(
    plan: WorkoutPlan,
    options?: {
      startNow?: boolean;
      /**
       * 동기화 줄(`pullPlanNow`) 안에서 불렀다 (2026-10-13) — 아래 확인을 건너뛰고
       * 바로 담는다(`loadPlanNow`).
       *
       * ① 기다리던 쓰기 내보내기: `flushPlanSync`는 줄의 맨 끝을 돌려준다. 줄 안에서
       *    그걸 기다리면 지금 도는 자기 자신이 끝나기를 기다리게 되어 영영 안 끝난다(교착).
       *    쓸 것도 없다 — 목록이 비어 있거나(`load`) 막 비웠다(`clear`).
       * ② 운동 중 막기 ③ 목록 지우기 확인: pull은 운동 완료·취소 직후에도 돈다. 그때
       *    부른 함수는 **운동 중이던 렌더**의 것이라 `active`가 옛 값이다 — 그대로
       *    두면 방금 끝낸 사람에게 "운동 중에는 불러올 수 없어요"가 뜬다.
       *    판정은 `decidePlanPull`이 최신 `draftRef`로 이미 했다(시작 전 · 빈 목록).
       * ④ 두 번 누르기 막기: 사람이 누른 것이 아니다.
       */
      fromSync?: boolean;
    },
  ): Promise<boolean> {
    if (options?.fromSync) return loadPlanNow(plan, options);
    // 두 번째 탭은 무시한다 — 아래 쓰기를 최대 1.5초 기다리는 동안 다시 누르면 확인창이
    // 두 번 뜨거나, 같은 계획으로 운동을 두 번 시작하려 든다
    if (loadingPlanRef.current) return false;
    loadingPlanRef.current = true;
    try {
      if (active) {
        showToast("운동 중에는 다른 예정표를 불러올 수 없어요");
        return false;
      }
      // 기다리던 쓰기를 먼저 내보낸다 — 0.6초 안에 고친 세트가 사라지지 않게.
      // 1.5초까지만 기다린다(달력 탭과 같다) — 네트워크가 늦어도 버튼이 멈춰 보이지 않게
      await flushPlanSyncBounded();
      // 확인은 쓰기를 내보낸 **뒤의** 목록으로 한다. 직접 담은 목록은 방금 쓰기로 오늘
      // 계획에 묶였을 수 있고, 묶여 있으면 지워지는 것이 없다 — 계획은 DB에 남고, 이
      // 운동을 마치면 운동 탭으로 돌아온다 (2026-10-13). 그래서 묶이지 않은 목록
      // (앱이 담아 준 제안 등)일 때만 묻는다. 이 계획에 이미 묶여 있으면 당연히 안 묻는다
      const current = draftRef.current;
      if (
        current.exercises.length > 0 &&
        current.scheduledPlanId === null &&
        staleCopyPlan?.id !== plan.id &&
        !window.confirm("준비 중인 운동 목록을 지우고 예정표로 바꿀까요?")
      ) {
        return false;
      }
      return await loadPlanNow(plan, options);
    } finally {
      loadingPlanRef.current = false;
    }
  }

  /** 계획을 목록에 담는다(인터벌은 시트를 연다). 확인·막기는 `handleLoadPlan`이 끝냈다 */
  async function loadPlanNow(
    plan: WorkoutPlan,
    options?: { startNow?: boolean; fromSync?: boolean },
  ): Promise<boolean> {
    /*
      타바타 계획은 운동 목록이 아니라 **타바타 시트**로 연다 (2026-08-05).
      draft에 종목만 부어 넣으면 음원도 코스도 없는 맨몸 운동 4개가 될 뿐이다.
    */
    if (plan.tabataMinutes) {
      /*
        앞 4개 = 인터벌, 5번째부터 = 이어하기 (설계 2026-09-29).
        ⚠️ 카탈로그 대조는 **앞 4개만** 한다. 예전에는 목록 전체에서 4개를
           골라서, 없는 이름을 뒤 종목(YTW 덤벨)으로 채웠다.
      */
      const { block, followUps } = splitIntervalPlan(plan.exercises);
      const picked = tabataPickFromNames(
        block.map((exercise) => exercise.name),
        catalog,
      );
      if (picked.length === 0) {
        showToast("예정표의 전신 인터벌 종목을 운동 목록에서 찾지 못했어요");
        return false;
      }
      setSubTab("workout");
      void openTabataSheet({
        picked,
        minutes: plan.tabataMinutes,
        planId: plan.id,
        followUps,
      });
      return true;
    }
    const exercises = toDraftExercises(plan.exercises, localId);
    /*
      공식 프로그램 계획이면 회차 메타를 draft에 싣는다 (0067).

      ⚠️ **시작할 때 세션에 복사해야 한다.** 0067은 이 네 컬럼에 insert 권한만
      주고 update는 안 준다. 여기서 놓치면 나중에 붙일 방법이 없고, 운동을
      마치면 예정표 행이 지워지므로 18회 진행률이 통째로 사라진다.
    */
    const program =
      plan.programEnrollmentId !== null &&
      plan.programWeek !== null &&
      plan.programSession !== null &&
      plan.programTemplateVersion !== null
        ? {
            enrollmentId: plan.programEnrollmentId,
            week: plan.programWeek,
            session: plan.programSession,
            templateVersion: plan.programTemplateVersion,
          }
        : null;
    /*
      바로 시작하면 **목록을 묶기 전에** 시작 중 표식을 세운다 (2026-10-13).
      아래 `setSubTab("workout")`이 pull을 줄에 세우는데, 그 pull이 시작 응답 전에 돌면
      `startedAtMs`가 비어 있어 프로그램 회차 목록을 `special`로 읽고 비운 뒤 일반
      계획을 담았다 — 시작되는 세션에 엉뚱한 종목이 들어갔다. 표식은 시작이 끝나면
      (성공·실패 모두) 내린다. 그 뒤엔 `startedAtMs`·`sessionId`가 pull을 막는다.
    */
    if (options?.startNow) startingPlanRef.current = true;
    try {
      setDraft((current) => ({
        ...current,
        scheduledPlanId: plan.id,
        sourceSessionId: plan.sourceSessionId,
        effortMessage: null,
        exercises,
        // 목록을 이 계획으로 통째로 바꾼다 — 남아 있던 인터벌 표식이 새 종목을 블록으로 읽지 않게 푼다.
        // [빼기]가 아니므로 인터벌 계획은 지우지 않는다(연결만 푼다)
        tabataMinutes: null,
        intervalStartIndex: undefined,
        intervalPlanId: undefined,
        intervalFollowUpKeys: [],
        program,
        // 계획을 담았으면 더는 앱의 제안이 아니다 — 안 지우면 push가 이 목록을 계획에 안 쓰고
        // (`decidePlanPush`), 퀘스트 문구가 "지난 운동으로 세팅해 뒀어요"로 남는다 (2026-11-26)
        suggestedForDayKey: null,
      }));
      // 이 계획과 맞춘 상태로 적는다 — 안 적으면 다음 쓰기가 같은 내용을 한 번 더 쓴다
      rememberPlanSync({
        planId: plan.id,
        updatedAt: plan.updatedAt,
        json: planExercisesKey(toPlanExercises(exercises)),
      });
      setSubTab("workout");
      // 무게는 **비동기로 뒤따라 채운다.** 지난 기록 조회를 기다리느라 화면 전환이
      // 늦어지면, 사용자는 버튼이 안 먹은 줄 안다.
      if (program) void fillProgramLoads(exercises);
      if (options?.startNow) {
        // `setDraft`가 `draftRef`를 동기 갱신하므로 바로 시작해도 최신 목록을 본다
        // (beginTabata와 같은 경로).
        await handleStart();
        return draftRef.current.startedAtMs !== null;
      }
    } finally {
      if (options?.startNow) startingPlanRef.current = false;
    }
    // 동기화가 담은 것은 알리지 않는다 (2026-10-13) — 운동 탭 목록이 곧 오늘 계획이라
    // 알릴 소식이 아니고, 완료 직후에는 결과 화면과 예정표 정리 실패 안내를 덮었다
    if (!options?.fromSync) {
      showToast("예정표를 불러왔어요 — 준비되면 운동을 시작하세요");
    }
    return true;
  }

  /**
   * 프로그램 운동의 시작 무게를 최근 성공 기록에서 채운다 (계획 2026-08-12).
   *
   * ⚠️ **기록이 없으면 아무것도 넣지 않는다.** 0kg을 확정하면 사용자는 "앱이 정한
   *    무게"로 읽고 그 값이 기록에 남는다. 그 경우 화면이 반복 범위 안내를 띄운다.
   *
   * 근거는 `getProgramLoadEvidence()`가 준다 — 최신 세션의 완료 세트에
   * **지난 체감까지** 실어 오므로, 상한을 채우고 `적당함`이었으면 다음 회차가
   * 한 단위 올라간다.
   */
  async function fillProgramLoads(exercises: LocalExercise[]) {
    const initialWeightsByExercise = new Map(
      exercises.map((exercise) => [
        exercise.key,
        exercise.sets.map((set) => [set.key, set.weightKg] as const),
      ]),
    );
    const prescribed = exercises.filter((ex) => ex.prescription);
    if (prescribed.length === 0) return;
    const results = await Promise.all(
      prescribed.map(async (ex) => {
        // ⚠️ `getLastRecordedSets`가 아니다. 저건 '직전 기록 불러오기'가 draft에
        //    그대로 담는 값이라 지난 체감을 실으면 피드백 시트가 안 뜬다.
        const previous = await getProgramLoadEvidence(userId, ex.name).catch(
          () => [],
        );
        return {
          key: ex.key,
          load: initialProgramLoad(ex.prescription!, previous),
        };
      }),
    );
    const weightByKey = new Map(
      results
        .filter((r) => r.load.weightKg !== null)
        .map((r) => [r.key, r.load.weightKg as number] as const),
    );
    if (weightByKey.size === 0) return;
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((ex) => {
        const weightKg = weightByKey.get(ex.key);
        if (weightKg === undefined) return ex;
        // 이미 완료한 세트는 건드리지 않는다 — 기록을 덮어쓰면 안 된다.
        return {
          ...ex,
          sets: ex.sets.map((s) => {
            if (s.done) return s;
            const initialWeightKg = initialWeightsByExercise
              .get(ex.key)
              ?.find(([setKey]) => setKey === s.key)?.[1];
            if (initialWeightKg === undefined) return s;
            return {
              ...s,
              weightKg: applyProgramLoadIfUnchanged(
                s.weightKg,
                initialWeightKg,
                weightKg,
              ),
            };
          }),
        };
      }),
    }));
  }

  async function handleStart() {
    // 타바타 등에서 setDraft 직후 같은 틱에 호출돼도 최신 상태를 보도록 ref 사용
    const draft = draftRef.current;
    if (loadingExerciseKey !== null) {
      showToast("직전 기록을 불러오는 중이에요. 잠시만 기다려 주세요");
      return;
    }
    if (draft.exercises.length === 0) {
      showToast("운동을 먼저 추가하세요");
      return;
    }
    // Start 버튼은 사용자 조작이므로 5초 뒤 알림음을 위해 오디오를 미리 활성화한다.
    prepareRestCountdownAudio();
    setBusy(true);
    try {
      // 운동 시작 전 기다리던 계획 저장을 먼저 내보낸다 (이슈 #33 TASK-03). 시작하면 계획에 더 쓰지
      // 않으므로, 0.6초 안에 고친 값·[빼기]한 인터벌 지우기가 남지 않게 한다. 1.5초까지만 기다린다 —
      // 저장이 늦어도 운동 시작은 막지 않는다(못 쓴 것은 draft에 남는다)
      await flushPlanSyncBounded();
      let sessionId = draft.sessionId;
      if (!sessionId) {
        const tz = resolveTimeZone();
        const s = await createDraftSession({
          groupId,
          timezone: tz,
          // 목록에 인터벌을 담아 시작하면 draft가 분수와 시작 위치를 들고 있다 (2026-11-22)
          tabataMinutes: tabataMinutesRef.current ?? draft.tabataMinutes ?? undefined,
          intervalStartIndex:
            (tabataMinutesRef.current ?? draft.tabataMinutes) !== null
              ? normalizeIntervalStartIndex(draft.intervalStartIndex)
              : undefined,
          // 0067 — insert 시점이 이 값을 넣을 수 있는 유일한 순간이다
          program: draft.program,
        });
        sessionId = s.id;
        setDraft((d) => ({ ...d, sessionId }));
      }
      const started = await startWorkout(sessionId);
      const startedAtMs = new Date(started.started_at!).getTime();
      setDraft((d) => ({
        ...d,
        sessionId,
        startedAtMs,
      }));
      setMinimized(false); // 시작하면 큰 팝업으로 전환한다 (설계 ②)
      setFocusPos({ exerciseIndex: 0, setIndex: 0 });
      showToast("좋아요, 달궈 봅시다 🔥");
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Start saving promptly after the last set. The reward plays only AFTER
   * the server has confirmed both the completed workout and its stamp.
   */
  function scheduleAutoFinish() {
    clearAutoFinish();
    autoFinishTimer.current = setTimeout(() => {
      autoFinishTimer.current = null;
      void handleFinish();
    }, COMPLETION_AUTO_FINISH_MS);
  }

  /** 종료 버튼에서 사진도 권할까 — 자리가 다 찼거나 설정에서 껐으면 그냥 끝낸다 */
  function offersPhoto() {
    return resultPhotoCount < MAX_WORKOUT_PHOTOS && loadPhotoPrompt(userId);
  }

  function incompleteSets() {
    return draftRef.current.exercises.flatMap((e) => e.sets).filter((s) => !s.done).length;
  }

  /**
   * 끝낸 뒤에 숫자를 고친 세트까지 저장 직전에 본다 — 저장하면 고칠 수 없다.
   * ⚠️ 자동 저장(마지막 세트·휴식 끝)도 지나가야 해서 `handleFinish`에서도 부른다.
   */
  function askUnusualDone(onYes: () => void): boolean {
    return draftRef.current.exercises.some((ex, exerciseIndex) =>
      ex.sets.some(
        (set, setIndex) =>
          set.done &&
          askUnusual(ex, setIndex, {
            onYes,
            onFix: () => {
              updateSet(ex.key, setIndex, { done: false, doneAtMs: null });
              setFocusPos({ exerciseIndex, setIndex });
              setMinimized(false);
            },
          }),
      ),
    );
  }

  async function handleFinish({
    incompleteOk = false,
    closed = null,
  }: {
    incompleteOk?: boolean;
    /** 자동으로 닫힌 운동을 확인하고 저장한다 — 실제로 끝낸 시각과 시간 */
    closed?: { exercises: LocalExercise[]; endedAtMs: number; durationSeconds: number } | null;
  } = {}) {
    // 이미 저장하고 사진 화면을 보는 중이다 — 같은 운동을 또 끝내지 않는다
    if (photoPromptRef.current) return;
    // Skip an already-saved reveal without replaying complete_workout or rerolling.
    if (finishRevealRef.current) {
      finishRevealRef.current();
      return;
    }
    // 타바타 자동 완료가 setDraft 직후 호출해도 최신 상태를 보도록 ref 사용
    const draft = closed
      ? { ...draftRef.current, exercises: closed.exercises }
      : draftRef.current;
    if (!draft.sessionId) return;
    // 재진입 방지 — 버튼 disabled와 별개로, 타바타 자동 완료가 진행 중인
    // 수동 종료와 겹치면 같은 세션을 두 번 종료하려다 오류가 난다.
    if (finishingRef.current) return;
    if (!closed && askUnusualDone(() => void handleFinish({ incompleteOk }))) return;
    const incomplete = incompleteSets();
    if (!closed && incomplete > 0 && !incompleteOk) {
      setFinishAsk({ incomplete, withPhoto: offersPhoto() });
      return; // 아직 가드를 세우지 않았으므로 다음 종료가 막히지 않는다
    }
    finishingRef.current = true;
    stopRest();
    setFinishErrorId(null);
    setBusy(true);
    try {
      if (closed && closeBasis) {
        // 옛 앱에서 시작해 신호가 없던 운동도 서버가 "닫을 때가 지났다"고 알아야 저장된다.
        // 이미 닫혔으면 거절되는 것이 정상이라 넘어간다 — 진짜 문제는 아래 저장이 알려 준다
        await reportWorkoutActivity(draft.sessionId, closeBasis).catch(() => undefined);
      }
      await saveSessionExercises(draft.sessionId, draft.exercises);
      // 완료 + XP를 한 트랜잭션으로 처리한다(0022 complete_workout_v2).
      // finishWorkout는 이미 완료된 세션(0 XP 재종료 등)을 오류가 아니라
      // 조용한 성공으로 처리해, 종료 불가 상태에 갇히지 않게 한다.
      // v2는 XP 결과만 돌려주므로 완료 시각·소요 시간은 세션을 다시 읽는다.
      const sessionId = draft.sessionId;
      // 무동작으로 멈춰 있던 시간은 서버 duration에서 뺀다 (0055).
      const xp = closed
        ? await completeAutoClosedWorkout(sessionId, closed.endedAtMs, closed.durationSeconds)
        : await finishWorkout(sessionId, totalPausedSeconds());
      if (closed) setAutoClosed("saved");
      // The award RPC owns the color decision; never use Math.random() on the client.
      const stampPromise = claimWorkoutStamp(sessionId).catch(() => null);
      const s = await getSessionById(sessionId);
      const completedAtMs = s?.completed_at
        ? new Date(s.completed_at).getTime()
        : Date.now();
      /*
        운동 **중**에 찍은 사진이 있으면 여기서 인증을 확정한다 (0103, 계획 §8).

        ⚠️ 저장은 이미 끝나 있다(`ActivePhotoButton`). 여기서 하는 일은
           `set_workout_verification`을 **한 번** 불러 등급을 굳히는 것뿐이다 —
           그 RPC는 `status = 'completed'`만 받으므로 **완료 직후인 지금**이
           가장 이른 시점이다. 사진이 0장이면 아무 일도 안 한다(아래 화면의
           `VerificationPhoto` 흐름이 그대로 살아 있다).
        ⚠️ 실패해도 완료 흐름을 막지 않는다 — 기록·XP·챌린지 결과가 사진 하나
           때문에 통째로 사라지면 안 된다. 사진은 이미 저장돼 있고, 완료 화면의
           사진 관리에서 다시 확정할 수 있다.
        ⓘ 사진 XP도 여기서 청구한다 (2026-12-30). 완료 화면은 거기서 **새로** 올릴 때만
          청구해서, 운동 중에만 찍은 사람은 +10 XP를 못 받았다. 서버가 세션당 한 번만
          주므로 완료 화면과 겹쳐도 된다. 완료를 늦추지 않게 기다리지 않는다.
      */
      let photoCount: number | null = null;
      try {
        const rows = await listSessionPhotoRows(sessionId);
        photoCount = rows.length;
        // 완료 화면이 어떤 모습으로 열릴지 정한다 — 0장이면 예전 VerificationPhoto,
        // 1장 이상이면 썸네일 관리 화면.
        setResultPhotoCount(rows.length);
        setResultPhotoDone(rows.length > 0);
        if (rows.length > 0) {
          await finalizeWorkoutVerification(sessionId);
          void awardWorkoutPhotoXp(sessionId)
            .then((photoXp) => {
              if (photoXp.awarded) showToast(`인증 사진 +${photoXp.xpAwarded ?? 10} XP`);
            })
            .catch(() => undefined);
        }
      } catch {
        // 조용히 넘긴다 — 완료 화면에서 되살릴 수 있다
        setResultPhotoCount(0);
        setResultPhotoDone(false);
      }
      let planCleanupFailed = false;
      if (draft.scheduledPlanId) {
        try {
          // 세트를 하나도 안 한 종목은 오늘 계획에 남긴다 (사용자 결정 2026-10-13).
          // 자정을 넘겨 끝낸 운동이면 계획이 잠겨 있다("locked") — 실패가 아니다.
          // 인터벌·프로그램 회차 계획은 예전처럼 통째로 지운다(`settlePlanAfterWorkout`)
          await settlePlanAfterWorkout(draft.scheduledPlanId, draft.exercises);
        } catch {
          planCleanupFailed = true;
        }
      }
      // 묶이지 않은 그날 계획도 한 종목만 뺀다 (2026-11-26) — 퀘스트(제안)로 운동했거나
      // 일반+인터벌을 한 번에 했으면 다른 계획이 달력에 "예정"으로 남았다. 규칙은 `settleOtherDayPlan`.
      // 날짜는 **시작한 날**이다 — 자정을 넘겨 끝냈다고 새 날 계획을 지우면 안 된다.
      // 최선 노력이라 실패해도 완료 흐름은 그대로 간다(안내도 띄우지 않는다)
      try {
        await settleOtherDayPlans({
          userId,
          planDate: dayKey(new Date(draft.startedAtMs ?? Date.now()), resolveTimeZone()),
          excludeId: draft.scheduledPlanId,
          regular: withoutIntervalBlock(
            draft.tabataMinutes,
            draft.exercises,
            draft.intervalStartIndex,
          ),
          intervalBlock:
            draft.tabataMinutes !== null
              ? splitIntervalPlan(draft.exercises, draft.intervalStartIndex).block
              : null,
        });
      } catch (error) {
        console.warn("[plan-sync] 운동 뒤 오늘 계획 정리 실패", error);
      }
      const recapExercises = withoutIntervalBlock(
        draft.tabataMinutes,
        draft.exercises,
        draft.intervalStartIndex,
      );
      // 인터벌을 건너뛰고 끝낸 날에는 했다고 보지 않는다
      const didInterval = draft.exercises.some(
        (exercise) =>
          isIntervalBlockExercise(draft, exercise.key) && exercise.sets.some((set) => set.done),
      );
      // 칭찬에 쓸 지난 기록은 아래 판정과 **동시에** 읽는다 — 땀샷 화면이 늦어지지 않게
      const praiseLoading = loadPraiseNote({
        userId,
        sessionId,
        completedAtMs,
        exercises: recapExercises,
        intervalMinutes: didInterval ? draft.tabataMinutes : null,
      });
      // 기록 갱신 판정 — 종목마다 그 종목의 직전 기록과 비교한다. 구성이
      // 달라도 성립한다. 판정·RPC 실패는 완료 흐름을 막지 않는다.
      let recordNote: string | null = null;
      try {
        /*
          인터벌 블록은 비교하지 않는다 (설계 2026-09-29). 블록의 "반복"은 라운드
          수(8분 = 각 4)라, 지난 일반 기록이 그보다 작으면 가짜 갱신이 뜬다.
          순수 인터벌이면 비교할 것이 없어 아래가 빈손으로 끝난다.
        */
        const comparable = withoutIntervalBlock(
          draft.tabataMinutes,
          draft.exercises,
          draft.intervalStartIndex,
        );
        recordNote = await noteRecordBeaten({ userId, sessionId, exercises: comparable });
      } catch {
        recordNote = null;
      }
      // 새 결과 화면이니 지난 회차의 한마디 선택을 지운다 (2026-08-30)
      setResultCaption(null);
      setFailedPhoto(null);
      const completedResult: CompletedResult = {
        sessionId,
        feedPath: completedWorkoutFeedPath(sessionId, s?.visibility),
        completedAtMs,
        durationMinutes: s?.duration_minutes ?? 0,
        summary: summarizeVolume(toVolumeSets(draft.exercises)),
        logText: formatWorkoutLog(
          dayKey(new Date(completedAtMs), resolveTimeZone()),
          draft.exercises,
        ),
        recordNote,
        backdrop: pickNextWorkoutPhoto(
          workoutKind(recapExercises, {
            totalMinutes: s?.duration_minutes ?? 0,
            intervalMinutes: didInterval ? draft.tabataMinutes : null,
          }),
        ),
        photoFrom:
          upcomingRoom && doneDistanceKm(draft.exercises, upcomingRoom.paceLimit) > 0
            ? upcomingRoom.startDate
            : null,
        // draft를 비우기 전에 계산한다 — 아래 setDraft(emptyDraft())가 지운다
        challengeResults: activeChallengeContexts.map((context) => ({
          context,
          distanceKm: doneDistanceKm(draft.exercises, context.paceLimit),
          skippedKm: doneDistanceKm(draft.exercises) - doneDistanceKm(draft.exercises, context.paceLimit),
          // This is only a provisional single-session estimate. Confirmed UI shows
          // authoritative PERIOD totals, never these guessed per-session increments.
          gains: sessionGoalContribution({
            session: toPeriodSessionRow({
              userId,
              completedAtMs,
              exercises: draft.exercises,
              tabataMinutes: draft.tabataMinutes,
            }),
            goals: context.goals,
            timeZone: DEFAULT_TIMEZONE,
          }),
        })),
      };
      setXpEvents(buildXpEvents(xp)); // XP·배지 지급 로직은 그대로, 상세 화면만 선택 열람
      setXpDetailsOpen(false);
      // Clear persisted draft even if the user exits during the reward animation.
      clearDraft(userId);
      /*
        ⚠️ 오늘 운동했다는 사실을 **여기서 바로** 세운다 (사용자 지적 2026-08-16).

        `didWorkoutToday`는 화면에 들어올 때 `getSuggestionFacts`가 한 번만 읽는다.
        같은 화면에서 운동을 끝내면 그 값이 `false`로 남아, 방금 운동을 마쳤는데도
        빈 화면에 "오늘 뭐라도 하세요" 제안 카드가 그대로 떠 있었다.
        다시 조회하지 않는 이유: 완료했다는 것을 이 자리가 이미 알고 있다.
      */
      // 어제 운동을 오늘 확인했으면 오늘은 아직 안 한 것이다
      const tz = resolveTimeZone();
      if (dayKey(new Date(completedAtMs), tz) === dayKey(new Date(), tz)) setDidWorkoutToday(true);
      void refreshTodaySessions(); // 방금 끝낸 운동을 목록에 올린다
      // 완료 직후 다시 운동을 준비할 때 방금 기록도 목록에 포함한다.
      setPastLoaded(false);
      setPastSessions([]);
      if (planCleanupFailed) {
        showToast("운동은 완료됐지만 예정표는 달력에서 직접 삭제해 주세요");
      }
      const award = await stampPromise;
      setResultStampAward(award);
      // One saved-workout stamp for any finished routine, including Tabata.
      // Tabata's onComplete closes its sheet after this function returns, exposing
      // the same workout overlay for the stamp. Same-day/replay never re-animates.
      const showStamp = incomplete === 0
        && !xp.idempotentReplay && award?.newlyAwarded === true;
      const showSavedResult = () => {
        clearAutoFinish();
        finishRevealRef.current = null;
        setStampMoment(null);
        setResultPhotoUrl(null);
        setMoodOpen(true);
        setResult(completedResult);
        setDraft(emptyDraft(draft.restSeconds));
        setAutoClosed(null);
        // Pull pending plans only after the draft is emptied.
        void enqueuePlanSync(pullPlanNow);
      };
      const resume = () => {
        if (showStamp && award) {
          setStampMoment({sessionId, dateKey: award.dateKey, variant: award.variant});
          finishRevealRef.current = showSavedResult;
          clearAutoFinish();
          autoFinishTimer.current = setTimeout(showSavedResult, STAMP_REVEAL_DURATION_MS);
        } else {
          showSavedResult();
        }
      };
      // ⚠️ 카메라의 답은 이 기다림 **뒤에** 읽는다 — 먼저 읽으면 그사이 찍어 온 사진을 놓친다
      const praise = await praiseLoading;
      setMoodPraise(praise);
      const answer = finishCamera.answerFor(sessionId);
      const showPhotoScreen =
        answer === null
          ? shouldShowPhotoPrompt({
              enabled: loadPhotoPrompt(userId),
              replay: xp.idempotentReplay,
              photoCount,
              pendingUploads: pendingPhotosRef.current,
            })
          : answer !== "none";
      if (showPhotoScreen) {
        clearAutoFinish();
        const moment: PhotoPromptMoment = {
          shot: answer !== null && typeof answer === "object" ? answer : null,
          sessionId,
          durationMinutes: completedResult.durationMinutes,
          required: hasPendingChallengeProof(completedResult.challengeResults, (photoCount ?? 0) > 0),
          backdrop: completedResult.backdrop,
          recap: workoutRecap(recapExercises, didInterval ? draft.tabataMinutes : null),
          praise,
          resume,
        };
        photoPromptRef.current = moment;
        setPhotoPrompt(moment);
      } else {
        resume();
      }
    } catch (e) {
      if (closed) {
        setAutoClosedError(errorMessage(e));
      } else if (
        errorText(e).includes("invalid_status:cancelled") &&
        isAutoClosed(await getSessionById(draft.sessionId).catch(() => null))
      ) {
        // 종료를 누르는 사이 서버가 먼저 닫았다 — 오류 대신 확인하고 저장하게 한다
        setAutoClosed("asking");
      } else {
        setFinishErrorId(draft.sessionId);
        showToast(errorMessage(e));
      }
    } finally {
      setBusy(false);
      finishingRef.current = false;
    }
  }

  function saveAutoClosed(answer: { cardio: CardioAnswer[]; intervalDone: boolean | null }) {
    const settled = settleAutoClosed({
      draft: draftRef.current,
      recap: autoClosedRecap(draftRef.current),
      ...answer,
      nowMs: Date.now(),
    });
    if (!settled.ok) {
      setAutoClosedError(
        settled.reason === "too_long"
          ? "적은 시간이 너무 길어요. 운동을 시작한 뒤 지난 시간보다 짧게, 모두 합해 6시간보다 짧게 적어 주세요."
          : "저장할 운동이 없어요.",
      );
      return;
    }
    setAutoClosedError(null);
    void handleFinish({ closed: settled });
  }

  /** 세트 완료 시각은 그대로 둔다 — 지금 고쳤다고 지금 운동한 것이 아니다 */
  function editAutoClosedSet(setKey: string, patch: Partial<LocalSet>) {
    setDraft((d) => ({
      ...d,
      exercises: d.exercises.map((ex) => ({
        ...ex,
        sets: ex.sets.map((set) => (set.key === setKey ? { ...set, ...patch } : set)),
      })),
    }));
  }

  /** "아직 운동 중이에요" — 답한 때부터 다시 센다 */
  async function keepGoing() {
    const { sessionId } = draftRef.current;
    if (!sessionId) return;
    setBusy(true);
    setAutoClosedError(null);
    try {
      const session = await getSessionById(sessionId);
      if (session?.status !== "active") await reopenAutoClosedWorkout(sessionId);
      resumeFromPause();
      setDraft((d) => ({ ...d, autoCloseExtendedAtMs: Date.now() }));
      setAutoClosed(null);
      setStillGoing(false);
    } catch (e) {
      const message = errorText(e).includes("active_session_exists")
        ? "다른 운동이 진행 중이라 이어 갈 수 없어요. 여기까지 한 것을 저장해 주세요."
        : errorMessage(e);
      if (autoClosed === "asking") setAutoClosedError(message);
      else showToast(message);
    } finally {
      setBusy(false);
    }
  }

  async function discardAutoClosed() {
    const { sessionId, restSeconds } = draftRef.current;
    setBusy(true);
    setAutoClosedError(null);
    try {
      // 다른 기기에서 이미 저장했으면 이 폰의 사본만 치운다
      if (sessionId) await cancelUnlessClosed(sessionId, ["cancelled", "completed"]);
      setDraft(emptyDraft(restSeconds));
      setAutoClosed(null);
      void enqueuePlanSync(pullPlanNow);
    } catch (e) {
      setAutoClosedError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function startFinish(withPhoto: boolean) {
    setFinishAsk(null);
    const { sessionId } = draftRef.current;
    const settled = finishingRef.current || photoPromptRef.current || finishRevealRef.current;
    // 다시 저장할 때는 처음에 고른 것(찍어 둔 사진 포함)을 그대로 쓴다
    if (sessionId && !settled && !finishSaveError && offersPhoto()) {
      clearAutoFinish();
      if (withPhoto) finishCamera.open(sessionId);
      else finishCamera.skip(sessionId);
    }
    void handleFinish({ incompleteOk: true });
  }

  /** 사용자가 **직접 누른** 종료. ⚠️ 카메라를 여는 데까지 await를 넣지 마라 (`useFinishCamera`) */
  function requestFinish(withPhoto: boolean) {
    if (askUnusualDone(() => requestFinish(withPhoto))) return;
    const incomplete = incompleteSets();
    if (incomplete > 0 && !finishSaveError) {
      clearAutoFinish();
      setFinishAsk({ incomplete, withPhoto });
      return;
    }
    startFinish(withPhoto);
  }

  async function handleCancel() {
    if (!window.confirm("운동을 취소할까요? 이번 기록은 저장되지 않아요.")) {
      return;
    }
    clearAutoFinish();
    stopRest();
    setBusy(true);
    try {
      if (draft.sessionId) await cancelUnlessClosed(draft.sessionId);
      setDraft(emptyDraft(draft.restSeconds));
      showToast("운동을 취소했어요");
      // 계획에서 시작한 운동을 취소해도 계획은 그대로다 — 목록·카드를 다시 담는다
      void enqueuePlanSync(pullPlanNow);
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const summary = summarizeVolume(toVolumeSets(draft.exercises));
  /**
   * 화면 분기의 단일 진실 (사용자 지시 2026-08-06).
   *
   * 운동을 하나도 안 담았고 세션도 안 시작했으면, 볼륨·휴식·시작·타바타·복구
   * 안내는 전부 지금 할 일과 무관하다 — 아예 안 그린다. 새 상태를 만들지
   * 않는다: `draft.exercises.length`가 이미 그 정보를 갖고 있다.
   */
  const isEmpty = !active && draft.exercises.length === 0;
  /** 종료 버튼이 카메라까지 여는가 */
  const finishWithPhoto = active && !finishSaveError && offersPhoto();

  /**
   * 오늘의 제안 (2026-08-16). 알림과 **같은 함수**로 정한다 —
   * 설계 §3: 함수를 공유해도 입력이 갈리면 소용없어서 입력도 1비트로 낮췄다.
   */
  /**
   * 오늘 상태 카드의 파생값 (2026-08-19).
   *
   * ⚠️⚠️ 타임존은 **이 화면이 이미 쓰는 브라우저 타임존**이다. 홈은
   *    `DEFAULT_TIMEZONE`을 쓰는 알려진 불일치가 있는데(`home-client.tsx` §9),
   *    여기서 홈을 따라가면 이 화면 안에서 자정 판정이 갈린다 — 같은 화면의
   *    `getSuggestionFacts`·계획 조회가 전부 브라우저 타임존이다.
   *
   * ⚠️ 스트릭은 **전체 이력**으로 잰다. 7일만 보고 세면 홈과 다른 숫자가 나온다.
   */
  const todayStatus = useMemo(() => {
    if (!sessionMinutes) return null;
    const tz = resolveTimeZone();
    const todayKey = dayKey(new Date(), tz);
    const keys = workoutDayKeys(
      sessionMinutes.map((r) => r.completedAt),
      tz,
    );
    return {
      todayKey,
      bars: weeklyBars(sessionMinutes, todayKey, tz),
      streak: currentStreak(keys, todayKey),
      stage: streakStage(keys, todayKey),
      gap: daysSinceLastWorkout(keys, todayKey),
    };
  }, [sessionMinutes]);

  /**
   * 누적 운동일 수 — **세션 횟수가 아니라 날 수**다. 하루에 두 번 해도 하루다.
   *
   * ⚠️ 이미 손에 든 `sessionMinutes`에서 센다. RPC를 하나 더 부르지 않는다 —
   * `get_my_badge_metrics`는 `workout_count`(횟수)만 주고 날 수는 안 준다.
   *
   * ⚠️ 타임존은 위 `todayStatus`와 **같은 브라우저 타임존**이다. 여기만 다른 것을
   * 쓰면 같은 화면의 7칸 막대와 누적 날 수가 다른 하루 경계를 쓴다.
   */
  const cumulativeDays = useMemo(
    () =>
      sessionMinutes
        ? workoutDayKeys(
            sessionMinutes.map((r) => r.completedAt),
            resolveTimeZone(),
          ).length
        : null,
    [sessionMinutes],
  );

  /** 함께 모으는 방(걷기·달리기 거리)에 들어가 있는가 (0169) */
  const inTogether = activeChallengeContexts.some((c) => c.together);
  /** 1km당 이 초까지의 달리기만 더해지는 방에만 있다 (0172). 걷기를 권하지 않는다 */
  const runPaceLimit = togetherPaceLimit(activeChallengeContexts);

  const suggestionKind = useMemo(
    () =>
      // ⚠️ 재료가 다 오기 전에는 **아무 제안도 하지 않는다.** 반쯤 채워진 상태로
      //    계산하면 순간적으로 틀린 제안이 나오고, 그 순간값이 화면에 깜빡이거나
      //    `?suggest` 경로에 그대로 소비된다.
      pickSuggestionKindWhenReady(factsReady && plansReady, {
        hasPlanToday: todayPlanExists,
        didWorkoutToday,
        hasHistory,
        lastSessionWasInterval,
        isInActiveChallenge: challengeGoals !== null,
        isInTogetherChallenge: inTogether,
        signedUpDayKey,
        todayKey: dayKey(new Date(), resolveTimeZone()),
      }),
    [
      factsReady,
      plansReady,
      todayPlanExists,
      didWorkoutToday,
      hasHistory,
      lastSessionWasInterval,
      challengeGoals,
      inTogether,
      signedUpDayKey,
    ],
  );

  /**
   * 화면에 그리는 퀘스트 종류 — **퀘스트는 매일 생긴다** (사용자 지시 2026-11-06 "제안
   * 없는 날 카드는 필요 없지 않아?").
   *
   * `pickSuggestionKind`가 `null`을 주는 날 중 오늘 계획이 없고 운동도 안 한 날은 가입 창이
   * 지난 무기록 사용자뿐이다(이력이 있으면 지난 운동·인터벌이 나온다). 그 사람에게는 걷기
   * 퀘스트를 준다. ⚠️ **알림은 그대로 조용하다** — 알림 쪽 `pickSuggestionKind`는 건드리지
   * 않았다(가입만 하고 잊은 사람에게 영원히 가는 알림은 차단으로 이어진다). 이 값은 화면
   * 카드에만 쓰고, 자동 세팅(`shouldAutoSetQuest`)에도 쓰지 않는다 — 누르면 담긴다.
   */
  const questKind: SuggestionKind | null =
    suggestionKind ??
    (factsReady && plansReady && !todayPlanExists && !didWorkoutToday ? "walk" : null);

  /** 진행 중인 챌린지 목표에 맞춘 오늘의 분류 (없으면 null → 기존 퀘스트) */
  const challengeFocus = useMemo(
    () => pickChallengeFocus(challengeGoals, dayKey(new Date(), resolveTimeZone())),
    [challengeGoals],
  );

  /**
   * 챌린지가 없을 때 퀘스트가 겨냥할 것 — **다음 진화** (사용자 지시 2026-11-22).
   * 챌린지 목표가 있으면 그쪽이 우선이라 읽지도 않는다. 못 읽어도 기록 화면은 산다(카드만 숨는다).
   */
  const missionWanted = challengeLoaded && challengeFocus === null;
  useEffect(() => {
    if (!missionWanted) return; // 보이는 쪽에서 `shownMission`이 가린다 — 여기서 상태를 지우지 않는다
    let cancelled = false;
    void getMyEvolutionMission(dayKey(new Date(), resolveTimeZone()))
      .then((mission) => {
        if (!cancelled) setEvolutionMission(mission);
      })
      .catch(() => {
        if (!cancelled) setEvolutionMission(null);
      });
    return () => {
      cancelled = true;
    };
  }, [missionWanted, userId]);

  /** 챌린지 목표가 생기면 이미 읽은 미션도 가린다 */
  const shownMission = missionWanted ? evolutionMission : null;

  /** 진화 미션 종목을 목표 세트까지 담고 목록 화면으로 간다. 이미 목록에 있는 종목은 건너뛴다 */
  function addEvolutionMissionExercises() {
    if (!shownMission) return;
    const have = new Set(draftRef.current.exercises.map((e) => e.name.replace(/\s+/g, "").toLowerCase()));
    const fresh = shownMission.exercises.filter(
      (e) => !have.has(e.exerciseKey.replace(/\s+/g, "").toLowerCase()),
    );
    const { picks, missing } = missionPicks(fresh, catalog);
    if (picks.length === 0) {
      showToast(
        fresh.length === 0
          ? "이미 목록에 담겨 있어요"
          : `종목 목록에서 ${missing[0]} 등을 찾지 못했어요. 운동 목록에서 직접 골라 주세요`,
      );
      return;
    }
    setCustomMode(false);
    setQuestListOpen(true);
    addConfiguredExercises(picks);
  }

  /**
   * 오늘 카드의 "오늘의 운동" 한 줄 (2026-08-19).
   *
   * ⚠️⚠️ **담긴 종목이 있을 때만 말한다.** 처음엔 제안(`suggestionCopy`)까지
   *    실었는데, 개발 서버에서 보니 바로 아래 제안 카드가 같은 말을 하고 그
   *    아래 버튼이 또 같은 말을 해서 **한 화면에 같은 문장이 세 번** 나왔다
   *    (`오늘의 운동 · 지난번 그 운동부터 다시` / `지난번 그대로 담아 뒀어요` /
   *    `지난번 그대로 담기`). 화면을 안 봤으면 못 잡았을 종류다.
   *
   *    "오늘 뭐 하지"의 답은 **아래 제안 카드가 이미 한다** — 거긴 누를 수도
   *    있다. 이 줄은 목록이 길어졌을 때의 요약이다.
   */
  const todayLine = useMemo(() => {
    const names = draft.exercises.map((e) => e.name);
    if (names.length === 0) return null;
    return names.length <= 3
      ? names.join(" · ")
      : `${names.slice(0, 3).join(" · ")} 외 ${names.length - 3}`;
  }, [draft.exercises]);

  /**
   * 푸시에서 온 `?suggest`를 읽어 오늘의 제안을 담는다 (2026-08-16).
   *
   * ⚠️⚠️ **읽기와 쓰기를 두 이펙트로 나눈 이유가 있다 — 합치면 기능이 죽는다.**
   *    마운트 첫 렌더의 `suggestionKind`는 **항상 `null`**이다. 재료
   *    (`getSuggestionFacts`)가 아직 서버에서 안 왔고, 그 초기값
   *    (`hasHistory=false` · `signedUpDayKey="1970-01-01"`)으로 계산하면
   *    유예 창 밖이라 `null`이 나온다. 한 이펙트에서 주소를 지우고 `null`이라
   *    반환해 버리면, 나중에 제안이 정해져 다시 돌 때는 **주소에 표식이 없어서**
   *    또 반환한다 — 알림을 눌러도 아무것도 안 담긴다.
   *    2026-08-16 개발 서버 확인에서 실제로 이 상태였다.
   *
   * ⚠️⚠️ **`useSearchParams`를 쓰지 마라.** 이 저장소는 그 훅을 두 번 거부했다
   *    (`record-view.ts:8`, `auth/callback/page.tsx:50`) — Suspense 경계를 요구해
   *    빌드가 CSR로 떨어진다. 여기서는 `window.location.search`를 이펙트 안에서
   *    읽으므로 훅이 아니고, 경계도 필요 없다.
   *
   * ⚠️ `record-view.ts`의 모듈 변수 방식은 여기서 **쓸 수 없다.** 푸시는 앱을
   *    URL로 **새로** 열어서 그 모듈이 초기값(false)으로 평가된다.
   */
  const suggestRequestedRef = useRef(false);
  const suggestConsumedRef = useRef(false);
  /*
    챌린지 순위가 내려간 사람의 알림(`rank_drop`)으로 들어왔나 — `?suggest=overtake` (2026-11-15).

    ⚠️ **담을지 말지는 평소 `?suggest`와 같은 가드가 정한다**(`suggestionKind`가 null이면
       — 오늘 계획이 있거나 이미 운동했거나 — 아무것도 안 담는다). 이 표식은 **종류만**
       바꾼다(`overtakeSuggestionKind`). 계획이 있는 날 이 경로가 종목을 덮어쓰면 안 된다.
    ⚠️ 무엇을 겨냥한 제안이었는지는 알림의 meta(목표 종류)에서 읽는다. `undefined` =
       아직 못 읽음 → 읽을 때까지 기다린다. 못 읽으면(`null`) 평소 제안으로 대체한다.
  */
  const overtakeRequestedRef = useRef(false);
  /**
   * 읽어 온 목표 종류. 상자(`{ goal }`)에 담는 이유 — 같은 탭에서 순위 알림을 또 누르면
   * 값이 같아도 **새 상자**라 아래 (2)번 이펙트가 다시 돈다. 맨 값이면 React가 "안 바뀌었다"로
   * 보고 다시 그리지 않아 두 번째 알림이 아무 일도 안 한다.
   */
  const [overtakeGoal, setOvertakeGoal] = useState<{ goal: string | null } | undefined>(
    undefined,
  );
  /** 목표 종류를 읽는 중 — (2)번 이펙트가 옛 상자로 먼저 담지 않게 */
  const overtakeLoadingRef = useRef(false);

  /*
    피드의 `이 운동 따라하기` — `/record?copy=<sessionId>` (2026-08-31).

    ⚠️ `?suggest`와 **같은 두 단계**다. (1) 표식을 즉시 읽고 주소에서 지운다,
       (2) 재료(카탈로그)가 준비되면 그때 한 번만 담는다. 한 단계로 합치면
       카탈로그가 아직일 때 담겨 종목이 전부 "코어"로 떨어진다.

    ⚠️ URL에 운동 JSON을 싣지 않는다. **session id 하나만** 넘기고 조회와 RLS를
       재사용한다 — 실어 보내면 그게 두 번째 진실이 되고, 권한 검사도 우회된다.
  */
  const copyRequestedRef = useRef<string | null>(null);
  const copyConsumedRef = useRef(false);

  /*
    지금 주소의 쿼리 — **주소가 바뀔 때마다** 아래 (1)번이 다시 돈다 (2026-12-08).

    ⚠️⚠️ 옛 (1)번은 `[]`(처음 열릴 때 한 번)이었다. 기록 탭은 앱이 처음 여는 화면이라
       사용자가 대개 여기 있는데, 그 상태에서 운동 제안·순위 알림을 누르면 Next가 같은 화면을
       다시 그리기만 하고 마운트는 안 해서 **주소만 바뀌고 아무 일도 없었다**(개발 서버 실측).
       `useLocationSearch`가 라우터 이동·뒤로가기·`notifyUrlChange`를 다 잡는다.
  */
  const locationSearch = useLocationSearch();

  // (1) 표식은 **즉시** 읽고 주소에서 지운다. 안 지우면 새로고침마다 다시 담긴다.
  useEffect(() => {
    if (!locationSearch) return;
    const params = new URLSearchParams(locationSearch);
    const copyId = params.get("copy");
    const hasSuggest = params.has("suggest");
    const hasCheck = params.has("check");
    if (!hasSuggest && !copyId && !hasCheck) return;
    if (hasCheck) {
      checkRequestedRef.current = true;
      void reconcile(true);
    }
    if (hasSuggest) {
      // 새 알림이다 — 지난번에 담았어도 다시 판단한다. 목록이 이미 차 있으면
      // `shouldApplySuggestion`이 막으므로 덮어쓰지 않는다.
      suggestRequestedRef.current = true;
      suggestConsumedRef.current = false;
      overtakeRequestedRef.current = params.get("suggest") === "overtake";
    }
    if (hasSuggest && overtakeRequestedRef.current) {
      overtakeLoadingRef.current = true;
      getLatestRankDropGoalType()
        .then((goal) => setOvertakeGoal({ goal }))
        .catch(() => setOvertakeGoal({ goal: null }))
        .finally(() => {
          overtakeLoadingRef.current = false;
        });
    }
    if (copyId) {
      copyRequestedRef.current = copyId;
      copyConsumedRef.current = false;
    }
    window.history.replaceState({}, "", window.location.pathname);
    // 지운 것도 알린다 — 안 알리면 스냅샷이 옛 주소에 머물러, 같은 알림을 또 누르면
    // "안 바뀌었다"로 보여 이 이펙트가 다시 돌지 않는다.
    notifyUrlChange();
  }, [locationSearch, reconcile]);

  // (2) 카탈로그가 준비되면 그때 담는다. 한 번만.
  useEffect(() => {
    if (
      !shouldApplyCopy({
        requested: copyRequestedRef.current !== null,
        consumed: copyConsumedRef.current,
        catalogReady: catalog.length > 0,
        workoutStarted: draftRef.current.startedAtMs !== null,
      })
    ) {
      return;
    }
    const sessionId = copyRequestedRef.current!;
    copyConsumedRef.current = true;

    void (async () => {
      try {
        // 타바타인지 먼저 가른다. 이 조회가 없으면 친구 타바타가 일반 운동이 된다.
        const source = await getSessionCopySource(sessionId);
        if (!source) {
          showToast("지금은 볼 수 없는 운동이에요");
          return;
        }
        setSubTab("workout");
        // 내 운동을 따라하는 경우도 있다(내 피드 카드). 그때는 이미 내 무게라
        // 갈아 끼울 필요가 없다.
        await addPastSession(sessionId, source, source.ownerId !== userId);
      } catch {
        showToast("운동을 불러오지 못했어요");
      }
    })();
    // addPastSession은 렌더마다 새로 만들어진다. ref가 한 번만 돌게 막는다.
    // `locationSearch` — 같은 탭에서 새 `?copy=`가 오면 카탈로그가 그대로여도 다시 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.length, locationSearch]);

  // (2) 제안이 정해지면 **그때** 담는다. 한 번만.
  useEffect(() => {
    // 순위가 내려간 알림이면 목표 종류를 읽을 때까지 기다린다(못 읽으면 null로 대체).
    if (
      overtakeRequestedRef.current &&
      (overtakeGoal === undefined || overtakeLoadingRef.current)
    ) {
      return;
    }
    const goalType = overtakeGoal?.goal ?? null;
    // 판정은 `shouldApplySuggestion`이 한다 — 규칙이 화면에 흩어져 있으면
    // 테스트가 못 잡는다. 그 함수의 주석이 왜 두 단계인지 설명한다.
    // ⚠️ 종류만 바뀐다. `suggestionKind`가 null(계획 있음·이미 운동함)이면 그대로 null이다.
    const kind = overtakeRequestedRef.current
      ? overtakeSuggestionKind(suggestionKind, goalType)
      : suggestionKind;
    if (
      !shouldApplySuggestion({
        requested: suggestRequestedRef.current,
        consumed: suggestConsumedRef.current,
        kind,
        draftExerciseCount: draftRef.current.exercises.length,
        workoutStarted: draftRef.current.startedAtMs !== null,
      })
    ) {
      return;
    }
    suggestConsumedRef.current = true;
    void applySuggestion(
      kind!,
      overtakeRequestedRef.current ? focusForGoalType(goalType) : null,
    );
    // applySuggestion은 렌더마다 새로 만들어진다. ref가 한 번만 돌게 막는다.
    // `locationSearch` — 같은 탭에서 새 `?suggest`가 오면 제안 종류가 그대로여도 다시 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestionKind, overtakeGoal, locationSearch]);

  // (3) 오늘의 퀘스트 (2026-11-06) — 계획 없는 날, 지난 운동으로 오늘 목록을 **자동 세팅**한다.
  //     하루 한 번(이 기기), 목록이 비었고 운동 전일 때만. 달력 계획은 만들지 않는다
  //     (`decidePlanPush`가 제안 draft를 쓰지 않는다). 규칙은 `shouldAutoSetQuest`.
  const questAutoRef = useRef(false);
  // 퀘스트 카드 오른쪽에 그릴 내 캐릭터 (현재 단계 · 외형). 못 읽으면 null → 그림 없이 카드만.
  const questHeroSrc = useMyCharacterFullSrc();
  // 퀘스트 카드 아래 운동 목록(준비·팁·운동 카드)을 펼쳤나 — 카드가 떠 있을 때만 접혀 있다
  const [questListOpen, setQuestListOpen] = useState(false);
  /**
   * "내 방법으로 시작" 모드 (사용자 지시 2026-11-07 — "퀘스트 카드와 아래 타일은 분리해서").
   * 타일로 직접 고른 날은 퀘스트도 오늘 계획도 건드리지 않는다: 계획과 주고받는 자동 저장·불러오기를
   * 끄고, 퀘스트 카드는 숨긴다. 켜진 값은 그날 안에서 기억한다(새로고침해도 유지).
   */
  const customStorageKey = `gnd-quest-custom:${userId}:${dayKey(new Date(), resolveTimeZone())}`;
  const [customToday, setCustomToday] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(customStorageKey) === "1";
    } catch {
      return false; // 못 읽으면 꺼진 것으로
    }
  });
  const customTodayRef = useRef(customToday);
  /** 타일로 선택 화면을 연 뒤 아직 아무것도 안 고른 상태 — 그때 목록에 있던 운동 키 */
  const pendingCustomRef = useRef<{ keys: Set<string> } | null>(null);
  function setCustomMode(on: boolean) {
    customTodayRef.current = on;
    setCustomToday(on);
    try {
      if (on) window.localStorage.setItem(customStorageKey, "1");
      else window.localStorage.removeItem(customStorageKey);
    } catch {
      /* 저장소를 못 써도 이 화면에서는 동작한다 */
    }
  }
  /**
   * 지금 목록이 "내 방법으로 고른 목록"인가 — 표시가 켜져 있고, 목록이 있고, **계획에 안 묶여 있다**.
   * 계획에 묶인 목록(오늘 계획을 불러온 것)은 내 방법이 아니라 계획이다: 퀘스트 카드로 보이고
   * 계획과 자동으로 주고받는다. 표시는 그날 내내 남으므로 이 판정이 없으면, 오늘 타일을 한 번
   * 써 본 폰은 나중에 계획이 담겨도 카드 없이 바로 목록이 뜬다 (사용자 신고 2026-11-07).
   */
  function isCustomListNow(): boolean {
    const d = draftRef.current;
    return customTodayRef.current && d.exercises.length > 0 && d.scheduledPlanId === null;
  }

  // 타일로 연 선택 화면에서 새 운동이 담기면 → 퀘스트·계획 목록은 빼고 고른 것만 남긴다
  useEffect(() => {
    const pending = pendingCustomRef.current;
    if (!pending) return;
    if (!draft.exercises.some((exercise) => !pending.keys.has(exercise.key))) return;
    pendingCustomRef.current = null;
    setCustomMode(true);
    setDraft((current) => ({
      ...current,
      exercises: current.exercises.filter((exercise) => !pending.keys.has(exercise.key)),
      scheduledPlanId: null,
      sourceSessionId: null,
      effortMessage: null,
      program: null,
      tabataMinutes: null,
      // 인터벌 연결도 푼다 — [빼기]가 아니므로 인터벌 계획은 지우지 않는다
      intervalPlanId: undefined,
      intervalFollowUpKeys: [],
      suggestedForDayKey: null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.exercises]);

  // 아무것도 안 고르고 선택 화면을 닫았으면 표시를 거둔다 (닫은 직후 담기는 길이 있어 잠깐 기다린다)
  useEffect(() => {
    if (pickerOpen || tabataOpen) return;
    const timer = window.setTimeout(() => {
      pendingCustomRef.current = null;
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [pickerOpen, tabataOpen]);
  useEffect(() => {
    if (questAutoRef.current) return;
    // 알림(`?suggest=1`)으로 들어왔으면 위 (2)번 경로가 이미 담는다 — 여기서 또 담으면
    // 비동기 조회가 끝나기 전이라 목록이 아직 비어 보여 **두 번 담긴다**.
    if (suggestRequestedRef.current || suggestConsumedRef.current) return;
    const todayKey = dayKey(new Date(), resolveTimeZone());
    const storageKey = `gnd-quest-auto:${todayKey}`;
    let doneToday = false;
    try {
      doneToday = window.localStorage.getItem(storageKey) === "1";
    } catch {
      /* 저장소를 못 읽으면 이 마운트에서만 한 번 — 아래 ref가 막는다 */
    }
    if (
      !shouldAutoSetQuest({
        kind: suggestionKind,
        draftExerciseCount: draftRef.current.exercises.length,
        workoutStarted: draftRef.current.startedAtMs !== null,
        alreadyDoneToday: doneToday,
      })
    ) {
      return;
    }
    questAutoRef.current = true;
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      /* 무시 */
    }
    void applySuggestion(suggestionKind!);
    // applySuggestion은 렌더마다 새로 만들어진다. ref와 하루 한 번 표식이 막는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestionKind]);
  // 팝업 열림은 `active`에서 파생한다 — 별도 저장 없음 (설계 ②)
  /*
    인터벌 중에는 근력 오버레이를 내린다 (사용자 지시 2026-08-13).

    인터벌은 세트를 입력하는 운동이 아니다. 두 화면이 겹치면 전체화면 뒤로
    ± 버튼과 `현재 세트 1 / 1`이 비친다 — 사용자가 잡았다.
  */
  /*
    **인터벌 차례** (설계 2026-11-22) — 시작한 운동에서 앞 종목을 다 했고 블록이 남았다.
    이때는 근력 오버레이가 인터벌 종목의 `± 횟수`를 보여 주면 안 된다. 인터벌은 음악이 진행한다.
    그래서 오버레이를 내리고 인터벌 시트를 연다. 맨 앞 인터벌(옛 모양)도 같은 길이다.
  */
  const blockPrefill = inSessionIntervalPrefill();
  // 코스·종목을 카탈로그에서 못 찾으면(`blockPrefill`이 null) 인터벌 차례로 치지 않는다 —
  // 오버레이를 그대로 두어야 사람이 직접 세트를 누를 수 있다. 시트가 못 열리는데 오버레이까지 내리면 갇힌다.
  const intervalTurn =
    active &&
    draft.tabataMinutes !== null &&
    blockPrefill !== null &&
    intervalBlockPending(draft);
  const intervalBlockKey = active
    ? `${draft.sessionId}:${normalizeIntervalStartIndex(draft.intervalStartIndex)}`
    : null;
  const overlayOpen = active && autoClosed === null && !minimized && !intervalPlaying && !intervalTurn;
  const nextUp = nextUpSet(draft.exercises, active ? setFocus : undefined);
  /*
    인터벌 차례의 시트는 **effect로 열지 않고 렌더에서 도출한다** — 효과 안의 `setState`는
    `react-hooks/set-state-in-effect`가 막고 연쇄 렌더를 만든다. 차례이고, 시트가 안 열려 있고, 사람이
    한 번 닫은 블록이 아니면 열린 것으로 본다. 재생이 시작되면 `beginTabata`가 이 값을
    `tabataPrefill`로 옮겨 시트를 계속 연다(`inSession` 유지 — 재생 중 중단이 운동 전체를 취소하지 않게).
  */
  const autoIntervalPrefill =
    intervalTurn &&
    !tabataOpen &&
    !intervalPlaying &&
    !(deferredBlockKey !== null && deferredBlockKey === intervalBlockKey)
      ? blockPrefill
      : null;
  const sheetPrefill = tabataPrefill ?? autoIntervalPrefill;

  /*
    지난번 같은 번호 세트와 견준 결과 (설계 2026-08-24 §3).

    ⚠️ **`previousByName.get()`이 `undefined`면 아직 못 받은 것이다.** 그걸
    "기록 없음"으로 넘기면 자료가 도착하기 전 한 순간 `첫 기록이에요`가 번쩍인다.
    빈 배열만 "받아 봤는데 없다"이다.

    ⚠️ 유형 분기는 `previousHintFor` 안에서 한다 — 여기서 칸 목록을 만들어
    넘기면 종목과 안 맞는 것을 넘길 수 있다.
  */
  function previousHintOf(
    exercise: LocalExercise | undefined,
    setIndex: number,
  ): PreviousHint | null {
    if (!exercise) return null;
    const recorded = previousByName.get(exercise.name);
    if (recorded === undefined) return null;
    const set = exercise.sets[setIndex];
    if (!set) return null;
    return previousHintFor({
      previousSets: recorded,
      setIndex,
      current: {
        weightKg: set.weightKg,
        reps: set.reps,
        distanceKm: set.distanceKm,
        durationMin: set.durationMin,
        durationSec: durationSecondsOf(set),
      },
      exerciseType: exercise.exerciseType,
      measure: exercise.measure,
    });
  }

  /** 휴식 화면은 **다음에 할 세트**를 견준다 — 방금 끝낸 세트가 아니다 */
  const nextUpHint = nextUp
    ? previousHintOf(draft.exercises[nextUp.exerciseIndex], nextUp.setNumber - 1)
    : null;
  /** 아직 완료하지 않은 세트 수 — 1이면 지금 보는 것이 오늘의 마지막이다 */
  const pendingSetCount = draft.exercises.reduce(
    (count, exercise) =>
      count + exercise.sets.filter((set) => !set.done).length,
    0,
  );
  // 문구는 날짜 기준 로테이션이다 — 렌더 중 랜덤은 재렌더마다 문구가 바뀐다
  const messageDayKey = dayKey(new Date(), resolveTimeZone());
  const completionMessage = workoutCompletionMessage({
    todayKey: messageDayKey,
  });
  /** 마지막 세트를 **하기 직전**의 응원 — 완료 응원과 다른 문구다 (2026-08-09) */
  const lastSetMessage = lastSetCheer({ todayKey: messageDayKey });
  /**
   * 입력 카드는 한 벌만 만든다 (설계 ②).
   *
   * 팝업이 열려 있으면 팝업 안에, 아니면 기존 자리에 그린다. 새 입력
   * 컴포넌트를 만들지 않는 이유는 프리필·볼륨 계산·완료 토글이 두 벌이 되면
   * 갈라지기 때문이다.
   */
  const activeGuide = guideExerciseName
    ? guideForExercise(guideExerciseName)
    : null;
  const effortAskExercise = effortAsk
    ? (draft.exercises.find((ex) => ex.key === effortAsk.exKey) ?? null)
    : null;
  const focus = setFocus.exerciseIndex;
  const focusedExercise = draft.exercises[focus] ?? null;
  /** 이 종목을 마치면 할 종목 — 순서 안내(운동 중 한 줄·카드 배지·순서 시트)가 같이 쓴다 */
  const nextExercise = nextExerciseIndex(draft.exercises, focus);
  /** 운동 중 화면 ①제목·③다음 운동의 그림 (2026-10-05). 직접 만든 운동·그림 없는 운동은 null */
  function overlayImageOf(
    exercise: LocalExercise | null | undefined,
  ): OverlayExerciseImage | null {
    const id = exercise ? imageIdForAddedExercise(exercise, catalog) : undefined;
    return exercise && id ? { id, bodyPart: exercise.bodyPart } : null;
  }
  const focusedSet = focusedExercise?.sets[setFocus.setIndex] ?? null;
  const blockStart =
    draft.tabataMinutes !== null && asTabataMinutes(draft.tabataMinutes) !== null
      ? normalizeIntervalStartIndex(draft.intervalStartIndex)
      : -1;
  const blockEnd = blockStart + TABATA_EXERCISE_COUNT;
  // 블록이 4종목 다 있을 때만 한 장 카드로 묶는다 — 모자라면(깨진 draft) 낱개로 보여 준다
  const blockGrouped = blockStart >= 0 && draft.exercises.length >= blockEnd;
  const blockExercises = blockGrouped ? draft.exercises.slice(blockStart, blockEnd) : [];
  const blockDone =
    blockGrouped && blockExercises.every((ex) => ex.sets.every((set) => set.done));
  const exerciseCards = draft.exercises.flatMap((ex, i) =>
    blockGrouped && i >= blockStart && i < blockEnd
      ? i === blockStart
        ? [
            <IntervalBlockCard
              key={`interval-block-${ex.key}`}
              minutes={asTabataMinutes(draft.tabataMinutes) as TabataMinutes}
              names={blockExercises.map((exercise) => exercise.name)}
              done={blockDone}
              onStart={intervalTurn ? () => void openIntervalInSession() : undefined}
              onMoveUp={!active && blockStart > 0 ? () => shiftIntervalBlock(-1) : undefined}
              onMoveDown={
                !active && blockEnd < draft.exercises.length
                  ? () => shiftIntervalBlock(1)
                  : undefined
              }
              onRemove={!active ? removeIntervalBlock : undefined}
            />,
          ]
        : []
      : [
    <ExerciseCard
      key={ex.key}
      exercise={ex}
      imageId={imageIdForAddedExercise(ex, catalog)}
      index={blockGrouped ? cardNumberIndex(i, draft.intervalStartIndex) : i}
      active={active}
      loadingLast={loadingExerciseKey === ex.key}
      loadLastDisabled={loadingExerciseKey !== null}
      onLoadLast={() => void loadLastExercise(ex)}
      onUpdateSet={(si, patch) => updateSetFromCard(ex, si, patch)}
      onToggleDone={(si) => toggleDone(ex.key, si)}
      onAddSet={() => addSet(ex.key)}
      onRemoveSet={() => removeSet(ex.key)}
      onRemoveExercise={() => removeExercise(ex.key)}
      onLongPress={openReorder}
      turn={
        !active
          ? null
          : i === focus && ex.sets.some((set) => !set.done)
            ? "now"
            : i === nextExercise
              ? "next"
              : null
      }
      onOpenGuide={setGuideExerciseName}
    />,
      ],
  );
  /*
    세트 시계 (2026-08-28).

    돌고 있으면 **잰 초**, 멈춰 있으면 **세트에 담긴 초**를 보여준다. 계획에서
    담아 온 세트는 `durationSec`가 없고 `durationMin`만 있으므로
    `durationSecondsOf`를 거친다 — 안 거치면 `30분 러닝` 계획이 `0초`로 뜬다.

    `nowMs`는 `useIdleGuard`가 1초마다 준다. **새 타이머를 만들지 않았다.**
  */
  const focusedFields = focusedExercise
    ? amountFields(focusedExercise.exerciseType, focusedExercise.measure)
    : [];
  const timerRunning = timer !== null && timer.focusKey === timerFocusKey;

  // ── 유산소 진입 5초 뒤 자동 타이머 (2026-11-22) ──────────────────
  // 자동 시작은 세트마다 한 번. 중단한 타이머가 재진입만으로 다시 켜지지 않게 draft에 기억한다.
  const cardioSetKey =
    focusedExercise && focusedSet
      ? `${focusedExercise.key}:${focusedSet.key}`
      : null;
  // 휴식 중에는 걸지 않는다 — 휴식이 트레드밀 기록에 섞였다 (2026-11-28, `cardioAutoStartReady`)
  const cardioAutoKey =
    cardioSetKey !== null &&
    cardioAutoStartReady({
      active,
      overlayOpen,
      paused,
      busy,
      timerRunning,
      resting: restRemaining !== null,
      isCardio: focusedExercise?.exerciseType === "cardio",
      setPending: focusedSet !== null && !focusedSet.done,
      alreadyAutoStarted: (draft.cardioAutoStartedKeys ?? []).includes(cardioSetKey),
      overdue: autoClosed !== null || overdueAtOpen === sameWorkoutKey(draft),
    })
      ? `${draft.sessionId}:${cardioSetKey}`
      : null;

  /** 전부 유산소면 0 — `운동 시작`이 곧 뛰기 시작이다 (사용자 요청 2026-12-26) */
  const cardioDelayMs = cardioAutoStartDelayMs({
    exercises: draft.exercises,
    isInterval: draft.tabataMinutes !== null,
  });

  const startFocusedTimer = useCallback(
    (source: "auto" | "manual", scheduledAtMs?: number) => {
      const current = draftRef.current;
      if (!current.sessionId || current.startedAtMs === null || current.pausedAtMs !== null) return;
      if (!focusedExercise || !focusedSet || focusedSet.done) return;
      const liveExercise = current.exercises.find((ex) => ex.key === focusedExercise.key);
      if (!liveExercise?.sets.some((set) => set.key === focusedSet.key && !set.done)) return;
      const key = `${focusedExercise.key}:${focusedSet.key}`;
      if (source === "auto" && (current.cardioAutoStartedKeys ?? []).includes(key)) return;

      if (source === "manual") prepareRestCountdownAudio();
      markActivity();
      const startedAtMs = scheduledAtMs ?? Date.now();
      const pauseBaselineSeconds = current.pausedSeconds;
      const baseSeconds = measuredBaseSeconds({
        exerciseKey: focusedExercise.key,
        set: focusedSet,
        measuredKeys: current.timedMeasuredKeys,
      });
      // 목표 = 처음 켤 때 세트에 담긴 초. 이어서 잴 때는 그 칸이 이미 **잰 값**이라
      // 목표로 쓰면 켜자마자 "목표 달성"이 뜬다(2026-11-28) — 그래서 처음 켤 때
      // 적어 둔 원래 목표를 읽는다(2026-12-13, 거꾸로 세기가 이어서 재기에도 남게).
      const targetSec = timerTargetSecondsFor({
        exerciseKey: focusedExercise.key,
        set: focusedSet,
        measuredKeys: current.timedMeasuredKeys,
        timedTargets: current.timedTargets,
      });
      const targetKey = timedMeasureKey(focusedExercise.key, focusedSet.key);
      if (baseSeconds === 0 && targetSec > 0 && current.timedTargets?.[targetKey] !== targetSec) {
        setDraft((previous) => ({
          ...previous,
          timedTargets: { ...(previous.timedTargets ?? {}), [targetKey]: targetSec },
        }));
      }
      setTimer({ startedAtMs, focusKey: timerFocusKey, targetSec, pauseBaselineSeconds, baseSeconds });
      saveSetTimer(userId, {
        sessionId: current.sessionId,
        exerciseKey: focusedExercise.key,
        setIndex: setFocus.setIndex,
        startedAtMs,
        targetSec,
        pauseBaselineSeconds,
        baseSeconds,
      });
      if (focusedExercise.exerciseType === "cardio") {
        setDraft((previous) => ({
          ...previous,
          cardioAutoStartedKeys: (previous.cardioAutoStartedKeys ?? []).includes(key)
            ? previous.cardioAutoStartedKeys
            : [...(previous.cardioAutoStartedKeys ?? []), key],
        }));
      }
      if (source === "auto") {
        // 이미 준비된 오디오가 동작 가능하면 삐 소리. iOS 차단 시에도 시간은 시작된다.
        playRestCountdownBeep({ durationSeconds: 0.35 });
      }
    },
    [focusedExercise, focusedSet, setFocus.setIndex, timerFocusKey, userId, setDraft, markActivity],
  );

  /** 이 세트만 자동 시작을 끈다. "이미 처리한 세트"로 적어 두면 재진입해도 다시 켜지지 않는다. */
  const cancelCardioAutoStart = useCallback(() => {
    if (!cardioSetKey) return;
    cardioAutoDeadlineRef.current = null;
    setDraft((previous) => ({
      ...previous,
      cardioAutoStartedKeys: (previous.cardioAutoStartedKeys ?? []).includes(cardioSetKey)
        ? previous.cardioAutoStartedKeys
        : [...(previous.cardioAutoStartedKeys ?? []), cardioSetKey],
    }));
  }, [cardioSetKey, setDraft]);

  useEffect(() => {
    if (!cardioAutoKey) {
      cardioAutoDeadlineRef.current = null;
      return;
    }
    const endsAtMs = Date.now() + cardioDelayMs;
    cardioAutoDeadlineRef.current = { key: cardioAutoKey, endsAtMs };
    const timeoutId = window.setTimeout(() => {
      if (cardioAutoDeadlineRef.current?.key !== cardioAutoKey) return;
      cardioAutoDeadlineRef.current = null;
      // iOS에서 화면이 잠들어 타이머 콜백이 늦게 실행돼도 실제 시작 예정시각을 적용한다.
      startFocusedTimer("auto", endsAtMs);
    }, cardioDelayMs);
    return () => {
      window.clearTimeout(timeoutId);
      if (cardioAutoDeadlineRef.current?.key === cardioAutoKey) {
        cardioAutoDeadlineRef.current = null;
      }
    };
  }, [cardioAutoKey, cardioDelayMs, startFocusedTimer]);
  const cardioCountdownSeconds =
    cardioDelayMs > 0 && cardioAutoKey && cardioAutoDeadlineRef.current?.key === cardioAutoKey
      ? Math.max(1, Math.ceil((cardioAutoDeadlineRef.current.endsAtMs - nowMs) / 1_000))
      : cardioDelayMs > 0 && cardioAutoKey ? 5 : null;

  const timerSeconds =
    timer !== null && timerRunning
      ? setTimerSeconds({
          startedAtMs: timer.startedAtMs,
          nowMs,
          pausedSeconds: draft.pausedSeconds,
          pausedAtMs: draft.pausedAtMs,
          pauseBaselineSeconds: timer.pauseBaselineSeconds,
          baseSeconds: timer.baseSeconds,
        })
      : focusedSet
        ? durationSecondsOf(focusedSet)
        : 0;
  /** 시계로 굳힌 적 있는 세트 — 버튼이 `▶ 이어서 재기`가 된다 (2026-11-28) */
  const timerResumes =
    focusedExercise !== null &&
    focusedSet !== null &&
    (draft.timedMeasuredKeys ?? []).includes(
      timedMeasureKey(focusedExercise.key, focusedSet.key),
    );
  /**
   * 멈춰 있을 때의 목표 (돌 때는 시작 시점 값을 쓴다). 잰 적 없는 세트는 담긴 값
   * 자체, 잰 세트는 처음 켤 때 적어 둔 원래 목표 — 없으면 0 (2026-12-13).
   */
  const timerTargetSeconds =
    focusedExercise && focusedSet
      ? timerTargetSecondsFor({
          exerciseKey: focusedExercise.key,
          set: focusedSet,
          measuredKeys: draft.timedMeasuredKeys,
          timedTargets: draft.timedTargets,
        })
      : 0;
  /** 유산소만 목표를 거꾸로 보여준다 (사장님 지시 2026-12-13). 홀드는 그대로 올라가며 센다 */
  const timerCountsDown = focusedExercise?.exerciseType === "cardio";
  /*
    목표 시간에 닿으면 **한 번 삐** (사장님 결정 2026-08-28, B안).

    ⚠️ **멈추지 않는다.** 자동 종료는 목표를 상한으로 만들어 30초 목표에 37초
    버틴 기록을 못 담는다. 매달리는 동안 화면을 못 보니 소리로만 알리고 계속 센다.

    ⚠️ 판정은 `goalReachedBeep()`이 한다 — 여기에 조건을 다시 적으면 "한 번만
    운다"·"목표 0이면 안 운다" 규칙이 두 곳으로 갈라진다.

    ⚠️ `setState`를 부르지 않는다(`react-hooks/set-state-in-effect`). 낸 적이
    있는지는 **ref**에 적는다 — 렌더를 다시 돌릴 이유가 없는 기억이다.
  */
  useEffect(() => {
    if (!timerRunning || timer === null) return;
    const key = goalBeepKey(timer.focusKey, timer.startedAtMs);
    const beep = goalReachedBeep({
      seconds: timerSeconds,
      targetSeconds: timer.targetSec,
      alreadyPlayed: goalBeepedRef.current === key,
      baseSeconds: timer.baseSeconds,
    });
    if (!beep) return;
    goalBeepedRef.current = key;
    playRestCountdownBeep(beep);
  }, [timerRunning, timer, timerSeconds]);

  /*
    결과 화면에 들어오면 **사진 수를 서버에서 한 번 다시 읽는다** — `handleComplete`
    가 스스로 실패했을 때를 위한 그물이다 (2026-09-10).

    ⚠️ 늦게 끝난 업로드를 이어받는 것은 **여기가 아니다.** 그건 `ActivePhotoButton`
       의 `onCountChange` 가 한다(아래 `photoSlot` 참조). 실측에서 확인했다:
       완료 RPC 3.7초 → 사진 수 읽기 **0행** → 20.1초에 업로드가 끝나 행이 생겼고,
       화면을 고친 것은 `onCountChange` 였다. 이 효과는 그때 이미 0을 읽고 끝나 있었다.

    그런데도 남겨 두는 이유: `handleComplete` 는 사진 수 읽기가 **실패하면**
    `catch` 에서 `setResultPhotoCount(0)` 으로 되돌린다. 운동 중에 `onCountChange`
    가 이미 옳은 수를 넣어 뒀더라도 그 값이 0으로 덮인다. 그 경우 결과 화면은
    사진이 있는데도 옛 `VerificationPhoto` 를 그리게 되는데, 여기서 한 번 다시
    읽어 되살린다. (`handleComplete` 의 "완료 화면에서 되살릴 수 있다"가 이것이다.)

    ⓘ 세션이 바뀔 때만 돈다. 삭제·추가로 장수가 변하는 것은 `onPhotosChange` 가
      이미 따라간다 — 여기서 또 읽으면 그 값을 덮어쓴다.
    ⓘ 확정(`finalizeWorkoutVerification`)은 여기서 하지 않는다. 수를 맞춰 주면
      `SessionPhotoManager` 가 마운트되면서 제 자리에서 한다.
  */
  const resultPhotosSyncedFor = useRef<string | null>(null);
  useEffect(() => {
    const sessionId = result?.sessionId;
    if (!sessionId || resultPhotosSyncedFor.current === sessionId) return;
    resultPhotosSyncedFor.current = sessionId;
    let alive = true;
    void listSessionPhotoRows(sessionId)
      .then((rows) => {
        if (!alive) return;
        // ⚠️ 0행이면 건드리지 않는다. 이 시점에 아직 안 올라온 사진이 있을 수
        //    있고(위 실측), 그걸 0으로 덮으면 `onCountChange` 가 넣어 둔 값을
        //    도로 지운다.
        if (rows.length === 0) return;
        setResultPhotoCount(rows.length);
        setResultPhotoDone(true);
      })
      .catch(() => {
        // 못 읽어도 결과 화면을 막지 않는다. 다음에 이 세션 화면을 다시 열면
        // 또 시도할 수 있게 표시를 지운다.
        resultPhotosSyncedFor.current = null;
      });
    return () => {
      alive = false;
    };
  }, [result?.sessionId]);


  // 멈춰 있던 시간은 경과 시간에서 뺀다. 정지 중에는 정지 시작 시점에 멈춰 있다.
  const elapsedSec =
    active && draft.startedAtMs
      ? activeElapsedSeconds({
          startedAtMs: draft.startedAtMs,
          nowMs,
          pausedSeconds: draft.pausedSeconds,
          pausedAtMs: draft.pausedAtMs,
        })
      : 0;
  const pausedForSec = accumulatedPausedSeconds({
    pausedSeconds: 0,
    pausedAtMs: draft.pausedAtMs,
    nowMs,
  });
  const hh = String(Math.floor(elapsedSec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, "0");
  const ss = String(elapsedSec % 60).padStart(2, "0");
  const restMm = String(Math.floor(draft.restSeconds / 60)).padStart(2, "0");
  const restSs = String(draft.restSeconds % 60).padStart(2, "0");
  const today = new Date();
  const volumeDelta =
    prevVolume !== null ? summary.weightVolumeKg - prevVolume : null;

  if (result) {
    // 오늘 이미 올린 운동이 있으면 그 첫 운동이 오늘 피드 카드의 대표다 (`mergeSameDayFeed`)
    const firstToday = todaySessions[0];
    const todayAnchor =
      firstToday && firstToday.id !== result.sessionId ? firstToday : null;
    /*
      인증 대기면 피드로 보내지 않는다 (2026-10-19 사용자 결정, 시안 STATE 01).
      사진 필수 챌린지에 보탤 몫이 있는데 사진이 없으면 피드 버튼을 빼고, 사진을 올리면
      (`resultPhotoDone`) 그 자리에서 다시 생긴다. 비공개는 원래부터 `feedPath`가 null이다.
    */
    const retryPhoto = failedPhoto?.sessionId === result.sessionId ? failedPhoto.attempt : null;
    const proofPending = hasPendingChallengeProof(result.challengeResults, resultPhotoDone);
    const feedPath = feedPathAfterProof(result.feedPath, proofPending);
    // ⚠️ 방금 끝낸 운동을 **합쳐서** 센다. `sessionMinutes`는 완료 전에 읽은
    //    값이라 오늘 첫 운동이면 오늘이 빠져 있다. 같은 날 두 번째면 하루로 합쳐진다
    const workoutDays = sessionMinutes
      ? workoutDayKeys(
          [...sessionMinutes.map((r) => r.completedAt), new Date(result.completedAtMs)],
          resolveTimeZone(),
        ).length
      : null;
    // 이번 운동으로 받은 XP — 이벤트가 없으면(0 XP·멱등 재생) 모르는 값으로 두고 칸을 뺀다
    const xpAwarded =
      xpEvents.find((e): e is Extract<XpEvent, { type: "xp" }> => e.type === "xp")?.amount ?? null;
    const caption = normalizeCaption(todayAnchor ? todayAnchor.title : resultCaption);
    const rewardSummary = xpEvents.length > 0 ? summarizeXpEvents(xpEvents).join(" · ") : null;
    return (
      <div className="flex flex-col gap-3">
        {/*
          순서 (2026-12-30 사용자 지시): 땀샷 → (도장) → **오늘 기분** → 이 화면.
          이 화면: 기록 포스터 → 챌린지 반영 상태 → 인증 사진 → 이번 주 → [접힘] 분석·보상 → 이동.
          ⚠️ 챌린지 상태는 사진 **위**다 — "인증 대기"를 먼저 말해야 바로 아래 사진 버튼이 왜 있는지
             읽힌다 (이슈 #16, 2026-10-19 사용자 결정).
        */}
        {moodOpen && (
          <WorkoutMoodScreen
            sessionId={todayAnchor ? todayAnchor.id : result.sessionId}
            caption={caption}
            backdrop={result.backdrop}
            praise={moodPraise}
            inFeed={result.feedPath !== null}
            photo={
              offersPhoto()
                ? {
                    userId,
                    sessionId: result.sessionId,
                    required: proofPending,
                    onToast: showToast,
                    onUploaded: () => finishPhotoUploaded(result.sessionId),
                    onFailed: (attempt) => setFailedPhoto({ sessionId: result.sessionId, attempt }),
                  }
                : null
            }
            note={
              // 같은 날 두 번째 운동은 피드에서 첫 운동 카드에 합쳐진다(`mergeSameDayFeed`) — 말도 거기 붙는다
              result.feedPath === null
                ? null
                : todayAnchor
                  ? "오늘 올린 피드에 이어서 보여요"
                  : "땀짝 피드에 같이 보여요"
            }
            onSaved={(next) => {
              if (!todayAnchor) return setResultCaption(next);
              setTodaySessions((prev) =>
                prev.map((x) => (x.id === todayAnchor.id ? { ...x, title: next } : x)),
              );
            }}
            onDone={() => {
              setMoodPraise(null);
              setMoodOpen(false);
            }}
          />
        )}
        <RecordPoster
          photoUrl={resultPhotoUrl}
          backdrop={result.backdrop}
          workoutDays={workoutDays}
          minutes={result.durationMinutes}
          amount={recordAmount(result.summary)}
          xp={xpAwarded}
          achievementLine={achievementMomentLine({
            previousCompletedAts: sessionMinutes?.map((row) => row.completedAt) ?? null,
            completedAt: new Date(result.completedAtMs),
            timeZone: resolveTimeZone(),
          })}
          recordNote={result.recordNote}
          caption={caption}
          onMood={() => setMoodOpen(true)}
        />
        {/*
          챌린지 반영 상태 (이슈 #16 P0-B). 예정형(인증 대기)과 확정형(반영됐어요)을 문장으로 가른다.
          판정은 `challengeProofState` — 확정의 근거는 서버 집계가 사진 있는 세션만 센다는 것.
        */}
        {result.challengeResults.length > 0 && (
          <section className="flex flex-col gap-2" aria-label="챌린지별 실적">
            {result.challengeResults.map(({ context, gains, distanceKm, skippedKm }) => (
              <ChallengeWorkoutResultCard
                key={context.id}
                userId={userId}
                sessionId={result.sessionId}
                context={context}
                photoDone={resultPhotoDone}
                gains={gains}
                distanceKm={distanceKm}
                skippedKm={skippedKm}
              />
            ))}
          </section>
        )}
        {/*
          인증사진 (§11 → 0103 다중 사진).

          ⚠️ 사진이 0장이면 `VerificationPhoto`(촬영·앨범), 한 장이라도 있으면 — 운동 중에
             찍었든 여기서 올렸든 — 썸네일 목록으로 바뀌어 **추가·삭제·순서**를 할 수 있다 (계획 §9).
          ⚠️ 인증 대기면 `emphasis="required"` — 사진 인증이 화면의 단 하나의 강한 CTA다(이슈 #16 P1).
          ⚠️ 사진을 올려도 화면을 떠나지 않는다(아래 이동 버튼 주석).
        */}
        {resultPhotoCount > 0 && (
          <SessionPhotoManager
            key={photoReloads}
            userId={userId}
            sessionId={result.sessionId}
            onToast={showToast}
            onPhotosChange={(list) => {
              setResultPhotoCount(list.length);
              setResultPhotoDone(list.length > 0);
              setResultPhotoUrl(list[0]?.url ?? null);
            }}
          />
        )}
        {/* 운동 중에 찍은 사진이 있어도, 끝나고 찍다 못 올린 사진은 잃지 않는다 */}
        {(resultPhotoCount === 0 || retryPhoto) && (
          <VerificationPhoto
            // 사진 화면을 닫은 뒤에 실패가 도착할 수도 있다 — 그때 "다시 시도"로 새로 연다
            // 다른 운동의 사진은 이어받지 않는다
            key={retryPhoto ? "retry" : "new"}
            initialAttempt={retryPhoto}
            userId={userId}
            sessionId={result.sessionId}
            durationMinutes={result.durationMinutes}
            completedAtMs={result.completedAtMs}
            onToast={showToast}
            emphasis={proofPending ? "required" : "optional"}
            optionalNote={
              result.photoFrom ? `${formatMonthDay(result.photoFrom)}부터는 꼭 올려 주세요` : undefined
            }
            collapsedInitially={!proofPending}
            onUploaded={() => {
              // 0장 → 1장이 되면 관리 화면으로 넘어간다
              finishPhotoUploaded(result.sessionId);
            }}
          />
        )}

        <WorkoutWeekStampCelebration
          key={result.sessionId}
          sessionId={result.sessionId}
          userId={userId}
          completedAtMs={result.completedAtMs}
          awardedStamp={resultStampAward}
        />
        {/*
          내 운동 분석 · 보상 보기 — 기본 접힘 (이슈 #16 P0-C).
          ⚠️ 접혀 있어도 받은 보상 한 줄은 보인다(`rewardSummary`). 상세는 기존 `XpResultModal`.
          ⚠️ 볼륨·세트는 완료 카드의 큰 숫자 칸에서 여기로 왔다(칸은 운동 시간·운동한 날·XP).
          ⚠️ GND 퍼포먼스 리포트(0112): 완료·XP·배지는 이미 끝났다. 이 칸은 그 **뒤에** 따로
             분석을 부르고, 무엇에 실패해도 위아래 칸을 막지 않는다. 열었을 때 마운트된다.
        */}
        <CompletionDetails summary={rewardSummary}>
          {xpEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setXpDetailsOpen(true)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-card-sm border border-line bg-surface-2 px-3 text-left"
            >
              <span className="text-[13px] font-bold">받은 보상 자세히 보기</span>
              <Icon name="chevron" size={16} className="shrink-0 text-muted" />
            </button>
          )}
          <div className="rounded-card-sm border border-line bg-surface-2 px-3 py-2.5">
            <p className="text-[11px] font-bold text-faint">기록 상세</p>
            <p className="mt-0.5 text-sm font-extrabold">
              볼륨 {Math.round(result.summary.weightVolumeKg).toLocaleString()}kg · 완료 세트{" "}
              {result.summary.completedSetCount}개
            </p>
          </div>
          <CoachCard
            userId={userId}
            sessionId={result.sessionId}
            onEffortChosen={(effort) => void fillCaptionFromEffort(result.sessionId, effort)}
          />
        </CompletionDetails>

        {/*
          기록 지키기 (2026-10-11, Issue #2 P0-2). "바로 시작"으로 들어온 익명 사용자에게만
          뜬다 — 운동을 막 끝낸 지금이 연결을 권하기 가장 좋은 순간이다. 신원이 붙은
          사람에게는 아무것도 안 그린다.
        */}
        <ProtectRecordsCard />

        <button
          onClick={async () => {
            const msg = shareResultToast(await shareOrCopyText(result.logText));
            if (msg) showToast(msg);
          }}
          className="flex h-12 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-surface text-sm font-bold"
        >
          <Icon name="feed" size={16} className="text-accent" />
          운동 일지 다른 앱에 공유
        </button>
        {/*
          운동을 마친 뒤의 이동 (2026-10-19 사용자 결정으로 바뀌었다).

          - **공개 운동**(`visibility='group'`, 사실상 전부): 주 버튼 = **내 운동 피드에서 보기**
            (`/feed?session=<id>`, 방금 운동이 맨 위에 고정된다). 홈은 보조 버튼이다.
            이유: 감정 UX 검수(2026-10-19) — 완료한 성취를 크루의 실제 반응(좋아요·댓글)으로
            잇는 동선을 먼저 보여 준다.
          - **비공개·판정 실패·챌린지 인증 대기**: 예전처럼 주 버튼 = 크루 보러 가기(`/home`).
            인증 대기(사진 필수 챌린지, 사진 없음)는 사진을 올리면 피드 버튼이 생긴다
            (2026-10-19 사용자 결정, 시안 `docs/ux/workout-complete-ux-reference-20261019.svg`).
            ⚠️ 피드는 `visibility='group'`만 보여주므로 비공개로 보내면 "찾을 수 없음"이 뜬다.

          옛 결정(2026-08-19 사장님): 주 버튼이 홈이었다 — 운동 직후는 **찌르기가 열린
          순간**이고 찌르기는 홈에만 있다(`friend-board-card.tsx`의 `iWorkedOut` 잠금).
          그래서 홈 버튼을 없애지 않고 보조로 남겼다.

          ⚠️⚠️ **여기가 유일한 이동 시점이다. 사진 업로드를 트리거로 걸지 마라.**
          이 화면에는 사진 말고도 기록 갱신 · 챌린지 기여 · XP 결과가 함께 있다.
          사진을 올리자마자 보내면 사진 올린 사람(진짜 유저의 93%)이 나머지를
          못 보고, 안 올리는 사람은 영영 안 넘어간다.

          ⚠️ `setResult(null)`을 **먼저** 부른다. 안 지우면 나중에 기록 탭으로
          돌아왔을 때 지난 완료 화면이 그대로 남는다.

          ⚠️ 문구가 "확인"이 아니다. 어디로 가는지 안 알려주고 튕기면 놀란다.
          그리고 지금이 **찌르기가 열린 순간**이다 — 홈에만 있는 기능이다
          (`friend-board-card.tsx:234`의 `iWorkedOut` 잠금).
        */}
        {proofPending && result.feedPath && (
          <p className="text-center text-xs font-bold text-muted">
            사진 인증 후 피드에서 성취를 확인할 수 있어요
          </p>
        )}
        {feedPath && (
          <button
            type="button"
            onClick={() => {
              setResult(null);
              router.push(AFTER_WORKOUT_PATH);
            }}
            className="flex h-11 items-center justify-center rounded-card border border-line bg-surface text-sm font-bold"
          >
            땀짝 현황 보러 가기
          </button>
        )}
        <button
          onClick={() => {
            const destination = feedPath ?? AFTER_WORKOUT_PATH;
            setResult(null);
            openUrl(router, destination);
          }}
          className={`flex h-14 items-center justify-center gap-1.5 rounded-[16px] text-[15px] font-extrabold ${
            // 인증 대기면 사진 인증이 단 하나의 강한 CTA다(이슈 #16 P1) — 이동 버튼은 보조 모양
            proofPending
              ? "border border-line bg-surface"
              : "bg-accent text-accent-ink active:bg-accent-press"
          }`}
        >
          {feedPath ? "내 운동 피드에서 보기" : "땀짝 보러 가기"}
          <Icon name="chevron" size={17} strokeWidth={2.4} />
        </button>
        {xpDetailsOpen && xpEvents.length > 0 && (
          <XpResultModal events={xpEvents} onClose={() => setXpDetailsOpen(false)} />
        )}
        {toast && (
          <div
            className="fixed inset-x-8 z-[60] rounded-card border border-line bg-surface px-4 py-3 text-center text-sm font-bold shadow-card"
            style={{ bottom: "calc(env(safe-area-inset-bottom) + 130px)" }}
          >
            <ToastBody toast={toast} onDone={() => setToast(null)} />
          </div>
        )}
      </div>
    );
  }

  // 하단 고정 '운동 시작'이 뜨면 마지막 카드가 그 뒤로 숨는다 — 여백을 늘린다.
  // RestBar와는 공존하지 않는다(RestBar는 운동 중에만) — 겹칠 일이 없다.
  const showFixedStart =
    subTab === "workout" && !active && draft.exercises.length > 0;

  /**
   * 오늘 카드를 그리는가 — 헤더 부제와 **같은 판정을 써야 한다**.
   * 둘이 갈리면 부제와 카드가 동시에 뜨거나 둘 다 사라진다.
   */
  /*
    오늘 할 운동이 잡혀 있으면(목록이 있거나 인터벌·프로그램 계획 카드가 있으면)
    상태·누적 카드를 **안 그리고** 운동 목록만 보여 준다 (사용자 지시 2026-10-14).
    계획이 없거나 오늘 운동을 마친 뒤에만 카드가 돌아온다 — 할 일이 있을 때는
    할 일이 첫 화면이다. 일반 계획은 목록 자체라 `isEmpty`로 본다.
  */
  /*
    ⚠️ 2026-11-06 사용자 지시: 오늘 상태·누적 성과 카드는 **운동을 마친 뒤에만** 보인다.
    운동 전에는 퀘스트 카드(계획이 없으면 버튼 3개, 있으면 계획한 운동 목록)만 있다 —
    기록 탭을 최대한 단순하게. 예전에는 계획이 없을 때도 이 카드들이 먼저 떴다.
  */
  const showTodayCard = shouldShowTodayCards({
    workoutActive: active,
    subTab,
    hasStatus: todayStatus !== null,
    didWorkoutToday,
  });

  /**
   * 퀘스트 카드가 떠 있으면 아래 운동 목록은 **접어 둔다** (사용자 지시 2026-11-07 — "전체 운동
   * 확인하기를 누르면 화면 전환"). 운동 전 첫 화면은 카드 하나와 시작 버튼뿐이다.
   *
   * 카드는 **계획이 있든 없든** 뜬다 (사용자 지시 2026-11-07): 오늘 계획이 있으면 그 계획이
   * 목록에 담겨 "내 계획"으로, 없으면 지난 기록으로 자동 세팅한 목록이 카드가 된다.
   * ⚠️ 접을 때는 `hidden`으로 **그리기만 막는다** — 언마운트하면 입력 중이던 세트가 사라진다.
   */
  /*
    **오늘의 인터벌·프로그램 계획이 있으면 퀘스트 카드는 그 계획 하나다** (사용자 지시 2026-11-22
    "모든 운동 제안과 계획은 퀘스트 시작하기에서 이루어진다").

    예전에는 계획이 작은 줄 카드로, 목록(앱이 담아 준 제안 등)이 큰 퀘스트 카드로 **같이** 떠서 같은 인터벌이
    카드 둘로 보이고 헷갈렸다. 이제 목록이 비었거나 앱이 담아 준 제안뿐이면 계획이 퀘스트 카드가 되고
    그 제안 목록은 접는다. 사용자가 직접 담은 목록이나 이미 인터벌을 든 목록(`tabataMinutes`)이면 그 목록이
    퀘스트 카드이고 계획 카드는 따로 내지 않는다. 그 대신 오늘 인터벌 계획은 **목록 퀘스트 카드 안에** 함께
    보이고 [퀘스트 시작하기]가 목록 뒤에 이어 담는다(`companionIntervalPlan`, 2026-11-26).
  */
  /*
    폰 목록이 계획의 인터벌 4종만 담은 **옛 복사본**이면(`isBlockOnlyCopyOfPlan`) 그 계획을 퀘스트 카드로
    다시 보인다 — 이어하기(웨이트)를 잃은 목록이 4종 카드로 남아 있던 것을 고친다 (2026-11-22).
  */
  const staleCopyPlan =
    !active &&
    draft.tabataMinutes !== null &&
    draft.scheduledPlanId === null &&
    // 출처를 아는 목록(이슈 #33 뒤에 담김)은 옛 복사본이 아니다
    draft.intervalPlanId === undefined &&
    normalizeIntervalStartIndex(draft.intervalStartIndex) === 0
      ? (todayPlans.find(
          (plan) =>
            plan.tabataMinutes &&
            isBlockOnlyCopyOfPlan(
              draft.exercises.map((exercise) => exercise.name),
              plan.exercises.map((exercise) => exercise.name),
            ),
        ) ?? null)
      : null;
  const planQuestShown =
    !active &&
    ((draft.tabataMinutes === null &&
      (draft.exercises.length === 0 || draft.suggestedForDayKey !== null)) ||
      staleCopyPlan !== null) &&
    todayPlans.some((plan) => !isGeneralPlan(plan));
  /** 퀘스트 카드가 된 계획 — 예상 점수 카드와 시작이 이 계획을 쓴다 */
  const questPlan = planQuestShown
    ? (todayPlans.find((plan) => !isGeneralPlan(plan)) ?? null)
    : null;
  // 예상 점수 카드용 — 키는 **계획 id + 순번**으로 정해 렌더마다 같다(`localId`는 매번 달라 카드가 흔들린다).
  // 훅이 아니다: 이 컴포넌트는 위에서 일찍 반환하는 갈래가 있어 여기서 `useMemo`를 못 쓴다
  let questPlanKeySeq = 0;
  const questPlanExercises = questPlan
    ? toDraftExercises(questPlan.exercises, () => `qp-${questPlan.id}-${questPlanKeySeq++}`)
    : [];
  const questCardShown =
    !(customToday && draft.scheduledPlanId === null) &&
    draft.exercises.length > 0 &&
    !active &&
    !didWorkoutToday &&
    !planQuestShown;
  /**
   * 퀘스트 목록 옆에 **같이 담을 오늘 인터벌 계획** (사용자 결정 2026-11-26). 있으면 퀘스트 카드가
   * 목록과 그 인터벌을 함께 보여 주고, [퀘스트 시작하기]가 인터벌을 목록 뒤에 이어 담는다.
   * 예전엔 목록이 있으면 인터벌 계획이 퀘스트에서 사라지고 달력에만 남았다.
   */
  const companionIntervalPlan = questCardShown
    ? pickCompanionIntervalPlan({
        todayPlans,
        boundPlanId: draft.scheduledPlanId,
        listHasInterval: draft.tabataMinutes !== null,
        listIsProgram: Boolean(draft.program),
      })
    : null;
  const companionSplit = companionIntervalPlan
    ? splitIntervalPlan(companionIntervalPlan.exercises)
    : null;
  /** 퀘스트 카드에 보일 운동 — 목록 + (있으면) 이어 담을 인터벌 계획 */
  const questPreview: { name: string; detail: string; imageId: string | undefined }[] = [
    ...draft.exercises.map((exercise, index) => ({
      name: exercise.name,
      // 인터벌 **블록 종목만** 분수를 단다 — 목록에 웨이트와 섞이면 웨이트까지
      // "N분 인터벌"로 적혔다 (2026-11-22)
      detail: isIntervalBlockIndex(draft.tabataMinutes, index, draft.intervalStartIndex)
        ? `${draft.tabataMinutes}분 인터벌`
        : `${exercise.sets.length}세트`,
      imageId: imageIdForAddedExercise({ name: exercise.name, isCustom: exercise.isCustom }),
    })),
    ...(companionIntervalPlan && companionSplit
      ? [
          ...companionSplit.block.map((exercise) => ({
            name: exercise.name,
            detail: `${companionIntervalPlan.tabataMinutes}분 인터벌`,
            imageId: imageIdForAddedExercise({ name: exercise.name, isCustom: false }),
          })),
          ...followUpsNotInList(
            draft.exercises.map((exercise) => exercise.name),
            companionSplit.followUps,
          ).map((exercise) => ({
            name: exercise.name,
            detail: `${exercise.sets.length}세트`,
            imageId: imageIdForAddedExercise({ name: exercise.name, isCustom: exercise.isCustom }),
          })),
        ]
      : []),
  ];
  const questListCollapsed = (questCardShown && !questListOpen) || planQuestShown;

  /*
    예상 점수 카드 재료 (이슈 #33 TASK-07·08).
    - 퀘스트로 **함께** 할 짝 인터벌(아직 목록에 안 담김)은 같은 운동으로 넣는다 — 퀘스트 카드가 보여 주는 그대로
    - 오늘 **따로** 하는 다른 계획(목록에 묶이지 않은 계획)은 별도 운동으로 넘긴다 → "오늘의 운동을 모두 완료하면"
    - 키는 계획 id + 순번으로 정해 렌더마다 같다(`questPlanExercises`와 같은 이유)
  */
  let forecastKeySeq = 0;
  const forecastKey = (prefix: string) => () => `fc-${prefix}-${forecastKeySeq++}`;
  const forecastList =
    companionIntervalPlan && companionSplit
      ? {
          exercises: [
            ...draft.exercises,
            ...toDraftExercises(companionSplit.block, forecastKey(companionIntervalPlan.id)),
            ...toDraftExercises(
              followUpsNotInList(
                draft.exercises.map((exercise) => exercise.name),
                companionSplit.followUps,
              ),
              forecastKey(`${companionIntervalPlan.id}-f`),
            ),
          ],
          tabataMinutes: companionIntervalPlan.tabataMinutes,
          intervalStartIndex: draft.exercises.length,
        }
      : {
          exercises: draft.exercises,
          tabataMinutes: draft.tabataMinutes,
          intervalStartIndex: draft.intervalStartIndex ?? 0,
        };
  /** 목록(또는 계획 퀘스트)에 이미 담긴 계획 — 별도 운동으로 다시 세지 않는다 */
  const coveredPlanIds = new Set(
    [
      draft.scheduledPlanId,
      draft.intervalPlanId,
      companionIntervalPlan?.id,
      questPlan?.id,
    ].filter((id): id is string => typeof id === "string"),
  );
  const forecastOtherSessions: DayPlanSession[] = (isCustomListNow() ? [] : todayPlans)
    .filter((plan) => !coveredPlanIds.has(plan.id) && plan.exercises.length > 0)
    .map((plan) => ({
      key: plan.id,
      exercises: toDraftExercises(plan.exercises, forecastKey(plan.id)),
      tabataMinutes: plan.tabataMinutes,
      intervalStartIndex: 0,
      scheduledAt: plan.scheduledAt,
    }));
  const forecastScheduledAt =
    todayPlans.find((plan) => plan.id === (questPlan?.id ?? draft.scheduledPlanId))?.scheduledAt ??
    null;
  // 퀘스트 카드가 떠 있을 땐 카드의 [퀘스트 시작]이 시작이다 — 하단 고정 버튼은 목록 화면에서만
  const fixedStartVisible = showFixedStart && !questListCollapsed;
  /**
   * `뛰고 왔어요 · 기록하기` — 시작을 안 누르고 뛰고 온 사람의 길 (사용자 요청 2026-12-26).
   * 거리를 모으는 방에 있거나 담은 운동이 전부 유산소일 때만 — 웨이트만 하는 사람 화면은 늘리지 않는다.
   */
  const cardioOnlyList =
    draft.exercises.length > 0 && draft.exercises.every((ex) => ex.exerciseType === "cardio");
  const showRunLog = !active && (inTogether || cardioOnlyList || hasSavedRun);

  /**
   * 오늘 **일반 계획이 달력에 있는데 목록은 비어 있는** 날 (사용자 신고 2026-11-07 — 운영에서 카드
   * 없이 타일 4개만 보였다). 이 폰에서 계획을 이미 한 번 불러왔다가 목록을 비웠거나 내 방법으로
   * 골랐다 비운 경우, 앱은 계획을 다시 채우지 않고(싸우지 않으려고) 퀘스트도 "계획 있는 날"이라
   * 내지 않는다 — 카드도 목록도 없는 막다른 화면이 된다. 그때는 그 계획을 퀘스트 카드로 보여
   * 주고, 확인하면 목록에 담는다.
   */
  const emptyListPlan =
    isEmpty && !active && !didWorkoutToday && !questKind
      ? (todayPlans.find((plan) => isGeneralPlan(plan) && plan.exercises.length > 0) ?? null)
      : null;

  /**
   * "내 방법으로 시작"한 날의 달력 계획 (사용자 결정 2026-11-26) — 목록은 내 방법이라 계획을 채우지
   * 않지만, 계획이 있다는 한 줄(`TodayPlanNotice`)은 보인다. 일반 계획이 먼저, 없으면 인터벌·프로그램.
   * 목록이 빈 날은 `emptyListPlan`이 퀘스트 카드로 보이므로 여기서는 목록이 있을 때만이다.
   */
  const customDayPlan =
    !active && customToday && draft.scheduledPlanId === null && draft.exercises.length > 0
      ? (todayPlans.find((plan) => isGeneralPlan(plan) && plan.exercises.length > 0) ??
        todayPlans.find((plan) => !isGeneralPlan(plan) && plan.exercises.length > 0) ??
        null)
      : null;

  return (
    <div
      className={`flex flex-col gap-3 ${fixedStartVisible ? "pb-40" : "pb-24"}`}
    >
      <header className="flex items-center justify-between pt-1 pb-0.5">
        <div>
          {/* 2026-10-05 Performance Social 기록 시안 — 큰 제목 + 한 줄 부제 */}
          <h1 className="text-[28px] font-black tracking-tight">
            운동 기록
          </h1>
          {/*
            ⚠️ 오늘 카드가 뜨면 부제를 **안 그린다** (2026-08-19).
            안 그러면 "오늘 운동 완료! 🎉" **바로 위에** "처음이라면 운동부터
            추가해보세요"가 남아 화면이 스스로 모순된다 — 개발 서버에서 잡았다.
            부제의 일(지금 무슨 상태인가)을 카드가 더 잘 한다.
          */}
          {/* 오늘 카드가 뜨면 상태 문장은 카드가 말한다 — 부제는 **할 일**만 말한다
              (운동 완료 상태에선 아무 말도 안 해서 카드와 모순되지 않는다) */}
          {showTodayCard ? null : (
            <p className="mt-0.5 text-[13px] text-muted">
              {active ? "운동 중" : "오늘은 어디를 불태울까요?"}
            </p>
          )}
        </div>
        {active && subTab === "workout" && (
          <button
            onClick={handleCancel}
            disabled={busy}
            className="tap-44 text-xs font-bold text-faint"
          >
            취소
          </button>
        )}
      </header>

      {/* 운동 / 달력 서브탭 (§12) */}
      {/* 2026-10-05: 시안대로 머리 바로 아래로 올렸고, 피드 탭과 같은 라임 알약이다 */}
      <div className="flex gap-1 rounded-full border border-line bg-surface p-1">
        {(["workout", "calendar"] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              if (t !== "calendar") {
                setSubTab(t);
                return;
              }
              /*
                운동 탭에서 고친 것을 **먼저 계획에 쓰고** 달력을 연다 (2026-10-05).
                달력은 열 때 한 번 조회해서, 0.6초 모으는 중이던 쓰기가 늦으면
                방금 담은 운동이 달력에 없다. 네트워크가 늦어도 탭이 멈춰 보이면
                안 되므로 1.5초까지만 기다린다.
              */
              void flushPlanSyncBounded().then(() => setSubTab("calendar"));
            }}
            className={`h-10 flex-1 rounded-full text-[14px] font-extrabold transition-colors ${
              subTab === t ? "bg-accent text-accent-ink" : "text-muted"
            }`}
          >
            {t === "workout" ? "운동" : "달력"}
          </button>
        ))}
      </div>

      {/*
        오늘 상태 카드 (2026-08-19 사용자 요청) — **앱을 켜면 보이는 첫 카드**다.
        랜딩이 이 화면으로 바뀌면서(`domain/landing.ts`) 첫 문장 자리가 됐다.

        ⚠️ **운동 중에는 안 그린다.** 진행 중 화면이 이미 상태를 말하는데 그 위에
           "오늘은 아직이에요"를 얹으면 화면이 스스로 모순된다.
        ⚠️ **달력 탭에서도 안 그린다.** 달력은 지난 기록을 보는 자리다.
        ⚠️ `todayStatus`가 `null`이면(조회 전·실패) 그냥 안 그린다 — 0으로 채운
           막대를 잠깐 보여 주면 "이번 주에 아무것도 안 했다"는 거짓말이 된다.
      */}
      {showTodayCard && todayStatus && (
        <TodayStatusCard
          didWorkoutToday={didWorkoutToday}
          bars={todayStatus.bars}
          streak={todayStatus.streak}
          stage={todayStatus.stage}
          gap={todayStatus.gap}
          todayKey={todayStatus.todayKey}
          todayLine={todayLine}
        />
      )}

      {/* 올해 목표 진행 (사용자 지시 2027-01-01 — "운동을 완료하면 보이는 화면에").
          운동을 마치면 새로 그려지므로 방금 한 운동까지 들어간 숫자다. */}
      {showTodayCard && userId && <YearGoalCard userId={userId} />}

      {/* 누적 성과 (2026-08-21 사용자 요청 — "누적 운동일수, 누적 중량, 누적 Km,
          누적 운동 시간을 같이").

          ⚠️ **오늘 상태 카드와 같은 문(`showTodayCard`)을 쓴다.** 운동 중과 달력 탭에는
          안 그린다 — 운동 중에 지난 총합을 들이밀 이유가 없고, 달력은 지난 기록을
          날짜로 보는 자리다.

          ⚠️ 값이 다 오기 전에는 **안 그린다.** 0으로 채운 카드를 잠깐 보여 주면
          "아무것도 안 했다"는 거짓말이 된다(오늘 상태 카드가 같은 규약). */}
      {showTodayCard && cumulative && cumulativeDays !== null && (
        <CumulativeStatsCard
          workoutDays={cumulativeDays}
          totalMinutes={cumulative.totalMinutes}
          volumeKg={cumulative.volumeKg}
          distanceMeters={cumulative.distanceMeters}
        />
      )}

      {subTab === "calendar" ? (
        <>
          <CalendarView
            userId={userId}
            catalog={catalog}
            photoRequired={challengePhotoRequired}
            routines={routines ?? undefined}
            routinesLoading={routinesLoading}
            onScheduleSession={handleScheduleFromPast}
            onLoadPlan={handleLoadPlan}
            onCreateCustom={handleCreateCustom}
          />
          {toast && (
            <div
              className="fixed inset-x-8 z-[60] rounded-card border border-line bg-surface px-4 py-3 text-center text-sm font-bold shadow-card"
              style={{ bottom: "calc(env(safe-area-inset-bottom) + 130px)" }}
            >
              <ToastBody toast={toast} onDone={() => setToast(null)} />
            </div>
          )}
        </>
      ) : (
        <>
          {/*
            오늘 인터벌·프로그램 회차 카드 (2026-10-13) — 달력 오늘 칸과 같은 단위.
            일반 계획은 아래 목록 자체다. 운동 중에는 안 보인다 — 진행 중인 세션 위에
            또 시작할 자리를 주면 "이미 운동 중이에요"만 보게 된다.
          */}
          {/*
            인터벌·프로그램 계획은 **퀘스트 카드 모양으로** 보인다 (사용자 지시 2026-11-07).
            퀘스트가 올 수 있는 날(운동 전·목록이 빈 상태)에만 — 아니면 예전 계획 카드 그대로.
          */}
          {/* 계획 카드는 퀘스트 카드 하나다 — 규칙은 `planQuestShown` 주석 (2026-11-22) */}
          {planQuestShown &&
            todayPlans
              .filter((plan) => !isGeneralPlan(plan))
              .map((plan) => {
                const interval = Boolean(plan.tabataMinutes);
                const names = plan.exercises.map((item) => item.name);
                // 인터벌 뒤에 이어 붙인 종목(웨이트 등)의 이름 — "이어서 8종목"만 적으면 웨이트가
                // 사라진 것처럼 읽혔다 (2026-11-22)
                const followUpLine = interval ? intervalFollowUpLine(names) : null;
                return (
                  <DailyQuestCard
                    key={plan.id}
                    testId={interval ? "today-interval-card" : "today-program-card"}
                    heroImage={questHeroSrc}
                    exercises={names.map((name) => ({
                      name,
                      imageId: imageIdForAddedExercise({ name, isCustom: false }),
                    }))}
                    quest={planQuestCopy({
                      interval,
                      title: plan.title,
                      detail: interval
                        ? followUpLine
                          ? `${intervalBlockNames(names).join(" · ")} · ${followUpLine}`
                          : intervalPlanLine(names)
                        : names.join(" · "),
                      streak: todayStatus?.streak ?? null,
                    })}
                    busy={busy}
                    onStart={() => {
                      // 인터벌은 시트를 연다(바로 시작 안 함, 2026-08-25), 프로그램은 바로 시작
                      void handleLoadPlan(plan, interval ? undefined : { startNow: true });
                    }}
                    options={
                      // 운동 전·목록이 빈 날에만 `다른 방법` 타일을 낸다. 오늘 이미 운동했거나 목록이
                      // 있는 날에도 계획은 **같은 퀘스트 카드의 [퀘스트 시작하기]로** 시작한다 (사용자 지시 2026-11-22)
                      !didWorkoutToday ? (
                        <StartOptions
                          withQuest
                          hasHistory={hasHistory}
                          showInterval={!interval}
                          showRoutine={(routines?.length ?? 0) > 0}
                          onLoadRecent={() => startCustomList("past")}
                          onApplySecondary={() => void applySuggestion("interval", null, true)}
                          onAdd={() => startCustomList("hub")}
                          onLoadRoutine={() => startCustomList("routine")}
                        />
                      ) : undefined
                    }
                  />
                );
              })}

          {/*
        등록된 운동이 0개면 볼륨·휴식·시작·타바타·복구 안내를 **하나도** 안
        그린다 (사용자 지시 2026-08-06). 여기서 중요한 건 무엇을 더 그리느냐가
        아니라 무엇을 **안 그리느냐**다 — 지금 할 일은 하나다.
      */}
          {showRunLog && (
            <RunPanel
              userId={userId}
              variant="record"
              photoRequired={activeChallengeContexts.some((c) => c.together && c.photoRequired)}
              paceLimit={runPaceLimit}
              upcoming={upcomingRoom}
              onSaved={(done) => {
                if (done) {
                  // 목록에서 빼면 유산소만 담은 날엔 이 칸이 사라진다 — 땀샷·결과 화면까지 같이 사라지지 않게 붙잡는다
                  setHasSavedRun(true);
                  dropLoggedRun(RUN_KIND[done.kind].exerciseName);
                }
                setDidWorkoutToday(true);
                setPastLoaded(false);
                void refreshTodaySessions();
              }}
              onToast={showToast}
            />
          )}

          {/* 오늘 이미 올린 운동이 있으면, 추가 운동이 그 피드에 합쳐진다고 시작 전에 알린다 */}
          {!active && <TodayFeedNotice count={todaySessions.length} />}

          {customDayPlan && (
            <TodayPlanNotice
              names={customDayPlan.exercises.map((item) => item.name)}
              disabled={busy}
              onStart={() => {
                const plan = customDayPlan;
                const general = isGeneralPlan(plan);
                // 프로그램 회차는 카드와 같이 바로 시작, 인터벌은 시트, 일반 계획은 목록에 담는다.
                // 내 방법 표시는 **일반 계획을 담은 뒤에만** 끈다 — 확인창에서 취소했거나 인터벌 시트만
                // 열고 닫았는데 끄면, 남은 내 목록이 다음 읽기에서 오늘 계획에 합쳐진다(`absorb`)
                const startNow = !general && !plan.tabataMinutes;
                void handleLoadPlan(plan, startNow ? { startNow: true } : undefined).then((ok) => {
                  if (!ok || !general) return;
                  setCustomMode(false);
                  setQuestListOpen(true);
                  window.scrollTo({ top: 0 });
                });
              }}
            />
          )}

          {isEmpty && (
            <RecordEmptyState
              hasHistory={hasHistory}
              // 퀘스트가 있는 날은 타일이 퀘스트와 분리된 내 목록이다. 퀘스트가 없는 날은 그대로
              onAdd={() =>
                questKind || emptyListPlan ? startCustomList("hub") : void openExercisePicker("hub")
              }
              onLoadRecent={() =>
                questKind || emptyListPlan
                  ? startCustomList("past")
                  : void openExercisePicker("past")
              }
              onLoadRoutine={() =>
                questKind || emptyListPlan
                  ? startCustomList("routine")
                  : void openExercisePicker("routine")
              }
              routineCount={routines?.length ?? 0}
              suggestionKind={questKind ?? (emptyListPlan ? "repeat" : null)}
              missionSlot={
                questKind && shownMission ? (
                  <EvolutionMissionCard
                    mission={shownMission}
                    onAdd={shownMission.exercises.length > 0 ? addEvolutionMissionExercises : undefined}
                  />
                ) : null
              }
              heroImage={questHeroSrc}
              quest={
                questKind
                  ? dailyQuestCopy({
                      kind: questKind,
                      todayKey: dayKey(new Date(), resolveTimeZone()),
                      streak: todayStatus?.streak ?? null,
                      focus: challengeFocus,
                      runOnly: runPaceLimit !== null,
                    })
                  : emptyListPlan
                    ? dailyQuestCopy({
                        kind: "repeat",
                        todayKey: dayKey(new Date(), resolveTimeZone()),
                        streak: todayStatus?.streak ?? null,
                        names: emptyListPlan.exercises.map((item) => item.name),
                        applied: true,
                        planned: true,
                      })
                    : null
              }
              suggestionBody={
                questKind
                  ? // ⚠️ 스트릭 0을 넘긴다. 카드는 `body`만 쓰는데 `body`는 스트릭에
                    // 영향받지 않는다 — 숫자가 나오는 곳은 `title`뿐이다.
                    suggestionCopy(
                      questKind,
                      dayKey(new Date(), resolveTimeZone()),
                      0,
                    ).body
                  : ""
              }
              onApplySuggestion={() => {
                if (!questKind && emptyListPlan) {
                  // 달력의 오늘 계획을 목록에 담고 바로 목록 화면으로 간다
                  setCustomMode(false);
                  setQuestListOpen(true);
                  void handleLoadPlan(emptyListPlan);
                  return;
                }
                if (!questKind) return;
                // 퀘스트를 받으면 내 방법 모드를 끄고(계획과 다시 주고받는다), 담은 뒤 바로 목록 화면이다
                setCustomMode(false);
                setQuestListOpen(true);
                void applySuggestion(questKind);
              }}
              onApplySecondary={() => void applySuggestion("interval", null, true)}
            />
          )}

          {/* 오늘의 퀘스트 — 자동 세팅된 목록이 있을 때. 버튼은 없다: 아래 시작 버튼이 퀘스트 시작이다 */}
          {questCardShown && !questListOpen && (
              <DailyQuestCard
                heroImage={questHeroSrc}
                // 목록 + 오늘 인터벌 계획(있으면) — 규칙은 `companionIntervalPlan` 주석
                exercises={questPreview}
                quest={dailyQuestCopy({
                  kind:
                    draft.exercises.length === 1 &&
                    (draft.exercises[0].name === "걷기" ||
                      // 걷기 자리에 담아 준 달리기 — 지난 운동이 없으니 "지난 운동으로"라고 하면 거짓이다
                      (runPaceLimit !== null && !hasHistory && draft.exercises[0].name === RUN_KIND.run.exerciseName))
                      ? "walk"
                      : "repeat",
                  todayKey: dayKey(new Date(), resolveTimeZone()),
                  streak: todayStatus?.streak ?? null,
                  names: questPreview.map((item) => item.name),
                  applied: true,
                  // 기계가 담은 제안이 아니면(내가 짠 계획·달력 계획) 내 계획이라고 말한다.
                  // 달력의 인터벌 계획을 같이 담는 날도 내 계획이다
                  planned:
                    companionIntervalPlan !== null ||
                    draft.suggestedForDayKey !== dayKey(new Date(), resolveTimeZone()),
                  focus: challengeFocus,
                  runOnly: runPaceLimit !== null && draft.exercises[0]?.name !== "걷기",
                })}
                busy={busy}
                onStart={() => {
                  // 오늘 인터벌 계획이 있으면 먼저 목록 뒤에 이어 담는다 — 한 번의 운동으로 이어서 한다
                  const open = () => {
                    // 화면 전환: 카드는 내려가고 운동 목록 + 시작 버튼 화면이 된다
                    setQuestListOpen(true);
                    window.scrollTo({ top: 0 });
                  };
                  if (!companionIntervalPlan) {
                    open();
                    return;
                  }
                  // 못 담았어도(종목을 못 찾음 — 안내가 뜬다) 목록 화면은 연다. 일반 계획은 그대로 할 수 있다
                  void mergeIntervalPlanIntoList(companionIntervalPlan).then(open, open);
                }}
                options={
                  <>
                  {shownMission && (
                    <EvolutionMissionCard
                      mission={shownMission}
                      onAdd={shownMission.exercises.length > 0 ? addEvolutionMissionExercises : undefined}
                    />
                  )}
                  <StartOptions
                    withQuest
                    hasHistory={hasHistory}
                    showInterval
                    showRoutine={(routines?.length ?? 0) > 0}
                    onLoadRecent={() => startCustomList("past")}
                    onApplySecondary={() => void applySuggestion("interval", null, true)}
                    onAdd={() => startCustomList("hub")}
                    onLoadRoutine={() => startCustomList("routine")}
                  />
                  </>
                }
              />
            )}

          {/* 목록 화면에서 퀘스트 카드로 돌아가는 길 */}
          {questCardShown && questListOpen && (
            <button
              type="button"
              onClick={() => {
                setQuestListOpen(false);
                window.scrollTo({ top: 0 });
              }}
              className="self-start text-[12.5px] font-bold text-accent"
            >
              ← 퀘스트로 돌아가기
            </button>
          )}

          {/* 계획 목록이 퀘스트 카드 안에 접혀 있어도 예상 점수는 계획 바로 아래에서 보인다. */}
          {/*
            계획이 퀘스트 카드면 **그 계획의** 예상 점수를 보인다 (사용자 신고 2026-11-22 "몇 점을 얻을 수
            있는지 카드가 안 보임"). 인터벌이 든 목록도 코스 분수와 함께 보인다 — 예전에는 `tabataMinutes`가
            있으면 통째로 숨겼다. 점수는 위치와 상관없이 종목·코스로 계산한다.
          */}
          {questPlan ? (
            <ChallengePlanFeedback
              userId={userId}
              contexts={activeChallengeContexts}
              exercises={questPlanExercises}
              tabataMinutes={questPlan.tabataMinutes}
              restSeconds={draft.restSeconds}
              scheduledAt={forecastScheduledAt}
              otherSessions={forecastOtherSessions}
            />
          ) : (
            !active &&
            !draft.program && (
              <ChallengePlanFeedback
                userId={userId}
                contexts={activeChallengeContexts}
                exercises={forecastList.exercises}
                tabataMinutes={forecastList.tabataMinutes}
                intervalStartIndex={forecastList.intervalStartIndex}
                restSeconds={draft.restSeconds}
                scheduledAt={forecastScheduledAt}
                otherSessions={forecastOtherSessions}
                onAdd={forecastList.tabataMinutes ? undefined : addChallengeSuggestion}
              />
            )
          )}
          {/* 퀘스트 카드가 떠 있으면 접힌다 — `contents`라 목록 화면일 때 레이아웃은 그대로다 */}
          <div className={questListCollapsed ? "hidden" : "contents"}>
          {/* 세션 헤더 (§10) */}
          {!isEmpty && (
            <section
              id="workout-session-section"
              className="scroll-mt-4 rounded-card border border-line-strong bg-surface p-4 shadow-card"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p
                    className={`flex items-center gap-1 text-[12px] font-extrabold ${paused ? "text-warn" : "text-accent"}`}
                  >
                    {paused && <Icon name="pause" size={13} />}
                    {paused ? "정지됨 — 무동작" : active ? "운동 중" : "준비"}
                  </p>
                  {active ? (
                    <p
                      className={`mt-1 font-mono text-2xl font-extrabold ${
                        paused ? "text-muted" : ""
                      }`}
                    >
                      {hh}:{mm}:{ss}
                    </p>
                  ) : (
                    <p className="mt-1 text-[17px] font-extrabold">
                      {today.getMonth() + 1}월 {today.getDate()}일
                    </p>
                  )}
                </div>
                <div className="text-right">
                  {!active && (
                    <div className="mb-1 flex justify-end">
                      <PlanSaveStatus
                        state={planSave}
                        onRetry={() => void enqueuePlanSync(pushPlanTracked)}
                      />
                    </div>
                  )}
                  <p className="text-[11px] text-muted">완료 볼륨</p>
                  <p className="text-[28px] leading-tight font-black tabular-nums">
                    {summary.weightVolumeKg.toLocaleString()}
                    <span className="ml-0.5 text-[14px] font-extrabold text-muted">kg</span>
                  </p>
                  {volumeDelta !== null && (
                    <p className="text-xs text-muted tabular-nums">
                      이전 대비{" "}
                      <span
                        className={volumeDelta >= 0 ? "text-good" : "text-warn"}
                      >
                        {volumeDelta >= 0 ? "+" : ""}
                        {volumeDelta.toLocaleString()}kg
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 운동 카드 목록 */}
          {draft.effortMessage && (
            <section className="flex items-start gap-3 rounded-card border border-accent/40 bg-accent-weak px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-accent">
                  오늘의 한 번 더
                </p>
                <p className="mt-1 text-sm leading-5 font-bold">
                  {draft.effortMessage}
                </p>
              </div>
              <button
                type="button"
                aria-label="노력 제안 닫기"
                title="닫기"
                onClick={() =>
                  setDraft((current) => ({ ...current, effortMessage: null }))
                }
                className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-lg text-muted"
              >
                ×
              </button>
            </section>
          )}

          {/*
            따라하기 참고 무게 (2026-08-31, 사용자 결정 ③).

            ⚠️ 무게 칸에는 **내 기록**이 들어가 있다. 원본이 든 무게는 여기서
               **읽기만** 한다 — 채워 넣으면 남의 무게로 운동하게 된다.
          */}
          {copyReference.length > 0 && (
            <section className="flex items-start gap-3 rounded-card border border-line bg-surface-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-muted">
                  참고 · 원본이 든 무게
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {copyReference.map((ref) => (
                    <li key={ref.exerciseKey} className="text-[12.5px] font-bold">
                      {ref.name}{" "}
                      <span className="text-muted">
                        {referenceLabel(ref.weights)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[11px] text-faint">
                  무게 칸은 내 기록 기준으로 채웠어요. 처음 하는 종목은 비어 있어요.
                </p>
              </div>
              <button
                type="button"
                aria-label="참고 무게 닫기"
                title="닫기"
                onClick={() => setCopyReference([])}
                className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-lg text-muted"
              >
                ×
              </button>
            </section>
          )}

          {/* 팝업이 열려 있으면 카드는 그 안에만 그린다 — 같은 카드를 두 곳에 두지 않는다 */}
          {!overlayOpen && draft.exercises.length > 1 && (
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-[12.5px] font-bold text-muted">
                위에서부터 차례로 해요
              </p>
              <button
                type="button"
                onClick={openReorder}
                className="inline-flex h-10 flex-none items-center gap-1 rounded-full border border-line-strong px-3.5 text-[12.5px] font-bold text-text"
              >
                순서 바꾸기
                <Icon name="chevron" size={13} />
              </button>
            </div>
          )}
          {!overlayOpen && exerciseCards}

          {/*
        운동 추가는 **보조 버튼**이다 (사용자 지시 2026-08-06) — 목록이 있으면
        핵심 행동은 '시작'이지 '더 담기'가 아니다.
        운동 중에는 '운동 종료'가 여기 그대로 남는다: 진행 중 흐름(오버레이·
        RestBar·자동완료)을 건드리면 위험만 늘고 요구에도 없다.
      */}
          {/* ⚠️ 빈 상태에는 안 낸다 — `첫 운동 추가하기`와 같은 일을 하는 버튼이
          두 개가 된다 (사용자 지적 2026-08-06) */}
          {!isEmpty && (
            <div className="flex gap-2">
              <button
                onClick={() => void openExercisePicker()}
                className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-accent/50 bg-surface text-sm font-extrabold text-accent"
              >
                <Icon name="plus" size={16} strokeWidth={2.4} />
                운동 추가
              </button>
              {active && (
                <button
                  onClick={() => requestFinish(true)}
                  disabled={busy || loadingExerciseKey !== null}
                  className="h-12 flex-1 rounded-card bg-good text-sm font-extrabold text-white disabled:opacity-60"
                >
                  {busy ? "처리 중…" : finishSaveError ? "다시 저장" : finishWithPhoto ? "끝내고 땀샷 인증" : "운동 종료"}
                </button>
              )}
            </div>
          )}
          {finishWithPhoto && !busy && (
            <button
              type="button"
              onClick={() => requestFinish(false)}
              disabled={loadingExerciseKey !== null}
              className="-mt-1 h-11 w-full text-[13px] font-bold text-muted disabled:opacity-60"
            >
              사진 없이 끝내기
            </button>
          )}

          {/*
        세트 사이 휴식은 **운동 목록 아래 부가 설정**으로 내렸다 (사용자 지시).
        시작 전 화면의 최상단은 오늘 담은 운동이어야 한다.
      */}
          {!isEmpty && (
            <section className="flex items-center justify-between rounded-card border border-line bg-surface px-4 py-3 shadow-card">
              <div className="flex items-center gap-2.5">
                <Icon name="timer" size={20} className="flex-none text-accent" />
                <div>
                <p className="text-sm font-extrabold">세트 사이 휴식</p>
                <p className="text-[11.5px] text-muted">
                  {active
                    ? "지금 쉬는 중이면 남은 시간도 같이 바뀌어요"
                    : "완료 체크하면 이 시간으로 시작해요"}
                </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => stepRest(-10)}
                  aria-label="10초 줄이기"
                  className="grid h-9 w-9 place-items-center rounded-full border border-line-strong text-text disabled:opacity-40"
                >
                  <Icon name="minus" size={15} />
                </button>
                <span className="w-12 text-center text-[15px] font-black tabular-nums">
                  {restMm}:{restSs}
                </span>
                <button
                  onClick={() => stepRest(10)}
                  aria-label="10초 늘리기"
                  className="grid h-9 w-9 place-items-center rounded-full border border-line-strong text-text disabled:opacity-40"
                >
                  <Icon name="plus" size={15} />
                </button>
              </div>
            </section>
          )}
          {!active && draft.exercises.length > 0 && routines !== null && (
            <button
              onClick={() => setRoutineSaveOpen(true)}
              disabled={busy}
              className="flex h-12 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-surface text-sm font-bold text-text disabled:opacity-60"
            >
              <Icon name="bookmark" size={15} className="text-accent" />이 목록을{" "}
              {routines.length >= slotLimit && routines.length > 0
                ? "기존 루틴에 덮어쓰기"
                : "루틴으로 저장"}{" "}
              ({routines.length}/{slotLimit})
            </button>
          )}
          {/*
        🔥 타바타 버튼은 여기 없다 — '운동 추가' 진입 허브로 옮겼다
        (사용자 지적 2026-08-06). 타바타도 "오늘 운동을 어떻게 할까"의 한
        가지인데 혼자만 기록 화면에 상설 버튼으로 붙어 있었다.

        ⚠️ 옮기면서 **거꾸로였던 조건도 같이 고쳐졌다.** 직전 구현은
        `!isEmpty`라, 잃을 목록이 없어 타바타에 가장 좋은 순간(0개)에는
        숨기고, 타바타가 목록을 지워 버리는 순간(1개 이상)에만 보였다.
        이제 어느 쪽이든 허브를 거치고, 목록이 있으면 `beginTabata`가
        "지우고 시작할까요?"를 한 번 더 묻는다.
      */}
          {!isEmpty && (
            <p className="text-center text-xs text-muted">
              완료 체크한 세트만 볼륨에 반영돼요. 새로고침해도 진행 중 기록은
              복구됩니다.
            </p>
          )}
          </div>

          {/*
        운동 시작은 **하단 고정 CTA**다 (사용자 지시 2026-08-06).
        0개일 때는 렌더 자체를 안 한다 — 전에는 눌리기는 하고 "운동을 먼저
        추가하세요" 토스트만 뜨는 막다른 길이었다. 비활성으로 남기지도 않는다.
        위치 규약은 RestBar와 같다(safe-area + 72px = 탭 바 높이). 둘은
        공존하지 않는다 — RestBar는 운동 중에만 뜬다.
      */}
          {fixedStartVisible && (
            <div
              className="fixed inset-x-3 z-30"
              style={{ bottom: "calc(env(safe-area-inset-bottom) + 72px)" }}
            >
              <button
                onClick={handleStart}
                disabled={busy || loadingExerciseKey !== null}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-[16px] bg-accent text-[16px] font-extrabold text-accent-ink shadow-card active:bg-accent-press disabled:opacity-60"
              >
                {!busy && <Icon name="play" size={16} filled />}
                {busy ? "처리 중…" : "운동 시작"}
              </button>
            </div>
          )}

          <TabataSheet
            open={tabataOpen || autoIntervalPrefill !== null}
            userId={userId}
            challengeContexts={activeChallengeContexts}
            onPlayingChange={setIntervalPlaying}
            openPickerOnMount={sheetPrefill?.openPicker}
            catalog={catalog}
            onClose={() => {
              // 인터벌 차례에 열었다가 그냥 닫으면 같은 블록에서는 자동으로 다시 열지 않는다
              if (sheetPrefill?.inSession) setDeferredBlockKey(intervalBlockKey);
              setTabataOpen(false);
              setTabataPrefill(null);
            }}
            inSession={sheetPrefill?.inSession === true}
            onLeave={() => {
              setDeferredBlockKey(intervalBlockKey);
              setIntervalPlaying(false);
              setDraft((d) => ({ ...d, intervalStartedAtMs: null }));
              setTabataOpen(false);
              setTabataPrefill(null);
            }}
            onAddToList={addIntervalToList}
            onCreateCustom={handleCreateCustom}
            onBegin={beginTabata}
            onComplete={completeTabata}
            onCancelWorkout={cancelTabata}
            pastSessions={pastSessions}
            pastLoading={pastLoading}
            routines={routines ?? undefined}
            routinesLoading={routinesLoading}
            initialPicked={sheetPrefill?.picked}
            initialMinutes={sheetPrefill?.minutes}
            followUpNames={sheetPrefill?.followUps?.map((exercise) => exercise.name)}
          />

          {/*
        ⚠️ **큰 팝업이 열려 있으면 안 그린다** (2026-08-07, 사용자 지시 ①).

        팝업의 휴식 화면이 이미 남은 시간·±10초·프리셋을 다 갖고 있어서, 둘이
        같이 뜨면 같은 타이머가 화면에 두 번 보인다. RestBar가 있어야 하는 건
        `▾ 최소화`로 접었을 때뿐이다 — 그때는 남은 시간을 볼 수단이 이것뿐이다.
      */}
          {restRemaining !== null && !overlayOpen && (
            <RestBar
              remainingSeconds={restRemaining}
              nextUp={nextUp}
              onAdjust={(delta) => stepRest(delta)}
              onExtend={() => {
                markActivity();
                extendRest();
              }}
              onSkip={() => {
                markActivity();
                stopRest();
              }}
            />
          )}

          {reorderOpen && (
            <ExerciseReorderSheet
              exercises={draft.exercises}
              currentKey={active ? (focusedExercise?.key ?? null) : null}
              nextKey={
                active && nextExercise !== null
                  ? (draft.exercises[nextExercise]?.key ?? null)
                  : null
              }
              onMove={moveExercise}
              onRemove={removeExercise}
              onClose={closeReorder}
            />
          )}
          {confirmAsk && (
            <ConfirmSheet ask={confirmAsk} onClose={() => setConfirmAsk(null)} />
          )}

          <ExercisePicker
            open={pickerOpen}
            initialMode={pickerMode}
            catalog={catalog}
            pastSessions={pastSessions}
            pastLoading={pastLoading}
            onClose={() => closePicker()}
            onPickMany={addExercises}
            onPickConfigured={addConfiguredExercises}
            replacing={
              replaceTargetKey
                ? (draft.exercises.find((ex) => ex.key === replaceTargetKey)
                    ?.name ?? "")
                : null
            }
            onPickPast={addPastSession}
            onOpenPrograms={() => {
              closePicker();
              router.push("/record/programs");
            }}
            onStartInterval={() => {
              // 상황별 추천의 인터벌 칸 — 종목을 담지 않고 인터벌을 연다
              closePicker();
              setSubTab("workout");
              // 이미 "인터벌을 하겠다"고 고른 사람이다 — 바로 종목 고르기로 보낸다
              void openTabataSheet({
                picked: [],
                minutes: 4,
                openPicker: true,
              });
            }}
            onCreateCustom={handleCreateCustom}
            challengeCategories={challengeCategories}
            routines={routines ?? undefined}
            routinesLoading={routinesLoading}
            onPickRoutine={addRoutine}
            onPickPreset={addRoutine}
            onRenameRoutine={handleRenameRoutine}
            onDeleteRoutine={handleDeleteRoutine}
          />

          <ZeroWeightSheet
            exerciseName={zeroWeightAsk?.name ?? null}
            onKeepWeight={() => setZeroWeightAsk(null)}
            onSwitchToBodyweight={() => {
              if (zeroWeightAsk) switchToBodyweight(zeroWeightAsk.exKey);
            }}
          />

          <RoutineLoadSheet
            routineName={routineLoadAsk?.name ?? null}
            onConfirm={confirmRoutineLoad}
            onCancel={cancelRoutineLoad}
          />

          <RoutineSaveSheet
            open={routineSaveOpen}
            exerciseNames={draft.exercises.map((exercise) => exercise.name)}
            savedCount={routines?.length ?? 0}
            slotLimit={slotLimit}
            nextSlotLevel={nextSlotLevel}
            routines={(routines ?? []).map((routine) => ({
              id: routine.id,
              name: routine.name,
              exerciseNames: routine.exercises.map((exercise) => exercise.name),
            }))}
            onClose={() => setRoutineSaveOpen(false)}
            onSave={handleSaveRoutine}
            onOverwrite={handleOverwriteRoutine}
          />

          {toast && (
            <div
              className="fixed inset-x-8 z-[60] rounded-card border border-line bg-surface px-4 py-3 text-center text-sm font-bold shadow-card"
              style={{ bottom: "calc(env(safe-area-inset-bottom) + 130px)" }}
            >
              <ToastBody toast={toast} onDone={() => setToast(null)} />
            </div>
          )}
        </>
      )}

      {/*
        운동 중 큰 팝업 (설계 ② 2026-08-04, 사용자 목업 기준 재구성).

        `input`(세트 하나 입력) ↔ `rest`(휴식·다음 운동)가 번갈아 뜬다.
        z-20이라 운동 추가 시트(z-40/50)·무동작 정지 모달(z-50)이 이 위에 뜬다.
        탭바는 덮지 않는다 — 달력·피드로 바로 갈 수 있어야 한다(사용자 결정).
      */}
      <FinishCameraInput attach={finishCamera.attach} onChange={finishCamera.onChange} />
      {finishAsk && (
        <FinishConfirm
          incomplete={finishAsk.incomplete}
          withPhoto={finishAsk.withPhoto && finishWithPhoto}
          onConfirm={() => startFinish(finishAsk.withPhoto)}
          onClose={() => setFinishAsk(null)}
        />
      )}
      {photoPrompt && (
        <WorkoutPhotoPrompt
          userId={userId}
          sessionId={photoPrompt.sessionId}
          durationMinutes={photoPrompt.durationMinutes}
          required={photoPrompt.required}
          recap={photoPrompt.recap}
          praise={photoPrompt.praise}
          backdrop={photoPrompt.backdrop}
          shot={photoPrompt.shot}
          onToast={showToast}
          onUploaded={() => finishPhotoUploaded(photoPrompt.sessionId)}
          onFailed={(attempt) => setFailedPhoto({ sessionId: photoPrompt.sessionId, attempt })}
          onClose={() => {
            setMoodPraise(null); // 여기서 봤다 — 기분 화면에서 또 말하지 않는다
            closePhotoPrompt();
          }}
        />
      )}

      <ActiveSessionOverlay
        /*
          지금 같이 운동 중인 크루 (2026-12-13). 오버레이가 열려 있을 때만 그려지므로
          조회·1분 폴링도 운동 중에만 돈다.
        */
        crewSlot={<LiveCrewStrip />}
        /*
          운동 중 사진 (0103, 계획 §7).

          ⚠️ `draft.sessionId`가 있을 때만 그린다 — 세션 행이 없으면 붙일 곳이
             없다. 오버레이는 세션이 시작된 뒤에만 열리므로 사실상 늘 있지만,
             타입이 `string | null`이라 여기서 가른다.
          ⚠️ 여기서 인증을 확정하지 않는다. 확정은 완료 처리에서 한 번 한다
             (`finalizeWorkoutVerification`) — `set_workout_verification`이
             completed 세션만 받기 때문이다.
        */
        photoSlot={
          draft.sessionId ? (
            <ActivePhotoButton
              userId={userId}
              sessionId={draft.sessionId}
              onToast={showToast}
              /*
                ⚠️⚠️ 이 선을 지우지 마라 (2026-09-10).

                `ActivePhotoButton`은 업로드를 **기다리지 않는다** — 땀나는 손이
                버튼에 묶이면 안 되기 때문이다. 그래서 완료를 누른 순간 아직
                올라가는 중인 사진이 있을 수 있고, `handleComplete`가 세는
                `listSessionPhotoRows`에는 그 행이 아직 없다.

                그러면 사진이 실제로는 있는데 결과 화면이 `resultPhotoCount = 0`
                으로 열려 **옛 `VerificationPhoto`**(아직 아무것도 없는 사람용)를
                그리고, `SessionPhotoManager`가 안 붙으니 인증도 확정되지 않는다.

                업로드가 늦게 끝나도 이 콜백은 살아 있다 — 버튼이 언마운트된
                뒤에도 그 비동기 체인은 계속 돌기 때문이다. 결과 화면이 그걸
                이어받는 자리가 여기다.
              */
              onPendingChange={(delta) => {
                pendingPhotosRef.current = Math.max(0, pendingPhotosRef.current + delta);
              }}
              onCountChange={(count) => {
                setResultPhotoCount(count);
                setResultPhotoDone(count > 0);
              }}
            />
          ) : null
        }
        open={overlayOpen}
        mode={overlayMode({
          resting: restRemaining !== null,
          pendingSetCount,
        })}
        elapsedLabel={`${hh}:${mm}:${ss}`}
        exerciseName={focusedExercise?.name ?? null}
        exerciseImage={overlayImageOf(focusedExercise)}
        progress={workoutProgress(draft.exercises)}
        setProgress={exerciseSetProgress(focusedExercise)}
        setPosition={{
          index: setFocus.setIndex,
          total: focusedExercise?.sets.length ?? 0,
        }}
        fields={focusedFields}
        values={{
          weightKg: focusedSet?.weightKg ?? 0,
          reps: focusedSet?.reps ?? 0,
          distanceKm: focusedSet?.distanceKm ?? 0,
          durationMin: focusedSet?.durationMin ?? 0,
          // 돌고 있으면 잰 초가 곧 값이다 — 빠른 칩이 이 값에서 ±한다
          durationSec: timerSeconds,
        }}
        restSeconds={restRemaining ?? draft.restSeconds}
        restPresetSeconds={draft.restSeconds}
        nextUp={
          nextUp
            ? {
                exerciseName: nextUp.exerciseName,
                amount: nextUp.amount,
                image: overlayImageOf(draft.exercises[nextUp.exerciseIndex]),
              }
            : null
        }
        isLastPendingSet={pendingSetCount === 1 && !focusedSet?.done}
        lastSetMessage={lastSetMessage}
        completionMessage={completionMessage}
        completionStamp={stampMoment}
        finishSaveError={finishSaveError}
        paused={paused}
        busy={busy}
        onPauseSession={() => {
          stopRest();
          pauseManually();
        }}
        onChangeAmount={(key, value) => {
          if (!focusedExercise) return;
          changeAmountInSet(focusedExercise.key, setFocus.setIndex, key, value);
        }}
        previousHint={previousHintOf(focusedExercise, setFocus.setIndex)}
        onChallengeReps={(reps) => {
          if (!focusedExercise) return;
          changeAmountInSet(
            focusedExercise.key,
            setFocus.setIndex,
            "reps",
            reps,
          );
        }}
        nextUpHint={nextUpHint}
        onNextUpChallengeReps={(reps) => {
          // 다음 세트를 바꾼다 — 지금 세트가 아니다. `한 번 더`도 사용자가 직접
          // 바꾼 값이므로 `changeAmountInSet`을 거쳐 `touched`에 남는다.
          if (!nextUp) return;
          const target = draft.exercises[nextUp.exerciseIndex];
          if (!target) return;
          changeAmountInSet(target.key, nextUp.setNumber - 1, "reps", reps);
        }}
        spreadOffer={liveSpreadOffer?.offer ?? null}
        onApplySpread={applySpreadOffer}
        onDismissSpread={() => setSpreadOffer(null)}
        onCompleteSet={() => {
          if (!focusedExercise || !focusedSet || focusedSet.done) return;
          finishTimedSet(focusedExercise, setFocus.setIndex);
        }}
        timerRunning={timerRunning}
        timerSeconds={timerSeconds}
        timerTargetSeconds={
          timerRunning && timer
            ? timer.targetSec
            : timerTargetSeconds // 잰 값을 "목표"라고 부르지 않는다 — `timerTargetSecondsFor` (2026-11-28)
        }
        timerResumes={timerResumes}
        timerCountsDown={timerCountsDown}
        cardioCountdownSeconds={cardioCountdownSeconds}
        onCancelCardioAutoStart={cancelCardioAutoStart}
        onStartTimer={() => startFocusedTimer("manual")}
        onStopTimer={() => {
          if (!focusedExercise || !focusedSet) return;
          finishTimedSet(focusedExercise, setFocus.setIndex);
        }}
        canReplaceExercise={canReplaceExercise(focusedExercise)}
        onReplaceExercise={() => {
          if (!focusedExercise) return;
          const exKey = focusedExercise.key;
          if (isTiming(exKey)) {
            setConfirmAsk({
              title: `${focusedExercise.name}, 다른 운동으로 바꿀까요?`,
              body: "지금 재고 있는 시간은 사라지고, 새 운동은 0초부터 시작해요.",
              confirmLabel: "운동 바꾸기",
              onConfirm: () => void openExercisePicker("search", exKey),
            });
            return;
          }
          // 바꾸기는 검색으로 바로 연다 — 허브의 입구(프로그램·지난 운동·루틴)는
          // 바꾸기에서 숨겨서 허브에 남는 것이 '운동 직접 고르기' 하나뿐이다
          void openExercisePicker("search", exKey);
        }}
        onSkipExercise={() => {
          if (focusedExercise) handleSkipExercise(focusedExercise.key);
        }}
        order={
          draft.exercises.length > 1
            ? {
                position: focus + 1,
                total: draft.exercises.length,
                nextName:
                  nextExercise === null ? null : draft.exercises[nextExercise].name,
              }
            : null
        }
        onOpenOrder={openReorder}
        onAdjustRest={(delta) => stepRest(delta)}
        onPickRestPreset={(seconds) => setRestSeconds(seconds)}
        onStartNext={() => {
          markActivity();
          stopRest();
        }}
        onMinimize={() => setMinimized(true)}
        onFinish={() => requestFinish(true)}
        onFinishWithoutPhoto={finishWithPhoto ? () => requestFinish(false) : undefined}
        onCancel={() => void handleCancel()}
        onOpenGuide={setGuideExerciseName}
        prescription={focusedExercise?.prescription}
      />

      {/* 접어 뒀을 때 돌아갈 문 — 없으면 팝업을 다시 못 연다.

          ⚠️ **자리와 z는 `floating-bars.ts`가 정한다. 여기에 숫자를 적지 마라.**
          예전엔 `z-20`에 `+72px`이었는데 그건 `RestBar`(`z-30`, 같은 `+72px`)와
          **완전히 같은 자리**였다. RestBar는 `restRemaining !== null &&
          !overlayOpen`, 즉 **접었을 때만** 뜨므로 — 휴식 중에 접으면 이 버튼이
          통째로 가려져 오버레이로 영영 못 돌아왔다 (2026-08-09 사용자 신고).
          `floating-bars.test.ts`가 둘이 안 겹침을 단언한다. */}
      {active && minimized && (
        <button
          onClick={() => setMinimized(false)}
          className="fixed inset-x-3 flex items-center justify-between rounded-card border border-accent bg-surface px-4 py-3 shadow-card"
          style={{
            bottom: bottomOffset(MINIMIZED_BAR.bottomPx),
            zIndex: MINIMIZED_BAR.z,
          }}
        >
          <span className="text-xs font-extrabold text-accent">
            {paused ? "⏸ 정지됨 — 무동작" : "운동 중"}
          </span>
          <span className="font-mono text-sm font-extrabold">
            {hh}:{mm}:{ss}
          </span>
          <span className="text-xs font-bold text-muted">다시 열기 ▴</span>
        </button>
      )}

      {/*
        자세 안내 (계획 2026-08-12) — **시트는 여기 하나뿐이다.** 준비 카드와
        운동 중 오버레이는 이름만 올려 보내고, 안내 조회는 이 한 곳에서 한다.
        시트를 닫아도 draft·휴식 타이머는 그대로다 (상태를 건드리지 않는다).
      */}
      {activeGuide && (
        <ExerciseGuideSheet
          guide={activeGuide}
          onClose={() => setGuideExerciseName(null)}
        />
      )}

      {/*
        노력 피드백 (계획 2026-08-12). 닫으면 **아무 값도 남기지 않는다** —
        임의로 채우면 다음 회차 무게가 사용자가 말한 적 없는 근거로 움직인다.
      */}
      {effortAskExercise && effortAsk && (
        <EffortFeedbackSheet
          exerciseName={effortAskExercise.name}
          isLastSet={effortAsk.isLastSet}
          onAnswer={answerEffort}
          onClose={() => {
            const resume = effortAsk.resumeAutoFinish;
            setEffortAsk(null);
            resumeDeferredAutoFinish(resume);
          }}
          onPain={() => {
            const resume = effortAsk.resumeAutoFinish;
            setEffortAsk(null);
            showToast(
              "통증이 있으면 오늘은 여기서 멈추고 전문가에게 확인하세요",
            );
            resumeDeferredAutoFinish(resume);
          }}
        />
      )}

      {/* 무동작 정지 — 달력 탭을 보고 있어도 떠야 한다 (설계 2026-08-01) */}
      {paused && autoClosed === null && (
        <IdlePauseModal
          pausedSeconds={pausedForSec}
          manual={draft.pauseReason === "manual"}
          busy={busy}
          onResume={resumeFromPause}
          onFinish={() => requestFinish(true)}
          onFinishWithoutPhoto={finishWithPhoto ? () => requestFinish(false) : undefined}
          onCancel={() => void handleCancel()}
        />
      )}

      {/* 종료를 안 눌러 닫힌 운동 (설계 2027-01-02) */}
      {autoClosed === "asking" && (
        <AutoClosedSheet
          recap={autoClosedRecap(draft)}
          exercises={draft.exercises}
          busy={busy}
          error={autoClosedError}
          onSave={saveAutoClosed}
          onEditSet={editAutoClosedSet}
          onDiscard={() => void discardAutoClosed()}
          onStillGoing={() => void keepGoing()}
        />
      )}
      {stillGoing && active && autoClosed === null && (
        <StillGoingSheet
          busy={busy}
          onStillGoing={() => void keepGoing()}
          onFinish={() => {
            setStillGoing(false);
            requestFinish(false);
          }}
        />
      )}
    </div>
  );
}
