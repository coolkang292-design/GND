import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 다른 앱에 갔다 온 뒤의 소리 복구 (2026-12-22 사장님 신고).
 *
 * 아이폰은 앱을 떠나면 소리 장치를 끊는다. 돌아온 뒤에는 두 가지로 망가진다.
 *  - 손가락이 닿기 전에는 resume()이 안 먹는다 ("needs-touch")
 *  - 상태는 running인데 시계(currentTime)가 멈춰 있다 ("dead")
 * 가짜 장치의 `alive`가 진짜 소리가 나는지를 말한다.
 */
type State = AudioContextState | "interrupted";

const device = { touching: false, made: [] as FakeContext[], heard: 0 };

class FakeContext {
  state: State = "suspended";
  destination = {};
  alive = false;
  private startedAt = 0;

  constructor() {
    device.made.push(this);
  }
  get currentTime() {
    return this.alive ? (Date.now() - this.startedAt) / 1000 : 0;
  }
  resume = vi.fn(() => {
    if (!device.touching) return Promise.reject(new Error("needs touch"));
    if (this.state !== "running") {
      this.state = "running";
      this.alive = true;
      this.startedAt = Date.now();
    }
    return Promise.resolve();
  });
  close = vi.fn(() => {
    this.state = "closed";
    this.alive = false;
    return Promise.resolve();
  });
  createOscillator() {
    return {
      type: "sine",
      frequency: { setValueAtTime() {} },
      connect() {},
      stop() {},
      start: () => {
        if (this.alive) device.heard += 1;
      },
    };
  }
  createGain() {
    return {
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
      connect() {},
    };
  }
}

const BEEP = { durationSeconds: 0.12 };

async function load() {
  return import("./rest-countdown-audio");
}

/** 손가락이 닿아 있는 동안에만 fn을 돌린다 */
async function touch(fn: () => void) {
  device.touching = true;
  fn();
  await vi.advanceTimersByTimeAsync(0);
  device.touching = false;
}

/** 세트 완료 터치로 소리를 켠 정상 상태 */
async function startedWorkout() {
  const audio = await load();
  await touch(() => audio.prepareRestCountdownAudio());
  await vi.advanceTimersByTimeAsync(2_000);
  audio.playRestCountdownBeep(BEEP);
  expect(device.heard).toBe(1);
  expect(audio.getRestCountdownAudioStatus()).toBe("ok");
  device.heard = 0;
  return audio;
}

describe("앱에 돌아온 뒤 비프음 복구", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    device.touching = false;
    device.made = [];
    device.heard = 0;
    vi.stubGlobal("window", { AudioContext: FakeContext });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("끊긴 채 돌아오면 '소리 꺼짐'으로 알린다", async () => {
    const audio = await startedWorkout();
    device.made[0].state = "interrupted";
    device.made[0].alive = false;

    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(audio.getRestCountdownAudioStatus()).toBe("blocked");
  });

  it("끊긴 채 돌아와도 화면을 한 번 만지면 다시 울린다", async () => {
    const audio = await startedWorkout();
    device.made[0].state = "interrupted";
    device.made[0].alive = false;
    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(2_000);

    await touch(() => audio.rearmRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(2_000);
    audio.playRestCountdownBeep(BEEP);

    expect(device.heard).toBe(1);
    expect(audio.getRestCountdownAudioStatus()).toBe("ok");
  });

  it("running이라고 하면서 죽어 있으면 새 장치로 갈아 끼운다", async () => {
    const audio = await startedWorkout();
    device.made[0].alive = false; // state는 그대로 running

    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(audio.getRestCountdownAudioStatus()).toBe("blocked");

    await touch(() => audio.rearmRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(2_000);
    audio.playRestCountdownBeep(BEEP);

    expect(device.heard).toBe(1);
    expect(device.made).toHaveLength(2);
    expect(device.made[0].close).toHaveBeenCalled();
  });

  it("켜지 못한 터치(스크롤)가 멀쩡한 장치를 망가뜨리지 않는다", async () => {
    const audio = await startedWorkout();
    audio.recoverRestCountdownAudio(); // 장치는 멀쩡하다

    audio.rearmRestCountdownAudio(); // touching=false → 새 장치가 안 켜진다
    await vi.advanceTimersByTimeAsync(2_000);
    audio.playRestCountdownBeep(BEEP);

    expect(device.heard).toBe(1);
    expect(device.made[0].close).not.toHaveBeenCalled();
    expect(audio.getRestCountdownAudioStatus()).toBe("ok");
  });

  it("복구가 끝나면 터치할 때마다 장치를 새로 만들지 않는다", async () => {
    const audio = await startedWorkout();
    audio.recoverRestCountdownAudio();
    await touch(() => audio.rearmRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(2_000);
    const made = device.made.length;

    for (let i = 0; i < 5; i += 1) {
      await touch(() => audio.rearmRestCountdownAudio());
      await vi.advanceTimersByTimeAsync(500);
    }

    expect(device.made).toHaveLength(made);
  });

  it("앱을 안 떠났어도 비프가 나야 할 때 장치가 죽어 있으면 알아챈다 (전화·알람)", async () => {
    const audio = await startedWorkout();
    device.made[0].alive = false;

    audio.playRestCountdownBeep(BEEP);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(audio.getRestCountdownAudioStatus()).toBe("blocked");
  });

  it("늦게 살아나도 밀린 비프를 한꺼번에 쏟지 않는다", async () => {
    const audio = await startedWorkout();
    const context = device.made[0];
    context.state = "interrupted";
    context.alive = false;
    let wake = () => {};
    const woke = new Promise<void>((resolve) => (wake = resolve));
    context.resume = vi.fn(() => woke);

    for (let i = 0; i < 5; i += 1) {
      audio.playRestCountdownBeep(BEEP);
      await vi.advanceTimersByTimeAsync(1_000);
    }
    context.state = "running";
    context.alive = true;
    wake();
    await vi.advanceTimersByTimeAsync(0);

    expect(device.heard).toBe(0);
  });

  it("'소리 켜기'를 누르면 켜진 것을 들려준다", async () => {
    const audio = await startedWorkout();
    device.made[0].alive = false;
    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(2_000);

    await touch(() => audio.turnOnRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(2_000);

    expect(device.heard).toBe(1);
  });
});
