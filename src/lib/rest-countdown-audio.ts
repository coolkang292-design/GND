import { noteTrail } from "@/lib/domain/bug-trail";
import type { RestCountdownBeep } from "@/lib/domain/rest-countdown";

const BEEP_FREQUENCY_HZ = 880;
// 음악 재생 중에도 비프음이 묻히지 않도록 키운 음량.
// 0.06 → 0.25(2026-07-19) → 0.5(2026-07-21, 음악에 여전히 가려진다는 사용자 신고)
// → 1.0(2026-08-01, 사용자가 "2배로 키워달라" 요청).
// 사인파 단일 오실레이터라 1.0에서도 클리핑이 없다. 이보다 키우면 왜곡이 생긴다.
const BEEP_GAIN = 1.0;
const FADE_IN_SECONDS = 0.01;
const SILENT_GAIN = 0.0001;

type AudioContextWindow = Window &
  typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
    navigator?: Navigator & {
      audioSession?: {
        type:
          | "auto"
          | "playback"
          | "transient"
          | "transient-solo"
          | "ambient"
          | "play-and-record";
      };
    };
  };
type ResumableAudioContextState = AudioContextState | "interrupted";

let restCountdownAudioContext: AudioContext | null = null;

/**
 * 소리 장치가 **진짜로** 도는가 (2026-12-22).
 *
 * ⚠️ `context.state`를 믿지 마라. 아이폰은 다른 앱에 갔다 오면 `running`이라고
 *    답하면서 소리를 안 내는 일이 있다(WebKit 291892·263627). 그래서 장치의 시계
 *    (`currentTime`)가 실제로 앞으로 가는지를 본다.
 */
export type RestCountdownAudioStatus =
  | "idle"
  | "checking"
  | "ok"
  /** 꺼져 있다 — "눌러서 소리 켜기" */
  | "blocked"
  /** 버튼을 눌러 켜는 중 */
  | "starting"
  /** 버튼을 눌렀는데도 안 켜졌다 */
  | "failed";

const PROBE_INTERVAL_MS = 100;
/** 이만큼 기다려도 시계가 안 가면 죽은 것으로 본다 — 켜지는 데 걸리는 시간보다 넉넉하게 */
const PROBE_LIMIT_MS = 1_500;
/** 새 장치는 더 기다린다 — 중간에 한 번 껐다 켜 볼 시간까지 */
const REBUILD_LIMIT_MS = 3_000;
const REBUILD_NUDGE_MS = 1_200;
/**
 * 돌아온 뒤 이만큼 기다렸다가 손댄다. 아이폰은 화면이 보인 뒤에도 0.3~0.7초쯤은
 * 앱을 "아직 안 켜짐"으로 보고 소리 요청을 거절하며, 다시 시도해 주지 않는다.
 */
const RETURN_SETTLE_MS = 1_000;
const RESTART_GAP_MS = 200;
/** 비프는 1초 간격이다. 이보다 늦게 살아났으면 이미 지난 비프라 내지 않는다 */
const STALE_BEEP_MS = 900;
const CONFIRM_BEEP: RestCountdownBeep = { durationSeconds: 0.12 };

let status: RestCountdownAudioStatus = "idle";
const statusListeners = new Set<() => void>();
/** 다음 터치 때 되살려야 하는가 */
let needsRearm = false;
/** 의심하기 시작한 때의 장치 시계 — 이보다 앞으로 갔으면 살아 있는 것이다 */
let suspectClock = 0;
/** 새 장치를 만들어 켜지는지 보는 중 (touchend와 click이 이어서 온다) */
let rebuilding = false;
let returnTimer: ReturnType<typeof setTimeout> | null = null;
/** 켜지면 짧게 한 번 들려준다 (사용자가 "소리 켜기"를 눌렀을 때만) */
let confirmWhenReady = false;
/** 확인이 겹치지 않게 — 장치마다 하나 */
const probing = new WeakSet<AudioContext>();

function setStatus(next: RestCountdownAudioStatus): void {
  if (status === next) return;
  status = next;
  if (next === "blocked" || next === "failed") {
    // 신고에 실려 온다 — "비프가 안 들린다"의 원인을 다음엔 여기서 바로 읽는다
    const context = restCountdownAudioContext;
    noteTrail(
      "fail",
      `rest-audio:${next}`,
      `${context?.state ?? "none"} clock=${context?.currentTime ?? "-"}`,
    );
  }
  statusListeners.forEach((listener) => listener());
}

export function getRestCountdownAudioStatus(): RestCountdownAudioStatus {
  return status;
}

export function subscribeRestCountdownAudioStatus(
  listener: () => void,
): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

/** 장치의 시계가 가는지 지켜보고 결과를 한 번 알려준다. */
function probeAudioContext(
  context: AudioContext,
  onResult: (alive: boolean) => void,
  { limitMs = PROBE_LIMIT_MS, nudgeAtMs = 0 } = {},
): void {
  if (probing.has(context)) return;
  probing.add(context);
  const from = context.currentTime;
  let waitedMs = 0;
  const timer = setInterval(() => {
    waitedMs += PROBE_INTERVAL_MS;
    const alive = context.state === "running" && context.currentTime > from;
    if (!alive && waitedMs === nudgeAtMs) restartAudioContext(context);
    if (!alive && waitedMs < limitMs) return;
    clearInterval(timer);
    probing.delete(context);
    onResult(alive);
  }, PROBE_INTERVAL_MS);
}

/**
 * 같은 장치를 껐다 켠다. "running인데 시계가 멈춘" 장치는 resume()만으로는 안 살고
 * suspend()를 먼저 해야 산다는 보고가 여럿이다(WebKit 263627·276687·283419).
 */
function restartAudioContext(context: AudioContext, onDone?: () => void): void {
  try {
    void Promise.resolve(context.suspend()).catch(ignoreAudioError);
  } catch {
    ignoreAudioError();
  }
  // suspend()의 응답이 영영 안 오는 경우가 있어 응답이 아니라 시간으로 기다린다
  setTimeout(() => {
    if (context.state !== "closed") resumeAudioContext(context);
    onDone?.();
  }, RESTART_GAP_MS);
}

/**
 * 지금 터치가 "소리를 켜도 되는 터치"인가. 스크롤하다 뗀 손가락은 아니다 — 그때 옛 장치를
 * 닫으면 멀쩡하던 소리까지 잃는다. 알려 주지 않는 옛 브라우저는 된다고 본다.
 */
function canStartAudioNow(): boolean {
  const activation = (window as AudioContextWindow).navigator?.userActivation;
  return activation ? activation.isActive : true;
}

function isSuspectAlive(context: AudioContext | null): boolean {
  return (
    context !== null &&
    context.state === "running" &&
    context.currentTime > suspectClock
  );
}

/** 지금 쓰는 장치를 확인해 상태에 반영한다. */
function checkCurrentContext(context: AudioContext): void {
  probeAudioContext(context, (alive) => {
    // 확인하는 사이 새 장치로 바뀌었으면 옛 장치의 결과는 버린다
    if (context !== restCountdownAudioContext) return;
    if (!alive) {
      needsRearm = true;
      suspectClock = context.currentTime;
      // "실패" 안내는 다시 켜질 때까지 둔다 — 비프마다 문구가 오락가락하지 않게
      if (status !== "failed") setStatus("blocked");
      return;
    }
    needsRearm = false;
    setStatus("ok");
    playConfirmBeep(context);
  });
}

function playConfirmBeep(context: AudioContext): void {
  if (!confirmWhenReady) return;
  confirmWhenReady = false;
  scheduleRestCountdownBeep(context, CONFIRM_BEEP);
}

function closeQuietly(context: AudioContext): void {
  try {
    void Promise.resolve(context.close()).catch(ignoreAudioError);
  } catch {
    ignoreAudioError();
  }
}

/**
 * 터치 안에서 소리 장치를 새로 잇는다.
 *
 * ⚠️⚠️ **옛 장치를 먼저 닫아라. 순서를 뒤집지 마라** (2026-12-23 실기기).
 *    아이폰은 한 앱의 장치들이 스피커 선 하나를 같이 쓴다. 선이 끊긴 채 옛 장치를
 *    열어 두면 새 장치도 끊긴 선에 붙어 영영 안 켜진다 — 12/22 배포가 "새 장치가
 *    켜진 걸 보고 옛것을 닫자"고 했다가 버튼을 눌러도 안 켜졌다. 마지막 장치가 닫혀야
 *    선이 새로 이어진다. `auto → 닫기 → transient → 새로 만들기`는 같은 증상을 실제
 *    아이폰에서 고친 순서다(moku-labs/game PR 169, 세션 종류만 우리와 다르다).
 *
 * 그래서 멀쩡한 장치에는 부르지 않는다(`isSuspectAlive`).
 */
function rebuildAudioContext(): void {
  if (rebuilding) {
    // 앞선 터치(스크롤 등)가 "소리를 켜도 되는 터치"가 아니었을 수 있다
    if (restCountdownAudioContext) resumeAudioContext(restCountdownAudioContext);
    return;
  }
  const old = restCountdownAudioContext;
  setAudioSessionType("auto");
  if (old && old.state !== "closed") closeQuietly(old);
  setAudioSessionType("transient");
  const context = createAudioContext();
  restCountdownAudioContext = context;
  if (!context) {
    settleRebuild(false);
    return;
  }
  rebuilding = true;
  resumeAudioContext(context);
  probeAudioContext(
    context,
    (alive) => {
      rebuilding = false;
      suspectClock = context.currentTime;
      settleRebuild(alive);
      if (alive) playConfirmBeep(context);
    },
    { limitMs: REBUILD_LIMIT_MS, nudgeAtMs: REBUILD_NUDGE_MS },
  );
}

function settleRebuild(alive: boolean): void {
  needsRearm = !alive;
  if (alive) setStatus("ok");
  else setStatus(confirmWhenReady || status === "failed" ? "failed" : "blocked");
}

function createAudioContext(): AudioContext | null {
  try {
    const audioWindow = window as AudioContextWindow;
    const AudioContextConstructor =
      audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
    return AudioContextConstructor ? new AudioContextConstructor() : null;
  } catch {
    return null;
  }
}

function getRestCountdownAudioContext(): AudioContext | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }

    if (restCountdownAudioContext) {
      if (restCountdownAudioContext.state !== "closed") {
        return restCountdownAudioContext;
      }

      restCountdownAudioContext = null;
    }

    restCountdownAudioContext = createAudioContext();
    return restCountdownAudioContext;
  } catch {
    return null;
  }
}

function ignoreAudioError(): void {
  // Rest countdown audio is optional and must never interrupt the workout flow.
}

function resumeAudioContext(
  context: AudioContext,
  onResumed?: () => void,
): void {
  try {
    void Promise.resolve(context.resume())
      .then(() => onResumed?.())
      .catch(ignoreAudioError);
  } catch {
    ignoreAudioError();
  }
}

function isResumableAudioContextState(
  state: ResumableAudioContextState,
): boolean {
  return state === "suspended" || state === "interrupted";
}

function scheduleRestCountdownBeep(
  context: AudioContext,
  beep: RestCountdownBeep,
): void {
  try {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startTime = context.currentTime;
    const endTime = startTime + beep.durationSeconds;

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(BEEP_FREQUENCY_HZ, startTime);
    gain.gain.setValueAtTime(SILENT_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(BEEP_GAIN, startTime + FADE_IN_SECONDS);
    gain.gain.linearRampToValueAtTime(SILENT_GAIN, endTime);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startTime);
    oscillator.stop(endTime);
  } catch {
    ignoreAudioError();
  }
}

function setAudioSessionType(type: "auto" | "transient"): void {
  try {
    if (typeof window === "undefined") {
      return;
    }

    // iOS는 기본적으로 무음 스위치가 Web Audio를 통째로 음소거한다.
    // 짧은 알림음 세션(transient, iOS 17+)은 무음 모드에서도 소리를 내면서
    // 재생 중인 다른 음악을 중단시키지 않는다("playback"은 음악을 끊는다).
    const audioSession = (window as AudioContextWindow).navigator?.audioSession;

    if (audioSession) {
      audioSession.type = type;
    }
  } catch {
    ignoreAudioError();
  }
}

/** ⚠️ **터치(클릭) 안에서만 불러라.** 앱 복귀처럼 손가락이 없을 때는 `recoverRestCountdownAudio`다. */
export function prepareRestCountdownAudio(): void {
  try {
    if (needsRearm && !isSuspectAlive(restCountdownAudioContext)) {
      if (canStartAudioNow()) rebuildAudioContext();
      return;
    }
    setAudioSessionType("transient");

    const context = getRestCountdownAudioContext();

    if (
      context &&
      isResumableAudioContextState(context.state as ResumableAudioContextState)
    ) {
      resumeAudioContext(context);
    }
    if (context) checkCurrentContext(context);
  } catch {
    ignoreAudioError();
  }
}

/**
 * 다른 앱에 갔다 돌아왔다 — 잠깐 기다렸다가 껐다 켜 보고, 안 켜지면 `blocked`로 알린다.
 * 그 사이에 화면을 만지면 `rearmRestCountdownAudio`가 먼저 새로 잇는다.
 */
export function recoverRestCountdownAudio(): void {
  try {
    const context = restCountdownAudioContext;
    if (!context || rebuilding) return;
    needsRearm = true;
    suspectClock = context.currentTime;
    if (status !== "failed") setStatus("checking");
    if (
      isResumableAudioContextState(context.state as ResumableAudioContextState)
    ) {
      resumeAudioContext(context);
    }
    if (returnTimer !== null) clearTimeout(returnTimer);
    returnTimer = setTimeout(() => {
      returnTimer = null;
      if (context !== restCountdownAudioContext || rebuilding) return;
      restartAudioContext(context, () => {
        if (context === restCountdownAudioContext) checkCurrentContext(context);
      });
    }, RETURN_SETTLE_MS);
  } catch {
    ignoreAudioError();
  }
}

/** 운동 중 화면의 모든 터치가 부른다 — 복구할 것이 없으면 아무 일도 안 한다. */
export function rearmRestCountdownAudio(): void {
  if (needsRearm) prepareRestCountdownAudio();
}

/** "눌러서 소리 켜기" 버튼. 켜지면 짧은 비프로 들려주고, 안 켜지면 `failed`로 알린다. */
export function turnOnRestCountdownAudio(): void {
  try {
    confirmWhenReady = true;
    setStatus("starting");
    rebuildAudioContext();
  } catch {
    ignoreAudioError();
  }
}

export function playRestCountdownBeep(beep: RestCountdownBeep): void {
  try {
    const context = getRestCountdownAudioContext();

    if (!context || context.state === "closed") {
      return;
    }

    const state = context.state as ResumableAudioContextState;

    if (state === "running") {
      scheduleRestCountdownBeep(context, beep);
      checkCurrentContext(context);
      return;
    }

    // iOS는 다른 앱으로 전환하면 컨텍스트를 interrupted로 만든다. 예전에는 여기서
    // resume만 하고 **이 비프를 버려서**, 앱으로 돌아온 뒤 5·4·3·2·1이 통째로
    // 사라졌다(2026-08-01 사용자 신고). 이제는 resume이 끝나면 그 비프를 낸다.
    if (isResumableAudioContextState(state)) {
      const askedAtMs = Date.now();
      resumeAudioContext(context, () => {
        // 늦게 살아나면 밀린 5·4·3·2·1이 한꺼번에 겹쳐 터진다 — 지난 비프는 버린다
        if (Date.now() - askedAtMs > STALE_BEEP_MS) return;
        if (context.state === "running") {
          scheduleRestCountdownBeep(context, beep);
        }
      });
      checkCurrentContext(context);
    }
  } catch {
    ignoreAudioError();
  }
}
