"use client";

import { PaceGauge } from "@/components/run/pace-gauge";
import { RunDial, dialClockClass } from "@/components/run/run-dial";
import { RUN_TILE_GRID, RunTile } from "@/components/run/run-tiles";
import { Icon } from "@/components/ui/icon";
import { useScreenAwake } from "@/hooks/use-screen-awake";
import { cardioKindOf } from "@/lib/domain/cardio-kind";
import { isPaceExercise, paceSecondsPerKm } from "@/lib/domain/cardio-pace";
import { countdownClock, formatDurationAmount, formatSetClock } from "@/lib/domain/set-timer";
import { RecordNumberInput } from "./record-number-input";

/**
 * 기록 탭의 유산소 한 세트 — 챌린지에서 바로 달릴 때와 **같은 그림**이다
 * (사용자 요청 2026-12-26 "챌린지 안에서만이 아니라 일반 유산소 운동할 때도 동일하게").
 *
 *  · 도는 동안 — 동그란 시계(`RunDial`) · `운동 끝 · 거리 적기` · `잠깐 멈춤`
 *  · 멈춘 동안 — 페이스 계기판(`PaceGauge`) · 거리·시간 큰 칸
 *
 * ⚠️ **끝과 완료를 나눈다.** 유산소는 거리가 남는다. 뛰면서 거리를 넣을 수 없으니 멈춘 뒤에
 *    넣어야 하고, 정지가 곧 완료면 그 기회가 사라진다. 그래서 `운동 끝`은 잰 시간만 굳힌다.
 * ⚠️ **`■ 정지`라는 문구를 쓰지 마라** (2026-11-28 사고). 사람은 잠깐 멈춤으로 알고 눌렀는데
 *    기록이 확정됐다. `잠깐 멈춤`은 맨 위 전체 일시정지와 **같은 함수**라 둘이 따로 놀지 않는다.
 * ⚠️ 목표가 있으면 큰 숫자가 거꾸로 간다(2026-12-13). **0에서 멈추지 않는다** — `+00:45`로 계속
 *    세고, 저장되는 값은 언제나 실제로 잰 초(`seconds`)다.
 * ⚠️ 페이스는 멈춘 뒤에만 보인다. 도는 동안의 거리는 아직 계획값이라 매 초 엉뚱한 숫자가 된다.
 */
export function CardioSetCard({
  exerciseName,
  distanceKm,
  seconds,
  targetSeconds,
  running,
  paused,
  countsDown,
  resumes,
  busy,
  countdownSeconds,
  onCancelAutoStart,
  onStart,
  onStop,
  onPause,
  onChangeDistance,
  onChangeSeconds,
}: {
  exerciseName: string;
  distanceKm: number;
  seconds: number;
  /** 계획에서 정한 목표 초. `0`이면 목표 없음 */
  targetSeconds: number;
  running: boolean;
  paused: boolean;
  countsDown: boolean;
  /** 시계로 잰 적 있는 세트 — 다시 켜면 잰 초에 이어서 센다(`measuredBaseSeconds`) */
  resumes: boolean;
  busy: boolean;
  countdownSeconds?: number | null;
  /** 이 세트만 자동 시작을 끈다. 직접 시작은 그대로 쓸 수 있다 */
  onCancelAutoStart?: () => void;
  onStart: () => void;
  onStop: () => void;
  onPause?: () => void;
  onChangeDistance: (km: number) => void;
  onChangeSeconds: (seconds: number) => void;
}) {
  useScreenAwake(running && !paused);
  const clock = countsDown ? countdownClock({ seconds, targetSeconds }) : null;
  const target = formatDurationAmount(targetSeconds);

  if (running) {
    const reached = targetSeconds > 0 && seconds >= targetSeconds;
    const label = clock ? clock.label : formatSetClock(seconds);
    return (
      <div data-testid="cardio-dial" className="mt-2">
        {/* 키 작은 폰에서도 아래 두 버튼이 화면 안에 있게 원을 줄인다 */}
        <div className="mx-auto w-full" style={{ maxWidth: "min(300px, 38svh)" }}>
          <RunDial seconds={seconds} paused={paused}>
            <p className={`text-[15px] font-extrabold ${reached && !paused ? "text-good" : "text-accent"}`}>
              {paused ? "잠깐 멈췄어요" : reached ? "목표 달성! 더 가요" : clock ? "남은 시간" : "운동하는 중"}
            </p>
            <p
              role="timer"
              aria-label={
                clock
                  ? clock.reached
                    ? `목표보다 ${formatSetClock(clock.over)} 더 했어요`
                    : `남은 시간 ${clock.label}`
                  : `시간 ${formatDurationAmount(seconds)}`
              }
              className={`mt-2 ${dialClockClass(label)}`}
            >
              {label}
            </p>
            {clock && (
              <div className="mt-3 w-[62%]">
                <div
                  role="progressbar"
                  aria-label="유산소 목표 진행"
                  aria-valuenow={Math.round(clock.progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
                >
                  {/* ⚠️ `transition-[width]`를 붙이지 마라 — 폭이 0px에 머문다(전체 진행률 막대 주석 참조) */}
                  <div
                    className={`h-full rounded-full ${clock.reached ? "bg-good" : "bg-accent-fill"}`}
                    style={{ width: `${Math.round(clock.progress * 100)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[12px] font-bold text-muted tabular-nums">
                  목표 {target} · {formatSetClock(seconds)} 했어요
                </p>
              </div>
            )}
          </RunDial>
        </div>
        <button
          type="button"
          onClick={onStop}
          disabled={busy}
          className="mt-3 h-14 w-full rounded-[16px] bg-accent text-[16px] font-extrabold text-accent-ink active:bg-accent-press disabled:opacity-60"
        >
          {cardioKindOf(exerciseName) === "other" ? "운동 끝 · 기록 적기" : "운동 끝 · 거리 적기"}
        </button>
        {onPause && (
          <button
            type="button"
            onClick={onPause}
            disabled={busy}
            className="mt-2 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[16px] border border-line-strong text-[15px] font-bold disabled:opacity-60"
          >
            <Icon name="pause" size={17} /> 잠깐 멈춤
          </button>
        )}
        <p className="mt-3 text-[12px] leading-relaxed break-keep text-muted">
          화면이 꺼지거나 다른 앱을 써도 시간은 계속 맞게 가요.
        </p>
      </div>
    );
  }

  // 싸이클(시속)·로잉(500m)·줄넘기(거리 없음)에 1km 페이스를 붙이면 틀린 정보다 — 동그란 시계를 둔다
  const showsPace = isPaceExercise({ name: exerciseName, exerciseType: "cardio" });
  const goal =
    targetSeconds <= 0
      ? null
      : !resumes
        ? `목표 ${target}${countsDown ? " · 시작하면 거꾸로 세요" : ""}`
        : clock?.reached
          ? `목표 ${target} · 달성했어요`
          : clock
            ? `목표 ${target} · ${clock.label} 남았어요`
            : `목표 ${target}`;
  return (
    <div data-testid="cardio-form" className="mt-3">
      {showsPace ? (
        <PaceGauge
          pace={paceSecondsPerKm({ distanceKm, durationSec: seconds })}
          hint={
            distanceKm > 0 && seconds > 0
              ? "거리나 시간이 맞는지 봐 주세요"
              : "거리와 시간을 적으면 눈금이 차올라요"
          }
        />
      ) : (
        <div className="mx-auto" style={{ maxWidth: "min(220px, 26svh)" }}>
          <RunDial seconds={seconds} paused>
            <p className="text-[13px] font-extrabold text-muted">{resumes ? "잰 시간" : "운동 시간"}</p>
            <p className="mt-1 text-[44px] leading-none font-black tabular-nums">{formatSetClock(seconds)}</p>
          </RunDial>
        </div>
      )}
      {goal && <p className="mt-2 text-[12px] font-bold text-muted tabular-nums">{goal}</p>}
      <div className={`mt-3 ${RUN_TILE_GRID}`}>
        <RunTile icon="shoe" label="거리">
          <RecordNumberInput
            label="운동 거리 km" unit="km" value={distanceKm} decimal roomy={3} busy={busy}
            onChange={onChangeDistance}
          />
        </RunTile>
        <RunTile icon="timer" label={resumes ? "시계로 잰 시간" : "시간"}>
          <div className="flex items-start gap-1">
            <RecordNumberInput
              label="운동 시간 분" unit="분" value={Math.floor(seconds / 60)} roomy={2} busy={busy}
              onChange={(minutes) => onChangeSeconds(minutes * 60 + (seconds % 60))}
            />
            <RecordNumberInput
              label="운동 시간 초" unit="초" value={seconds % 60} max={59} roomy={2} busy={busy}
              onChange={(rest) => onChangeSeconds(Math.floor(seconds / 60) * 60 + rest)}
            />
          </div>
        </RunTile>
      </div>
      {countdownSeconds !== null && countdownSeconds !== undefined && (
        <div className="mt-3 flex flex-col items-center gap-1.5">
          <p role="status" className="text-center text-[13px] font-bold text-accent">
            {countdownSeconds}초 뒤 자동 시작 · 시작 비프음
          </p>
          {onCancelAutoStart && (
            <button
              type="button"
              onClick={onCancelAutoStart}
              disabled={busy}
              className="h-9 whitespace-nowrap rounded-full border border-line px-3 text-[12px] font-bold text-muted disabled:opacity-60"
            >
              자동 시작 취소
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={onStart}
        disabled={busy}
        className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[16px] border border-accent/50 text-[15px] font-extrabold text-accent disabled:opacity-60"
      >
        <Icon name="play" size={16} filled /> {resumes ? "이어서 재기" : "시간 재기"}
      </button>
    </div>
  );
}
