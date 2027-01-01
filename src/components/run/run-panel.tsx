"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BottomSheet,
  PrimaryButton,
  SheetHeader,
} from "@/components/challenge/bottom-sheet";
import { PrivacyHint } from "@/components/privacy/privacy-hint";
import { VerificationPhoto } from "@/components/record/verification-photo";
import { FinishCameraInput } from "@/components/record/finish-camera-input";
import { useFinishCamera, type FinishShot } from "@/hooks/use-finish-camera";
import type { PhotoAttempt } from "@/hooks/use-proof-upload";
import { WorkoutPhotoPrompt } from "@/components/record/workout-photo-prompt";
import { shouldShowPhotoPrompt } from "@/lib/domain/photo-prompt";
import { loadPhotoPrompt } from "@/lib/photo-prompt";
import { Icon } from "@/components/ui/icon";
import { PRIVACY_HINTS } from "@/lib/domain/privacy-notice";
import { formatKm } from "@/lib/domain/challenge-donation";
import { unusualRecord } from "@/lib/domain/unusual-record";
import type { UpcomingPhotoRoom } from "@/lib/domain/challenge-confirmation";
import { countedKm, paceLimitLabel } from "@/lib/domain/challenge-pace";
import { formatMonthDay } from "@/lib/domain/challenge-time";
import {
  RUN_KIND,
  parseKm,
  pauseRun,
  resumeRun,
  runClock,
  runCloseBasis,
  runFormError,
  runSeconds,
  type RunKind,
  type RunState,
} from "@/lib/domain/run-log";
import { BragPanel } from "@/components/feed/brag-panel";
import { PaceFigure, PaceGauge } from "@/components/run/pace-gauge";
import { RunDial, dialClockClass } from "@/components/run/run-dial";
import { RUN_TILE_GRID, RUN_UNIT_CLASS, RunTile, runNumberClass } from "@/components/run/run-tiles";
import { useAutoCloseReport } from "@/hooks/use-auto-close-report";
import { reopenAutoClosedWorkout } from "@/lib/auto-close";
import { autoCloseTimes } from "@/lib/domain/auto-close";
import { useScreenAwake } from "@/hooks/use-screen-awake";
import { formatPace, paceSecondsPerKm } from "@/lib/domain/cardio-pace";
import { errorText } from "@/lib/domain/error-text";
import { formatDurationAmount } from "@/lib/domain/set-timer";
import { pickNextWorkoutPhoto } from "@/lib/completion-hero-pick";
import type { WorkoutRecap } from "@/lib/domain/workout-recap";
import { resolveTimeZone } from "@/lib/domain/time";
import { getTodayCompletedSessions } from "@/lib/workout";
import { WorkoutMoodScreen } from "@/components/record/workout-mood-screen";
import { useHoldSetupGuide } from "@/lib/guide-hold";
import {
  beginRun,
  cancelRun,
  completeRun,
  runStatus,
  loadRun,
  saveRun,
  type RunPhoto,
  type RunResult,
} from "@/lib/run-session";

/** 땀샷 화면에 보여 줄 방금 뛴 기록 */
function runRecap(result: RunResult): WorkoutRecap {
  const pace = paceSecondsPerKm({ distanceKm: result.km, durationSec: result.seconds });
  return {
    totals: [`${formatKm(result.km)}km`, ...(pace === null ? [] : [formatPace(pace)])],
    rows: [{ name: RUN_KIND[result.kind].label, detail: formatDurationAmount(result.seconds) }],
    more: 0,
  };
}

/**
 * 챌린지 화면 안에서 바로 걷고 달리기 (사용자 요청 2026-12-26).
 *
 * 버튼은 둘이다 — `달리기 시작`(시계가 돌고 끝나면 거리만 적는다)과
 * `뛰고 왔어요`(시작을 안 눌렀거나 워치로 잰 사람이 거리·시간을 적는다).
 * 두 길은 같은 적기 화면(거리·시간·사진)으로 모인다.
 *
 * ⚠️ 확인은 `window.confirm`으로 하지 않는다 — 카톡 같은 앱 안 브라우저는 창을 띄우지 않고
 *    곧바로 "아니오"를 돌려준다. 이 링크는 카톡으로 퍼진다.
 */
export function RunPanel({
  userId,
  photoRequired,
  paceLimit = null,
  upcoming = null,
  variant = "challenge",
  onSaved,
  onToast,
}: {
  userId: string;
  /** 사진이 있어야 거리가 더해지는 방인가 */
  photoRequired: boolean;
  /** 1km당 이 초까지의 달리기만 더해지는 방 (0172). null = 기준 없음 */
  paceLimit?: number | null;
  /** 곧 시작할 사진 필수 방 — 지금은 안 올려도 되지만 시작하면 꼭 필요하다고 미리 말한다 */
  upcoming?: UpcomingPhotoRoom | null;
  /** `record`는 기록 탭용 — 시작은 원래 버튼이 하므로 `뛰고 왔어요`만 둔다 */
  variant?: "challenge" | "record";
  /** 저장했거나 사진을 더 올렸다 — 화면의 거리를 다시 읽는다 */
  onSaved: (done?: RunResult) => void;
  onToast?: (message: string) => void;
}) {
  const [run, setRun] = useState<RunState | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** 종료를 안 눌러 닫힌 달리기 — 시계 값을 믿을 수 없어 시간을 직접 적는다 (2027-01-02) */
  const [closed, setClosed] = useState(false);
  const [kind, setKind] = useState<RunKind>("run");
  const [open, setOpen] = useState<"clock" | "form" | "photo" | "mood" | "result" | null>(null);
  /** 사진 화면에서 못 올린 사진 — 결과 화면이 이어받는다 */
  const [failedPhoto, setFailedPhoto] = useState<{ sessionId: string; attempt: PhotoAttempt } | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  /** 땀샷 화면 배경 — 저장하는 순간 한 번 뽑는다 */
  const [backdrop, setBackdrop] = useState("");
  /** 기분이 붙을 운동 — 오늘 두 번째면 피드 대표(첫 운동)다 (`mergeSameDayFeed`) */
  const [mood, setMood] = useState<{ sessionId: string; caption: string | null; inFeed: boolean } | null>(null);
  /** 적기 화면에서 고른 사진 (저장에 실패하면 카메라로 찍은 것도 여기로 와서 남는다) */
  const [formPhoto, setFormPhoto] = useState<FormPhoto | null>(null);
  /** 저장 버튼이 연 카메라로 찍은 사진 */
  const [shot, setShot] = useState<FinishShot | null>(null);
  /** 땀샷 화면에서 칭찬을 이미 봤나 — 못 본 사람에게만 기분 화면에서 보여 준다 */
  const [praiseSeen, setPraiseSeen] = useState(false);
  const formPhotoUrl = formPhoto?.url;
  useEffect(() => {
    if (!formPhotoUrl) return;
    return () => URL.revokeObjectURL(formPhotoUrl);
  }, [formPhotoUrl]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  useHoldSetupGuide(open !== null);
  const camera = useFinishCamera((_key, answer) => {
    if (busy) return; // 아직 저장 중 — 끝난 `save`가 읽는다
    if (open === "photo") {
      if (answer === "none") setOpen("mood");
      else setShot(answer);
    } else if (open === "form" && answer !== "none") {
      setFormPhoto(toFormPhoto(answer.file, "camera")); // 저장이 안 됐다 — 사진은 잃지 않는다
    }
  });

  const update = useCallback(
    (next: RunState | null) => {
      setRun(next);
      saveRun(userId, next);
    },
    [userId],
  );

  // 새로고침·앱 다시 열기 — 달리던 것이 있으면 이어 보여 준다
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = loadRun(userId);
      const status = saved ? await runStatus(saved) : "gone";
      const alive = status !== "gone";
      if (cancelled) return;
      if (saved && !alive) saveRun(userId, null);
      if (saved && alive && saved.logged) {
        // 저장하다 멈춘 `뛰고 왔어요` — 적던 숫자는 이미 사라졌다. 남겨 두면 다음 운동 시작을 막는다
        await cancelRun(userId, saved).catch(() => undefined);
        if (cancelled) return;
      } else if (saved && alive) {
        setRun(saved);
        setKind(saved.kind);
        setNowMs(Date.now());
        if (status === "auto-closed") {
          setClosed(true);
          setOpen("form");
        }
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useAutoCloseReport({
    sessionId: closed ? null : (run?.sessionId ?? null),
    basis: run && runCloseBasis(run),
  });

  const ticking = !closed && run !== null && run.phase === "running" && run.pausedAtMs === null;
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setNowMs(Date.now());
    const id = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ticking]);
  useScreenAwake(ticking && open === "clock");

  const seconds = run ? runSeconds(run, Math.max(nowMs, run.startedAtMs)) : 0;

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (run) await cancelRun(userId, run); // 저장하다 만 `뛰고 왔어요`
      const next = await beginRun(userId, kind, false);
      setNowMs(Date.now());
      setRun(next);
      setOpen("clock");
    } catch (e) {
      setError(runErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (!run || busy) return;
    setBusy(true);
    setError(null);
    try {
      await cancelRun(userId, run);
      setRun(null);
      setClosed(false);
      setOpen(null);
    } catch (e) {
      setError(runErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** 닫힌 달리기를 다시 연다 — 답한 때부터 다시 센다 */
  async function keepRunning() {
    if (!run || busy) return;
    setBusy(true);
    setError(null);
    try {
      await reopenAutoClosedWorkout(run.sessionId).catch((e) => {
        // 닫을 시각만 지났고 서버는 아직 안 닫았다 — 그대로 이어 가면 된다
        if (!errorText(e).includes("not_auto_closed")) throw e;
      });
      const now = Date.now();
      setNowMs(now);
      update({ ...resumeRun(run, now), autoCloseExtendedAtMs: now });
      setClosed(false);
      setOpen("clock");
    } catch (e) {
      setError(runErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** ⚠️ 카메라를 여는 데까지 await를 넣지 마라 (`useFinishCamera`) */
  async function save({ next, ...input }: RunFormInput) {
    if (busy) return;
    if (next === "camera") camera.open(RUN_CAMERA);
    else if (next === "skip") camera.skip(RUN_CAMERA);
    else camera.clear();
    setBusy(true);
    setError(null);
    try {
      let target = run;
      if (!target) {
        // 뛰고 와서 적는 기록 — 저장을 누른 이때 운동을 만들고 바로 끝낸다
        target = await beginRun(userId, kind, true);
        setRun(target);
      }
      const done = await completeRun({ userId, run: target, kind, ...input, closed });
      setRun(null);
      setClosed(false);
      setResult(done);
      setBackdrop(pickNextWorkoutPhoto("cardio"));
      setMood({ sessionId: done.sessionId, caption: null, inFeed: false });
      void getTodayCompletedSessions(userId, new Date(), resolveTimeZone())
        .then((rows) => {
          const [first] = rows;
          const inFeed = rows.find((row) => row.id === done.sessionId)?.visibility === "group";
          if (first) setMood({ sessionId: first.id, caption: first.title, inFeed });
        })
        .catch(() => undefined); // 못 읽으면 방금 뛴 운동에 붙인다
      setFailedPhoto(null);
      // 적으면서 사진을 이미 골랐으면 다시 묻지 않는다(못 올렸으면 결과 화면이 다시 부탁한다)
      const answer = camera.answerFor(RUN_CAMERA);
      const ask =
        answer === null
          ? shouldShowPhotoPrompt({
              enabled: !input.photo && loadPhotoPrompt(userId),
              replay: false,
              photoCount: 0,
              pendingUploads: 0,
            })
          : answer !== "none";
      setShot(answer !== null && typeof answer === "object" ? answer : null);
      setFormPhoto(null);
      setPraiseSeen(false);
      setOpen(ask ? "photo" : "mood");
      onSaved(done);
    } catch (e) {
      const answer = camera.answerFor(RUN_CAMERA);
      if (answer !== null && typeof answer === "object") setFormPhoto(toFormPhoto(answer.file, "camera"));
      setError(runErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** 화면을 닫은 뒤 늦게 끝날 수도 있다 — 그 운동의 결과일 때만 바꾼다 */
  function photoUploaded(sessionId: string) {
    setFailedPhoto((f) => (f?.sessionId === sessionId ? null : f));
    setResult((r) => (r?.sessionId === sessionId ? { ...r, photoDone: true, photoFailed: false } : r));
    onSaved();
  }

  function openLog() {
    setError(null);
    setFormPhoto(null);
    setOpen("form");
  }

  const running = run !== null && !run.logged;

  return (
    <>
      {variant === "record" ? (
        !running &&
        loaded && (
          <button
            type="button"
            onClick={openLog}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] border border-accent/50 bg-surface text-[14px] font-extrabold text-accent"
          >
            <Icon name="shoe" size={17} /> 뛰고 왔어요 · 기록하기
          </button>
        )
      ) : (
        !running && (
          <section
            aria-label="오늘 달리기"
            className="rounded-card border border-line-strong bg-surface p-4 shadow-card"
          >
            {paceLimit === null && <KindToggle value={kind} onChange={setKind} />}
            <button
              type="button"
              onClick={() => void start()}
              disabled={busy || !loaded}
              className="mt-3 first:mt-0 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[14px] bg-accent text-[17px] font-extrabold text-accent-ink active:bg-accent-press disabled:opacity-60"
            >
              <Icon name="play" size={18} filled />
              {busy && open === null ? "준비 중…" : `${RUN_KIND[kind].label} 시작`}
            </button>
            <button
              type="button"
              onClick={openLog}
              disabled={busy || !loaded}
              className="mt-2 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] border border-accent/50 text-[15px] font-extrabold text-accent disabled:opacity-60"
            >
              <Icon name="shoe" size={18} /> 뛰고 왔어요 · 기록하기
            </button>
            {paceLimit !== null && (
              <p className="mt-3 text-center text-[13.5px] font-bold break-keep">
                <span className="text-accent">1km {paceLimitLabel(paceLimit)} 이하</span> 달리기만 챌린지에 더해져요
              </p>
            )}
            <p className="mt-2.5 text-center text-[12px] break-keep text-muted">
              지난 날짜로는 적을 수 없어요. <b className="text-text">달린 날 바로 기록해 주세요.</b>
            </p>
          </section>
        )
      )}

      {running && (
        <button
          type="button"
          onClick={() => {
            const now = Date.now();
            setNowMs(now);
            setError(null);
            if (closed) return setOpen("form");
            // 물을 때가 지난 시계를 본인이 다시 열었다 — "아직 하는 중"이라는 답이다
            const basis = runCloseBasis(run);
            const askAtMs = basis && autoCloseTimes(basis).askAtMs;
            if (askAtMs && now >= askAtMs) update({ ...run, autoCloseExtendedAtMs: now });
            setOpen(run.phase === "form" ? "form" : "clock");
          }}
          className="flex w-full items-center gap-3 rounded-card border border-accent bg-accent-weak p-4 text-left"
        >
          <Icon name="timer" size={24} className="flex-none text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-bold text-muted">
              {closed
                ? "종료를 안 눌러서 닫아 뒀어요"
                : run.phase === "form"
                ? "거리만 적으면 끝나요"
                : run.pausedAtMs !== null
                  ? "잠깐 멈췄어요"
                  : `${RUN_KIND[run.kind].label} 하는 중`}
            </span>
            <strong className="block text-[24px] leading-tight font-black tabular-nums">
              {closed ? `${RUN_KIND[run.kind].label} 기록하기` : runClock(seconds)}
            </strong>
          </span>
          <span className="flex-none text-[13px] font-extrabold text-accent">{closed ? "적기" : "이어서 보기"}</span>
        </button>
      )}

      {error && open === null && <ErrorNote text={error} />}

      {open === "clock" && run && (
        <ClockScreen
          run={run}
          seconds={seconds}
          busy={busy}
          error={error}
          onPauseToggle={() => {
            const now = Date.now();
            setNowMs(now);
            update(run.pausedAtMs === null ? pauseRun(run, now, "running") : resumeRun(run, now));
          }}
          onFinish={() => {
            const now = Date.now();
            setNowMs(now);
            update(pauseRun(run, now, "form"));
            setFormPhoto(null);
            setOpen("form");
          }}
          onHide={() => setOpen(null)}
          onDiscard={() => void discard()}
        />
      )}

      {open === "form" && (
        <RunForm
          kind={kind}
          onKind={(k) => {
            setKind(k);
            if (run) update({ ...run, kind: k });
          }}
          initialSeconds={run && !run.logged && !closed ? seconds : null}
          closedRun={closed}
          onDiscard={closed ? () => void discard() : undefined}
          photoRequired={photoRequired}
          paceLimit={paceLimit}
          upcoming={upcoming}
          // 기록 탭은 챌린지와 상관없는 걷기도 적는 곳이다. 이미 걷기로 시작한 것도 고칠 수 있어야 한다
          kindFixed={paceLimit !== null && variant === "challenge" && kind === "run"}
          asksPhotoNext={loadPhotoPrompt(userId)}
          photo={formPhoto}
          onPhoto={setFormPhoto}
          busy={busy}
          error={error}
          onSave={(input) => void save(input)}
          onBack={
            closed
              ? () => void keepRunning()
              : running
              ? () => {
                  const now = Date.now();
                  setNowMs(now);
                  update(resumeRun(run, now));
                  setOpen("clock");
                }
              : undefined
          }
          onClose={() => {
            if (busy) return;
            setFormPhoto(null);
            setOpen(null);
            if (run?.logged) {
              // 저장이 안 된 채 닫았다 — 서버에 남은 빈 운동을 지워야 다음 운동을 시작할 수 있다
              void cancelRun(userId, run)
                .then(() => setRun(null))
                .catch(() => undefined);
            }
          }}
        />
      )}

      <FinishCameraInput attach={camera.attach} onChange={camera.onChange} />
      {open === "photo" && result && (
        <WorkoutPhotoPrompt
          userId={userId}
          sessionId={result.sessionId}
          durationMinutes={Math.max(1, Math.round(result.seconds / 60))}
          required={photoRequired && !isSkipped(result, paceLimit)}
          recap={runRecap(result)}
          praise={result.praise}
          backdrop={backdrop}
          shot={shot}
          onToast={onToast}
          onUploaded={() => photoUploaded(result.sessionId)}
          onFailed={(attempt) => setFailedPhoto({ sessionId: result.sessionId, attempt })}
          onClose={() => {
            setPraiseSeen(true);
            setOpen("mood");
          }}
        />
      )}

      {open === "mood" && mood && (
        <WorkoutMoodScreen
          sessionId={mood.sessionId}
          caption={mood.caption}
          backdrop={backdrop}
          praise={praiseSeen ? null : result?.praise}
          inFeed={mood.inFeed}
          photo={
            result && !result.photoDone && !result.photoFailed && loadPhotoPrompt(userId)
              ? {
                  userId,
                  sessionId: result.sessionId,
                  required: photoRequired && !isSkipped(result, paceLimit),
                  onToast,
                  onUploaded: () => photoUploaded(result.sessionId),
                  onFailed: (attempt) => setFailedPhoto({ sessionId: result.sessionId, attempt }),
                }
              : null
          }
          note="땀짝에게 보이는 운동이면 피드에 같이 나와요"
          onSaved={(caption) => setMood({ ...mood, caption })}
          onDone={() => setOpen("result")}
        />
      )}

      {open === "result" && result && (
        <RunResultSheet
          failedPhoto={failedPhoto?.sessionId === result.sessionId ? failedPhoto.attempt : null}
          userId={userId}
          result={result}
          photoRequired={photoRequired}
          paceLimit={paceLimit}
          upcoming={upcoming}
          onPhoto={() => photoUploaded(result.sessionId)}
          onToast={onToast}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** 저장 버튼이 여는 카메라의 이름 — 한 번에 한 운동만 저장한다 */
const RUN_CAMERA = "run";

type FormPhoto = RunPhoto & { url: string };
const toFormPhoto = (file: File, source: RunPhoto["source"]): FormPhoto => ({
  file,
  source,
  url: URL.createObjectURL(file),
});

type RunFormInput = {
  km: number;
  seconds: number;
  photo: RunPhoto | null;
  /** 저장하면서 카메라를 열까. 없으면 사진 화면을 쓰지 않는 기기다 */
  next?: "camera" | "skip";
};

/** 페이스 기준이 있는 방에 안 더해지는 기록인가 — 집계와 같은 함수로 정한다 (0172) */
function isSkipped(r: { kind: RunKind; km: number; seconds: number }, paceLimit: number | null): boolean {
  if (paceLimit === null) return false;
  return countedKm({ exerciseName: RUN_KIND[r.kind].exerciseName, sets: [r], limit: paceLimit }) === 0;
}

/** 시작하면 사진이 꼭 필요한 기록에만 붙는 말. 어차피 안 더해질 걷기·느린 달리기에는 null */
function upcomingPhotoFrom(
  r: { kind: RunKind; km: number; seconds: number },
  upcoming: UpcomingPhotoRoom | null,
): string | null {
  if (!upcoming) return null;
  // 아직 숫자를 다 안 적었으면 느린지 모른다 — 걷기만 거른다
  const typed = r.km > 0 && r.seconds > 0;
  if (typed ? isSkipped(r, upcoming.paceLimit) : r.kind === "walk" && upcoming.paceLimit !== null) return null;
  return `${formatMonthDay(upcoming.startDate)}부터는`;
}

function skipReason(kind: RunKind, paceLimit: number): string {
  return kind === "walk"
    ? "걷기는 챌린지 거리에 더해지지 않아요"
    : `1km ${paceLimitLabel(paceLimit)}보다 느려서 챌린지 거리에 더해지지 않아요`;
}

function runErrorMessage(e: unknown): string {
  const msg = errorText(e);
  if (msg.includes("active_session_exists")) return "active_session_exists";
  if (msg.includes("longer_than_elapsed")) return "달리기를 시작한 뒤 지난 시간보다 길어요. 시간을 다시 봐 주세요.";
  if (/fetch|network|load failed/i.test(msg))
    return "인터넷 연결이 불안정해요. 적은 내용은 그대로 있으니 다시 눌러 주세요.";
  return `저장하지 못했어요. 다시 눌러 주세요. (${msg})`;
}

function ErrorNote({ text }: { text: string }) {
  if (text === "active_session_exists") {
    return (
      <p role="alert" className="rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2.5 text-[13px] font-bold">
        기록 탭에서 하던 운동이 아직 안 끝났어요. 먼저 끝내 주세요.{" "}
        <Link href="/record" className="text-accent underline underline-offset-2">
          하던 운동 보기
        </Link>
      </p>
    );
  }
  return (
    <p role="alert" className="rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2.5 text-[13px] font-bold text-warn">
      {text}
    </p>
  );
}

function KindToggle({ value, onChange }: { value: RunKind; onChange: (k: RunKind) => void }) {
  return (
    <div role="group" aria-label="걷기·달리기 고르기" className="grid grid-cols-2 gap-1 rounded-[12px] bg-surface-2 p-1">
      {(Object.keys(RUN_KIND) as RunKind[]).map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={`h-10 rounded-[9px] text-[14px] font-extrabold ${
            value === k ? "bg-surface text-accent ring-1 ring-accent/60" : "text-muted"
          }`}
        >
          {RUN_KIND[k].label}
        </button>
      ))}
    </div>
  );
}

function ClockScreen({
  run,
  seconds,
  busy,
  error,
  onPauseToggle,
  onFinish,
  onHide,
  onDiscard,
}: {
  run: RunState;
  seconds: number;
  busy: boolean;
  error: string | null;
  onPauseToggle: () => void;
  onFinish: () => void;
  onHide: () => void;
  onDiscard: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const paused = run.pausedAtMs !== null;
  const label = RUN_KIND[run.kind].label;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${label} 시계`}
      className="fixed inset-0 z-50 mx-auto flex w-full max-w-[480px] flex-col bg-bg px-5"
      style={{
        paddingTop: "calc(env(safe-area-inset-top) + 12px)",
        paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)",
      }}
    >
      <button
        type="button"
        onClick={onHide}
        className="h-11 self-start text-[14px] font-bold text-muted"
      >
        ← 챌린지로 (시계는 계속 가요)
      </button>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <RunDial seconds={seconds} paused={paused}>
          <p className="text-[15px] font-extrabold text-accent">
            {paused ? "잠깐 멈췄어요" : `${label} 하는 중`}
          </p>
          <p role="timer" className={`mt-2 ${dialClockClass(runClock(seconds))}`}>
            {runClock(seconds)}
          </p>
        </RunDial>
        <p className="mt-5 text-[13px] leading-relaxed break-keep text-muted">
          화면이 꺼지거나 다른 앱을 써도 시간은 계속 맞게 가요.
        </p>
      </div>
      {error && <ErrorNote text={error} />}
      {asking ? (
        <div role="alert" className="rounded-card border border-line bg-surface p-4 text-center">
          <p className="text-[14px] font-extrabold">이 기록을 지울까요?</p>
          <p className="mt-1 text-[12.5px] text-muted">잰 시간이 사라지고 거리도 안 남아요.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsking(false)} className="h-12 rounded-card border border-line-strong text-[14px] font-bold">
              계속하기
            </button>
            <button type="button" onClick={onDiscard} disabled={busy} className="h-12 rounded-card border border-warn/50 text-[14px] font-bold text-warn disabled:opacity-50">
              {busy ? "지우는 중…" : "지우기"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <PrimaryButton onClick={onFinish} disabled={busy}>
            {label} 끝 · 거리 적기
          </PrimaryButton>
          <button
            type="button"
            onClick={onPauseToggle}
            className="mt-2 flex h-13 min-h-[52px] items-center justify-center gap-2 rounded-card border border-line-strong text-[15px] font-bold"
          >
            <Icon name={paused ? "play" : "pause"} size={17} /> {paused ? "다시 시작" : "잠깐 멈춤"}
          </button>
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="mt-1 h-11 text-[12.5px] font-bold text-faint"
          >
            기록하지 않고 그만두기
          </button>
        </>
      )}
    </div>
  );
}

function RunForm({
  kind,
  onKind,
  initialSeconds,
  photoRequired,
  paceLimit,
  upcoming,
  kindFixed,
  asksPhotoNext,
  photo,
  onPhoto,
  busy,
  error,
  onSave,
  onBack,
  closedRun,
  onDiscard,
  onClose,
}: {
  kind: RunKind;
  onKind: (k: RunKind) => void;
  /** 시계로 잰 시간. null = 직접 적는다 */
  initialSeconds: number | null;
  photoRequired: boolean;
  paceLimit: number | null;
  upcoming: UpcomingPhotoRoom | null;
  /** 달리기만 적는 자리 — 걷기 고르기를 숨긴다 */
  kindFixed: boolean;
  /** 저장 버튼이 카메라까지 연다 */
  asksPhotoNext: boolean;
  photo: FormPhoto | null;
  onPhoto: (photo: FormPhoto | null) => void;
  busy: boolean;
  error: string | null;
  onSave: (input: RunFormInput) => void;
  onBack?: () => void;
  /** 종료를 안 눌러 닫힌 달리기 */
  closedRun: boolean;
  onDiscard?: () => void;
  onClose: () => void;
}) {
  const [kmText, setKmText] = useState("");
  const [minText, setMinText] = useState(
    initialSeconds === null ? "" : String(Math.floor(initialSeconds / 60)),
  );
  const [secText, setSecText] = useState(
    initialSeconds === null || initialSeconds % 60 === 0 ? "" : String(initialSeconds % 60),
  );
  /** 되묻는 동안 기억한다 — 답을 누르면 그대로 이어 간다 */
  const [wants, setWants] = useState<"camera" | "skip">("camera");
  const [formError, setFormError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [asking, setAsking] = useState<"photo" | "distance" | "pace" | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (asking) askRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [asking]);

  const km = parseKm(kmText);
  const total = Number(minText || 0) * 60 + Number(secText || 0);
  const pace = paceSecondsPerKm({ distanceKm: km ?? 0, durationSec: total });
  /** 사람이 하기 어려운 거리·속도 — 막지 않고 한 번 되묻는다 */
  const odd = unusualRecord({
    name: RUN_KIND[kind].exerciseName,
    exerciseType: "cardio",
    weightKg: 0,
    reps: 0,
    distanceKm: km ?? 0,
    seconds: total,
  });
  const skipped = km !== null && km > 0 && total > 0 && isSkipped({ kind, km, seconds: total }, paceLimit);

  const photoFrom = photoRequired ? null : upcomingPhotoFrom({ kind, km: km ?? 0, seconds: total }, upcoming);

  function pick(e: React.ChangeEvent<HTMLInputElement>, source: RunPhoto["source"]) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    onPhoto(toFormPhoto(file, source));
    setAsking(null);
  }

  const opensCamera = asksPhotoNext && !photo;

  function submit(
    skip: { photo?: boolean; distance?: boolean; pace?: boolean } = {},
    next: "camera" | "skip" = wants,
  ) {
    setWants(next);
    const problem = runFormError({ km, minutes: total / 60 });
    setFormError(problem);
    setAsking(null);
    if (problem || km === null) return;
    if (odd && !skip.distance) {
      setAsking("distance");
      return;
    }
    if (skipped && !skip.pace) {
      setAsking("pace");
      return;
    }
    // 어차피 안 더해지는 기록에는 사진을 조르지 않는다
    if (photoRequired && !photo && !skip.photo && !skipped && !(opensCamera && next === "camera")) {
      setAsking("photo");
      return;
    }
    onSave({
      km,
      seconds: total,
      photo: photo && { file: photo.file, source: photo.source },
      next: opensCamera ? next : undefined,
    });
  }

  return (
    <BottomSheet
      titleId="run-form-title"
      onClose={onClose}
      header={
        <SheetHeader
          titleId="run-form-title"
          title={initialSeconds === null && !closedRun ? "뛰고 왔어요" : `${RUN_KIND[kind].label} 기록하기`}
          onClose={onClose}
        />
      }
      footer={
        <>
          {(formError || error) && (
            <div className="mb-2">
              <ErrorNote text={formError ?? error ?? ""} />
            </div>
          )}
          {asking === null && (
            <PrimaryButton onClick={() => submit({}, "camera")} disabled={busy}>
              {busy ? "저장하는 중…" : opensCamera ? "저장하고 땀샷 인증" : "저장하기"}
            </PrimaryButton>
          )}
          {asking === null && opensCamera && !busy && (
            <button
              type="button"
              onClick={() => submit({}, "skip")}
              className="mt-1 h-11 w-full text-[13px] font-bold text-muted"
            >
              사진 없이 저장하기
            </button>
          )}
          {asking === "distance" && (
            <div ref={askRef} role="alert" className="rounded-card border border-accent/50 bg-surface-2 p-3 text-center">
              <p className="text-[14px] font-extrabold break-keep">{odd?.title}</p>
              <p className="mt-1 text-[12.5px] break-keep text-muted">{odd?.body}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAsking(null)} className="h-12 rounded-card bg-accent text-[14px] font-extrabold text-accent-ink">
                  고칠게요
                </button>
                <button type="button" onClick={() => submit({ distance: true })} className="h-12 rounded-card border border-line-strong text-[14px] font-bold">
                  네, 맞아요
                </button>
              </div>
            </div>
          )}
          {asking === "pace" && paceLimit !== null && (
            <div ref={askRef} role="alert" className="rounded-card border border-accent/50 bg-surface-2 p-3 text-center">
              <p className="text-[14px] font-extrabold break-keep">{skipReason(kind, paceLimit)}</p>
              <p className="mt-1 text-[12.5px] break-keep text-muted">운동 기록과 피드에는 그대로 남아요.</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAsking(null)} className="h-12 rounded-card border border-line-strong text-[14px] font-bold">
                  고칠게요
                </button>
                <button type="button" onClick={() => submit({ distance: true, pace: true })} className="h-12 rounded-card bg-accent text-[14px] font-extrabold text-accent-ink">
                  그대로 저장
                </button>
              </div>
            </div>
          )}
          {asking === "photo" && (
            <div ref={askRef} role="alert" className="rounded-card border border-accent/50 bg-surface-2 p-3 text-center">
              <p className="text-[14px] font-extrabold break-keep">
                사진이 없으면 {formatKm(km ?? 0)}km가 챌린지에 더해지지 않아요
              </p>
              <button
                type="button"
                onClick={() => albumRef.current?.click()}
                className="mt-2 h-12 w-full rounded-card bg-accent text-[14px] font-extrabold text-accent-ink"
              >
                사진 고르기
              </button>
              <button
                type="button"
                onClick={() => submit({ photo: true, distance: true })}
                className="mt-1 h-11 w-full text-[13px] font-bold text-muted"
              >
                사진 없이 저장하기
              </button>
            </div>
          )}
        </>
      }
    >
      {closedRun && (
        <div className="mb-3 rounded-card-sm border border-line-strong bg-surface-2 px-3 py-2.5">
          <p className="text-[14px] font-extrabold break-keep">종료를 안 눌러서 운동을 닫아 뒀어요</p>
          <p className="mt-0.5 text-[12.5px] break-keep text-muted">
            실제로 뛴 거리와 시간을 적으면 운동한 날의 기록이 돼요.
          </p>
        </div>
      )}
      {!kindFixed && (
        <div className="mb-3">
          <KindToggle
            value={kind}
            onChange={(k) => {
              onKind(k);
              setAsking(null);
            }}
          />
        </div>
      )}

      {/* 계기판이 입력 칸 **위**에 있다 — 숫자를 적는 동안 자판이 아래를 가려도 바뀌는 게 보인다 */}
      <div>
        <PaceGauge
          pace={pace}
          hint={km && total > 0 ? "거리나 시간이 맞는지 봐 주세요" : "거리와 시간을 적으면 눈금이 차올라요"}
        />
      </div>

      <div className={`mt-3 ${RUN_TILE_GRID}`}>
        <RunTile icon="shoe" label="거리">
          <label className="flex items-center gap-1">
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={kmText}
              onChange={(e) => {
                if (/^[\d.,]*$/.test(e.target.value)) setKmText(e.target.value);
                setAsking(null);
              }}
              placeholder="5.2"
              disabled={busy}
              aria-label="거리 km"
              className={runNumberClass(kmText, 3)}
            />
            <span className={RUN_UNIT_CLASS}>km</span>
          </label>
        </RunTile>
        <RunTile icon="timer" label={initialSeconds !== null ? "시계로 잰 시간" : "시간"}>
          <div className="flex items-center gap-1">
            {(
              [
                ["분", minText, setMinText, 3],
                ["초", secText, setSecText, 2],
              ] as const
            ).map(([unit, value, set, max]) => (
              <label key={unit} className={`flex min-w-0 items-center gap-0.5 ${unit === "분" ? "flex-[6]" : "flex-[5]"}`}>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={value}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (!/^\d*$/.test(next) || next.length > max) return;
                    if (unit === "초" && Number(next) > 59) return;
                    set(next);
                    setAsking(null);
                  }}
                  placeholder={unit === "분" ? "30" : "0"}
                  disabled={busy}
                  aria-label={`시간 ${unit}`}
                  className={runNumberClass(value, 2)}
                />
                <span className={RUN_UNIT_CLASS}>{unit}</span>
              </label>
            ))}
          </div>
        </RunTile>
      </div>

      {skipped && paceLimit !== null && asking !== "pace" && (
        <p role="status" className="mt-2 rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2.5 text-[13px] font-bold break-keep text-warn">
          {skipReason(kind, paceLimit)}
        </p>
      )}

      <div className="mt-4">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <p className="text-[14px] font-extrabold break-keep">
            {photoFrom
              ? `${photoFrom} 사진을 올려야 챌린지에 더해져요`
              : !photoRequired || skipped
                ? "사진 (안 올려도 돼요)"
                : photo
                  ? "사진까지 준비됐어요"
                  : "사진을 올려야 더해져요"}
          </p>
          {photoRequired && km !== null && km > 0 && !skipped && (
            <span
              className={`flex flex-none items-center gap-1 rounded-full px-3 py-1 text-[15px] font-black tabular-nums ${
                photo ? "bg-accent text-accent-ink" : "border border-dashed border-line-strong text-muted"
              }`}
            >
              <Icon name={photo ? "check" : "lock"} size={14} />+{formatKm(km)}km
            </span>
          )}
        </div>
        {photo ? (
          <div className="relative mt-1.5 aspect-[4/3] overflow-hidden rounded-card bg-surface-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="올릴 사진" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onPhoto(null)}
              disabled={busy}
              className="absolute top-2 right-2 h-10 rounded-full bg-black/60 px-3 text-[12.5px] font-bold text-white"
            >
              바꾸기
            </button>
          </div>
        ) : (
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => cameraRef.current?.click()} disabled={busy} className="flex h-14 items-center justify-center gap-1.5 rounded-card border border-accent/50 text-[14px] font-extrabold text-accent">
              <Icon name="camera" size={18} /> 사진 찍기
            </button>
            <button type="button" onClick={() => albumRef.current?.click()} disabled={busy} className="h-14 rounded-card border border-accent/50 text-[14px] font-extrabold text-accent">
              앨범에서 고르기
            </button>
          </div>
        )}
        <p className="mt-1.5 text-[12px] break-keep text-muted">
          워치·러닝 앱 화면을 찍은 사진도 괜찮아요. 찍은 사진은 피드에 보여요.
        </p>
        <PrivacyHint className="mt-1">{PRIVACY_HINTS.proofPhoto}</PrivacyHint>
      </div>

      {onBack && (
        <button type="button" onClick={onBack} disabled={busy} className="mt-3 h-11 w-full text-[13px] font-bold text-muted">
          아직 안 끝났어요 · 이어서 {RUN_KIND[kind].label}
        </button>
      )}
      {onDiscard && (
        <button
          type="button"
          onClick={() => (discarding ? onDiscard() : setDiscarding(true))}
          disabled={busy}
          className={`mt-1 h-11 w-full text-[13px] font-bold ${discarding ? "text-warn" : "text-faint"}`}
        >
          {discarding ? "지우면 되돌릴 수 없어요 · 정말 지울게요" : "기록 안 남기기"}
        </button>
      )}

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e, "camera")} />
      {/* ⚠️ 앨범에는 capture를 걸지 않는다 — 걸면 카메라가 열린다 */}
      <input ref={albumRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e, "album")} />
    </BottomSheet>
  );
}

function RunResultSheet({
  userId,
  result,
  photoRequired: roomNeedsPhoto,
  paceLimit,
  upcoming,
  failedPhoto,
  onPhoto,
  onToast,
  onClose,
}: {
  userId: string;
  result: RunResult;
  photoRequired: boolean;
  paceLimit: number | null;
  upcoming: UpcomingPhotoRoom | null;
  failedPhoto: PhotoAttempt | null;
  onPhoto: () => void;
  onToast?: (message: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const skipped = isSkipped(result, paceLimit);
  const photoRequired = roomNeedsPhoto && !skipped;
  const pending = photoRequired && !result.photoDone;
  const photoFrom = roomNeedsPhoto ? null : upcomingPhotoFrom(result, upcoming);
  const km = `${formatKm(result.km)}km`;
  const pace = paceSecondsPerKm({ distanceKm: result.km, durationSec: result.seconds });
  return (
    <BottomSheet
      titleId="run-result-title"
      onClose={onClose}
      header={<SheetHeader titleId="run-result-title" title="기록했어요" onClose={onClose} />}
      footer={
        pending ? (
          <button type="button" onClick={onClose} className="h-12 w-full text-[14px] font-bold text-muted">
            나중에 할게요
          </button>
        ) : (
          <PrimaryButton onClick={onClose}>확인</PrimaryButton>
        )
      }
    >
      <div className="flex flex-col items-center pt-2 text-center" role="status">
        <p className="text-[52px] leading-none font-black text-accent tabular-nums">{km}</p>
        <p className="mt-2 text-[16px] font-extrabold break-keep">
          {pending
            ? `사진을 올려야 ${km}가 더해져요`
            : photoRequired
              ? `${km} 더했어요!`
              : "잘했어요!"}
        </p>
        {skipped && paceLimit !== null && (
          <p className="mt-1 text-[13px] break-keep text-muted">{skipReason(result.kind, paceLimit)}</p>
        )}
        <dl className={`mt-4 grid w-full gap-2 ${pace !== null ? "grid-cols-2" : "grid-cols-1"}`}>
          <div className="rounded-card-sm border border-line bg-surface-2/60 px-2 py-2.5">
            <dt className="text-[13px] font-bold text-muted">{RUN_KIND[result.kind].label} 시간</dt>
            <dd className="mt-1 text-[26px] leading-none font-black tabular-nums">{runClock(result.seconds)}</dd>
          </div>
          {pace !== null && (
            <div className="rounded-card-sm border border-line bg-surface-2/60 px-2 py-2.5">
              <dt className="text-[13px] font-bold text-muted">1km에</dt>
              <dd className="mt-1">
                <PaceFigure pace={pace} className="text-[26px]" />
              </dd>
            </div>
          )}
        </dl>
        {result.recordNote && (
          <div className="mt-2 w-full">
            <BragPanel note={result.recordNote} />
          </div>
        )}
        {result.xp ? (
          <p className="mt-2 text-[14px] font-bold text-muted tabular-nums">+{result.xp} XP</p>
        ) : null}
        {result.photoFailed && (
          <p role="alert" className="mt-2 text-[13px] font-bold break-keep text-warn">
            기록은 저장했지만 사진은 올리지 못했어요. 한 번만 다시 올려 주세요.
          </p>
        )}
      </div>
      {!result.photoDone && (
        <div className="mt-4">
          <VerificationPhoto
            key={failedPhoto ? "retry" : "new"}
            initialAttempt={failedPhoto}
            userId={userId}
            sessionId={result.sessionId}
            durationMinutes={Math.max(1, Math.round(result.seconds / 60))}
            completedAtMs={result.completedAtMs}
            emphasis={photoRequired ? "required" : "optional"}
            optionalNote={photoFrom ? `${photoFrom} 꼭 올려 주세요` : undefined}
            onToast={(m) => (onToast ? onToast(m) : setNote(m))}
            onUploaded={onPhoto}
          />
        </div>
      )}
      {note && <p role="status" className="mt-2 text-center text-[12.5px] font-bold text-accent">{note}</p>}
    </BottomSheet>
  );
}
