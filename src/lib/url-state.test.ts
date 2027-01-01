// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { howToMove } from "@/lib/domain/sw-navigate";

describe("howToMove — 처음 열린 주소가 박힌 화면을 피한다", () => {
  it.each([
    // 목적지, 지금, 처음, 방법
    ["/feed?cheer=2", "/feed?cheer=1", "/feed?cheer=1", "url"],
    ["/feed?cheer=2", "/record", "/feed?cheer=1", "load"],
    ["/feed", "/record", "/feed?cheer=1", "load"],
    ["/feed?cheer=1", "/record", "/feed?cheer=1", "router"], // 바로 그 주소면 맞게 간다
    ["/feed?cheer=2", "/record", "/feed", "router"], // 쿼리 없이 연 앱은 멀쩡하다
    ["/challenge?open=a", "/record", "/feed?cheer=1", "router"],
    ["/feed", "/record", null, "router"],
  ])("%s (지금 %s, 처음 %s) → %s", (url, now, first, how) => {
    expect(howToMove(url, now, first)).toBe(how);
  });
});

describe("catchStuckLinks", () => {
  let off = () => {};
  afterEach(() => off());

  async function setup(first: string) {
    window.history.replaceState(null, "", first);
    vi.resetModules();
    const m = await import("./url-state");
    const router = { push: vi.fn(), replace: vi.fn() };
    off = m.catchStuckLinks(router);
    document.body.innerHTML = '<a id="feed" href="/feed"><i>피드</i></a><a id="rec" href="/record">기록</a>';
    const click = (id: string) => {
      const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
      // jsdom은 진짜 이동을 못 한다 — 막혔는지 본 뒤에 우리가 막는다
      let caught = false;
      document.body.addEventListener("click", (ev) => { caught = ev.defaultPrevented; ev.preventDefault(); }, { once: true });
      document.querySelector(`#${id}`)!.dispatchEvent(e);
      return caught;
    };
    return { click };
  }

  it("알림으로 연 피드에서 피드 탭을 누르면 표식 없는 피드가 된다", async () => {
    const { click } = await setup("/feed?cheer=1");
    expect(click("feed")).toBe(true);
    expect(window.location.pathname + window.location.search).toBe("/feed");
  });
  it("다른 탭은 건드리지 않는다", async () => {
    const { click } = await setup("/feed?cheer=1");
    expect(click("rec")).toBe(false);
  });
  it("쿼리 없이 연 앱에서는 아무것도 안 가로챈다", async () => {
    const { click } = await setup("/feed");
    expect(click("feed")).toBe(false);
  });
});
