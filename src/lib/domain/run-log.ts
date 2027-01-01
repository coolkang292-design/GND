import type { LocalExercise } from "@/lib/workout";
import type { AutoCloseBasis } from "./auto-close";
import { cardioKindOf } from "./cardio-kind";
import { countedKm } from "./challenge-pace";
import { durationSecondsOf } from "./set-timer";

/**
 * 챌린지 화면 안에서 바로 달리고 저장하기 (사용자 요청 2026-12-26
 * "별도의 기록탭으로 이동하지 않고 챌린지에서 바로 운동하기", "시작하기를 안 누를 경우도 대비").
 *
 *  · 시작하고 달리기 — 시계가 돌고, 끝나면 시간은 자동 · 거리만 적는다
 *  · 뛰고 왔어요 — 시작을 안 눌렀어도 거리·시간을 적어 저장한다
 *
 * ⚠️ 시계는 **시작한 시각과 지금의 차이**로 센다. 화면이 꺼지거나 앱이 닫혀도 시간은 맞다.
 */

export type RunKind = "run" | "walk";

export const RUN_KIND: Record<RunKind, { label: string; exerciseName: string }> = {
  // ⚠️ 이름을 바꾸지 마라 — 거리로 세는지를 종목 **이름**이 정한다(`cardioKindOf`)
  run: { label: "달리기", exerciseName: "러닝" },
  walk: { label: "걷기", exerciseName: "걷기" },
};

/** 폰에 저장하는 진행 상태 — 새로고침·앱 종료에도 이어진다 */
export type RunState = {
  sessionId: string;
  kind: RunKind;
  startedAtMs: number;
  pausedSeconds: number;
  /** 멈춘 시각. 거리 적는 화면(`form`)도 멈춘 상태다 — 적는 동안은 운동이 아니다 */
  pausedAtMs: number | null;
  phase: "running" | "form";
  /** 시작을 안 누르고 나중에 적는 기록 — 시계 값이 뜻이 없다 */
  logged: boolean;
  /** "아직 하는 중"이라고 답한 시각 (2027-01-02) */
  autoCloseExtendedAtMs?: number | null;
};

/** 종료를 안 눌렀을 때 닫는 기준. 나중에 적는 기록은 시계가 없어 기준도 없다 */
export function runCloseBasis(run: RunState): AutoCloseBasis | null {
  if (run.logged) return null;
  const extended = run.autoCloseExtendedAtMs ?? null;
  return extended === null
    ? { kind: "cardio", anchorMs: run.startedAtMs, targetSeconds: null }
    : { kind: "extended", anchorMs: extended, targetSeconds: null };
}

/** 실제로 움직인 초 */
export function runSeconds(state: RunState, nowMs: number): number {
  const until = state.pausedAtMs ?? nowMs;
  return Math.max(0, Math.floor((until - state.startedAtMs) / 1000) - state.pausedSeconds);
}

export function pauseRun(state: RunState, nowMs: number, phase: RunState["phase"]): RunState {
  return { ...state, phase, pausedAtMs: state.pausedAtMs ?? nowMs };
}

export function resumeRun(state: RunState, nowMs: number): RunState {
  const gap = state.pausedAtMs === null ? 0 : Math.floor((nowMs - state.pausedAtMs) / 1000);
  return {
    ...state,
    phase: "running",
    pausedAtMs: null,
    pausedSeconds: state.pausedSeconds + Math.max(0, gap),
  };
}

/**
 * 서버에 보낼 "멈춘 시간". 서버는 시작~저장을 재므로, 사용자가 적은 시간만 남게 나머지를 뺀다.
 * 시계를 켠 채 잊었다가 시간을 고친 경우도 여기서 맞춰진다.
 */
export function pausedSecondsFor(state: RunState, seconds: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - state.startedAtMs) / 1000) - seconds);
}

/** `1:02:05` · `12:05` */
export function runClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const rest = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return h > 0 ? `${h}:${rest}` : rest;
}

/** 글자 → km. 쉼표를 소수점으로 읽는다(일부 폰 키패드). 못 읽으면 null */
export function parseKm(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  const km = Math.round(Number(t) * 100) / 100;
  return Number.isFinite(km) ? km : null;
}

export const MAX_RUN_KM = 300;
/** 서버는 6시간(360분) 이상을 유효한 운동으로 보지 않는다(`complete_workout_v2`) */
export const MAX_RUN_MINUTES = 359;

/** 저장을 막는 이유. 괜찮으면 null */
export function runFormError(input: { km: number | null; minutes: number | null }): string | null {
  if (input.km === null || input.km <= 0) return "거리를 적어 주세요. 예: 5.2";
  if (input.km > MAX_RUN_KM) return "거리가 너무 커요. km로 적었는지 봐 주세요.";
  if (input.minutes === null || input.minutes <= 0) return "몇 분 동안 했는지 적어 주세요.";
  if (input.minutes > MAX_RUN_MINUTES) return "시간은 6시간보다 짧게 적어 주세요.";
  return null;
}

export function buildRunExercise(input: {
  kind: RunKind;
  km: number;
  seconds: number;
  doneAtMs: number;
  key: string;
}): LocalExercise {
  return {
    key: input.key,
    name: RUN_KIND[input.kind].exerciseName,
    bodyPart: "유산소",
    exerciseType: "cardio",
    measure: null,
    isCustom: false,
    sets: [
      {
        key: `${input.key}-1`,
        weightKg: 0,
        reps: 0,
        distanceKm: input.km,
        durationMin: Math.floor(input.seconds / 60),
        durationSec: input.seconds,
        done: true,
        doneAtMs: input.doneAtMs,
      },
    ],
  };
}

/**
 * 기록 탭 — 걷기·달리기를 끝내는데 거리가 0km인가. 거리로 재는 방에서는 0km가 더해진다.
 * 막지 않고 한 번 되묻는다(거리를 모르는 사람도 있다).
 */
export function isZeroDistance(input: {
  isDistanceCardio: boolean;
  distanceKm: number;
}): boolean {
  return input.isDistanceCardio && !(input.distanceKm > 0);
}

/**
 * 이번 운동에서 끝낸 걷기·달리기 거리(km). 걷기·러닝만 세는 규칙이 챌린지 집계와 같다.
 * `paceLimit`을 주면 그 방에 실제로 더해질 거리만 센다 (0172).
 */
export function doneDistanceKm(
  exercises: readonly LocalExercise[],
  paceLimit: number | null = null,
): number {
  return exercises
    .filter((ex) => ex.exerciseType === "cardio" && cardioKindOf(ex.name) === "distance")
    .reduce(
      (sum, ex) =>
        sum +
        countedKm({
          exerciseName: ex.name,
          limit: paceLimit,
          sets: ex.sets
            .filter((set) => set.done)
            .map((set) => ({ km: set.distanceKm, seconds: durationSecondsOf(set) })),
        }),
      0,
    );
}
