"use client";

import { RestSoundNotice } from "@/components/record/rest-sound-notice";
import { useState, type ReactNode } from "react";
import { UiIcon } from "@/components/ui-icon";
import { Icon } from "@/components/ui/icon";
import { guideForExercise } from "@/lib/domain/exercise-guides";
import { repRangeLabel, restClock } from "@/lib/domain/program-load";
import type { ExercisePrescription } from "@/lib/domain/workout-plan";
import {
  REST_PRESET_SECONDS,
  adjustAmount,
  type AmountField,
  type AmountFieldKey,
} from "@/lib/domain/set-input";
import { countdownClock, formatSetClock, stopFinishesSet } from "@/lib/domain/set-timer";
import type { SpreadOffer } from "@/lib/domain/set-spread";
import type { PreviousHint } from "@/lib/domain/previous-set";
import type {
  ExerciseSetProgress,
  WorkoutProgress,
} from "@/lib/domain/workout-progress";
import type { BodyPart } from "@/lib/types";
import type { StampVariant } from "@/lib/domain/workout-stamps";
import { WorkoutStampReveal } from "./workout-stamp-reveal";
import { ExerciseThumbTile } from "./exercise-thumb";

/**
 * 운동 중 큰 팝업 (2026-08-04, 설계 ② · 사용자 목업).
 *
 * 두 상태가 **번갈아** 뜬다:
 * - `input` — `● 지금 운동 중`. **세트 하나**를 큰 숫자와 스테퍼로 입력한다
 * - `rest`  — `● 휴식 중`. 남은 시간·프리셋·다음 운동을 보여준다
 *
 * ⚠️ **탭바는 덮지 않는다** (사용자 결정). `inset-0`이 아니라 `inset-x-0`+`bottom`
 * 이라 달력·피드로 바로 갈 수 있다.
 *
 * ⚠️ **z-20에 머문다.** 운동 추가 시트(z-40/50)·무동작 정지 모달(z-50)이 이 위에
 * 떠야 한다. 값을 올리면 시트가 팝업 뒤로 숨는다.
 *
 * ⚠️ **위쪽 여백은 `env(safe-area-inset-top)`이다** (2026-08-09 사용자 신고
 * "실 서버에 접어 두기 기능 작동 안함"). `layout.tsx`가 `viewportFit: "cover"`,
 * 매니페스트가 `display: standalone`이라 **설치형 앱에서는 페이지가 상태바 밑까지
 * 그려진다.** 예전엔 `pt-3`(12px)뿐이라 첫 줄인 `▾ 최소화`·`취소`(h-8=32px)가
 * 통째로 상태바 아래 깔려 **탭이 시스템 UI로 갔다.** PC 개발 서버는 inset이 0이라
 * 멀쩡히 눌린다 — 폰에서만 나는 증상이었다. 되돌리면 오버레이가 다시 감옥이 된다.
 *
 * ⚠️ 어떤 칸을 그릴지는 `amountFields`가 정한다 — 여기서 유형을 분기하면 저장
 * 구조(`LocalSet`)와 어긋난다. 지시서: "입력 항목을 임의로 추가·삭제하지 마라".
 */
export type SetValues = Record<AmountFieldKey, number>;

function presetLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}초`;
  const min = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${min}분` : `${min}분 ${rest}초`;
}

function clock(seconds: number): string {
  const mm = String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, "0");
  const ss = String(Math.max(0, seconds) % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

/** 소수점 입력 중의 `5.`는 유지하되, 기록 값은 입력 즉시 부모에 전달한다. */
function RecordNumberInput({
  label, unit, value, decimal = false, max, busy, onChange,
}: {
  label: string;
  unit: string;
  value: number;
  decimal?: boolean;
  max?: number;
  busy: boolean;
  onChange: (value: number) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const display = value === 0 ? "" : String(value);
  return (
    <label className="min-w-0 flex-1 text-left">
      <span className="text-[11px] font-bold text-muted">{unit}</span>
      <input
        type="text"
        inputMode={decimal ? "decimal" : "numeric"}
        aria-label={label}
        aria-invalid={error !== null}
        value={focused ? text : display}
        placeholder="0"
        disabled={busy}
        onFocus={() => { setText(display); setFocused(true); }}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const next = event.target.value;
          const valid = decimal ? /^\d*(?:\.\d*)?$/.test(next) : /^\d*$/.test(next);
          const number = Number(next || 0);
          if (!valid || !Number.isFinite(number) || (max !== undefined && number > max)) {
            setError(max === undefined ? "0 이상 숫자를 입력해 주세요" : `0~${max} 사이로 입력해 주세요`);
            return;
          }
          setError(null);
          setText(next);
          onChange(number);
        }}
        className="mt-1 h-11 w-full min-w-0 rounded-[12px] border border-line bg-surface-2 px-2 text-center text-lg font-black tabular-nums outline-none focus:border-accent disabled:opacity-60"
      />
      {error && <span role="alert" className="mt-1 block text-[10px] text-warn">{error}</span>}
    </label>
  );
}

/**
 * 세트 시계 — **시작하면 세고, 마치면 그 값이 기록된다** (사장님 지시 2026-08-28).
 *
 * `±` 스테퍼 카드가 있던 자리를 그대로 쓴다. 새 화면도, 새 버튼 줄도 만들지
 * 않는다 — 지시가 *"기존 운동화면에서"* 였다.
 *
 * ## 왜 카운트**업**인가
 *
 * 카운트다운은 목표를 **상한**으로 만든다. 30초를 목표로 잡고 37초를 버텨도
 * 30초까지밖에 못 담는다. 근력 운동에서 목표는 하한이다 — 더 버틴 것이 기록이다.
 *
 * ## 왜 유산소는 정지와 완료를 나누는가
 *
 * 매달리기·플랭크는 시간 말고 적을 것이 없어서 `마침` 한 번이 곧 세트 완료다.
 * 유산소는 **거리가 남는다.** 뛰면서 거리를 넣을 수 없으니 멈춘 뒤에 넣어야 하고,
 * 정지가 곧 완료면 그 기회가 사라진다. 판정은 유형이 아니라 `stopFinishesSet()` —
 * 남은 칸이 몇 개냐로 정한다.
 *
 * ⚠️ **버튼 높이 `h-13`을 줄이지 마라.** 매달린 직후 손이 아픈 상태에서 누른다.
 */
function SetTimerCard({
  field,
  seconds,
  targetSeconds,
  running,
  finishesSet,
  busy,
  onStart,
  onStop,
  onChangeSeconds,
  countdownSeconds,
  onCancelAutoStart,
  onPause,
  resumes = false,
  countsDown = false,
}: {
  field: AmountField;
  seconds: number;
  /** 계획·설정에서 정한 목표 초. `0`이면 목표 없음 */
  targetSeconds: number;
  running: boolean;
  /** 멈추면 세트까지 끝나는가 — 홀드는 `true`, 유산소는 `false` */
  finishesSet: boolean;
  busy: boolean;
  onStart: () => void;
  onStop: () => void;
  /** 유산소의 수동 입력만 연결한다. 시간형 맨몸의 기존 측정 카드는 유지한다. */
  onChangeSeconds?: (seconds: number) => void;
  countdownSeconds?: number | null;
  /** 이 세트만 5초 자동 시작을 끈다. 직접 ▶ 시작은 그대로 쓸 수 있다. */
  onCancelAutoStart?: () => void;
  /**
   * 유산소의 `⏸ 일시정지` — **맨 위 전체 일시정지와 같은 함수**다 (2026-11-28).
   * 전체 운동 시간과 이 시계가 함께 멈추고, 기록은 확정하지 않는다.
   */
  onPause?: () => void;
  /** 시계로 잰 적 있는 세트 — 다시 켜면 잰 초에 이어서 센다(`measuredBaseSeconds`) */
  resumes?: boolean;
  /**
   * 목표가 있으면 **남은 시간**을 보여준다 — 유산소만 (사장님 지시 2026-12-13).
   * 목표가 0이면 켜 있어도 예전처럼 올라가며 센다(`countdownClock`이 `null`).
   * 저장되는 값은 바뀌지 않는다: 부모는 여전히 잰 초(`seconds`)를 기록한다.
   */
  countsDown?: boolean;
}) {
  const amount = field.format ? field.format(seconds) : `${seconds}${field.unit}`;
  /*
    목표 도달 (사장님 결정 2026-08-28, B안).

    ⚠️ **닿아도 멈추지 않는다.** 자동 종료는 목표를 상한으로 만들어 30초 목표에
    37초 버틴 기록을 못 담는다. 소리로 알리고(부모가 `goalReachedBeep`) 화면은
    문구만 바꾼다 — 계속 세는 것이 요점이다.
  */
  // ⚠️ `running`을 빼지 마라. 시작 전에는 큰 숫자가 **목표값 자체**라
  //    `seconds >= targetSeconds`가 늘 참이고, 목표 줄이 통째로 사라진다.
  const reached = running && targetSeconds > 0 && seconds >= targetSeconds;
  const targetLabel = field.format ? field.format(targetSeconds) : `${targetSeconds}`;
  const clock = countsDown ? countdownClock({ seconds, targetSeconds }) : null;
  /*
    거꾸로 세기 (2026-12-13). ⚠️ **0에서 멈추지 않는다** — 위 B안 그대로다.
    큰 숫자만 `남은 시간` → `+넘긴 시간`으로 바뀌고 기록은 실제로 뛴 시간이다.
    - 도는 중: 큰 숫자 = 남은 시간, 아래 줄 = 실제로 뛴 시간 + 진행 막대
    - 시작 전: 큰 숫자 = 목표 그대로(지금과 같다), 줄 = "시작하면 거꾸로 세요"
    - 시간 확정 뒤: 큰 숫자 = 잰 시간(기록), 줄 = 남은 시간
  */
  const countingDown = running && clock !== null;
  const goalLabel = targetSeconds <= 0
    ? null
    : clock && !running
      ? resumes
        ? clock.reached
          ? `목표 ${targetLabel} · 달성했어요`
          : `목표 ${targetLabel} · ${clock.label} 남았어요`
        : `목표 ${targetLabel} · 시작하면 거꾸로 세요`
      : `목표 ${targetLabel}`;
  return (
    <div
      data-testid="set-timer-card"
      className={`min-w-0 flex-1 rounded-[18px] border p-3.5 text-left ${
        running ? "border-accent bg-surface-2" : "border-line bg-surface-2/70"
      }`}
    >
      <p
        className={`text-[11.5px] font-bold ${
          running && reached ? "text-good" : "text-muted"
        }`}
      >
        {running
          ? reached
            ? "● 목표 달성 — 더 가요"
            : countingDown
              ? "● 남은 시간"
              : "● 재는 중"
          : field.label}
      </p>
      {goalLabel && !reached && !countingDown && (
        <p className="text-[10.5px] font-bold text-faint">{goalLabel}</p>
      )}
      <p
        role="timer"
        aria-label={
          countingDown && clock
            ? clock.reached
              ? `목표보다 ${formatSetClock(clock.over)} 더 했어요`
              : `남은 시간 ${clock.label}`
            : `${field.label} ${amount}`
        }
        className={`mt-1 text-[40px] leading-none font-black tabular-nums ${
          countingDown && reached ? "text-good" : running ? "text-accent" : ""
        }`}
      >
        {countingDown && clock ? clock.label : formatSetClock(seconds)}
      </p>
      {countingDown && clock && (
        <>
          <div
            role="progressbar"
            aria-label="유산소 목표 진행"
            aria-valuenow={Math.round(clock.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
          >
            {/* ⚠️ `transition-[width]`를 붙이지 마라 — 전체 진행률 막대 주석 참조(폭이 0px에 머문다) */}
            <div
              className={`h-full rounded-full ${clock.reached ? "bg-good" : "bg-accent"}`}
              style={{ width: `${Math.round(clock.progress * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-[10.5px] font-bold text-faint tabular-nums">
            목표 {targetLabel} · {formatSetClock(seconds)} 뛰었어요
          </p>
        </>
      )}
      {!running && onChangeSeconds && (
        <div className="mt-2 flex gap-1.5">
          <RecordNumberInput
            label="운동 시간 분" unit="분" value={Math.floor(seconds / 60)} busy={busy}
            onChange={(minutes) => onChangeSeconds(minutes * 60 + seconds % 60)}
          />
          <RecordNumberInput
            label="운동 시간 초" unit="초" value={seconds % 60} max={59} busy={busy}
            onChange={(remainder) => onChangeSeconds(Math.floor(seconds / 60) * 60 + remainder)}
          />
        </div>
      )}
      {!running && countdownSeconds !== null && countdownSeconds !== undefined && (
        <div className="mt-2 flex flex-col items-center gap-1.5">
          <p role="status" className="text-center text-xs font-bold text-accent">
            {countdownSeconds}초 뒤 자동 시작 · 시작 비프음
          </p>
          {onCancelAutoStart && (
            <button
              type="button"
              onClick={onCancelAutoStart}
              disabled={busy}
              className="h-8 whitespace-nowrap rounded-full border border-line px-3 text-[11px] font-bold text-muted disabled:opacity-60"
            >
              자동 시작 취소
            </button>
          )}
        </div>
      )}
      {/*
        유산소가 도는 동안 버튼이 둘이다 (2026-11-28 사장님 확인).

        예전에는 `■ 정지` 하나였고, 그 버튼은 **기록 확정**이었다. 사람은 잠깐
        멈춤으로 알고 눌렀고 → 다시 재자 0부터 세어 앞 기록이 지워졌고 → 전체
        운동 시간은 멈추지도 않았다. 멈춤과 확정을 나눈다:
        - `⏸ 일시정지` = 맨 위 전체 일시정지와 **같은 함수**. 둘이 따로 놀 수 없다
        - `■ 시간 확정` = 잰 시간을 굳히고 거리를 넣으러 간다

        ⚠️ `■ 정지` 문구를 되살리지 마라. 이 사고를 만든 말이다.
        ⚠️ 홀드(매달리기)는 그대로 버튼 하나다 — 버티다 놓으면 끝이라 멈출 일이 없다.
      */}
      {running && !finishesSet && onPause && (
        <button
          type="button"
          onClick={onPause}
          disabled={busy}
          className="mt-2 h-13 w-full rounded-[14px] border border-accent bg-transparent py-3 text-[13px] font-extrabold text-accent disabled:opacity-60"
        >
          ⏸ 일시정지
        </button>
      )}
      {running ? (
        <button
          type="button"
          onClick={onStop}
          disabled={busy}
          className="mt-2 h-13 w-full rounded-[14px] bg-accent py-3 text-[13px] font-extrabold text-accent-ink active:bg-accent-press disabled:opacity-60"
        >
          {finishesSet ? `✓ 마침 · ${amount} 기록` : "■ 시간 확정"}
        </button>
      ) : (
        <button
          type="button"
          onClick={onStart}
          disabled={busy}
          className="mt-2 h-13 w-full rounded-[14px] border border-accent bg-transparent py-3 text-[13px] font-extrabold text-accent disabled:opacity-60"
        >
          {resumes ? "▶ 이어서 재기" : onChangeSeconds ? "▶ 시간 재기" : "▶ 시작"}
        </button>
      )}
    </div>
  );
}

/**
 * 지난 기록 한 줄 + `한 번 더` (설계 2026-08-24 §3.5).
 *
 * ⚠️ **문구를 여기서 짓지 마라.** `hint.amountLabel`·`hint.cheer`·`hint.message`는
 * `previousHintFor()`가 이미 지었다. 입력 화면과 휴식 화면이 같이 쓰므로 화면에
 * 문자열을 박으면 두 화면이 갈라진다.
 *
 * ⚠️ `challengeReps`가 없으면 **누를 수 없게** 문단으로 그린다. 무게를 올린 날에
 * 횟수 도전을 걸지 않기로 한 결정이라(§3.3), 눌러도 아무 일 없는 버튼을 그리면
 * 화면이 거짓말을 한다.
 */
function PreviousLine({
  hint,
  setNumber,
  onChallenge,
}: {
  hint: PreviousHint;
  setNumber: number;
  onChallenge: (reps: number) => void;
}) {
  if (hint.kind === "first") {
    return (
      <p className="mt-2 text-[11.5px] font-bold text-faint">{hint.message}</p>
    );
  }
  return (
    <div className="mt-3 text-left">
      <p className="text-[11.5px] font-bold text-muted">
        지난번 {setNumber}세트 ·{" "}
        <span className="font-extrabold text-fg">{hint.amountLabel}</span>
      </p>
      {hint.cheer &&
        (hint.challengeReps !== null ? (
          <button
            type="button"
            onClick={() => onChallenge(hint.challengeReps!)}
            className="mt-2 flex h-11 w-full items-center justify-between rounded-[14px] border border-accent/60 bg-transparent px-3.5 text-[12.5px] font-extrabold text-accent"
          >
            <span>{hint.cheer}</span>
            <span className="text-[11px] tracking-wider">+1 REP</span>
          </button>
        ) : (
          <p className="mt-1 text-[11.5px] font-bold text-muted">{hint.cheer}</p>
        ))}
    </div>
  );
}

/** 운동 중 화면에 보일 그림 — 운동 ID(그림 연결표 키)와 부위 */
export type OverlayExerciseImage = { id: string; bodyPart: BodyPart };

export function ActiveSessionOverlay({
  open,
  mode,
  elapsedLabel,
  exerciseName,
  exerciseImage = null,
  progress,
  setProgress,
  setPosition,
  fields,
  values,
  restSeconds,
  restPresetSeconds,
  nextUp,
  isLastPendingSet,
  lastSetMessage,
  completionMessage,
  completionStamp,
  finishSaveError = false,
  paused,
  busy,
  onPauseSession,
  canReplaceExercise,
  previousHint,
  onChallengeReps,
  nextUpHint,
  onNextUpChallengeReps,
  spreadOffer,
  onApplySpread,
  onDismissSpread,
  onChangeAmount,
  onCompleteSet,
  timerRunning,
  timerSeconds,
  timerTargetSeconds,
  timerResumes = false,
  timerCountsDown = false,
  crewSlot,
  cardioCountdownSeconds,
  onCancelCardioAutoStart,
  onStartTimer,
  onStopTimer,
  paceLabel,
  onReplaceExercise,
  onSkipExercise,
  onAdjustRest,
  onPickRestPreset,
  onStartNext,
  onMinimize,
  onCancel,
  onFinish,
  onOpenGuide,
  prescription,
  photoSlot,
}: {
  open: boolean;
  mode: "input" | "rest";
  elapsedLabel: string;
  exerciseName: string | null;
  /**
   * 지금 운동의 그림 (사용자 지시 2026-10-05 — 운동 중 화면 ① 제목·③ 다음 운동).
   * 그림이 없거나 직접 만든 운동이면 null — 그때는 칸도 그리지 않는다.
   * 부위는 그림을 못 불러왔을 때의 부위 아이콘용이다.
   */
  exerciseImage?: OverlayExerciseImage | null;
  /** 오늘 담은 세트 기준 전체 진행률 (`workoutProgress`) */
  progress: WorkoutProgress;
  /** 지금 종목의 세트 진행 — 휴식 화면의 `3세트 / 4세트` (`exerciseSetProgress`) */
  setProgress: ExerciseSetProgress;
  setPosition: { index: number; total: number };
  fields: AmountField[];
  values: SetValues;
  /** 휴식 남은 초 (rest 모드) */
  restSeconds: number;
  /** 지금 설정된 휴식 기본값 — 프리셋 칩 표시용 */
  restPresetSeconds: number;
  nextUp: {
    exerciseName: string;
    amount: string;
    /** 다음 운동의 그림 (없으면 null·생략) */
    image?: OverlayExerciseImage | null;
  } | null;
  /** 지금 보여주는 세트가 오늘 남은 마지막 세트인가 — 입력 화면 안내용 */
  isLastPendingSet: boolean;
  /**
   * 마지막 세트를 **하기 직전**에 띄울 응원 (`lastSetCheer`).
   *
   * ⚠️ `completionMessage.cheer`와 **다른 것**이다. 저건 다 끝낸 뒤의 과거형이고,
   * 이건 아직 안 한 세트 앞에 두는 현재형이다. 하나로 합치지 마라.
   */
  lastSetMessage: string;
  /** 다 끝냈을 때 보여줄 안내 + 응원 (`workoutCompletionMessage`) */
  completionMessage: { headline: string; cheer: string };
  /** A new stamp awarded by the server after successfully saving this workout. */
  completionStamp?: { sessionId: string; dateKey: string; variant: StampVariant } | null;
  finishSaveError?: boolean;
  paused: boolean;
  busy: boolean;
  onPauseSession?: () => void;
  /**
   * 지금 종목을 **다른 종목으로** 바꿀 수 있는가 (`canReplaceExercise`).
   *
   * 완료한 세트가 하나라도 있으면 `false`다 — 기록이 다른 운동 것으로 둔갑한다.
   * 그때는 `바꾸기`를 그리지 않고 `건너뛰기`만 남긴다. 누를 수 없는 버튼을
   * 그려 놓고 토스트로 알리는 것은 화면이 거짓말을 하는 것이다(이 저장소 규약).
   */
  canReplaceExercise: boolean;
  /**
   * 방금 끝낸 세트에서 바꾼 값을 **남은 세트에도 쓸지** 묻는 제안
   * (설계 2026-08-24 §2). 없으면 `null` — 배너를 그리지 않는다.
   *
   * ⚠️ 판정은 `buildSpreadOffer()`가 이미 끝냈다. 여기서 "값이 다른가"를
   * 다시 보지 마라 — 담기 단계에서 일부러 다르게 짠 피라미드 세트를 붙잡는다.
   */
  /**
   * 지금 세트의 **지난번 같은 번호 세트** (설계 2026-08-24 §3).
   *
   * ⚠️ 아직 못 받았을 때도 `null`이다 — 화면은 "없으면 안 그린다"만 하면 된다.
   * 판정·문구·표기는 전부 `previousHintFor()`가 끝냈다. 여기서 짓지 마라.
   */
  previousHint: PreviousHint | null;
  /** `한 번 더` — 지금 세트의 횟수를 지난번+1로 바꾼다 */
  onChallengeReps: (reps: number) => void;
  /** 휴식 화면이 보여줄 **다음 세트**의 지난 기록 */
  nextUpHint: PreviousHint | null;
  /** 휴식 화면의 `한 번 더` — **다음 세트**의 횟수를 바꾼다 */
  onNextUpChallengeReps: (reps: number) => void;
  spreadOffer: SpreadOffer | null;
  onApplySpread: () => void;
  onDismissSpread: () => void;
  onChangeAmount: (key: AmountFieldKey, value: number) => void;
  onCompleteSet: () => void;
  /**
   * 세트 시계가 돌고 있는가 (2026-08-28 사장님 지시 — 시작하면 카운팅, 마치면 기록).
   * 시간 칸이 없는 종목(웨이트·횟수형 맨몸)에서는 언제나 `false`다.
   */
  timerRunning: boolean;
  /** 돌고 있으면 잰 초, 멈춰 있으면 세트에 담긴 초 */
  timerSeconds: number;
  /** 계획·설정이 정한 목표 초. `0`이면 목표 없음 — 그때는 알림도 없다 */
  timerTargetSeconds: number;
  /** 시계로 잰 적 있는 세트인가 — `▶ 이어서 재기`로 그린다 (2026-11-28) */
  timerResumes?: boolean;
  /** 목표가 있으면 남은 시간을 거꾸로 보여준다 — 부모가 유산소일 때만 켠다 (2026-12-13) */
  timerCountsDown?: boolean;
  /**
   * 지금 같이 운동 중인 크루 줄 (2026-12-13). 조회·폴링은 부모 쪽 컴포넌트가
   * 한다(`LiveCrewStrip`) — 이 화면은 그리는 자리만 준다(`photoSlot`과 같은 방식).
   */
  crewSlot?: ReactNode;
  cardioCountdownSeconds?: number | null;
  onCancelCardioAutoStart?: () => void;
  onStartTimer: () => void;
  /** 멈춘다. 홀드(시간 칸 하나뿐)면 부모가 세트 완료까지 같이 한다 */
  onStopTimer: () => void;
  /**
   * 러닝 페이스 `6'17"/km` (2026-09-23) — 보여 줄 것이 없으면 `null`.
   *
   * 러닝 계열인지·말이 되는 값인지는 부모가 `cardioPaceLabel`로 정한다. 여기서는
   * **시계가 도는 동안만 숨긴다** — 그때 거리 칸은 아직 계획값이라, 잰 시간과
   * 나누면 매 초 바뀌는 엉뚱한 숫자가 된다.
   */
  paceLabel: string | null;
  /*
    ⚠️ **`onLoadLast`를 되살리지 마라** (2026-08-24 제거).

    여기 `이전 기록 불러오기` 버튼이 있었는데 **눌러도 아무 일도 일어나지 않았다.**
    부모의 `loadLastExercise()`가 `if (active) return;`으로 시작하는데 이 오버레이는
    `overlayOpen = active && ...`, 즉 **항상 `active`**였다. 토스트조차 없었다.

    운동 중에 이걸 살리는 것도 답이 아니다 — 지금 세트 값을 통째로 덮어써서 이미
    정한 무게가 날아간다. 대신 세트마다 지난 기록을 보여준다(`previousHint`).
    `ExerciseCard`(담기 단계)의 같은 버튼은 `active`가 아니라 정상 동작하므로 그대로 둔다.
  */
  /** 종목 바꾸기 — 부모가 운동 피커를 연다 */
  onReplaceExercise: () => void;
  /** 종목 건너뛰기 — 남은 세트만 지운다(완료분은 남는다) */
  onSkipExercise: () => void;
  onAdjustRest: (deltaSeconds: number) => void;
  onPickRestPreset: (seconds: number) => void;
  onStartNext: () => void;
  onMinimize: () => void;
  onCancel: () => void;
  onFinish: () => void;
  /**
   * 자세 안내 열기 (계획 2026-08-12). 넘기지 않으면 버튼이 안 나온다.
   * 자세가 헷갈리는 순간은 세트 사이라, 준비 화면과 **같은 안내**를 여기서도 연다.
   */
  onOpenGuide?: (name: string) => void;
  /**
   * 지금 종목의 공식 프로그램 처방 (계획 2026-08-12). 일반 운동은 없다.
   * 준비 카드에만 두면 운동을 시작한 뒤에는 목표 범위를 볼 수 없다.
   */
  prescription?: ExercisePrescription;
  /**
   * 상태 배지 옆에 붙는 작은 자리 — 운동 중 사진 버튼(`ActivePhotoButton`)이 온다.
   *
   * ⚠️ 이 컴포넌트는 사진에 대해 **아무것도 모른다.** 업로드·장수·상한은 전부
   *    넘어온 노드가 갖는다. 951줄짜리 오버레이에 사진 상태를 심으면 운동 입력
   *    로직과 뒤엉킨다.
   */
  photoSlot?: ReactNode;
}) {
  if (!open) return null;

  const resting = mode === "rest";
  // 안내가 있는 종목에만 낸다 — 없는데 내면 눌러도 아무 일 없는 죽은 버튼이다
  const guideName =
    onOpenGuide && exerciseName && guideForExercise(exerciseName) !== null
      ? exerciseName
      : null;
  /** 쉬는 중인데 다음이 없다 = 담은 세트를 전부 끝냈다 */
  const allDone = resting && nextUp === null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-20 flex flex-col overflow-y-auto bg-bg px-3"
      style={{
        bottom: 0,
        // ⚠️ Tailwind `pt-3`으로 되돌리지 마라 — 설치형 앱에서 첫 줄이 상태바
        //    밑에 깔린다(컴포넌트 주석 참조). 12px는 옛 `pt-3`과 같은 값이다.
        paddingTop: "calc(env(safe-area-inset-top) + 12px)",
      }}
    >
      <div className="mx-auto w-full max-w-[460px] pb-6">
        {/* 최소화·취소는 카드 밖 — 목업의 흐릿한 윗줄 자리.

            ⚠️ **높이 44px(`h-11`)를 줄이지 마라.** 이 둘이 운동 중 오버레이를
            빠져나가는 **유일한 두 문**이고, 화면 맨 위라 상태바에 가장 가깝다.
            32px(`h-8`)이던 것을 2026-08-09에 iOS HIG 최소 터치 타깃인 44px로
            키웠다 — 안전 영역 여백과 같은 신고에서 나왔다. */}
        <div className="mb-2 flex items-center gap-2">
          {/* 시안 ②: 왼쪽 `최소화` 알약 · 오른쪽 `취소` 글자 */}
          <button
            type="button"
            onClick={onMinimize}
            disabled={busy || Boolean(completionStamp)}
            className="flex h-11 flex-none items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-[12px] font-bold text-muted disabled:opacity-50"
          >
            <Icon name="chevron" size={14} className="rotate-90" />
            최소화
          </button>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onCancel}
            disabled={busy || Boolean(completionStamp)}
            className="h-11 flex-none rounded-full px-4 text-[12px] font-bold text-faint disabled:opacity-50"
          >
            취소
          </button>
        </div>

        {/*
          지금 같이 운동 중인 크루 (사장님 지시 2026-12-13 — *"서로 자극이 될 수 있게"*).
          입력·휴식 **양쪽**에 뜬다. 쉬는 동안 보는 게 제일 자연스럽고, 세트 중에는
          한 줄이라 방해가 안 된다. 아무도 없으면 슬롯이 스스로 아무것도 안 그린다.
          ⚠️ 완료 도장 화면에서는 내린다 — 그 화면의 주인공은 방금 끝낸 내 운동이다.
        */}
        {!completionStamp ? crewSlot : null}

        {/* 2026-10-05 Performance Social 기록 시안 ②·③ — 상태와 경과 시간을 한 줄에,
            진행 막대를 그 아래에. 계산·버튼·흐름은 그대로이고 배치·톤만 바꿨다. */}
        <section className="rounded-[22px] border border-line-strong bg-surface p-5 text-center shadow-card">
          {/*
            상태 배지 줄 (0103에서 사진 버튼이 오른쪽에 붙었다).

            ⚠️ **취소 버튼 옆에 두지 않았다.** 위 줄의 `취소`는 운동을 통째로
               버리는 문이라, 그 옆에 자주 누르는 카메라를 두면 오터치가 난다.
               여기는 "이 운동의 상태"를 말하는 줄이라 문맥도 맞다.
            ⚠️ 입력·휴식 **양쪽**에 뜬다. 휴식 중에만 두면 종목의 첫 세트 앞에는
               휴식이 없어서(같은 파일의 다른 주석 참조) 찍을 자리가 사라진다.
          */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[13px] font-extrabold ${
                  paused ? "text-warn" : "text-accent"
                }`}
              >
                <span aria-hidden className={`h-2 w-2 rounded-full ${paused ? "bg-warn" : "bg-accent"}`} />
                {allDone ? (completionStamp ? "운동 완료" : busy ? "기록 저장 중" : finishSaveError ? "저장 실패" : "세트 완료") : paused ? "정지됨 — 무동작" : resting ? "휴식 중" : "지금 운동 중"}
              </span>
              {!busy && !completionStamp ? photoSlot : null}
            </div>
            {/* 경과 시간 — 시안처럼 오른쪽 위. ⚠️ 휴식 타이머보다 작게 둔다(아래 주석) */}
            <div className="flex flex-none items-center gap-2">
              {!paused && !busy && !allDone && onPauseSession && (
                <button type="button" onClick={onPauseSession}
                  className="rounded-lg border border-line px-2 py-1.5 text-[12px] font-bold text-fg"
                  aria-label="전체 운동 일시정지">
                  ⏸ 일시정지
                </button>
              )}
            <p
              aria-label={`운동 경과 시간 ${elapsedLabel}`}
              className="flex-none text-[26px] leading-none font-black tracking-tight tabular-nums"
            >
              {elapsedLabel}
            </p>
            </div>
          </div>

          {/*
            전체 진행률 (2026-08-07, 사용자 목업).

            휴식 화면에서는 여기가 예전에 `{종목명} 완료` 헤드라인이던 자리다.
            방금 끝낸 것만 말할 뿐 **오늘 얼마나 남았는지**는 어디에도 없었다 —
            사용자가 그 자리에 진행률을 넣으라고 지시했다.

            입력 화면에서는 종목명을 지우지 않는다. 지금 뭘 하는지가 제일
            중요하고, 진행률은 그 위에 얇게 얹는다.
          */}
          <div className="mt-3">
            <div className="flex items-end justify-between gap-2">
              <span className="text-[11.5px] font-bold text-muted">
                전체 운동 진행률
              </span>
              <span className="text-[11.5px] font-extrabold text-accent tabular-nums">
                {progress.completed} / {progress.total} 완료
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="전체 운동 진행률"
              className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-3"
            >
              {/*
                ⚠️ **`transition-[width]`를 붙이지 마라.** 붙이면 인라인
                `width: 16%`가 있는데도 계산 폭이 **0px에 머물러 막대가 아예
                안 보인다**(2026-08-07 개발 서버에서 확인 — 클래스를 떼는
                순간 49.4px로 정상 렌더). 단위 테스트는 `aria-valuenow`만
                보므로 이건 화면을 봐야 잡힌다. 진행률 막대에 애니메이션이
                꼭 필요하지도 않다.
              */}
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <p className="mt-1 text-right text-[11px] font-bold text-muted tabular-nums">
              {progress.percent}%
            </p>
          </div>

          {!resting && (
            <div className="mt-4 flex items-center gap-3 rounded-[18px] border border-line bg-surface-2/60 p-3 text-left">
              {exerciseImage && exerciseName && (
                <ExerciseThumbTile
                  id={exerciseImage.id}
                  name={exerciseName}
                  bodyPart={exerciseImage.bodyPart}
                  size={72}
                />
              )}
              <div className="min-w-0">
                <h2 className="text-[22px] leading-tight font-black">
                  {exerciseName ?? "운동"}
                </h2>
                {/* 세트 위치는 아래 `현재 세트`가 말한다 — 같은 숫자를 두 번 적지 않는다 */}
                {exerciseImage && (
                  <p className="mt-1 text-[12px] font-bold text-muted">{exerciseImage.bodyPart}</p>
                )}
              </div>
            </div>
          )}
          {!resting && guideName && (
            <button
              type="button"
              onClick={() => onOpenGuide?.(guideName)}
              aria-label={`${guideName} 자세 안내`}
              className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-bold text-accent"
            >
              <Icon name="book" size={14} />
              자세 안내
            </button>
          )}

          {/*
            공식 프로그램 목표 (계획 2026-08-12) — 입력·휴식 **양쪽**에 둔다.
            준비 카드에만 있으면 운동을 시작한 뒤로는 목표 회수를 볼 수 없다.
            문구는 `program-load.ts`가 유일한 출처다.
          */}
          {prescription && (
            <p className="mt-2 text-[11.5px] font-extrabold text-accent">
              목표 {repRangeLabel(prescription)} · 휴식{" "}
              {restClock(prescription.restSeconds)}
            </p>
          )}

          {/*
            운동 시간 — 예전 11.5px 알약보다 크게 (사용자 지시 ②).

            ⚠️ **26px을 키우지 마라.** 휴식 화면에서 제일 큰 숫자는 **휴식 타이머와
            남은 세트(둘 다 34px)**이고, 경과 시간이 그만큼 커지면 시선을 뺏는다.

            2026-08-07에는 "제일 큰 숫자는 휴식 시간 하나"였으나, 2026-08-24
            사용자 지시로 **남은 세트를 휴식 타이머와 같은 34px로** 올려 둘이
            동급이 됐다. 셋 중 하나를 바꾸면 나머지도 같이 봐야 한다.
          */}
          {/* 경과 시간은 2026-10-05에 상태 줄 오른쪽으로 올렸다(시안 ②). 크기 26px 그대로 */}

          {/*
            휴식 중에도 이 종목이 몇 세트 남았는지 말한다 (사용자 지시 ③).
            휴식 화면에서 종목명이 헤드라인에서 빠졌으므로 여기가 그 자리다.

            ⚠️ **`N 세트 남음`이 34px다** (사용자 지시 2026-08-24). 예전에는
            11.5px 보조 문구였고 `1세트 / 3세트`가 강조 자리였다 — 쉬는 동안 제일
            알고 싶은 것은 "앞으로 몇 번 더냐"라는 지시였다. 둘의 크기를 도로
            맞바꾸지 마라. 위 경과 시간 주석도 같이 봐야 한다.

            ⚠️ **다 했을 때는 큰 숫자를 안 낸다.** `0 세트 남음`을 34px로 띄우면
            남은 게 있다는 뜻으로 읽힌다.
          */}
          {resting && !allDone && exerciseName && (
            <div className="mt-3 rounded-[18px] border border-line bg-surface-2/60 px-4 py-3 text-left">
              <p className="text-[13px] font-extrabold">{exerciseName}</p>
              {setProgress.remaining > 0 ? (
                <p className="mt-1 font-extrabold text-accent">
                  <span className="text-[48px] leading-none font-black tabular-nums">
                    {setProgress.remaining}
                  </span>
                  <span className="ml-1.5 text-[13px]">세트 남음</span>
                </p>
              ) : (
                <p className="mt-1 text-[15px] font-extrabold text-good">
                  이 종목은 다 했어요
                </p>
              )}
              <p className="mt-1 text-[11.5px] font-bold text-muted">
                {setProgress.done}세트 / {setProgress.total}세트 완료
              </p>
              {guideName && (
                <button
                  type="button"
                  onClick={() => onOpenGuide?.(guideName)}
                  aria-label={`${guideName} 자세 안내`}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-bold text-accent"
                >
                  <Icon name="book" size={14} />
                  자세 안내
                </button>
              )}
            </div>
          )}

          {/*
            "남은 세트도 이렇게 할까요?" (설계 2026-08-24 §2).

            2026-08-09~2026-08-24 사이에는 스테퍼를 누르는 **즉시** 뒤 세트가
            바뀌고 토스트가 떴다. 사용자 지시로 **묻고 나서** 적용한다.

            ⚠️ **자리를 옮기지 마라.** 종목 블록 바로 아래·구분선 위다. 방금 끝낸
            세트 이야기라 종목 블록과 붙어 있어야 문맥이 맞고, 휴식 타이머 아래로
            내리면 폰 화면에서 `▶ 다음 운동 시작`이 스크롤 밖으로 밀린다.

            ⚠️ **`fields`에 있는 것만 말한다.** `buildSpreadOffer()`가 사용자가
            실제로 건드린 칸만 실어 보낸다 — 무게만 바꿨는데 "12.5kg 10회로
            했어요"라고 하면 `적용하기`가 횟수도 바꿀 것처럼 읽힌다.
          */}
          {resting && !allDone && spreadOffer && (
            <div className="mt-3 rounded-[18px] border border-accent/60 bg-transparent px-4 py-3 text-left">
              <p className="text-[12.5px] font-bold text-muted">
                이번 세트는{" "}
                <span className="font-extrabold text-accent">
                  {spreadOffer.fields
                    .map(
                      (field) =>
                        // 시간 칸은 `buildSpreadOffer`가 이미 `32분 40초`로 지었다.
                        // 여기서 `1960초`로 다시 지으면 배너만 다른 말을 한다.
                        field.display ?? `${field.value}${field.unit}`,
                    )
                    .join(" ")}
                </span>
                로 했어요
              </p>
              <p className="mt-0.5 text-[13px] font-extrabold">
                남은 {spreadOffer.targetCount}세트도 이렇게 할까요?
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={onApplySpread}
                  className="h-10 flex-1 rounded-[12px] bg-accent text-[12.5px] font-extrabold text-accent-ink"
                >
                  적용하기
                </button>
                <button
                  type="button"
                  onClick={onDismissSpread}
                  className="h-10 flex-1 rounded-[12px] border border-line bg-transparent text-[12.5px] font-bold text-muted"
                >
                  이번만
                </button>
              </div>
            </div>
          )}

          <div className="my-4 border-t border-line" />

          {allDone ? (
            <>
              {/* Show the impact only after the server persisted the workout. */}
              {completionStamp ? (
                <WorkoutStampReveal key={completionStamp.sessionId}
                  dateKey={completionStamp.dateKey} variant={completionStamp.variant} />
              ) : (
                <div className="rounded-card border border-good/40 bg-good-weak px-4 py-4" aria-live="polite">
                  <p className="text-[15px] font-extrabold text-good">
                    {busy ? "운동 기록 저장 중…" : finishSaveError ? "기록 저장을 다시 시도해 주세요" : completionMessage.headline}
                  </p>
                  {!busy && !finishSaveError && (
                    <p className="mt-1.5 text-[12.5px] leading-5 font-bold text-muted">{completionMessage.cheer}</p>
                  )}
                  {finishSaveError && <p className="mt-1.5 text-[12px] text-muted">저장에 성공해야 오늘의 도장이 찍힙니다.</p>}
                </div>
              )}
              <p className="mt-4 text-[12px] font-bold text-muted">
                {completionStamp ? "잠시 후 운동 결과로 이동해요…" : busy ? "기록을 안전하게 저장하고 있어요…" : finishSaveError ? "다시 저장해 주세요." : "운동 기록을 저장하고 있어요…"}
              </p>
              <button
                type="button"
                onClick={onFinish}
                disabled={busy}
                className="mt-2 inline-flex min-h-11 items-center justify-center px-3 text-[12px] font-bold text-accent underline underline-offset-4 disabled:opacity-60"
              >
                {busy ? "처리 중…" : completionStamp ? "결과 바로 보기" : finishSaveError ? "다시 저장" : "지금 저장하기"}
              </button>
            </>
          ) : resting ? (
            <>
              <div className="rounded-[20px] border border-accent/50 bg-surface-2/60 px-4 pt-3 pb-4">
                <p className="text-[12.5px] font-bold text-muted">휴식 시간</p>
                {/* ⚠️ 남은 세트 숫자와 **같은 크기**다(사용자 지시 2026-08-24) — 둘을 같이 바꿔라 */}
                <p className="mt-1 text-[48px] leading-none font-black tracking-tight text-accent tabular-nums">
                  {clock(restSeconds)}
                </p>
                {/* 남은 휴식 막대 — 설정한 휴식(프리셋) 대비. 계산은 표시용이라 저장값과 무관하다 */}
                <div className="mx-auto mt-3 h-1.5 w-[86%] overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{
                      width: `${Math.max(0, Math.min(100, restPresetSeconds > 0 ? (restSeconds / restPresetSeconds) * 100 : 0))}%`,
                    }}
                  />
                </div>
                <div className="mt-3 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAdjustRest(-10)}
                    aria-label="휴식 10초 줄이기"
                    className="h-9 min-w-[72px] rounded-full border border-line-strong px-3 text-[12px] font-bold text-text"
                  >
                    −10초
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustRest(10)}
                    aria-label="휴식 10초 늘리기"
                    className="h-9 min-w-[72px] rounded-full border border-line-strong px-3 text-[12px] font-bold text-text"
                  >
                    +10초
                  </button>
                </div>
                <RestSoundNotice />
              </div>

              <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                {REST_PRESET_SECONDS.map((seconds) => {
                  const active = restPresetSeconds === seconds;
                  return (
                    <button
                      key={seconds}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onPickRestPreset(seconds)}
                      className={`h-8 rounded-full border px-3 text-[11.5px] font-bold ${
                        active
                          ? "border-accent text-accent"
                          : "border-line text-muted"
                      }`}
                    >
                      {presetLabel(seconds)}
                    </button>
                  );
                })}
              </div>

              {nextUp ? (
                <>
                  <p className="mt-5 text-left text-[11px] font-black tracking-wider text-muted">
                    다음 운동 <span className="text-faint">· NEXT UP</span>
                  </p>
                  <div className="mt-1.5 flex items-center gap-3 rounded-[18px] border border-line bg-surface-2/60 p-3 text-left">
                    {nextUp.image && (
                      <ExerciseThumbTile
                        id={nextUp.image.id}
                        name={nextUp.exerciseName}
                        bodyPart={nextUp.image.bodyPart}
                        size={72}
                      />
                    )}
                    <p className="min-w-0 text-[20px] leading-tight font-black">
                      {nextUp.exerciseName}
                    </p>
                  </div>
                  {/*
                    지난번 ↔ 오늘 (설계 2026-08-24 §3.4, 사용자 목업).

                    ⚠️ **`오늘` 칩은 다음 세트에 실제로 담긴 값이다.** 도전 횟수를
                    미리 채워 넣지 마라 — 칩이 실제 값과 다른 말을 하게 된다.
                    바꾸는 것은 아래 `한 번 더`를 눌렀을 때뿐이다.

                    ⚠️ 지난 기록이 없으면 칩을 **하나만** 그린다. 라벨 없이 —
                    비교 대상이 없는데 `오늘`이라고 쓰면 짝이 없는 이름이 된다.
                  */}
                  {nextUpHint?.kind === "set" ? (
                    <div className="mt-2 flex items-stretch justify-center gap-2">
                      <div className="flex-1 rounded-[14px] border border-line bg-surface-2/60 px-3 py-2">
                        <p className="text-[11px] font-bold text-muted">
                          지난번
                        </p>
                        <p className="mt-0.5 text-[15px] font-black text-muted tabular-nums">
                          {nextUpHint.amountLabel}
                        </p>
                      </div>
                      <div className="flex-1 rounded-[14px] border border-accent px-3 py-2">
                        <p className="text-[11px] font-bold text-accent">오늘</p>
                        <p className="mt-0.5 text-[15px] font-black text-accent tabular-nums">
                          {nextUp.amount}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 inline-block rounded-[14px] border border-line bg-surface-2/60 px-4 py-2 text-base font-black tabular-nums">
                      {nextUp.amount}
                    </p>
                  )}
                  {nextUpHint?.kind === "set" &&
                    nextUpHint.cheer &&
                    (nextUpHint.challengeReps !== null ? (
                      <button
                        type="button"
                        onClick={() =>
                          onNextUpChallengeReps(nextUpHint.challengeReps!)
                        }
                        className="mt-2.5 h-11 w-full rounded-[14px] border border-accent/60 bg-transparent text-[12.5px] font-extrabold text-accent"
                      >
                        {nextUpHint.cheer}
                      </button>
                    ) : (
                      <p className="mt-2 text-[11.5px] font-bold text-muted">
                        {nextUpHint.cheer}
                      </p>
                    ))}
                  <button
                    type="button"
                    onClick={onStartNext}
                    className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-[16px] bg-accent text-[15px] font-extrabold text-accent-ink active:bg-accent-press"
                  >
                    <Icon name="play" size={15} filled />
                    다음 운동 시작
                  </button>
                </>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-[12.5px] font-bold text-muted">
                현재 세트{" "}
                <span className="font-extrabold text-accent tabular-nums">
                  {setPosition.index + 1} / {Math.max(1, setPosition.total)}
                </span>
              </p>
              {/*
                마지막 세트 안내 + 응원 (2026-08-09 사용자 지시
                "치얼업 메시지 운동중 세션 마지막 세트에 나타나게").

                ⚠️ **알약과 응원은 둘 다 필요하다.** 알약은 사실("마지막이다"),
                응원은 감정이다. 응원이 알약을 대체하면 몇 세트 남았는지가 사라지고,
                알약만 두면 정작 제일 힘든 순간에 응원이 없다 — 2026-08-04부터
                2026-08-09까지 그 상태였다(응원이 완료 화면에만 있었다).
              */}
              {isLastPendingSet && (
                <div className="mt-2">
                  <p className="inline-flex items-center gap-1 rounded-full border border-accent/50 px-3 py-1 text-[11.5px] font-extrabold text-accent">
                    {/* 옛 표기는 `🏁`였다 (2026-08-07 2차 시안으로 교체) */}
                    <UiIcon name="finish" size={14} />
                    마지막 세트예요 — 이것만 하면 오늘 몫 끝!
                  </p>
                  <p className="mt-2 text-[12.5px] leading-5 font-bold text-muted">
                    {lastSetMessage}
                  </p>
                </div>
              )}

              <div className="mt-3 flex gap-2.5">
                {fields.map((field) =>
                  field.timed ? (
                    <SetTimerCard
                      key={`${exerciseName}:${setPosition.index}:${field.key}`}
                      field={field}
                      seconds={timerSeconds}
                      targetSeconds={timerTargetSeconds}
                      running={timerRunning}
                      finishesSet={stopFinishesSet(fields.length)}
                      busy={busy}
                      onStart={onStartTimer}
                      onStop={onStopTimer}
                      countdownSeconds={cardioCountdownSeconds}
                      onCancelAutoStart={onCancelCardioAutoStart}
                      onPause={paused ? undefined : onPauseSession}
                      resumes={timerResumes}
                      countsDown={timerCountsDown}
                      onChangeSeconds={(seconds) => onChangeAmount(field.key, seconds)}
                    />
                  ) : (
                    <div
                      key={`${exerciseName}:${setPosition.index}:${field.key}`}
                      className="min-w-0 flex-1 rounded-[18px] border border-line bg-surface-2/70 p-3.5 text-left"
                    >
                      <p className="text-[11.5px] font-bold text-muted">
                        {field.label}
                      </p>
                      {field.key === "distanceKm" && !timerRunning && (
                        <div className="mt-2 flex">
                          <RecordNumberInput
                            label="운동 거리 km" unit="km" value={values[field.key]} decimal busy={busy}
                            onChange={(distance) => onChangeAmount(field.key, distance)}
                          />
                        </div>
                      )}
                      <p className="mt-1.5 text-center text-[40px] leading-none font-black tabular-nums">
                        {values[field.key]}
                      </p>
                      <p className="mt-0.5 text-center text-[11px] font-bold text-muted">{field.unit}</p>
                      <div className="mt-2.5 flex justify-between gap-2">
                        <button
                          type="button"
                          aria-label={`${field.label} 줄이기`}
                          onClick={() =>
                            onChangeAmount(
                              field.key,
                              adjustAmount(values[field.key], -field.step),
                            )
                          }
                          className="grid h-9 w-9 place-items-center rounded-full border border-line-strong text-text"
                        >
                          <Icon name="minus" size={16} />
                        </button>
                        <button
                          type="button"
                          aria-label={`${field.label} 늘리기`}
                          onClick={() =>
                            onChangeAmount(
                              field.key,
                              adjustAmount(values[field.key], field.step),
                            )
                          }
                          className="grid h-9 w-9 place-items-center rounded-full border border-line-strong text-text"
                        >
                          <Icon name="plus" size={16} />
                        </button>
                      </div>
                    </div>
                  ),
                )}
              </div>

              {!timerRunning && fields.some((field) => field.timed) && (
                <p className="mt-2 text-[11px] font-bold text-muted">
                  시간을 재지 않았어도 직접 입력하고 완료할 수 있어요
                </p>
              )}

              {paceLabel && !timerRunning && (
                <p className="mt-2 text-center text-[13px] font-extrabold tabular-nums text-accent">
                  페이스 {paceLabel}
                </p>
              )}

              {/*
                빠른 칩 — **돌고 있는 시계의 칸은 뺀다** (2026-08-28).

                매달리거나 뛰는 중에는 폰을 못 만진다. 그때 `+30초`를 그려 두면
                누를 수 없는 버튼이고, 눌리면 시계가 잰 값과 싸운다. 멈춘 뒤에는
                다시 나와서 잰 값을 다듬는 데 쓴다.
              */}
              <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                {fields
                  .filter((field) => !(field.timed && timerRunning))
                  .flatMap((field) =>
                    field.quickSteps.map((delta) => {
                      const label = field.stepLabel
                        ? field.stepLabel(delta)
                        : delta > 0
                          ? `+${delta}`
                          : `${delta}`;
                      return (
                        <button
                          key={`${field.key}:${delta}`}
                          type="button"
                          aria-label={`${field.label} ${label}`}
                          onClick={() =>
                            onChangeAmount(
                              field.key,
                              adjustAmount(values[field.key], delta),
                            )
                          }
                          className="h-8 rounded-full border border-line px-3 text-[11.5px] font-bold text-muted tabular-nums"
                        >
                          {label}
                        </button>
                      );
                    }),
                  )}
              </div>

              {/*
                지난번 기록 (설계 2026-08-24 §3.5).

                ⚠️ **휴식 화면에만 두지 마라.** 종목의 **첫 세트 앞에는 휴식
                화면이 없다** — 무게를 정하는 가장 중요한 순간이 빈다.
                여기는 이미 붐비므로 한 줄로만 낸다.
              */}
              {previousHint && (
                <PreviousLine
                  hint={previousHint}
                  setNumber={setPosition.index + 1}
                  onChallenge={onChallengeReps}
                />
              )}

              <button
                type="button"
                onClick={onCompleteSet}
                disabled={busy}
                className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-[16px] bg-accent text-[15px] font-extrabold text-accent-ink active:bg-accent-press disabled:opacity-60"
              >
                <Icon name="check" size={17} strokeWidth={2.6} />
                이 세트 완료
              </button>

              {/*
                운동 중 종목 손보기 (2026-08-09 사용자 지시 "운동 중 운동 교체 혹은
                취소 하기").

                ⚠️ **이 줄을 빼지 마라.** 오버레이가 열려 있으면 `ExerciseCard`가
                렌더되지 않아(`record/page.tsx`의 `{!overlayOpen && exerciseCards}`)
                종목을 손댈 다른 경로가 **하나도 없다.** 접기까지 상태바에 가려
                안 눌리던 탓에 운동 중에는 아무것도 못 바꾸는 상태였다.

                ⚠️ `바꾸기`는 완료한 세트가 없을 때만 그린다(`canReplaceExercise`).
                기록이 있는 종목을 바꾸면 그 기록이 다른 운동 것으로 둔갑한다 —
                그 경우엔 `건너뛰기`가 답이다(완료분을 보존한다).
              */}
              <div className="mt-3 flex gap-2">
                {canReplaceExercise && (
                  <button
                    type="button"
                    onClick={onReplaceExercise}
                    disabled={busy}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-transparent text-[12.5px] font-bold text-text disabled:opacity-50"
                  >
                    <Icon name="repeat" size={14} className="text-muted" />
                    운동 바꾸기
                  </button>
                )}
                {/* ⚠️ 문구를 '건너뛰기'로만 줄이지 마라. 이 버튼은 종목을 **오늘
                    기록에서 통째로 뺀다**(사용자 결정 2026-08-09) — 완료한 세트도
                    같이 사라진다. 무엇이 없어지는지 버튼이 말해야 한다.
                    완료분이 있으면 `handleSkipExercise`가 한 번 더 묻는다. */}
                <button
                  type="button"
                  onClick={onSkipExercise}
                  disabled={busy}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-transparent text-[12.5px] font-bold text-text disabled:opacity-50"
                >
                  <Icon name="close" size={14} className="text-muted" />
                  이 종목 빼기
                </button>
              </div>
            </>
          )}
        </section>

        {/* 다 끝냈을 때는 카드 안의 주 버튼이 종료라 여기 두면 같은 게 둘이 된다 */}
        {!allDone && (
          <button
            type="button"
            onClick={onFinish}
            disabled={busy}
            className="mt-3 h-11 w-full rounded-full text-[13px] font-bold text-muted underline-offset-4 hover:underline disabled:opacity-60"
          >
            {busy ? "처리 중…" : "운동 종료"}
          </button>
        )}
      </div>
    </div>
  );
}
