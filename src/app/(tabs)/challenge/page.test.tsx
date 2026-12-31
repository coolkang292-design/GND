// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyChallenge } from "@/lib/challenge";

const mocks = vi.hoisted(() => ({
  getMyGroups: vi.fn(),
  getMyProfile: vi.fn(),
  getMyChallenges: vi.fn(),
  getChallengeParticipantProfiles: vi.fn(),
  getChallengeGoals: vi.fn(),
  getChallengeApprovals: vi.fn(),
  getPeriodStatsByUser: vi.fn(),
  getMyPreviousGoals: vi.fn(),
  joinChallengeWithCode: vi.fn(),
  savePendingChallengeInvite: vi.fn(),
  clearPendingChallengeInvite: vi.fn(),
  getCompletedSessions: vi.fn(),
  getCrewProfiles: vi.fn(),
  rpc: vi.fn(),
}));

// 둘러보기(피드 모집 목록 재사용)가 `useRouter`를 부른다 — 테스트에는 앱 라우터가 없다
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/auth-provider", () => ({
  useAuth: () => ({
    userId: "old-user",
    loading: false,
    configured: true,
    error: null,
  }),
}));

vi.mock("@/lib/crew", () => ({
  getMyGroups: mocks.getMyGroups,
  getMyProfile: mocks.getMyProfile,
  getCrewProfiles: mocks.getCrewProfiles,
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({ rpc: mocks.rpc }),
}));

vi.mock("@/lib/challenge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/challenge")>();
  return {
    ...actual,
    getMyChallenges: mocks.getMyChallenges,
    getChallengeParticipantProfiles: mocks.getChallengeParticipantProfiles,
    getChallengeGoals: mocks.getChallengeGoals,
    getChallengeApprovals: mocks.getChallengeApprovals,
    /*
      2026-10-07: 페이지가 행을 한 번 받아(`getChallengePeriodSessions`) 직접 접는다
      (`foldPeriodStats`) — 결과·경쟁 화면이 같은 행을 쓰게. 테스트는 여전히 '사람별 실적 Map'을
      주는 편이 읽기 쉬워서, 행 자리에 그 Map을 실어 보내고 접기에서 꺼낸다.
      `getPeriodStatsByUser` 목은 그 Map을 만드는 자리로만 남았다.
    */
    getChallengePeriodSessions: async (challengeId: string) => [
      { __stats: await mocks.getPeriodStatsByUser(challengeId) },
    ],
    foldPeriodStats: (rows: { __stats?: unknown }[]) => rows[0]?.__stats ?? new Map(),
    getMyPreviousGoals: mocks.getMyPreviousGoals,
    joinChallengeWithCode: mocks.joinChallengeWithCode,
    savePendingChallengeInvite: mocks.savePendingChallengeInvite,
    clearPendingChallengeInvite: mocks.clearPendingChallengeInvite,
  };
});

vi.mock("@/components/challenge/invite-sheet", () => ({
  InviteSheet: () => null,
}));

// 2026-08-07: 참가자 성과 카드(옛 홈 카드)가 이 탭으로 옮겨 오면서 완료 세션이
// 필요해졌다. 안 막으면 조회가 던져 화면 전체가 "데이터를 불러오지 못했어요"가 된다.
vi.mock("@/lib/workout", () => ({
  getCompletedSessions: mocks.getCompletedSessions,
}));

/*
  2026-09-18: 옛 `ChallengeSetupSheet`(만들기+목표 한 시트)를 목표 설정 흐름
  (`GoalSetupFlow`)과 만들기 흐름(`CreateChallengeFlow`)으로 나눴다. 이 파일은
  **페이지가 무엇을 넘기는지**만 본다 — 시트 안쪽은 각자의 테스트가 본다.
*/
vi.mock("@/components/challenge/goal-setup-flow", () => ({
  GoalSetupFlow: ({
    prevGoals,
    justJoined,
    challengeName,
  }: {
    prevGoals: unknown;
    justJoined: boolean;
    challengeName: string;
  }) => (
    <>
      <output data-testid="previous-goals">{JSON.stringify(prevGoals)}</output>
      <output data-testid="goal-just-joined">{String(justJoined)}</output>
      <output data-testid="goal-challenge">{challengeName}</output>
    </>
  ),
}));

import ChallengePage from "./page";
import { errorMessage } from "@/lib/challenge-errors";

describe("ChallengePage 오류 문구", () => {
  it("일반 객체의 message를 읽어 알려진 오류를 한글로 바꾼다", () => {
    expect(errorMessage({ message: "invalid_status:setup" })).toBe(
      "챌린지 상태가 맞지 않아요. 새로고침해 주세요",
    );
  });

  it("message가 없는 객체를 object Object로 표시하지 않는다", () => {
    expect(errorMessage({ code: "unexpected" })).toBe(
      "오류: 알 수 없는 오류",
    );
  });
});

const challenge = (id: string, name: string, createdAt: string) =>
  ({
    id,
    group_id: "group-1",
    name,
    start_date: "2026-08-01",
    end_date: "2026-08-28",
    photo_required: true,
    status: "setup",
    created_by: "old-user",
    created_at: createdAt,
    // 0064부터 방을 만들 때 같이 들어온다(`create_challenge_room`).
    invite_code: `GND-${id.slice(-5).toUpperCase()}`,
    // 0085 — 기존 챌린지는 전부 비공개다
    discoverable: false,
    live_ranking: false,
    recruit_note: null,
    recruit_image_url: null,
    myRole: "host",
    myStatus: "joined",
  }) satisfies MyChallenge;

const oldChallenge = challenge(
  "challenge-old",
  "예전 챌린지",
  "2026-07-01T00:00:00Z",
);
const newChallenge = challenge(
  "challenge-new",
  "새 챌린지",
  "2026-07-02T00:00:00Z",
);

const periodStats = {
  workoutDays: 1,
  workoutDayKeys: ["2026-08-01"],
  weightReps: 0,
  volumeKg: 0,
  cardioDistanceKm: 0,
  cardioTimeMin: 0,
  bodyweightReps: 0,
  bodyweightTimeMin: 0,
  tabataCount: 0,
  weightKindsByDay: { "2026-08-01": 3 },
  bodyweightKindsByDay: {},
};

function arrangeActiveTransition(
  loadNewStats: () => Promise<Map<string, typeof periodStats>>,
) {
  const oldActive = {
    ...oldChallenge,
    status: "active" as const,
    end_date: "2026-08-20",
  };
  const newActive = {
    ...newChallenge,
    status: "active" as const,
    end_date: "2026-08-28",
  };
  const goalFor = (challengeId: string) => ({
    id: `goal-${challengeId}`,
    user_id: "old-user",
    challenge_id: challengeId,
    group_id: "group-1",
    goal_type: "weight_days" as const,
    target_value: 1,
    unit: "일",
    planned_days: 5,
    qualifier: 3,
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
  });

  mocks.getMyChallenges.mockResolvedValue([oldActive, newActive]);
  mocks.getChallengeParticipantProfiles.mockImplementation(
    async (challengeId: string) => [
      {
        id: "old-user",
        nickname:
          challengeId === oldActive.id ? "예전 참가자" : "새 참가자",
        avatar_url: null,
      },
    ],
  );
  mocks.getChallengeGoals.mockImplementation(async (challengeId: string) => [
    goalFor(challengeId),
  ]);
  mocks.getChallengeApprovals.mockResolvedValue(new Set(["old-user"]));
  mocks.getPeriodStatsByUser.mockImplementation((challengeId: string) =>
    challengeId === oldActive.id
      ? Promise.resolve(new Map([["old-user", periodStats]]))
      : loadNewStats(),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/challenge");

  mocks.rpc.mockResolvedValue({ data: null, error: null });
  // 열람권은 이번 주 5일을 채워야 열린다 — 기본값은 잠금 상태다.
  mocks.getCompletedSessions.mockResolvedValue([]);
  mocks.getMyGroups.mockResolvedValue([
    {
      id: "group-1",
      name: "테스트 크루",
      invite_code: "GND-TEST",
      owner_id: "old-user",
      created_at: "2026-07-01T00:00:00Z",
    },
  ]);
  mocks.getMyProfile.mockResolvedValue({
    id: "old-user",
    nickname: "예전 참가자",
    avatar_url: null,
    weekly_goal: 3,
    timezone: "Asia/Seoul",
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
  });
  mocks.getMyChallenges.mockResolvedValue([oldChallenge, newChallenge]);
  mocks.getCrewProfiles.mockResolvedValue([]);
  mocks.getChallengeParticipantProfiles.mockImplementation(
    async (challengeId: string) => {
      if (challengeId === oldChallenge.id) {
        return [
          {
            id: "old-user",
            nickname: "예전 참가자",
            avatar_url: null,
          },
        ];
      }
      return new Promise(() => {});
    },
  );
  mocks.getChallengeGoals.mockImplementation(async (challengeId: string) =>
    challengeId === oldChallenge.id
      ? [
          {
            id: "old-goal",
            user_id: "old-user",
            challenge_id: oldChallenge.id,
            group_id: "group-1",
            goal_type: "weight_days",
            target_value: 12,
            unit: "일",
            planned_days: 5,
            qualifier: 3,
            created_at: "2026-07-01T00:00:00Z",
            updated_at: "2026-07-01T00:00:00Z",
          },
        ]
      : [],
  );
  mocks.getChallengeApprovals.mockImplementation(async (challengeId: string) =>
    challengeId === oldChallenge.id ? new Set(["old-user"]) : new Set(),
  );
  mocks.getPeriodStatsByUser.mockResolvedValue(new Map());
  mocks.joinChallengeWithCode.mockResolvedValue({
    challengeId: "challenge-invite",
    challengeName: "초대 챌린지",
    status: "joined",
  });
  mocks.getMyPreviousGoals.mockImplementation(async (_userId, _groupId, challengeId) =>
    challengeId === oldChallenge.id
      ? [
          {
            goal_type: "weight_days",
            target_value: 12,
            qualifier: 3,
          },
        ]
      : [],
  );
});

afterEach(() => cleanup());

describe("ChallengePage 신규 사용자 초대 링크", () => {
  it("프로필이 없으면 초대 코드를 보관만 하고 온보딩 전에 참가하거나 지우지 않는다", async () => {
    window.history.replaceState(
      {},
      "",
      "/challenge?join=GND-ABCDE",
    );
    mocks.getMyProfile.mockResolvedValue(null);
    mocks.getMyChallenges.mockResolvedValue([]);

    render(<ChallengePage />);

    // 0091: 초대자도 같이 보관한다. 이 링크에는 `by`가 없어 null이다.
    await waitFor(() =>
      expect(mocks.savePendingChallengeInvite).toHaveBeenCalledWith(
        "GND-ABCDE",
        null,
      ),
    );
    await waitFor(() => expect(mocks.getMyProfile).toHaveBeenCalled());

    expect(mocks.joinChallengeWithCode).not.toHaveBeenCalled();
    expect(mocks.clearPendingChallengeInvite).not.toHaveBeenCalled();
  });

  /**
   * 0091: 참가자가 뿌린 링크는 `?join=CODE&by=<id>` 형태다. 초대자를 보관하지
   * 않으면 온보딩을 거치는 동안 사라지고, 신입은 **부른 사람 대신 방장과**
   * 친구가 된다 — 화면은 "나와 친구가 돼요"라고 말한 뒤라 거짓말이 된다.
   */
  it("링크에 초대자가 있으면 코드와 함께 보관한다", async () => {
    window.history.replaceState({}, "", "/challenge?join=GND-ABCDE&by=inviter-1");
    mocks.getMyProfile.mockResolvedValue(null);
    mocks.getMyChallenges.mockResolvedValue([]);

    render(<ChallengePage />);

    await waitFor(() =>
      expect(mocks.savePendingChallengeInvite).toHaveBeenCalledWith(
        "GND-ABCDE",
        "inviter-1",
      ),
    );
  });

  it("프로필이 있으면 기존처럼 초대 코드로 바로 참가하고 보관 코드를 지운다", async () => {
    window.history.replaceState(
      {},
      "",
      "/challenge?join=GND-ABCDE",
    );

    render(<ChallengePage />);

    await waitFor(() =>
      expect(mocks.joinChallengeWithCode).toHaveBeenCalledWith(
        "GND-ABCDE",
      ),
    );
    await waitFor(() =>
      expect(mocks.clearPendingChallengeInvite).toHaveBeenCalled(),
    );
  });
});

/**
 * 목록 ↔ 상세 (2026-09-18 챌린지 탭 개편).
 *
 * 옛 화면은 대표 챌린지 상세를 바로 열고 가로 칩(`ChallengePicker`)으로 바꿨다.
 * 새 화면은 **목록이 먼저**고 `?open=<id>`가 상세다. 옛 "칩을 누르면 …" 단언은
 * "목록에서 다른 카드를 열면 …"으로 옮겼다 — 지키는 것(이전 챌린지 정보가 새
 * 제목 아래 남지 않는다)은 같다.
 */
describe("ChallengePage 목록", () => {
  it("챌린지가 있으면 '내 챌린지'가 먼저 열리고 전부 보인다 — 칩으로 고르지 않는다", async () => {
    render(<ChallengePage />);

    const setup = await screen.findByRole("region", { name: "준비 중" });
    expect(within(setup).getAllByRole("article")).toHaveLength(2);
    expect(
      screen.getByRole("tab", { name: "내 챌린지" }).getAttribute("aria-selected"),
    ).toBe("true");
    // 옛 칩(`새 챌린지준비 중`)이 없다 — 제거는 부정 확인이 증거다
    expect(screen.queryByRole("button", { name: /새 챌린지준비 중/ })).toBeNull();
    // 지금 할 챌린지가 있으면 빈 대결 대기실은 없다
    expect(screen.queryByTestId("battle-lobby-card")).toBeNull();
    expect(mocks.getCrewProfiles).not.toHaveBeenCalled();
  });

  it("챌린지가 하나도 없어도 '내 챌린지'부터 — 빈 대결 대기실이 서고 만들기도 바로 보인다 (2026-12-06)", async () => {
    mocks.getMyChallenges.mockResolvedValue([]);
    render(<ChallengePage />);

    expect(await screen.findByTestId("battle-lobby-card")).toBeTruthy();
    expect(
      screen.getByRole("tab", { name: "내 챌린지" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "만들기" })).toBeTruthy();
    // 둘러보기 탭으로 가면 예전처럼 빈 모집 안내와 만들기 버튼이 있다
    fireEvent.click(screen.getByRole("tab", { name: "둘러보기" }));
    expect(await screen.findByText("모집 중인 챌린지가 없어요. 첫 판, 직접 열어 볼까요?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "챌린지 만들기" })).toBeTruthy();
  });

  it("＋ 만들기는 목록 위에 늘 있고, 이름칸이 빈 만들기 화면을 연다", async () => {
    render(<ChallengePage />);
    await screen.findByRole("region", { name: "준비 중" });

    fireEvent.click(screen.getByRole("button", { name: "만들기" }));

    const name = screen.getByLabelText("챌린지 이름") as HTMLInputElement;
    expect(name.value).toBe("");
    // 만들기 화면은 목표를 묻지 않는다
    expect(screen.queryByTestId("previous-goals")).toBeNull();
  });

  it("카드를 누르면 상세(?open=)가 열리고, ←로 목록에 돌아온다", async () => {
    render(<ChallengePage />);
    fireEvent.click(await screen.findByRole("button", { name: "예전 챌린지 열기" }));

    expect(window.location.search).toBe("?open=challenge-old");
    expect((await screen.findAllByText("예전 참가자")).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "챌린지 목록으로" }));
    await screen.findByRole("region", { name: "준비 중" });
    expect(window.location.search).toBe("");
  });
});

/**
 * 빈 대결 대기실 NEXT BATTLE (2026-12-06, 계획서 `2026-12-06-challenge-empty-battle-lobby.md` P0).
 * 진행·준비·초대 챌린지가 없으면 `내 챌린지` 맨 위에 선다. 종료 목록은 그 아래 그대로다.
 */
describe("ChallengePage 빈 대결 대기실", () => {
  const ended = {
    ...challenge("challenge-done", "끝난 챌린지", "2026-06-01T00:00:00Z"),
    status: "ended" as const,
    start_date: "2026-06-01",
    end_date: "2026-06-28",
  };

  it("종료만 있으면 대기실이 맨 위에 서고, 종료 목록은 그 아래 그대로다", async () => {
    mocks.getMyChallenges.mockResolvedValue([ended]);
    mocks.getCrewProfiles.mockResolvedValue([
      { id: "c1", nickname: "크루1", avatar_url: null },
      { id: "c2", nickname: "크루2", avatar_url: null },
    ]);
    render(<ChallengePage />);

    const lobby = await screen.findByTestId("battle-lobby-card");
    expect(within(lobby).getByRole("heading", { name: "NEXT BATTLE" })).toBeTruthy();
    expect(within(lobby).getByText("예전 참가자")).toBeTruthy();
    expect(within(lobby).getByText("지난 챌린지 1개 · 아래에서 결과 보기")).toBeTruthy();
    expect(await within(lobby).findByText("내 크루 2명")).toBeTruthy();
    expect(mocks.getCrewProfiles).toHaveBeenCalledWith("old-user");
    // 종료 카드는 그대로 남는다
    expect(screen.getByText("끝난 챌린지")).toBeTruthy();
    // 모집 중인 챌린지가 0개면 막다른 둘러보기 링크를 숨긴다
    expect(within(lobby).queryByRole("button", { name: /둘러보기/ })).toBeNull();
  });

  it("챌린지가 0개면 옛 빈 카드 대신 대기실이 선다 — 옛 문구는 없어졌다", async () => {
    mocks.getMyChallenges.mockResolvedValue([]);
    render(<ChallengePage />);

    expect(await screen.findByTestId("battle-lobby-card")).toBeTruthy();
    expect(screen.queryByText("아직 참여한 챌린지가 없어요")).toBeNull();
    expect(screen.queryByText(/지난 챌린지/)).toBeNull();
  });

  it("크루를 못 읽어도 대기실은 서고 크루 줄만 숨긴다", async () => {
    mocks.getMyChallenges.mockResolvedValue([ended]);
    mocks.getCrewProfiles.mockRejectedValue(new Error("network"));
    render(<ChallengePage />);

    const lobby = await screen.findByTestId("battle-lobby-card");
    await waitFor(() => expect(mocks.getCrewProfiles).toHaveBeenCalled());
    expect(within(lobby).queryByTestId("lobby-crew")).toBeNull();
    expect(within(lobby).getByRole("button", { name: "친구 불러오기" })).toBeTruthy();
  });

  it("친구 불러오기는 만들기 창을 '아는 사람끼리'로 연다 — ＋ 만들기는 그대로 '누구나 참여'", async () => {
    mocks.getMyChallenges.mockResolvedValue([ended]);
    render(<ChallengePage />);

    fireEvent.click(await screen.findByRole("button", { name: "친구 불러오기" }));
    expect(screen.getByRole("radio", { name: /아는 사람끼리/ }).getAttribute("aria-checked")).toBe("true");

    // 닫고 ＋ 만들기로 다시 열면 기본값으로 돌아온다
    fireEvent.click(screen.getAllByRole("button", { name: "닫기" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "만들기" }));
    expect(screen.getByRole("radio", { name: /누구나 참여/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("크루를 골라 부르면 만들기 창이 누구에게 초대가 가는지 말한다 — 닫으면 고른 사람은 비워진다", async () => {
    mocks.getMyChallenges.mockResolvedValue([ended]);
    mocks.getCrewProfiles.mockResolvedValue([
      { id: "c1", nickname: "크루1", avatar_url: null },
      { id: "c2", nickname: "크루2", avatar_url: null },
    ]);
    render(<ChallengePage />);

    fireEvent.click(await screen.findByRole("button", { name: "크루2 고르기" }));
    fireEvent.click(screen.getByRole("button", { name: "친구 불러오기 (1명)" }));
    expect(screen.getByTestId("create-invitees-hint").textContent).toBe("만들면 크루2님에게 초대 알림을 보내요");

    fireEvent.click(screen.getAllByRole("button", { name: "닫기" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "만들기" }));
    expect(screen.queryByTestId("create-invitees-hint")).toBeNull();
  });
});

describe("ChallengePage 목표 설정 열기", () => {
  it("?goal=joined면 상세와 함께 목표 시트를 '참여 완료'로 연다 — 참여 → 주 몇 번", async () => {
    mocks.getChallengeParticipantProfiles.mockResolvedValue([
      { id: "old-user", nickname: "새 참가자", avatar_url: null },
    ]);
    mocks.getChallengeGoals.mockResolvedValue([]);
    window.history.replaceState({}, "", "/challenge?open=challenge-new&goal=joined");

    render(<ChallengePage />);

    expect((await screen.findByTestId("goal-just-joined")).textContent).toBe("true");
    expect(screen.getByTestId("goal-challenge").textContent).toBe("새 챌린지");
    // 한 번 쓰면 주소에서 뗀다 — 새로고침마다 다시 뜨지 않게
    expect(window.location.search).toBe("?open=challenge-new");
  });

  it("목표가 이미 있으면 ?goal=이 와도 시트를 억지로 띄우지 않는다", async () => {
    window.history.replaceState({}, "", "/challenge?open=challenge-old&goal=1");
    render(<ChallengePage />);

    await screen.findAllByText("예전 참가자"); // 대결 카드(2026-12-05)와 명단에 이름이 두 번 나온다
    await waitFor(() => expect(window.location.search).toBe("?open=challenge-old"));
    expect(screen.queryByTestId("goal-just-joined")).toBeNull();
  });

  it("초대 링크로 참가하면 그 방을 목표 설정과 함께 연다", async () => {
    window.history.replaceState({}, "", "/challenge?join=GND-ABCDE");
    render(<ChallengePage />);

    await waitFor(() =>
      expect(window.location.search).toContain("open=challenge-invite"),
    );
  });
});

describe("ChallengePage 챌린지 전환", () => {
  it("다른 챌린지를 열면 새 조회가 끝나기 전에 이전 상세 정보를 즉시 비운다", async () => {
    window.history.replaceState({}, "", "/challenge?open=challenge-old");
    render(<ChallengePage />);

    await screen.findAllByText("예전 참가자"); // 대결 카드(2026-12-05)와 명단에 이름이 두 번 나온다
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    await waitFor(() =>
      expect(screen.getByTestId("previous-goals").textContent).toContain(
        '"target_value":12',
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "챌린지 목록으로" }));
    fireEvent.click(await screen.findByRole("button", { name: "새 챌린지 열기" }));

    expect(screen.getByRole("heading", { name: "새 챌린지" })).not.toBeNull();
    expect(screen.queryAllByText("예전 참가자")).toHaveLength(0);
    // 목표 시트는 목록으로 나갈 때 닫혔다 — 이전 챌린지의 지난 목표가 남지 않는다
    expect(screen.queryByTestId("previous-goals")).toBeNull();
  });

  it("새 챌린지 조회가 실패해도 이전 상세 정보를 다시 보여주지 않는다", async () => {
    mocks.getChallengeParticipantProfiles.mockImplementation(
      async (challengeId: string) => {
        if (challengeId === oldChallenge.id) {
          return [{ id: "old-user", nickname: "예전 참가자", avatar_url: null }];
        }
        throw new Error("새 챌린지 조회 실패");
      },
    );
    window.history.replaceState({}, "", "/challenge?open=challenge-old");
    render(<ChallengePage />);

    await screen.findAllByText("예전 참가자"); // 대결 카드(2026-12-05)와 명단에 이름이 두 번 나온다
    fireEvent.click(screen.getByRole("button", { name: "챌린지 목록으로" }));
    fireEvent.click(await screen.findByRole("button", { name: "새 챌린지 열기" }));
    await screen.findByText("챌린지 정보를 불러오지 못했어요");

    expect(screen.queryAllByText("예전 참가자")).toHaveLength(0);
  });

  it("진행 중 챌린지는 점수 조회를 기다리는 동안 상세 정보와 0점을 열지 않는다", async () => {
    let finishStats!: (stats: Map<string, typeof periodStats>) => void;
    arrangeActiveTransition(
      () =>
        new Promise((resolve) => {
          finishStats = resolve;
        }),
    );
    window.history.replaceState({}, "", "/challenge?open=challenge-old");
    render(<ChallengePage />);

    await openOverview();
    await screen.findAllByText("예전 참가자"); // 대결 카드(2026-12-05)와 명단에 이름이 두 번 나온다
    fireEvent.click(screen.getByRole("button", { name: "챌린지 목록으로" }));
    fireEvent.click(await screen.findByRole("button", { name: "새 챌린지 열기" }));
    await waitFor(() =>
      expect(mocks.getPeriodStatsByUser).toHaveBeenCalledWith(newChallenge.id),
    );

    expect(screen.queryAllByText("예전 참가자")).toHaveLength(0);
    expect(screen.queryByText("새 참가자")).toBeNull();
    expect(screen.queryByText("0.0")).toBeNull();

    await act(async () => {
      finishStats(new Map([["old-user", periodStats]]));
    });
    await openOverview();
    expect(await screen.findByText("새 참가자")).not.toBeNull();
  });

  it("진행 중 챌린지 점수 조회가 실패해도 새 상세 정보를 완료된 것처럼 열지 않는다", async () => {
    arrangeActiveTransition(() => Promise.reject(new Error("점수 조회 실패")));
    window.history.replaceState({}, "", "/challenge?open=challenge-old");
    render(<ChallengePage />);

    await openOverview();
    await screen.findAllByText("예전 참가자"); // 대결 카드(2026-12-05)와 명단에 이름이 두 번 나온다
    fireEvent.click(screen.getByRole("button", { name: "챌린지 목록으로" }));
    fireEvent.click(await screen.findByRole("button", { name: "새 챌린지 열기" }));
    await screen.findByText("챌린지 정보를 불러오지 못했어요");

    expect(screen.queryAllByText("예전 참가자")).toHaveLength(0);
    expect(screen.queryByText("새 참가자")).toBeNull();
    expect(screen.queryByText("0.0")).toBeNull();
  });
});

/**
 * 2026-08-13 개편.
 * 설계: `docs/superpowers/specs/2026-08-13-home-today-card-and-challenge-cta-design.md` §4.6
 *
 * ⚠️ 종료일을 **고정된 먼 미래/과거**로 둔다. 실제 오늘 날짜에 기대면 언젠가
 * 저절로 빨개지는 테스트가 된다.
 */
/** 진행 중 상세는 최종 시안(2026-10-07)대로 `랭킹` 탭이 먼저다 — 참여자 명단·안내는 `개요` 탭 */
async function openOverview() {
  fireEvent.click(await screen.findByRole("tab", { name: "개요" }));
}

describe("ChallengePage 진행 중 — 오늘 운동하기 · 공정성 안내", () => {
  function arrange(over: Partial<MyChallenge> = {}) {
    const ch = {
      ...challenge("challenge-active", "진행 중 챌린지", "2026-07-01T00:00:00Z"),
      status: "active" as const,
      end_date: "2099-12-31",
      ...over,
    };
    mocks.getMyChallenges.mockResolvedValue([ch]);
    // 2026-09-18: 목록이 먼저다. 상세는 `?open=`으로 연다.
    window.history.replaceState({}, "", `/challenge?open=${ch.id}`);
    mocks.getChallengeParticipantProfiles.mockResolvedValue([
      { id: "old-user", nickname: "예전 참가자", avatar_url: null },
    ]);
    mocks.getChallengeGoals.mockResolvedValue([
      {
        id: "goal-active",
        user_id: "old-user",
        challenge_id: ch.id,
        group_id: "group-1",
        goal_type: "weight_days",
        target_value: 12,
        unit: "일",
        planned_days: 5,
        qualifier: 3,
        created_at: "2026-07-01T00:00:00Z",
        updated_at: "2026-07-01T00:00:00Z",
      },
    ]);
    mocks.getChallengeApprovals.mockResolvedValue(new Set(["old-user"]));
    mocks.getPeriodStatsByUser.mockResolvedValue(
      new Map([["old-user", periodStats]]),
    );
  }

  /**
   * ⚠️ 이 탭에는 **"그래서 오늘 뭘 하면 되나"의 답이 없었다.** 달성률만 보여 주고
   * 기록으로 가는 문이 없어서 탭을 나갔다 다시 들어와야 했다.
   */
  it("기록 화면으로 가는 문이 있다", async () => {
    arrange();
    render(<ChallengePage />);
    const cta = await screen.findByRole("link", { name: "오늘 운동하기" });
    expect(cta.getAttribute("href")).toBe("/record");
  });

  /**
   * 2026-08-19 사용자 요청 — *"유저의 프로필 클릭하면 지난 히스토리 성과 확인"*.
   *
   * ⚠️⚠️ **옛 판은 참가자 아바타가 `<span>`이라 누를 수 없었다.** 프로필 시트는
   * 피드·크루·홈 세 곳에서만 열렸고, 챌린지에는 **진입점 자체가 없었다.**
   * 이 테스트가 그 재발을 막는다.
   */
  it("참가자 이름을 눌러 프로필 시트를 연다", async () => {
    arrange();
    render(<ChallengePage />);
    await screen.findByRole("link", { name: "오늘 운동하기" });
    await openOverview();

    const opener = await screen.findByLabelText("예전 참가자 프로필 보기");
    expect(opener.tagName).toBe("BUTTON");

    fireEvent.click(opener);
    // 조회는 이 테스트에서 모킹하지 않는다 — 열리는지만 본다
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("'상세 보기' 버튼은 넣지 않는다 — 바로 아래가 이미 상세다", async () => {
    arrange();
    render(<ChallengePage />);
    await screen.findByRole("link", { name: "오늘 운동하기" });
    expect(screen.queryByText("상세 보기")).toBeNull();
  });

  /**
   * 실시간 랭킹 공개 (0115, 2026-10-05 사용자 지시) — 방장이 켠 방만 진행 중에 순위가 보인다.
   * 기본(꺼짐)은 옛 규칙 그대로다: 순위 없음 · 정보줄은 `내 진행` · 공정성 안내.
   * 둘 다 단언해야 "꺼져 있으면 안 보인다"(부정 확인)가 지켜진다.
   */
  it("랭킹 공개를 안 켠 방은 진행 중에 종합 점수를 잠근다 — 종목별 랭킹만", async () => {
    arrange();
    render(<ChallengePage />);
    expect(await screen.findByText("종합 점수는 종료일 공개")).toBeTruthy();
    expect(screen.getByText("운동 횟수 랭킹")).toBeTruthy();
    expect(screen.queryByText("종합 점수 실시간 공개 방")).toBeNull();
  });

  it("랭킹 공개 방은 진행 중에도 종합 점수 랭킹을 연다 (사용자 결정 2026-10-07)", async () => {
    arrange({ live_ranking: true });
    render(<ChallengePage />);
    fireEvent.click(await screen.findByText("종합 점수 실시간 공개 방"));
    expect(await screen.findByText("종합 점수 랭킹")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /종합 점수/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("종합 점수는 종료일 공개")).toBeNull();
  });

  it("꾸준왕 열람권 카드는 없다 (2026-10-07 결정 — 종목별 랭킹이 대신한다)", async () => {
    arrange();
    render(<ChallengePage />);
    await screen.findByText("운동 횟수 랭킹");
    for (const tab of ["개요", "랭킹", "피드", "미션"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      expect(screen.queryByText(/열람권|참가자 성과/)).toBeNull();
    }
  });

  it("종료일이 지나면 할 일은 운동이 아니라 결과 발표다", async () => {
    arrange({ end_date: "2000-01-01" });
    render(<ChallengePage />);
    await screen.findByText(/결과 발표하기/);
    expect(screen.queryByRole("link", { name: "오늘 운동하기" })).toBeNull();
  });

  /**
   * ⚠️ 한 줄은 접지 않는다. 이 배너는 "왜 남의 점수가 안 보이나"의 답이라,
   * 통째로 접으면 그 질문이 다시 생긴다(CrewCard와 같은 접힘 규약).
   */
  it("공정성 안내는 한 줄이 늘 보이고 상세만 접힌다", async () => {
    arrange();
    render(<ChallengePage />);
    await openOverview();
    await screen.findByText("종목별 기록만");

    expect(screen.queryByText("종료일에 한꺼번에")).toBeNull();
    fireEvent.click(screen.getByText("자세히"));
    expect(screen.getByText("종료일에 한꺼번에")).toBeTruthy();

    // 접은 뒤에도 한 줄은 남는다
    fireEvent.click(screen.getByText("자세히"));
    expect(screen.queryByText("종료일에 한꺼번에")).toBeNull();
    expect(screen.getByText("종목별 기록만")).toBeTruthy();
  });

  /**
   * ⚠️ 활동 TOP 3(2026-09-18)가 기간 중에 횟수를 보여주므로, 이 안내가 "순위는
   * 전부 잠긴다"로 읽히면 화면 둘 중 하나가 거짓말이 된다. 잠기는 대상이
   * **목표 점수**라고 말하는지 확인한다.
   */
  it("잠기는 것이 목표 점수이고 활동 횟수는 기간 중에도 보인다고 말한다", async () => {
    arrange();
    render(<ChallengePage />);
    await openOverview();
    await screen.findByText("종목별 기록만");

    fireEvent.click(screen.getByText("자세히"));
    expect(screen.getAllByText("목표 점수").length).toBeGreaterThan(0);
    expect(screen.getByText("누가 몇 번 운동했는지")).toBeTruthy();
  });
});

/**
 * setup 화면 — **자동 시작을 말한다** (2026-08-14).
 *
 * ⚠️ 종료일·시작일을 **고정된 먼 미래/과거**로 둔다. 실제 오늘 날짜에 기대면
 * 언젠가 저절로 빨개지는 테스트가 된다(바로 위 describe와 같은 규약).
 */
describe("ChallengePage setup — 자동 시작을 말한다", () => {
  function arrangeSetup(over: Partial<MyChallenge> = {}) {
    const ch = {
      ...challenge("challenge-setup", "준비 중 챌린지", "2026-07-01T00:00:00Z"),
      status: "setup" as const,
      start_date: "2020-01-01", // 과거 = "곧 시작" 분기
      end_date: "2099-12-31",
      ...over,
    };
    mocks.getMyChallenges.mockResolvedValue([ch]);
    // 2026-09-18: 목록이 먼저다. 상세는 `?open=`으로 연다.
    window.history.replaceState({}, "", `/challenge?open=${ch.id}`);
    mocks.getChallengeParticipantProfiles.mockResolvedValue([
      { id: "old-user", nickname: "예전 참가자", avatar_url: null },
    ]);
    mocks.getChallengeGoals.mockResolvedValue([
      {
        id: "goal-setup",
        user_id: "old-user",
        challenge_id: ch.id,
        group_id: "group-1",
        goal_type: "weight_days",
        target_value: 12,
        unit: "일",
        planned_days: 5,
        qualifier: 3,
        created_at: "2026-07-01T00:00:00Z",
        updated_at: "2026-07-01T00:00:00Z",
      },
    ]);
    mocks.getChallengeApprovals.mockResolvedValue(new Set(["old-user"]));
    mocks.getPeriodStatsByUser.mockResolvedValue(new Map());
  }

  /**
   * ⚠️⚠️ **회귀선이다. 지우지 마라.**
   *
   * `autostart_due_challenges()`가 시작일에 **동의 없이** 챌린지를 연다
   * (`docs/db-current-schema.sql:415`). 그런데 화면은 자물쇠와 함께
   * "전원 KPI 설정 + 전원 동의 시 챌린지가 시작돼요"라고만 적어서,
   * 안 막혀 있는데 막혔다고 읽혔다. 옛 문구로 되돌아가면 여기서 잡힌다.
   */
  it("시작일이 지난 setup 챌린지는 '곧 자동으로 시작'이라고 적는다", async () => {
    arrangeSetup();
    render(<ChallengePage />);

    await screen.findByText(/곧 자동으로 시작돼요/);
    expect(screen.queryByText(/전원 동의 시 챌린지가 시작돼요/)).toBeNull();
    expect(screen.queryByText("전원 목표 세팅 대기 중…")).toBeNull();
  });

  it("시작일이 아직이면 그 날짜를 적는다", async () => {
    arrangeSetup({ start_date: "2099-01-09" });
    render(<ChallengePage />);

    await screen.findByText(/1월 9일에 자동으로 시작돼요/);
  });

  /**
   * 수동 시작 경로를 **지우지 않았다**는 회귀선이다.
   *
   * ⚠️ 이 픽스처는 목표 1개 + 승인 1명이라 `allSet`·`allApproved`가 둘 다
   *    true다. 그래서 버튼은 **눌리는 상태**로 떠야 한다.
   */
  it("수동 시작 버튼은 지름길로 남는다", async () => {
    arrangeSetup();
    render(<ChallengePage />);

    // ⚠️ 이름을 **정확히** 맞춘다. `/지금 바로 시작하기/` 정규식으로 찾으면
    //    조회가 끝나기 전의 `지금 바로 시작하기 (전원 목표 설정 필요)`까지
    //    걸려서, 아직 잠긴 중간 상태에서 단언하게 된다(실측으로 잡았다).
    // ⚠️ 이 저장소에는 jest-dom 매처가 없다 — `toBeEnabled`는 Chai 속성 오류가
    //    난다. DOM 속성을 직접 읽는다.
    const button = (await screen.findByRole("button", {
      name: "지금 바로 시작하기",
    })) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });
  /**
   * 방장 취소는 준비 중 화면에 바로 보인다 (사용자 지시 2026-10-07, 버그 신고 5da574d7).
   * ⚙ 관리 시트 맨 아래에만 있어서 방장이 못 찾았다.
   */
  it("방장은 준비 중 화면에서 바로 챌린지를 취소할 수 있다 — 확인창을 먼저 띄운다", async () => {
    arrangeSetup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<ChallengePage />);

    const cancel = await screen.findByRole("button", { name: "챌린지 취소하기" });
    expect(screen.queryByRole("button", { name: "이 챌린지에서 나가기" })).toBeNull();
    fireEvent.click(cancel);
    expect(confirmSpy).toHaveBeenCalledWith("챌린지를 취소할까요? 되돌릴 수 없어요.");
    confirmSpy.mockRestore();
  });

  it("방장이 아니면 취소 대신 나가기다", async () => {
    arrangeSetup({ created_by: "someone-else" });
    render(<ChallengePage />);

    await screen.findByRole("button", { name: "이 챌린지에서 나가기" });
    expect(screen.queryByRole("button", { name: "챌린지 취소하기" })).toBeNull();
  });
});
