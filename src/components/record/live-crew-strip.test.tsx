// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// vitest globals가 꺼져 있어 RTL 자동 정리가 안 돈다 (CLAUDE.md §함정)
afterEach(cleanup);

const mocks = vi.hoisted(() => ({
  getActiveCrewSessions: vi.fn(),
  sendCheer: vi.fn(),
}));

vi.mock("@/lib/social", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/social")>();
  return {
    ...actual,
    getActiveCrewSessions: mocks.getActiveCrewSessions,
    sendCheer: mocks.sendCheer,
  };
});

vi.mock("@/components/auth-provider", () => ({
  useAuth: () => ({ userId: "me", loading: false, configured: true }),
}));

import { LiveCrewStrip } from "./live-crew-strip";

const OTHER = {
  sessionId: "s-other",
  userId: "u-other",
  nickname: "낭만송곳니",
  avatarUrl: null,
  startedAt: new Date(Date.now() - 12 * 60_000),
  exerciseNames: ["스쿼트", "러닝"],
};
const SECOND = {
  sessionId: "s-second",
  userId: "u-second",
  nickname: "아라짱",
  avatarUrl: null,
  startedAt: new Date(Date.now() - 42 * 60_000),
  exerciseNames: [],
};
const MINE = {
  sessionId: "s-mine",
  userId: "me",
  nickname: "스칼레또",
  avatarUrl: null,
  startedAt: new Date(Date.now() - 5 * 60_000),
  exerciseNames: [],
};

beforeEach(() => {
  mocks.getActiveCrewSessions.mockReset();
  mocks.sendCheer.mockReset();
  mocks.sendCheer.mockResolvedValue({ pointsAwarded: 0 });
});

/**
 * 운동 중 화면의 "지금 같이 운동 중" 줄 (사장님 지시 2026-12-13).
 * 피드 트레이와 같은 조회(`getActiveCrewSessions`)를 쓰되 **나는 뺀다** —
 * 내가 운동 중인 건 이 화면에서 이미 안다.
 */
describe("LiveCrewStrip", () => {
  it("운동 중인 크루를 보여주고 나는 뺀다", async () => {
    mocks.getActiveCrewSessions.mockResolvedValue([OTHER, SECOND, MINE]);
    render(<LiveCrewStrip />);

    expect(await screen.findByText("크루 2명이 지금 같이 운동 중")).toBeTruthy();
    expect(screen.getByText("낭만송곳니")).toBeTruthy();
    expect(screen.getByText("12분째")).toBeTruthy();
    expect(screen.getByText("아라짱")).toBeTruthy();
    expect(screen.getByText("42분째")).toBeTruthy();
    expect(screen.queryByText("스칼레또")).toBeNull();
  });

  it("한 명이면 그 사람 이름으로 말한다", async () => {
    mocks.getActiveCrewSessions.mockResolvedValue([OTHER, MINE]);
    render(<LiveCrewStrip />);

    expect(await screen.findByText("낭만송곳니님도 지금 운동 중")).toBeTruthy();
  });

  it("나만 운동 중이면 아무것도 그리지 않는다", async () => {
    mocks.getActiveCrewSessions.mockResolvedValue([MINE]);
    const { container } = render(<LiveCrewStrip />);

    await waitFor(() => expect(mocks.getActiveCrewSessions).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("누르면 응원 시트가 열리고 응원을 보낼 수 있다", async () => {
    mocks.getActiveCrewSessions.mockResolvedValue([OTHER, MINE]);
    render(<LiveCrewStrip />);

    fireEvent.click(await screen.findByLabelText("낭만송곳니님 12분째 운동 중 — 응원하기"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("운동 종목: 스쿼트 · 러닝");

    fireEvent.click(screen.getByText("닫기"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
