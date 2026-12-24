// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  clearPendingChallengeInvite: vi.fn(),
  joinChallengeWithCode: vi.fn(),
  joinChallengeAsNewcomer: vi.fn(),
  isNotNewcomer: vi.fn(),
  saveOnboardingNotice: vi.fn(),
  peekPendingChallengeInvite: vi.fn(),
  /** 0091: 링크가 나른 초대자. 테스트가 이 값을 바꿔 통과를 확인한다 */
  pendingInviteBy: { value: null as string | null },
  clearPendingInvite: vi.fn(),
  createGroup: vi.fn(),
  peekPendingInvite: vi.fn(),
  redeemInviteCode: vi.fn(),
  upsertMyProfile: vi.fn(),
  updateMyCharacter: vi.fn(),
  recordSignupConsents: vi.fn(),
  getMyProfile: vi.fn(),
  getUserIdentities: vi.fn(),
  linkIdentity: vi.fn(),
  signInWithOAuth: vi.fn(),
}));

// ⚠️ `@/lib/identity`를 목으로 덮지 않는다. 이 화면이 **linkIdentity를 부르는가
//    signInWithOAuth를 부르는가**가 검사 대상이라, 그 모듈을 가리면 뒤바꿔도
//    통과한다. Supabase 경계만 막고 실제 identity.ts를 태운다.
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    auth: {
      getUserIdentities: mocks.getUserIdentities,
      linkIdentity: mocks.linkIdentity,
      signInWithOAuth: mocks.signInWithOAuth,
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/components/auth-provider", () => ({
  useAuth: () => ({
    userId: "fresh-user",
    loading: false,
    configured: true,
  }),
}));

// ⚠️ `isNotNewcomer`·`challengeJoinError`는 **실물을 쓴다.** 둘 다 순수 함수이고,
//    목으로 덮으면 "어떤 오류에 폴백하는가 / 어떤 오류에 사용자를 붙잡아 두는가"가
//    검사 대상에서 사라진다. Supabase를 타는 것만 목으로 막는다.
vi.mock("@/lib/challenge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/challenge")>()),
  clearPendingChallengeInvite: mocks.clearPendingChallengeInvite,
  joinChallengeWithCode: mocks.joinChallengeWithCode,
  joinChallengeAsNewcomer: mocks.joinChallengeAsNewcomer,
  saveOnboardingNotice: mocks.saveOnboardingNotice,
  peekPendingChallengeInvite: mocks.peekPendingChallengeInvite,
  // 0091: 새 이름 둘을 옛 목에서 **파생**시킨다. 각 테스트가
  //       `peekPendingChallengeInvite.mockReturnValue("GND-ABCDE")`로 표현하던
  //       의도를 그대로 두면서 새 호출부를 잇는다.
  peekPendingChallengeInviteDetail: () => {
    const c = mocks.peekPendingChallengeInvite();
    return c ? { code: c, by: mocks.pendingInviteBy.value } : null;
  },
  pendingChallengeInvitePath: () => {
    const c = mocks.peekPendingChallengeInvite();
    return c ? `/challenge?join=${encodeURIComponent(c)}` : null;
  },
}));

vi.mock("@/lib/crew", () => ({
  clearPendingInvite: mocks.clearPendingInvite,
  getMyProfile: mocks.getMyProfile,
  createGroup: mocks.createGroup,
  peekPendingInvite: mocks.peekPendingInvite,
  redeemInviteCode: mocks.redeemInviteCode,
  updateMyCharacter: mocks.updateMyCharacter,
  upsertMyProfile: mocks.upsertMyProfile,
}));

// 0155 동의 기록 — Supabase를 타므로 목으로 막는다(순서·실패 처리가 검사 대상)
vi.mock("@/lib/consents", () => ({ recordSignupConsents: mocks.recordSignupConsents }));

import OnboardingPage from "./page";

const ORIGINAL_FLAG = process.env.NEXT_PUBLIC_OAUTH_PROVIDERS;

/** STEP 01 랜딩을 그리고 「친구와 챌린지 시작하기」로 STEP 02(닉네임)까지 간다 (2026-12-01~) */
async function renderToNickname() {
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByRole("button", { name: "친구와 챌린지 시작하기" }));
  return screen.findByPlaceholderText("예: 스칼레또");
}

/** STEP 02에서 닉네임을 넣고 「다음」 → STEP 03(누구와 함께)까지 간다 */
async function renderToTogether(nick = "새사람") {
  fireEvent.change(await renderToNickname(), { target: { value: nick } });
  fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
  fireEvent.click(screen.getByRole("button", { name: /^다음/ }));
  await screen.findByRole("heading", { name: /누구와 함께\s*도전할까요\?/ });
}

/** 신원 없음 = 모드 1 (카카오·구글 화면) */
function noIdentities() {
  mocks.getUserIdentities.mockResolvedValue({
    data: { identities: [] },
    error: null,
  });
}
/** 신원 있음 = 모드 2 (제공자에서 돌아옴 → 닉네임만 받는다) */
function linkedIdentity() {
  mocks.getUserIdentities.mockResolvedValue({
    data: { identities: [{ provider: "kakao" }] },
    error: null,
  });
}

beforeEach(() => {
  mocks.recordSignupConsents.mockResolvedValue(undefined);
  // 0091: 테스트끼리 새지 않게 초대자를 매번 비운다
  mocks.pendingInviteBy.value = null;
  process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
  mocks.linkIdentity.mockResolvedValue({ data: {}, error: null });
  // 기본은 **신규**(프로필 없음)다. 이 화면의 정상 손님이 그쪽이다.
  mocks.getMyProfile.mockResolvedValue(null);
  noIdentities();
});

afterEach(() => {
  process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = ORIGINAL_FLAG;
});

/**
 * ⚠️⚠️ **2026-12-01 사용자 지시로 5단계가 됐다** ("스텝을 다음 내용으로 재구성").
 *    STEP 01 랜딩 → 02 닉네임 → 03 누구와 함께 → 04 캐릭터(건너뛰기 가능) → 고른 곳.
 *    결정: ① 닉네임 먼저, 카카오·구글은 **필요할 때**(친구 초대) ② 참여하기 = 챌린지 탭
 *    ③ 캐릭터는 STEP 03 다음 ④ 가입 흐름에 '개노답' 표현을 쓰지 않는다.
 *    근거와 화면: `lib/domain/brand-copy.ts`의 5단계 주석.
 *
 * (옛 판) 2026-10-11 "바로 시작" 보조 버튼, 2026-08-08 3차 결정 "카카오·구글 먼저".
 * 그 결정이 경고한 위험(다른 기기에서 같은 카카오로 먼저 가입하면 `identity_already_exists`)은
 * 그대로다 — 그래서 첫 운동 완료 화면이 연결을 권하고(`ProtectRecordsCard`), 친구 초대는
 * 연결해야만 열린다(0094).
 */
describe("OnboardingPage 처음 온 손님 — 5단계 (신원 없음)", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    mocks.linkIdentity.mockResolvedValue({ data: {}, error: null });
    mocks.upsertMyProfile.mockResolvedValue(undefined);
    mocks.updateMyCharacter.mockResolvedValue(undefined);
    noIdentities();
    mocks.peekPendingInvite.mockReturnValue(null);
    mocks.peekPendingChallengeInvite.mockReturnValue(null);
    localStorage.clear();
  });

  it("STEP 01 — 랜딩만 보이고, 카카오·구글은 묻지 않는다", async () => {
    render(<OnboardingPage />);

    await screen.findByRole("button", { name: "친구와 챌린지 시작하기" });
    expect(
      screen.getByRole("heading", { name: /혼자 하면 포기하지만,\s*친구한테 지기는 싫잖아\./ }),
    ).not.toBeNull();
    expect(screen.getByText("친구들과 30일 운동 챌린지에 도전하세요.")).not.toBeNull();
    for (const label of ["함께 도전", "실시간 경쟁", "나의 성장"]) {
      expect(screen.getByText(label)).not.toBeNull();
    }
    // 부정 확인 — 첫 화면에 가입 버튼·닉네임 칸·옛 제목이 없다
    expect(screen.queryByRole("button", { name: "카카오로 시작하기" })).toBeNull();
    expect(screen.queryByPlaceholderText("예: 스칼레또")).toBeNull();
    expect(screen.queryByText("더 나은 나를 만든다")).toBeNull();
    // 로그인 문 — 세션이 끊긴 기존 사용자의 탈출구
    expect(screen.getByRole("link", { name: "이미 계정이 있나요? 로그인" })).not.toBeNull();
  });

  it("STEP 02 — 닉네임만 받는다. 캐릭터·이모지·주간목표·'개노답'이 없다", async () => {
    await renderToNickname();

    expect(screen.getByRole("heading", { name: /함께 도전할\s*당신을 소개해주세요\./ })).not.toBeNull();
    expect(screen.getByText("STEP 01 / 02")).not.toBeNull();
    expect(screen.getByText("카카오·구글 계정은 나중에 연결할 수 있어요.")).not.toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText("프로필 사진")).toBeNull();
    expect(screen.queryByText("주간 운동 목표")).toBeNull();
    expect(screen.queryByText(/개노답/)).toBeNull();
    expect(screen.getByRole("link", { name: "이미 계정이 있나요? 로그인" })).not.toBeNull();
  });

  it("STEP 02 — 「다음」은 가입만 한다(제공자로 떠나지 않는다). 캐릭터는 저장하지 않는다", async () => {
    await renderToTogether("구경꾼");

    expect(mocks.upsertMyProfile).toHaveBeenCalledWith({
      id: "fresh-user",
      nickname: "구경꾼",
      avatar_url: "🧔",
      weekly_goal: 3,
    });
    expect(mocks.linkIdentity).not.toHaveBeenCalled();
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
    // 아직 떠나지 않는다 — STEP 03이 남았다
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByText("STEP 02 / 02")).not.toBeNull();
  });

  it("STEP 02 — 닉네임이 비면 막는다", async () => {
    await renderToNickname();
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));
    expect(await screen.findByText("닉네임을 입력해주세요")).not.toBeNull();
    expect(mocks.upsertMyProfile).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ 0094 — 익명 계정은 초대 링크·챌린지 방을 못 만든다. 그대로 챌린지 화면으로 보내면
   *    거기서 `permanent_account_required`로 막혀 사용자는 방금 고른 일이 왜 안 되는지 모른다.
   */
  it("STEP 03 — 「친구 초대하기」는 신원이 없으면 그 자리에서 카카오·구글 연결을 권한다", async () => {
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /친구 초대하기/ }));

    expect(await screen.findByText(/친구를 초대하려면 카카오·구글 연결이 필요해요/)).not.toBeNull();
    expect(screen.queryByText("YOUR EVOLUTION BEGINS")).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("STEP 03 — 연결 버튼은 linkIdentity를 부르고, 돌아와서 챌린지 만들기로 가게 맡겨 둔다", async () => {
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /친구 초대하기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "카카오로 연결하기" }));

    await waitFor(() => expect(mocks.linkIdentity).toHaveBeenCalledTimes(1));
    expect(mocks.linkIdentity.mock.calls[0][0].provider).toBe("kakao");
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
    // ⚠️ 떠나는 중에 지우면 안 된다 — 성공했으면 값이 남아 있어야 한다
    await waitFor(() => expect(localStorage.getItem("gnd.onboarding-return")).toBe("/challenge?create=1"));
  });

  it("STEP 03 — 연결이 실패하면 맡겨 둔 값을 치운다(나중의 연결을 가로채지 않게)", async () => {
    mocks.linkIdentity.mockResolvedValue({ data: null, error: new Error("boom") });
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /친구 초대하기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "카카오로 연결하기" }));

    await waitFor(() => expect(mocks.linkIdentity).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(localStorage.getItem("gnd.onboarding-return")).toBeNull());
  });

  it("⚠️ 인스타 인앱에서는 연결 안내에 구글 대신 안내 문구가 뜨고 카카오는 남는다", async () => {
    const original = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () =>
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22H31 Instagram 450.0.0.0.0",
    });
    try {
      await renderToTogether();
      fireEvent.click(screen.getByRole("button", { name: /친구 초대하기/ }));
      await screen.findByRole("button", { name: "카카오로 연결하기" });
      expect(screen.queryByRole("button", { name: "구글로 연결하기" })).toBeNull();
      expect(screen.getByText(/구글 로그인은 인스타·카톡 같은 앱 안 화면에서는 막혀 있어요/)).not.toBeNull();
    } finally {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        get: () => original,
      });
    }
  });

  it("STEP 03 → 04 — 「혼자 먼저」 → 캐릭터 하루 저장 → 기록 화면", async () => {
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /혼자 먼저 시작하기/ }));

    await screen.findByText("YOUR EVOLUTION BEGINS");
    expect(screen.getByRole("heading", { name: /운동할수록\s*또 다른 내가 성장한다\./ })).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "나의 캐릭터 선택하기" }));
    // 기본은 무쇠(남성) — DB 기본값과 같다
    expect(screen.getByRole("radio", { name: /무쇠/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /하루/ }));
    fireEvent.click(screen.getByRole("button", { name: /이 캐릭터로 시작하기/ }));

    await waitFor(() => expect(mocks.updateMyCharacter).toHaveBeenCalledWith("fresh-user", "female"));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/record"));
  });

  it("STEP 04 — 통통한 몸에서 시작하기를 고르면 캐릭터와 함께 저장한다 (0167)", async () => {
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /혼자 먼저 시작하기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "나의 캐릭터 선택하기" }));
    expect(screen.getByRole("radio", { name: "마른 몸" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "통통한 몸" }));
    fireEvent.click(screen.getByRole("radio", { name: /하루/ }));
    expect(screen.getByRole("radio", { name: "통통한 몸" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /이 캐릭터로 시작하기/ }));

    await waitFor(() => expect(mocks.updateMyCharacter).toHaveBeenCalledWith("fresh-user", "female_heavy"));
  });

  it("STEP 04 — 「나중에 선택하기」는 저장하지 않고 고른 곳(챌린지 참여 → 챌린지 탭)으로 간다", async () => {
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /챌린지 참여하기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "나중에 선택하기" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/challenge"));
    expect(mocks.updateMyCharacter).not.toHaveBeenCalled();
  });

  it("STEP 04 — 캐릭터 저장이 실패하면 떠나지 않고 다시 누르게 한다", async () => {
    mocks.updateMyCharacter.mockRejectedValue(new Error("network"));
    await renderToTogether();
    fireEvent.click(screen.getByRole("button", { name: /혼자 먼저 시작하기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "나의 캐릭터 선택하기" }));
    fireEvent.click(screen.getByRole("button", { name: /이 캐릭터로 시작하기/ }));

    expect(await screen.findByText(/캐릭터를 저장하지 못했어요/)).not.toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ 비상구. 플래그를 끄면(카카오 장애·설정 사고) 제공자가 0개가 된다. 그때도 닉네임
   * 경로가 살아 있어야 **신규 가입이 0이 되지 않는다.**
   */
  it("제공자가 하나도 없으면 닉네임 입력이 바로 뜬다", async () => {
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "";
    render(<OnboardingPage />);

    await screen.findByPlaceholderText("예: 스칼레또");
    expect(screen.queryByRole("button", { name: "카카오로 시작하기" })).toBeNull();
    // 연결할 곳이 없으니 "나중에 연결" 약속도 하지 않는다
    expect(screen.queryByText("카카오·구글 계정은 나중에 연결할 수 있어요.")).toBeNull();
  });
});

describe("OnboardingPage 모드 2 — 제공자에서 돌아옴 (신원 있음)", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    linkedIdentity();
    mocks.peekPendingInvite.mockReturnValue(null);
    mocks.peekPendingChallengeInvite.mockReturnValue(null);
    mocks.upsertMyProfile.mockResolvedValue(undefined);
  });

  it("닉네임만 받고 주 버튼을 다시 보여주지 않는다", async () => {
    render(<OnboardingPage />);

    await screen.findByPlaceholderText("예: 스칼레또");
    // 2026-12-01 STEP 02 문구. 옛 `개노답 챌린지 시작!`이 돌아오면 여기서 잡힌다.
    expect(screen.getByRole("heading", { name: /당신을 소개해주세요\./ })).not.toBeNull();
    expect(screen.queryByText(/개노답/)).toBeNull();
    // 이미 연결했으니 "나중에 연결" 문구가 없다
    expect(screen.queryByText("카카오·구글 계정은 나중에 연결할 수 있어요.")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "카카오로 시작하기" }),
    ).toBeNull();
  });

  /** 컬럼이 not null이라 기본값을 반드시 넣는다. 바꾸는 자리는 프로필 편집 시트다. */
  it("이모지·주간목표는 기본값으로 저장한다", async () => {
    render(<OnboardingPage />);
    fireEvent.change(await screen.findByPlaceholderText("예: 스칼레또"), {
      target: { value: "새사람" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));

    await waitFor(() =>
      expect(mocks.upsertMyProfile).toHaveBeenCalledWith({
        id: "fresh-user",
        nickname: "새사람",
        avatar_url: "🧔",
        weekly_goal: 3,
      }),
    );
  });
});

describe("OnboardingPage 챌린지 초대 모드", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    noIdentities();
    mocks.peekPendingInvite.mockReturnValue(null);
    mocks.peekPendingChallengeInvite.mockReturnValue("GND-ABCDE");
    mocks.upsertMyProfile.mockResolvedValue(undefined);
    // 기본은 **신입 경로**다 — 온보딩을 지나는 사람은 방금 프로필을 만든 사람이라
    // 서버(0063)가 신입으로 판정하는 것이 정상 흐름이다.
    mocks.joinChallengeAsNewcomer.mockResolvedValue({
      challengeId: "challenge-1",
      challengeName: "테스트 챌린지",
      crewLinked: 1,
      hostNickname: "방장형",
    });
    mocks.joinChallengeWithCode.mockResolvedValue({
      challengeId: "challenge-1",
      challengeName: "테스트 챌린지",
      crewLinked: 0,
    });
  });

  afterEach(() => cleanup());

  /**
   * ⚠️⚠️ **초대로 와도 카카오·구글이 먼저다** (사용자 지시 2026-08-08 —
   * *"모든 유저는 카카오/구글 회원 가입 > 닉네임 세팅하기 > 홈 or 챌린지"*).
   *
   * 옛 동작은 초대면 이 단계를 건너뛰고 닉네임만 물었다. 그러면 초대로 들어온
   * 사람이 **소셜 신원 0개짜리 브라우저 전용 계정**을 쥐게 된다 — 브라우저를
   * 지우면 기록이 사라지는, 배치 3이 없애려던 그 상태다. 되살리지 마라.
   */
  it("⚠️ 챌린지 초대에는 '바로 시작'이 없다 — 여러 주짜리 경쟁이라 계정이 먼저다 (2026-10-11 사용자 결정)", async () => {
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "카카오로 시작하기" });
    expect(
      screen.queryByRole("button", { name: /닉네임만 정하고 바로 시작/ }),
    ).toBeNull();
  });

  it("신원이 없으면 초대로 와도 카카오·구글을 먼저 보여준다", async () => {
    render(<OnboardingPage />);

    expect(
      await screen.findByRole("button", { name: "카카오로 시작하기" }),
    ).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "구글로 시작하기" }),
    ).not.toBeNull();
    // 아직 닉네임을 묻지 않는다 — 제공자로 떠나면 입력값이 사라진다.
    expect(screen.queryByPlaceholderText("예: 스칼레또")).toBeNull();
    // ⚠️ 로그인 문을 숨기지 마라. 기존 사용자가 새 기기에서 챌린지 링크를 타면
    //    카카오를 눌러도 `identity_already_exists`로 막히므로 여기가 유일한 길이다.
    expect(screen.getByRole("link", { name: "이미 계정이 있나요? 로그인" })).not.toBeNull();
    // 2026-12-01 랜딩 — 초대로 온 사람은 연두 버튼 없이 **처음부터 펼쳐져** 있다
    expect(screen.getByRole("heading", { name: /혼자 하면 포기하지만,/ })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "친구와 챌린지 시작하기" })).toBeNull();
    expect(screen.queryByText("게임에 참가하시겠습니까?")).toBeNull();
  });

  it("제공자에서 돌아오면 닉네임과 챌린지 참가 버튼을 보여준다", async () => {
    linkedIdentity();
    render(<OnboardingPage />);

    expect(await screen.findByPlaceholderText("예: 스칼레또")).not.toBeNull();
    // 초대로 온 사람은 이 화면에서 끝난다 — 없는 2단계를 약속하지 않는다
    expect(screen.queryByText("STEP 01 / 02")).toBeNull();
    expect(
      screen.getByRole("button", { name: "챌린지 참가하기" }),
    ).not.toBeNull();
    expect(screen.queryByText("프로필 사진")).toBeNull();
    expect(screen.queryByText("주간 운동 목표")).toBeNull();
    // 이미 신원을 붙였으니 주 버튼을 다시 보여주지 않는다.
    expect(
      screen.queryByRole("button", { name: "카카오로 시작하기" }),
    ).toBeNull();
    expect(screen.queryByText("크루에 들어가요")).toBeNull();
  });

  async function submitNickname(nick = "새참가자") {
    linkedIdentity();
    render(<OnboardingPage />);
    fireEvent.change(
      await screen.findByPlaceholderText("예: 스칼레또"),
      { target: { value: nick } },
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "챌린지 참가하기" }),
    );
  }

  /**
   * 0091: 인자가 **둘**이 됐다 — 코드와 **초대자**.
   *
   * ⚠️ 초대자를 안 넘기면 서버가 방장 폴백을 쓴다. 참가자가 뿌린 링크로 온
   *    신입이 **부른 사람 대신 모르는 방장과** 친구가 되는 그 버그다.
   *    여기 목은 초대자 없는 링크(`by` 없음)를 흉내 내므로 null이 맞다.
   */
  /**
   * ⚠️ 이게 0091의 핵심이다. 참가자가 뿌린 링크(`?join=CODE&by=<id>`)로 온
   *    신입은 **부른 사람**과 친구가 돼야 한다. 이 인자가 끊기면 서버가 방장
   *    폴백을 쓰는데, 화면은 "나와 친구가 돼요"라고 말한 뒤라 거짓말이 된다.
   *    (서버가 "그 방의 참가자인가"를 다시 검증하므로 위조는 못 한다.)
   */
  it("링크가 나른 초대자가 참가 RPC까지 전달된다", async () => {
    mocks.pendingInviteBy.value = "inviter-1";
    await submitNickname();
    await waitFor(() =>
      expect(mocks.joinChallengeAsNewcomer).toHaveBeenCalledWith(
        "GND-ABCDE",
        "inviter-1",
      ),
    );
  });

  it("신입은 초대자(없으면 방장)와 친구까지 맺고 챌린지 화면으로 이동한다", async () => {
    await submitNickname();

    await waitFor(() =>
      expect(mocks.joinChallengeAsNewcomer).toHaveBeenCalledWith(
        "GND-ABCDE",
        null,
      ),
    );
    expect(mocks.upsertMyProfile).toHaveBeenCalledWith({
      id: "fresh-user",
      nickname: "새참가자",
      avatar_url: "🧔",
      weekly_goal: 3,
      // 2026-12-01 — 캐릭터는 가입에서 정하지 않는다(DB 기본 male, 내 정보에서 변경)
    });
    // 신입이 성공했으면 폴백은 부르지 않는다 — 두 번 참가시키면 안 된다.
    expect(mocks.joinChallengeWithCode).not.toHaveBeenCalled();
    // 참가와 친구 연결이 **동시에** 일어났으므로 화면이 둘 다 말해야 한다.
    // 방장 닉네임이 빠지면 "누구랑 친구가 됐는지" 알 수 없다.
    const notice = mocks.saveOnboardingNotice.mock.calls[0]?.[0] as string;
    expect(notice).toContain("방장형");
    expect(notice).toContain("테스트 챌린지");
    expect(mocks.clearPendingChallengeInvite).toHaveBeenCalledOnce();
    // ⚠️ 링크를 만든 **그 챌린지**로 보낸다. `/challenge`만 열면 대표 챌린지가
    //    잡혀 초대받은 사람이 엉뚱한 방을 본다(챌린지를 여러 개 만들 수 있다).
    //    ⚠️ `?join=`으로 넘기지 마라 — 챌린지 화면이 참가를 한 번 더 시도한다.
    //    `&goal=joined`(2026-09-18) — 참가 직후 목표 설정을 바로 연다.
    expect(mocks.replace).toHaveBeenCalledWith("/challenge?open=challenge-1&goal=joined");
    expect(
      mocks.upsertMyProfile.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mocks.joinChallengeAsNewcomer.mock.invocationCallOrder[0],
    );
  });

  it("신입이 아니면 joinChallengeWithCode로 폴백해 참가는 시킨다", async () => {
    // ⚠️ 이 폴백이 없으면 **기존 사용자가 챌린지 링크로 아예 못 들어간다**
    // (세션이 끊겨 온보딩으로 떨어진 사람 등). 인수인계서 §8-4.
    mocks.joinChallengeAsNewcomer.mockRejectedValue(
      new Error("not_newcomer"),
    );
    await submitNickname("기존사용자");

    await waitFor(() =>
      expect(mocks.joinChallengeWithCode).toHaveBeenCalledWith(
        "GND-ABCDE",
      ),
    );
    expect(mocks.replace).toHaveBeenCalledWith("/challenge?open=challenge-1&goal=joined");
    // 친구를 안 맺었으므로 방장 이름을 말하면 거짓말이 된다.
    const notice = mocks.saveOnboardingNotice.mock.calls[0]?.[0] as string;
    expect(notice).toContain("테스트 챌린지");
    expect(notice).not.toContain("친구가 됐어요");
  });

  /**
   * ⚠️⚠️ 2026-08-08까지 이 화면은 서버 오류를 `catch {}`로 버리고
   * `초대 링크를 다시 확인해 주세요` 한 줄만 보여줬다. 실측한 실패는 셋이었다 —
   * `invalid_invite_code` · `invalid_status:cancelled` · `invalid_status:active`.
   * **링크가 멀쩡한데 링크를 의심하게 만들어** 사용자가 실제로 시간을 썼다.
   * 원인별 문구를 지우고 한 줄로 되돌리지 마라.
   */
  it.each([
    ["invalid_invite_code", /초대 링크가 만료됐거나 잘못됐어요/],
    ["invalid_status:active", /이미 시작해서 참가가 닫혔어요/],
    ["invalid_status:cancelled", /취소된 챌린지예요/],
    ["already_joined", /이미 참가한 챌린지예요/],
  ])("%s면 이유를 말하고 랜딩(기록)으로 보낸다 (갇히지 않는다)", async (code, text) => {
    mocks.joinChallengeAsNewcomer.mockRejectedValue(new Error(code));
    await submitNickname();

    // ⚠️ 되돌릴 수 없는 실패다. 가입은 이미 끝났으므로 화면에 붙잡아 두면
    //    사용자가 갇힌다 — `/onboarding`은 `(tabs)` 밖이라 OnboardingGate가
    //    없어서 새로고침해도 못 나간다.
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/record"));
    expect(mocks.saveOnboardingNotice.mock.calls[0]?.[0]).toMatch(text);
    // ⚠️ 코드도 지운다. 남기면 이 브라우저의 **다음 가입**까지 오염된다.
    expect(mocks.clearPendingChallengeInvite).toHaveBeenCalledOnce();
    // 폴백이 모든 오류를 삼키면 틀린 코드로도 참가를 시도하게 된다.
    expect(mocks.joinChallengeWithCode).not.toHaveBeenCalled();
  });

  it("원인을 모르는 실패는 코드를 남기고 다시 시도하게 한다", async () => {
    // 네트워크 등 일시적 실패까지 코드를 지우면 되살릴 수 없는 링크가 된다.
    mocks.joinChallengeAsNewcomer.mockRejectedValue(new Error("network down"));
    await submitNickname();

    await screen.findByText(/챌린지에 참가하지 못했어요 \(network down\)/);
    expect(mocks.clearPendingChallengeInvite).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "챌린지 참가하기" }),
    ).not.toBeNull();
  });
});

describe("OnboardingPage 친구 초대 링크 모드", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    noIdentities();
    // 챌린지가 아니라 **친구** 초대 링크로 들어온 사람 (`/invite/<코드>`가 보관).
    mocks.peekPendingChallengeInvite.mockReturnValue(null);
    mocks.peekPendingInvite.mockReturnValue("GND-7FDVC");
    mocks.upsertMyProfile.mockResolvedValue(undefined);
    mocks.redeemInviteCode.mockResolvedValue({
      kind: "friend",
      nickname: "낭만송곳니",
      alreadyFriends: false,
    });
  });

  afterEach(() => cleanup());

  async function finishProfile() {
    linkedIdentity();
    render(<OnboardingPage />);
    fireEvent.change(
      await screen.findByPlaceholderText("예: 스칼레또"),
      { target: { value: "새친구" } },
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));
  }

  /**
   * 2026-12-01 — 친구 초대도 **닉네임 먼저**다(사용자 결정 "필요할 때 연결"). 친구 수락
   * (`accept_friend_invite`)은 0094가 익명에게 열어 둔 것이라 연결 없이 끝난다.
   * ⚠️ 챌린지 초대는 다르다(계정 먼저) — 위 챌린지 초대 describe.
   */
  it("신원이 없으면 친구 초대도 랜딩 → 닉네임이다 (카카오·구글을 먼저 묻지 않는다)", async () => {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole("button", { name: "친구와 챌린지 시작하기" }));
    expect(await screen.findByPlaceholderText("예: 스칼레또")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "카카오로 시작하기" })).toBeNull();
    // 초대로 온 사람은 STEP 02에서 끝난다 — 진행 표시가 없다
    expect(screen.queryByText("STEP 01 / 02")).toBeNull();
  });

  /**
   * ⚠️⚠️ **마운트에서 `clearPendingInvite()`를 부르지 마라.** 2026-08-08까지
   * 그랬는데, 초대로 온 사람도 카카오·구글을 거치게 되면서 치명적이 됐다 —
   * 제공자로 떠났다 돌아오면 화면이 다시 마운트되고, 그때는 코드가 이미 지워져
   * 있어 **친구 초대 링크가 통째로 증발한다.** 다 쓴 뒤에만 지운다.
   */
  it("코드를 다 쓰기 전에는 지우지 않는다 (제공자 왕복에서 살아남아야 한다)", async () => {
    linkedIdentity();
    render(<OnboardingPage />);
    await screen.findByPlaceholderText("예: 스칼레또");
    expect(mocks.clearPendingInvite).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ 0061 전에는 이 링크가 그룹 합류였고 마지막 화면이 "크루 참여 완료!"였다.
   * 이제 맺어지는 것은 **친구**다 — 크루 이름을 말하면 화면이 거짓말을 한다
   * (들어간 그룹이 없다).
   */
  it("친구를 맺으면 상대 닉네임을 말하고 크루 이름은 말하지 않는다", async () => {
    await finishProfile();

    await screen.findByRole("heading", { name: "친구가 됐어요!" });
    expect(mocks.redeemInviteCode).toHaveBeenCalledWith("GND-7FDVC");
    expect(screen.getByText(/낭만송곳니/)).not.toBeNull();
    expect(screen.queryByText(/크루 참여 완료/)).toBeNull();
    expect(screen.queryByText(/의 개노답 챌린지에 함께해요/)).toBeNull();
    // 다 썼으므로 이제 지운다 — 안 지우면 다음 가입이 같은 코드를 또 쓴다.
    expect(mocks.clearPendingInvite).toHaveBeenCalledOnce();
  });

  it("이미 친구였으면 그렇게 말한다", async () => {
    mocks.redeemInviteCode.mockResolvedValue({
      kind: "friend",
      nickname: "낭만송곳니",
      alreadyFriends: true,
    });
    await finishProfile();

    await screen.findByRole("heading", { name: "이미 친구예요" });
    expect(screen.queryByRole("heading", { name: "친구가 됐어요!" })).toBeNull();
  });

  /** 옛 그룹 코드 링크(카카오톡에 뿌려진 것)는 여전히 그룹 합류로 끝난다 */
  it("옛 그룹 코드로 들어오면 크루 참여 완료로 끝난다", async () => {
    mocks.redeemInviteCode.mockResolvedValue({
      kind: "group",
      groupName: "불꽃 크루",
    });
    await finishProfile();

    await screen.findByRole("heading", { name: "크루 참여 완료!" });
    expect(screen.getByText(/불꽃 크루/)).not.toBeNull();
  });

  /**
   * ⚠️ 코드가 죽었다고 앱에 못 들어오게 막으면 안 된다. 2026-08-08에 코드 손입력
   * 화면을 지웠으므로(사용자 지시) **랜딩(기록)으로 보낸다** — 가입은 이미 끝났고,
   * 프로필이 생긴 뒤에는 같은 링크를 다시 눌렀을 때 `/invite/[code]`가 바로
   * 친구를 맺어 주므로 되돌릴 수 있다.
   */
  it("코드가 죽었어도 갇히지 않고 랜딩(기록)으로 보낸다", async () => {
    mocks.redeemInviteCode.mockRejectedValue(new Error("invalid_invite_code"));
    await finishProfile();

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/record"));
  });
});

/**
 * ⚠️⚠️ D8 (2026-08-09). 이 화면은 `(tabs)` 밖이라 `OnboardingGate`가 없다.
 * 그래서 프로필이 있는 사람이 주소를 치거나 링크를 타고 들어와도 그냥 열렸고,
 * 신원이 이미 붙어 있으니 **닉네임 칸**이 떴다. 거기서 저장하면
 * `upsertMyProfile`이 `nickname`뿐 아니라 **`avatar_url`·`weekly_goal`·`timezone`
 * 까지 기본값으로 덮어쓴다**(`crew.ts:23`) — 이모지와 주간 목표가 조용히
 * 초기화된다. 공지에 온보딩 링크를 넣지 못한 이유가 이것이었다.
 */
describe("온보딩 — 이미 가입한 사람은 머물지 않는다 (D8)", () => {
  // ⚠️ `cleanup()`을 빼지 마라. 이 파일의 다른 describe들과 같다 — 없으면 앞
  //    테스트가 그린 닉네임 칸이 DOM에 남아, 뒤 테스트의 조회가 여러 개를 만나
  //    엉뚱하게 실패한다(실제로 그렇게 한 번 깨졌다).
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    mocks.peekPendingInvite.mockReturnValue(null);
    mocks.peekPendingChallengeInvite.mockReturnValue(null);
    linkedIdentity();
  });

  it("프로필이 이미 있으면 랜딩(기록)으로 보낸다", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", nickname: "오뎅끼데스까" });
    render(<OnboardingPage />);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/record"));
  });

  /**
   * ⚠️ 프로필을 덮어쓸 기회 자체를 주면 안 된다. "저장을 눌러도 안 바뀐다"가
   * 아니라 **저장 버튼에 닿지 못한다**가 이 수정의 계약이다.
   */
  it("프로필이 이미 있으면 upsert가 한 번도 불리지 않는다", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", nickname: "오뎅끼데스까" });
    render(<OnboardingPage />);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
    expect(mocks.upsertMyProfile).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ 챌린지 초대를 들고 온 기존 사용자를 홈에 떨어뜨리면 초대가 조용히
   * 사라진다. `/auth/callback`과 같은 규칙으로 그 챌린지까지 데려간다.
   */
  it("챌린지 초대를 들고 있으면 그 챌린지로 이어 보낸다", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", nickname: "오뎅끼데스까" });
    mocks.peekPendingChallengeInvite.mockReturnValue("GND-ABCDE");
    render(<OnboardingPage />);

    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith("/challenge?join=GND-ABCDE"),
    );
  });

  /**
   * ⚠️ 조회 실패로 기존 사용자를 잘못 튕기는 쪽이, 신규 사용자가 온보딩을 한 번
   * 늦게 보는 것보다 훨씬 나쁘다 — `OnboardingGate`가 같은 선택을 한다.
   */
  it("프로필 조회가 실패하면 보내지 않는다 (신규 가입을 막지 않는다)", async () => {
    mocks.getMyProfile.mockRejectedValue(new Error("network"));
    render(<OnboardingPage />);

    await screen.findByPlaceholderText("예: 스칼레또");
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

/**
 * 2026-12-02 — STEP 02에서 **만 14세 이상 확인**과 **처리방침 안내**를 받고, 그 사실을
 * `user_consents`(0155)에 남긴 뒤에만 프로필을 만든다.
 * 계획: docs/superpowers/plans/2026-12-02-onboarding-privacy-consent.md (Task A4)
 */
describe("STEP 02 — 만 14세 확인과 처리방침 안내 (2026-12-02)", () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    noIdentities();
    mocks.peekPendingInvite.mockReturnValue(null);
    mocks.peekPendingChallengeInvite.mockReturnValue(null);
    mocks.upsertMyProfile.mockResolvedValue(undefined);
    mocks.recordSignupConsents.mockResolvedValue(undefined);
  });

  it("체크 없이 「다음」을 누르면 저장하지 않고 이유를 말한다 (버튼은 막지 않는다 — 토스 방식)", async () => {
    fireEvent.change(await renderToNickname(), { target: { value: "새사람" } });
    const next = screen.getByRole("button", { name: /^다음/ });
    expect(next.hasAttribute("disabled")).toBe(false);
    fireEvent.click(next);
    expect(await screen.findByText("만 14세 이상인지 확인해 주세요.")).not.toBeNull();
    expect(mocks.recordSignupConsents).not.toHaveBeenCalled();
    expect(mocks.upsertMyProfile).not.toHaveBeenCalled();
  });

  it("체크하면 안내가 사라지고, 동의를 먼저 기록한 뒤 프로필을 만든다", async () => {
    const order: string[] = [];
    mocks.recordSignupConsents.mockImplementation(async () => void order.push("consent"));
    mocks.upsertMyProfile.mockImplementation(async () => void order.push("profile"));
    fireEvent.change(await renderToNickname(), { target: { value: "새사람" } });
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));
    await screen.findByText("만 14세 이상인지 확인해 주세요.");
    fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
    expect(screen.queryByText("만 14세 이상인지 확인해 주세요.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));

    await screen.findByRole("heading", { name: /누구와 함께\s*도전할까요\?/ });
    expect(mocks.recordSignupConsents).toHaveBeenCalledWith("fresh-user");
    expect(order).toEqual(["consent", "profile"]);
  });

  it("동의 기록이 실패하면 프로필을 만들지 않는다 — 근거 없는 계정을 만들지 않는다", async () => {
    mocks.recordSignupConsents.mockRejectedValue(new Error("network"));
    fireEvent.change(await renderToNickname(), { target: { value: "새사람" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));

    expect(await screen.findByText(/저장하지 못했어요/)).not.toBeNull();
    expect(mocks.upsertMyProfile).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("처리방침 링크는 새 창으로 열린다 — 입력하던 닉네임이 사라지지 않게", async () => {
    await renderToNickname();
    const link = screen.getByRole("link", { name: "개인정보 처리방침 보기" });
    expect(link.getAttribute("href")).toBe("/privacy");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("챌린지 초대로 온 사람도 같은 확인을 거친다", async () => {
    mocks.peekPendingChallengeInvite.mockReturnValue("GND-ABCDE");
    linkedIdentity();
    mocks.joinChallengeAsNewcomer.mockResolvedValue({
      challengeId: "challenge-1",
      challengeName: "테스트 챌린지",
      crewLinked: 0,
    });
    render(<OnboardingPage />);
    fireEvent.change(await screen.findByPlaceholderText("예: 스칼레또"), { target: { value: "초대손님" } });
    fireEvent.click(screen.getByRole("button", { name: "챌린지 참가하기" }));
    expect(await screen.findByText("만 14세 이상인지 확인해 주세요.")).not.toBeNull();
    expect(mocks.joinChallengeAsNewcomer).not.toHaveBeenCalled();
  });
});
