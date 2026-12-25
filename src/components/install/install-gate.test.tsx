// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useHoldSetupGuide } from "@/lib/guide-hold";
import { goUrl } from "@/lib/url-state";

import { InstallGate, OPEN_INSTALL_GUIDE_EVENT } from "./install-gate";

/**
 * **게이트가 실제로 시트를 띄우는가.**
 *
 * ⚠️ 이 파일이 늦게 생겼다. 처음엔 시트의 *생김새*만 개발 서버에서 보고
 *    "확인했다"고 했는데, 정작 **뜨는가**는 아무도 안 봤다. 사장님이
 *    *"그냥 로그인되고 기록 화면으로 넘어가는데?"* 라고 물어서 드러났다.
 *    판정 함수(`install-prompt.test.ts`)가 통과해도 배선이 끊기면 아무것도 안 뜬다.
 */

const auth = vi.hoisted(() => ({
  state: {
    configured: true,
    loading: false,
    userId: null as string | null,
    error: null as string | null,
  },
}));
vi.mock("@/components/auth-provider", () => ({
  useAuth: () => auth.state,
}));

const identity = vi.hoisted(() => ({
  providers: ["kakao"] as string[],
  fail: false,
}));
vi.mock("@/lib/identity", () => ({
  hasLinkedIdentity: async () => {
    if (identity.fail) throw new Error("판단 불가");
    return identity.providers.length > 0;
  },
}));

const push = vi.hoisted(() => ({ offer: false, result: "subscribed", enable: vi.fn() }));
vi.mock("@/lib/push", () => ({
  shouldOfferPush: async () => push.offer,
  enablePush: push.enable,
  getPushStatus: async () => "not-subscribed",
}));

const nav = vi.hoisted(() => ({ pathname: "/record" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

const UA = {
  iosSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iosKakao:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.2.1",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
};

function setUA(ua: string) {
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    get: () => ua,
  });
}

function setStandalone(on: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (q: string) => ({ matches: on && q.includes("standalone"), media: q }),
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  auth.state.loading = false;
  auth.state.userId = "u1";
  identity.providers = ["kakao"];
  identity.fail = false;
  nav.pathname = "/record";
  push.offer = false;
  push.enable.mockReset().mockImplementation(async () => push.result);
  push.result = "subscribed";
  window.history.replaceState(null, "", "/record");
  setStandalone(false);
  setUA(UA.iosSafari);
});

afterEach(() => cleanup());

/** 시트가 떴는가 — 제목으로 확인한다 */
async function sheetTitle(): Promise<string | null> {
  try {
    const el = await screen.findByRole("dialog", {}, { timeout: 1500 });
    return el.getAttribute("aria-label");
  } catch {
    return null;
  }
}

describe("InstallGate — 뜨는가", () => {
  it("⚠️ 카카오 계정으로 로그인한 아이폰 사파리 사용자에게 설치 안내가 뜬다", async () => {
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });

  it("⚠️ 카톡 인앱에서는 사파리로 옮기라는 안내가 뜬다", async () => {
    setUA(UA.iosKakao);
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("이제 홈 화면에 놓을 차례예요");
  });

  it("익명 계정도 내 정보 탭에서 직접 열면 '먼저 로그인' 시트가 뜬다", async () => {
    identity.providers = [];
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();

    window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT));
    expect(await sheetTitle()).toBe("먼저 로그인해 주세요");
  });

  it("안드로이드에도 뜬다 (이벤트가 없으면 손으로 하는 안내)", async () => {
    setUA(UA.androidChrome);
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });

  /**
   * ⚠️⚠️ **회귀 테스트 (2026-08-22, 사장님 실기기 신고).**
   * *"설치 화면이 잠깐 떴다가 사라지고 기록화면으로 랜딩"* — 옛 코드는 시트를
   * **띄우는 순간** 세션 표식을 남겨서, 사용자가 버튼을 누르기 전에 페이지가
   * 한 번 더 로드되면 표식만 남고 시트는 영영 안 떴다.
   * 표식은 **사람이 봤다는 증거**여야 한다. 렌더는 증거가 아니다.
   */
  it("⚠️ 아무 버튼도 안 눌렀으면 페이지가 다시 로드돼도 또 뜬다", async () => {
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");

    cleanup(); // 페이지가 통째로 다시 로드된 상황 (sessionStorage는 남는다)

    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });
});

describe("InstallGate — 안 뜨는가 (부정 확인)", () => {
  /**
   * ⚠️⚠️ **회귀 (2026-10-11, Issue #2).** 08-22 판은 익명에게도 자동으로
   * '먼저 로그인'을 띄웠고, 그 시트가 신규 방문자의 첫 화면에서 **카카오·구글 버튼을
   * 통째로 덮었다.** 앱을 아직 못 본 사람에게는 아무것도 자동으로 띄우지 않는다.
   */
  it("⚠️ 익명 계정에는 자동으로 아무 시트도 뜨지 않는다 — 가입 버튼을 가리지 않는다", async () => {
    identity.providers = [];
    for (const ua of [UA.iosSafari, UA.iosKakao, UA.androidChrome]) {
      setUA(ua);
      render(<InstallGate />);
      expect(await sheetTitle()).toBeNull();
      cleanup();
    }
  }, 15_000);

  /**
   * ⚠️ 가입·로그인 화면에서는 신원이 붙어 있어도 띄우지 않는다. 인스타 인앱에서
   *    카카오를 붙이고 돌아오면 `linked && inapp-ios`라 탈출 안내가 **닉네임 입력칸을
   *    덮는다.** 가입을 끝낸 다음 화면에서 띄운다.
   */
  it("⚠️ 가입·로그인 화면에서는 뜨지 않고, 가입을 마친 화면에서 뜬다", async () => {
    setUA(UA.iosKakao);
    for (const path of ["/onboarding", "/login", "/auth/callback"]) {
      nav.pathname = path;
      render(<InstallGate />);
      expect(await sheetTitle()).toBeNull();
      cleanup();
    }

    nav.pathname = "/onboarding";
    const { rerender } = render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
    nav.pathname = "/record";
    rerender(<InstallGate />);
    expect(await sheetTitle()).toBe("이제 홈 화면에 놓을 차례예요");
  }, 15_000); // 부정 확인마다 1.5초를 기다린다

  it("이미 설치해서 쓰는 사람에게는 안 뜬다", async () => {
    setStandalone(true);
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  it("⚠️ 신원 판단이 실패하면 아무 말도 안 한다 — '모른다'는 '안 붙었다'가 아니다", async () => {
    // 여기서 '익명'으로 밀면 멀쩡히 로그인한 사람에게 "먼저 로그인하세요"라는
    // **틀린 말**을 하게 된다.
    identity.fail = true;
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  it("인증이 아직 로딩 중이면 기다린다", async () => {
    auth.state.loading = true;
    auth.state.userId = null;
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  it("사용자가 닫으면 같은 세션에서는 다시 안 뜬다", async () => {
    setUA(UA.iosKakao);
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("이제 홈 화면에 놓을 차례예요");

    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    cleanup();

    setUA(UA.iosKakao);
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  it("'다 했어요'를 누른 적이 있으면 새 세션에도 안 뜬다", async () => {
    localStorage.setItem(
      "gnd:install-offer",
      JSON.stringify({ dismissedAt: null, dismissCount: 0, done: true, v: 2 }),
    );
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  /**
   * ⚠️⚠️ 사장님이 갇혔던 자리 — "다 했어요"를 누르면 자동 안내가 영영 안 뜬다.
   * 내 정보 탭의 진입점이 그 문을 다시 연다.
   */
  it("⚠️ '다 했어요'로 막혀 있어도 내 정보 탭에서 직접 열면 뜬다", async () => {
    localStorage.setItem(
      "gnd:install-offer",
      JSON.stringify({ dismissedAt: null, dismissCount: 0, done: true, v: 2 }),
    );
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();

    window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT));
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });

  /**
   * ⚠️⚠️ **회귀 (2026-08-22, 사장님 실기기).**
   * *"처음은 성공해서 앱 깔았는데 다시 지우고 같은 절차 하니까 사파리에선 안내가
   * 안 뜨네?"* — 원인이 둘이었다. ① 첫 닫기에 7일 유예가 걸렸고 ② 세션 표식이
   * 사파리 탭에 며칠씩 살아남아 **유예가 지난 뒤에도** 막았다. 표식은 탈출
   * 안내에만 쓴다.
   */
  it("⚠️ 유예가 지나면 같은 탭이어도 다시 뜬다 — 세션 표식이 숨은 빗장이 되면 안 된다", async () => {
    const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;
    localStorage.setItem(
      "gnd:install-offer",
      JSON.stringify({
        dismissedAt: twoDaysAgo,
        dismissCount: 1,
        done: false,
        v: 2,
      }),
    );
    // 옛 코드가 남기던 표식 — 이게 있어도 막히면 안 된다
    sessionStorage.setItem("gnd:install:offer-shown", "1");

    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });

  it("유예 안이면 안 뜬다", async () => {
    localStorage.setItem(
      "gnd:install-offer",
      JSON.stringify({
        dismissedAt: Date.now(),
        dismissCount: 1,
        done: false,
        v: 2,
      }),
    );
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  /**
   * ⚠️⚠️ **회귀 (2026-08-22).** 닫기 처리를 `setVariant`의 갱신함수 안에 뒀더니
   * 한 번 닫았는데 `dismissCount`가 **2**가 됐다 — React는 갱신함수를 순수하다고
   * 보고 두 번 부를 수 있다. 유예가 두 배로 빨리 길어지고 중단 상한에도 절반
   * 만에 닿는다. 부수효과는 갱신함수 밖에 둔다.
   */
  it("⚠️ 한 번 닫으면 dismissCount는 정확히 1이다", async () => {
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");

    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const saved = JSON.parse(localStorage.getItem("gnd:install-offer") ?? "{}");
    expect(saved.dismissCount).toBe(1);
  });
});

/** 가입 → 알림 → 홈 화면 원큐 (2026-12-25 사용자 지시) */
describe("InstallGate — 알림 켜기를 이어 준다", () => {
  beforeEach(() => {
    push.offer = true;
  });

  it("안드로이드: 알림 켜기 → 켜면 바로 앱 설치 안내", async () => {
    setUA(UA.androidChrome);
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("알림을 켜 주세요");

    fireEvent.click(screen.getByRole("button", { name: "알림 켜기" }));
    expect(await screen.findByRole("dialog", { name: "홈 화면에 GND 놓기" })).not.toBeNull();
    expect(push.enable).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("알림을 켰어요");
  });

  it("안드로이드: 알림을 미뤄도 앱 설치 안내는 이어진다, 다음에 바로 또 묻지 않는다", async () => {
    setUA(UA.androidChrome);
    const first = render(<InstallGate />);
    await screen.findByRole("dialog", { name: "알림을 켜 주세요" });
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(await screen.findByRole("dialog", { name: "홈 화면에 GND 놓기" })).not.toBeNull();
    expect(push.enable).not.toHaveBeenCalled();

    first.unmount();
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });

  it("⚠️ 아이폰 사파리에서는 알림을 묻지 않는다 — 거기서는 켤 수가 없다", async () => {
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("홈 화면에 GND 놓기");
  });

  it("아이폰에 설치한 앱에서는 알림 켜기가 뜨고, 켜면 끝난다", async () => {
    setStandalone(true);
    render(<InstallGate />);
    expect(await sheetTitle()).toBe("알림을 켜 주세요");
    fireEvent.click(screen.getByRole("button", { name: "알림 켜기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toContain("준비 끝");
  });

  it("거절하면 어디서 다시 켜는지 말한다", async () => {
    setStandalone(true);
    push.result = "denied";
    render(<InstallGate />);
    fireEvent.click(await screen.findByRole("button", { name: "알림 켜기" }));
    expect((await screen.findByRole("status")).textContent).toContain("다시 켤 수 있어요");
  });

  it("홈 카드에서 '나중에'를 누른 사람에게는 묻지 않는다", async () => {
    setStandalone(true);
    localStorage.setItem("gnd-push-card-dismissed", "1");
    render(<InstallGate />);
    expect(await sheetTitle()).toBeNull();
  });

  it("⚠️ 가입 직후 목표 창이 떠 있는 동안에는 기다렸다가, 닫히면 뜬다", async () => {
    setUA(UA.androidChrome);
    nav.pathname = "/challenge";
    window.history.replaceState(null, "", "/challenge?open=c1&goal=joined");
    function Page({ sheet }: { sheet: boolean }) {
      useHoldSetupGuide(sheet);
      return <InstallGate />;
    }
    const { rerender } = render(<Page sheet={false} />);
    expect(await sheetTitle()).toBeNull(); // 주소만 보고도 기다린다

    window.history.replaceState(null, "", "/challenge?open=c1");
    rerender(<Page sheet />);
    expect(await sheetTitle()).toBeNull(); // 창이 열려 있다

    rerender(<Page sheet={false} />);
    expect(await sheetTitle()).toBe("알림을 켜 주세요");
  });

  /** 2026-12-25 화면 확인에서 발견 — Next는 화면을 그린 **다음에** 주소를 바꾼다 */
  it("⚠️ 화면이 먼저 바뀌고 주소가 늦게 바뀌어도 목표 창을 덮지 않는다", async () => {
    setUA(UA.androidChrome);
    nav.pathname = "/onboarding";
    const { rerender } = render(<InstallGate />);
    nav.pathname = "/challenge";
    rerender(<InstallGate />); // 이때 주소는 아직 옛것이다
    window.history.replaceState(null, "", "/challenge?open=c1&goal=joined");
    expect(await sheetTitle()).toBeNull();

    // 목표를 이미 정한 사람 — 창 없이 주소만 정리된다. 그때는 안내가 떠야 한다
    goUrl("/challenge?open=c1", "replace");
    expect(await sheetTitle()).toBe("알림을 켜 주세요");
  });
});
