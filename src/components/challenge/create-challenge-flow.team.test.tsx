// @vitest-environment jsdom

/**
 * 만들기 화면의 개인전/단체전 선택 (Issue #35 §4-4).
 *
 *   · 서버가 "만들 수 있다"(베타)고 답한 사람에게만 선택지가 보인다
 *   · 단체전을 고르면 단체전 RPC로 만들고, 공개 모집은 켜지 않는다
 *   · 단체전에서는 `누구나 참여`가 사라진다(서버가 막는 길을 화면이 권하지 않는다)
 *   · 완료 화면은 개인전 문구("목표를 정한 사람과 함께 시작")를 쓰지 않는다
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createChallengeRoom: vi.fn(),
  setChallengeDiscoverable: vi.fn(),
  setChallengeLiveRanking: vi.fn(),
  canCreateTeamChallenge: vi.fn(),
  createTeamChallengeRoom: vi.fn(),
}));

vi.mock("@/lib/challenge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/challenge")>();
  return {
    ...actual,
    createChallengeRoom: mocks.createChallengeRoom,
    setChallengeDiscoverable: mocks.setChallengeDiscoverable,
    setChallengeLiveRanking: mocks.setChallengeLiveRanking,
  };
});
vi.mock("@/lib/team-challenge", () => ({
  canCreateTeamChallenge: mocks.canCreateTeamChallenge,
  createTeamChallengeRoom: mocks.createTeamChallengeRoom,
}));
vi.mock("@/lib/avatar", () => ({ uploadRecruitPhoto: vi.fn() }));
vi.mock("@/lib/analytics-events", () => ({ recordFunnelEvent: vi.fn() }));

import { CreateChallengeFlow } from "./create-challenge-flow";

const ROOM = {
  id: "room-1",
  group_id: "grp",
  name: "3대3 한판",
  start_date: "2026-09-21",
  end_date: "2026-10-18",
  photo_required: true,
  status: "setup",
  created_by: "me",
  created_at: "2026-09-18T00:00:00Z",
  invite_code: "GND-ABCDE",
  discoverable: false,
  live_ranking: false,
  recruit_note: null,
  recruit_image_url: null,
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.createChallengeRoom.mockResolvedValue(ROOM);
  mocks.createTeamChallengeRoom.mockResolvedValue({ ...ROOM, competition_mode: "team", team_size: 3 });
  mocks.setChallengeDiscoverable.mockResolvedValue(undefined);
  mocks.setChallengeLiveRanking.mockResolvedValue(undefined);
});

function renderFlow() {
  render(
    <CreateChallengeFlow
      userId="me"
      todayKey="2026-09-18"
      onClose={vi.fn()}
      onCreated={vi.fn()}
      onSetGoal={vi.fn()}
    />,
  );
}

describe("CreateChallengeFlow — 단체전 선택", () => {
  it("베타가 아니면 겨루기 방식 선택지가 아예 없다", async () => {
    mocks.canCreateTeamChallenge.mockResolvedValue(false);
    renderFlow();
    await waitFor(() => expect(mocks.canCreateTeamChallenge).toHaveBeenCalled());
    expect(screen.queryByRole("radiogroup", { name: "어떻게 겨룰까요" })).toBeNull();
    expect(screen.queryByText("단체전 3:3")).toBeNull();
  });

  it("베타면 개인전·단체전 둘이 보이고 기본은 개인전이다", async () => {
    mocks.canCreateTeamChallenge.mockResolvedValue(true);
    renderFlow();
    const group = await screen.findByRole("radiogroup", { name: "어떻게 겨룰까요" });
    const radios = group.querySelectorAll('[role="radio"]');
    expect(radios).toHaveLength(2);
    expect(screen.getByRole("radio", { name: /개인전/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("단체전을 고르면 '누구나 참여'가 사라지고, 단체전 RPC로 만들며 공개 모집을 켜지 않는다", async () => {
    mocks.canCreateTeamChallenge.mockResolvedValue(true);
    renderFlow();
    expect(await screen.findByRole("radio", { name: /누구나 참여/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: /단체전 3:3/ }));
    expect(screen.queryByRole("radio", { name: /누구나 참여/ })).toBeNull();
    expect(screen.getByText(/초대 링크로만 모여요/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("챌린지 이름"), { target: { value: "3대3 한판" } });
    fireEvent.click(screen.getByRole("button", { name: "챌린지 만들기" }));

    await screen.findByText("챌린지가 만들어졌어요");
    expect(mocks.createTeamChallengeRoom).toHaveBeenCalledWith(
      expect.objectContaining({ name: "3대3 한판", teamSize: 3 }),
    );
    expect(mocks.createChallengeRoom).not.toHaveBeenCalled();
    expect(mocks.setChallengeDiscoverable).not.toHaveBeenCalled();

    // 완료 화면 — 단체전 규칙을 말하고, 개인전 문구는 없다
    expect(screen.getByText("단체전 3:3 · 레드 vs 블루")).toBeTruthy();
    expect(screen.getByText(/6명이 모이고 두 팀을 3명씩 나눈 뒤/)).toBeTruthy();
    expect(screen.queryByText(/목표를 정한 사람과 함께 시작해요/)).toBeNull();
    // 대표 버튼은 초대
    expect(screen.getByRole("button", { name: "친구 초대하기" })).toBeTruthy();
  });

  it("단체전에서 개인전으로 돌아오면 원래 고른 '누구나 참여'가 살아 있다", async () => {
    mocks.canCreateTeamChallenge.mockResolvedValue(true);
    renderFlow();
    await screen.findByRole("radiogroup", { name: "어떻게 겨룰까요" });
    fireEvent.click(screen.getByRole("radio", { name: /단체전 3:3/ }));
    fireEvent.click(screen.getByRole("radio", { name: /개인전/ }));
    expect(screen.getByRole("radio", { name: /누구나 참여/ }).getAttribute("aria-checked")).toBe("true");
  });
});
