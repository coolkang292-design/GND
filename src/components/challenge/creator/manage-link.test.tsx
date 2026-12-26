// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ isChallengeManager: vi.fn() }));
vi.mock("@/lib/challenge", () => mocks);
import { ManageLink } from "./manage-link";

beforeEach(() => {
  mocks.isChallengeManager.mockReset();
});
afterEach(cleanup);

describe("운영 관리 버튼", () => {
  it("방장은 묻지 않고 바로 보인다", () => {
    render(<ManageLink challengeId="c1" userId="me" isHost />);
    expect(screen.getByRole("link", { name: "운영 관리" }).getAttribute("href")).toBe("/challenge/creator/c1");
    expect(mocks.isChallengeManager).not.toHaveBeenCalled();
  });

  it("함께 운영하는 사람에게도 보인다", async () => {
    mocks.isChallengeManager.mockResolvedValue(true);
    render(<ManageLink challengeId="c1" userId="me" isHost={false} />);
    expect(await screen.findByRole("link", { name: "운영 관리" })).toBeTruthy();
    expect(mocks.isChallengeManager).toHaveBeenCalledWith("c1", "me");
  });

  it("그냥 참가자에게는 안 보인다", async () => {
    mocks.isChallengeManager.mockResolvedValue(false);
    render(<ManageLink challengeId="c1" userId="me" isHost={false} />);
    await act(async () => {});
    expect(mocks.isChallengeManager).toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("자격을 못 읽어도 화면이 깨지지 않고 버튼만 없다", async () => {
    mocks.isChallengeManager.mockRejectedValue(new Error("offline"));
    render(<ManageLink challengeId="c1" userId="me" isHost={false} />);
    await act(async () => {});
    expect(mocks.isChallengeManager).toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
