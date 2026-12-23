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

/** 스크롤하다 뗀 손가락이면 false — 사파리가 실제로 알려 주는 값이다 */
const userActivation = {
  get isActive() {
    return device.touching;
  },
};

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
  suspend = vi.fn(() => Promise.resolve());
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
  await vi.advanceTimersByTimeAsync(4_000);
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
    vi.stubGlobal("window", {
      AudioContext: FakeContext,
      navigator: { userActivation },
    });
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
    await vi.advanceTimersByTimeAsync(4_000);

    expect(audio.getRestCountdownAudioStatus()).toBe("blocked");
  });

  it("끊긴 채 돌아와도 화면을 한 번 만지면 다시 울린다", async () => {
    const audio = await startedWorkout();
    device.made[0].state = "interrupted";
    device.made[0].alive = false;
    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(4_000);

    await touch(() => audio.rearmRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(4_000);
    audio.playRestCountdownBeep(BEEP);

    expect(device.heard).toBe(1);
    expect(audio.getRestCountdownAudioStatus()).toBe("ok");
  });

  it("running이라고 하면서 죽어 있으면 새 장치로 갈아 끼운다", async () => {
    const audio = await startedWorkout();
    device.made[0].alive = false; // state는 그대로 running

    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(audio.getRestCountdownAudioStatus()).toBe("blocked");

    await touch(() => audio.rearmRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(4_000);
    audio.playRestCountdownBeep(BEEP);

    expect(device.heard).toBe(1);
    expect(device.made).toHaveLength(2);
    expect(device.made[0].close).toHaveBeenCalled();
  });

  it("켜지 못한 터치(스크롤)가 멀쩡한 장치를 망가뜨리지 않는다", async () => {
    const audio = await startedWorkout();
    audio.recoverRestCountdownAudio(); // 장치는 멀쩡하다

    audio.rearmRestCountdownAudio(); // touching=false → 새 장치가 안 켜진다
    await vi.advanceTimersByTimeAsync(4_000);
    audio.playRestCountdownBeep(BEEP);

    expect(device.heard).toBe(1);
    expect(device.made[0].close).not.toHaveBeenCalled();
    expect(audio.getRestCountdownAudioStatus()).toBe("ok");
  });

  it("복구가 끝나면 터치할 때마다 장치를 새로 만들지 않는다", async () => {
    const audio = await startedWorkout();
    audio.recoverRestCountdownAudio();
    await touch(() => audio.rearmRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(4_000);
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
    await vi.advanceTimersByTimeAsync(4_000);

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
    await vi.advanceTimersByTimeAsync(4_000);

    await touch(() => audio.turnOnRestCountdownAudio());
    await vi.advanceTimersByTimeAsync(4_000);

    expect(device.heard).toBe(1);
  });

  /**
   * 2026-12-23 실기기(아이폰 홈 화면 앱) — 버튼이 떴지만 눌러도 안 켜졌다.
   *
   * 아이폰은 한 앱의 소리 장치들이 **스피커 선 하나를 같이 쓴다**(WebKit
   * SharedAudioDestination). 선이 끊기면 옛 장치가 열려 있는 한 새 장치도 끊긴 선에
   * 붙는다. **마지막 장치까지 닫혀야** 선이 새로 이어진다.
   */
  describe("스피커 선이 끊긴 아이폰", () => {
    let broken = false;
    const session = { type: "auto" };
    class SharedLineContext extends FakeContext {
      resume = vi.fn(() => {
        if (!device.touching && this.state !== "running") {
          return Promise.reject(new Error("needs touch"));
        }
        const others = device.made.some((c) => c !== this && c.state !== "closed");
        if (!others && this !== device.made[0]) broken = false;
        this.state = "running";
        if (!broken && !this.alive) this.start();
        return Promise.resolve();
      });
      start() {
        this.alive = true;
      }
    }
    async function brokenAfterReturn() {
      broken = false;
      session.type = "auto";
      vi.stubGlobal("window", {
        AudioContext: SharedLineContext,
        navigator: { audioSession: session, userActivation },
      });
      const audio = await startedWorkout();
      broken = true;
      device.made[0].alive = false;
      audio.recoverRestCountdownAudio();
      await vi.advanceTimersByTimeAsync(4_000);
      expect(audio.getRestCountdownAudioStatus()).toBe("blocked");
      return audio;
    }

    it("화면을 만지면 옛 장치를 먼저 닫고 새로 이어 다시 울린다", async () => {
      const audio = await brokenAfterReturn();
      await touch(() => audio.rearmRestCountdownAudio());
      await vi.advanceTimersByTimeAsync(4_000);
      audio.playRestCountdownBeep(BEEP);
      expect(device.heard).toBe(1);
      expect(audio.getRestCountdownAudioStatus()).toBe("ok");
      expect(session.type).toBe("transient"); // 음악을 끊지 않는 설정으로 돌아와 있다
    });

    it("버튼을 누르면 켜는 중을 보이고, 켜지면 들려준다", async () => {
      const audio = await brokenAfterReturn();
      await touch(() => {
        audio.rearmRestCountdownAudio(); // 손을 떼는 순간(touchend)
        audio.turnOnRestCountdownAudio(); // 이어서 오는 click
      });
      expect(audio.getRestCountdownAudioStatus()).toBe("starting");
      await vi.advanceTimersByTimeAsync(4_000);
      expect(audio.getRestCountdownAudioStatus()).toBe("ok");
      expect(device.heard).toBe(1);
      expect(device.made).toHaveLength(2);
    });

    it("끝내 안 켜지면 '실패'로 알리고, 다시 누를 수 있다", async () => {
      const audio = await brokenAfterReturn();
      audio.turnOnRestCountdownAudio(); // 켜지지 않는 터치
      await vi.advanceTimersByTimeAsync(4_000);
      expect(audio.getRestCountdownAudioStatus()).toBe("failed");

      await touch(() => audio.turnOnRestCountdownAudio());
      await vi.advanceTimersByTimeAsync(4_000);
      expect(audio.getRestCountdownAudioStatus()).toBe("ok");
    });
  });

  it("돌아온 뒤 장치를 껐다 켜면 손대지 않아도 살아나는 경우를 살린다", async () => {
    const audio = await startedWorkout();
    const context = device.made[0];
    context.alive = false; // running인데 시계가 멈췄다 (WebKit 263627)
    context.suspend = vi.fn(() => {
      context.state = "suspended";
      return Promise.resolve();
    });
    context.resume = vi.fn(() => {
      if (context.state === "suspended") context.alive = true;
      context.state = "running";
      return Promise.resolve();
    });
    audio.recoverRestCountdownAudio();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(audio.getRestCountdownAudioStatus()).toBe("ok");
    expect(device.made).toHaveLength(1);
  });
});
