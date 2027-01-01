import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** 2027-01-01 — `public/sw.js`를 그대로 돌려 알림을 눌러 본다 */
const source = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");

type Client = {
  visibilityState: string;
  focus: () => Promise<unknown>;
  navigate: ReturnType<typeof vi.fn>;
  postMessage: ReturnType<typeof vi.fn>;
};

function client(over: Partial<Client> = {}): Client {
  return {
    visibilityState: "hidden",
    focus: async () => undefined,
    navigate: vi.fn(async () => ({})),
    postMessage: vi.fn(),
    ...over,
  };
}
const acks = () =>
  vi.fn((_data: unknown, ports: MessagePort[]) => ports[0].postMessage("ok"));

async function click(windows: Client[], url = "/record") {
  const handlers: Record<string, (e: unknown) => void> = {};
  const put = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => ({}));
  const self = {
    location: { origin: "https://gnd.test" },
    addEventListener: (n: string, h: (e: unknown) => void) => (handlers[n] = h),
    clients: { matchAll: async () => windows, openWindow, claim: vi.fn() },
    registration: {},
    skipWaiting: vi.fn(),
  };
  new Function("self", "caches", source)(self, { open: async () => ({ put }) });
  let done: Promise<unknown> = Promise.resolve();
  handlers.notificationclick({
    notification: { close: vi.fn(), data: { url } },
    waitUntil: (p: Promise<unknown>) => (done = p),
  });
  return { done, put, openWindow };
}

describe("알림 클릭 (sw.js)", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => void vi.useRealTimers());

  it("열린 앱이 받았다고 답하면 앱에 맡긴다 — 폰의 navigate를 믿지 않는다", async () => {
    const c = client({ postMessage: acks() });
    const { done, put, openWindow } = await click([c]);
    await done;
    expect(put).toHaveBeenCalledTimes(1);
    expect(c.postMessage.mock.calls[0][0]).toEqual({ type: "gnd:navigate", url: "/record" });
    expect(c.navigate).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("navigate가 성공을 돌려줘도 앱은 그 전에 반드시 말을 듣는다", async () => {
    const c = client();
    const { done } = await click([c]);
    await vi.advanceTimersByTimeAsync(1300);
    await done;
    expect(c.postMessage).toHaveBeenCalledTimes(1);
    expect(c.navigate).toHaveBeenCalledWith("/record");
  });

  it("답도 없고 navigate도 안 되면 새로 연다", async () => {
    const c = client({ navigate: vi.fn(async () => Promise.reject(new Error("no"))) });
    const { done, openWindow } = await click([c]);
    await vi.advanceTimersByTimeAsync(1300);
    await done;
    expect(openWindow).toHaveBeenCalledWith("/record");
  });

  it("앱이 꺼져 있으면 바로 연다", async () => {
    const { done, openWindow } = await click([], "/feed?session=a");
    await done;
    expect(openWindow).toHaveBeenCalledWith("/feed?session=a");
  });

  it("보고 있던 창에 먼저 말한다", async () => {
    const hidden = client({ postMessage: acks() });
    const visible = client({ visibilityState: "visible", postMessage: acks() });
    const { done } = await click([hidden, visible]);
    await done;
    expect(visible.postMessage).toHaveBeenCalled();
    expect(hidden.postMessage).not.toHaveBeenCalled();
  });
});
