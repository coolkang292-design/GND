// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ push: vi.fn(), log: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => {
  const router = { push: m.push };
  return { useRouter: () => router };
});
vi.mock("@/lib/push-landing-log", () => ({ logPushLanding: m.log }));

let note: unknown = null;
let onMessage: ((e: unknown) => void) | null = null;

/** 모듈을 새로 읽는다 = 앱을 `url`로 새로 켠다 */
async function openApp(url: string) {
  window.history.replaceState(null, "", url);
  vi.resetModules();
  const { ServiceWorkerRegister } = await import("./service-worker-register");
  render(<ServiceWorkerRegister />);
  await act(() => vi.advanceTimersByTimeAsync(3500));
}
const comeBack = async (ms = 0) => {
  document.dispatchEvent(new Event("visibilitychange"));
  await act(() => vi.advanceTimersByTimeAsync(ms));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  note = null;
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async () => {
        const saved = note; // 지운 뒤에 읽어도 내용은 남는다(진짜 Response처럼)
        return saved ? { json: async () => saved } : undefined;
      },
      delete: async () => ((note = null), true),
    }),
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      addEventListener: (_: string, h: (e: unknown) => void) => (onMessage = h),
      removeEventListener: vi.fn(),
    },
  });
  m.push.mockImplementation((url: string) => window.history.pushState(null, "", url));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("알림 도착 확인", () => {
  it("기록 탭으로 켠 앱이 피드에 있을 때 /record 알림을 누르면 기록 탭으로 간다", async () => {
    await openApp("/record");
    window.history.pushState(null, "", "/feed");
    note = { url: "/record", at: Date.now() };
    await comeBack(100);
    expect(m.push).toHaveBeenCalledWith("/record");
  });

  it("알림이 그 주소로 앱을 열었으면 또 보내지 않는다 — 화면이 표식을 지웠어도", async () => {
    note = { url: "/record?suggest=1", at: Date.now() - 500 };
    window.history.replaceState(null, "", "/record?suggest=1");
    vi.resetModules();
    const { ServiceWorkerRegister } = await import("./service-worker-register");
    window.history.replaceState(null, "", "/record");
    render(<ServiceWorkerRegister />);
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(m.push).not.toHaveBeenCalled();
    expect(m.log).toHaveBeenCalledWith("already", "pending", "/record?suggest=1");
  });

  it("쪽지가 앱보다 늦게 도착해도 읽는다", async () => {
    await openApp("/record");
    await comeBack(600);
    note = { url: "/feed?session=a", at: Date.now() };
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(m.push).toHaveBeenCalledWith("/feed?session=a");
  });

  it("메시지를 받으면 받았다고 답하고 한 번만 옮긴다", async () => {
    await openApp("/record");
    const port = { postMessage: vi.fn() };
    note = { url: "/feed?session=a", at: Date.now() };
    onMessage!({ data: { type: "gnd:navigate", url: "/feed?session=a" }, ports: [port] });
    await comeBack(5000);
    expect(port.postMessage).toHaveBeenCalledTimes(1);
    expect(m.push).toHaveBeenCalledTimes(1);
    expect(m.log).toHaveBeenCalledWith("moved", "message", "/feed?session=a");
  });

  it("화면이 안 옮겨지면 새로 연다고 기록한다", async () => {
    await openApp("/record");
    m.push.mockImplementation(() => undefined);
    onMessage!({ data: { type: "gnd:navigate", url: "/feed" }, ports: [] });
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(m.log).toHaveBeenCalledWith("forced", "message", "/feed");
  });

  it("너무 늦게 읽은 쪽지는 따라가지 않고 놓쳤다고 기록한다", async () => {
    await openApp("/record");
    note = { url: "/feed", at: Date.now() - 10 * 60 * 1000 };
    await comeBack(100);
    expect(m.push).not.toHaveBeenCalled();
    expect(m.log).toHaveBeenCalledWith("missed", "pending", "/feed");
  });

  it("같은 화면의 다른 알림은 라우터를 거치지 않고 주소를 바꾼다 — 라우터는 처음 주소로 되돌린다", async () => {
    await openApp("/feed?cheer=1");
    note = { url: "/feed?cheer=2", at: Date.now() };
    await comeBack(100);
    expect(m.push).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?cheer=2");
    expect(m.log).toHaveBeenCalledWith("moved", "pending", "/feed?cheer=2");
  });
});
