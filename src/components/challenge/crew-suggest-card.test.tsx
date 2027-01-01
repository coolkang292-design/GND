// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ list: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/crew-link", () => ({ getChallengeCrewCandidates: m.list, sendCrewRequest: m.send }));

import { CrewSuggestCard } from "./crew-suggest-card";

const person = (userId: string, nickname: string, state = "none") => ({ userId, nickname, avatarUrl: null, state });

beforeEach(() => {
  m.list.mockReset();
  m.send.mockReset();
});
afterEach(cleanup);

describe("끝난 챌린지의 땀짝 신청 카드", () => {
  it("새 운동은 안 간다는 안내와 사람마다 신청 버튼 — 신청하면 버튼이 바뀐다", async () => {
    m.list.mockResolvedValue([person("a", "민수"), person("b", "지연", "requested")]);
    m.send.mockResolvedValue("pending");
    render(<CrewSuggestCard challengeId="c1" />);
    expect(await screen.findByText(/그대로 남아요. 이제 새 운동과 알림은 서로에게 안 가요/)).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1); // 이미 신청한 지연은 버튼이 없다
    fireEvent.click(screen.getByRole("button", { name: "민수님에게 땀짝 신청" }));
    await waitFor(() => expect(screen.getAllByText("신청했어요")).toHaveLength(2));
    expect(m.send).toHaveBeenCalledWith("a");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("상대가 먼저 신청해 두었으면 바로 땀짝이 된다", async () => {
    m.list.mockResolvedValue([person("a", "민수")]);
    m.send.mockResolvedValue("accepted");
    render(<CrewSuggestCard challengeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: /민수/ }));
    expect(await screen.findByText("땀짝이 됐어요")).toBeTruthy();
  });

  it("실패하면 까닭을 말하고 다시 누를 수 있다", async () => {
    m.list.mockResolvedValue([person("a", "민수")]);
    m.send.mockRejectedValue(new Error("잠시 뒤 다시 해 주세요"));
    render(<CrewSuggestCard challengeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: /민수/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((screen.getByRole("button", { name: /민수/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("모두 땀짝이거나 명단을 못 읽으면 아무것도 안 그린다", async () => {
    m.list.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("x"));
    for (let i = 0; i < 2; i++) {
      const { container, unmount } = render(<CrewSuggestCard challengeId="c1" />);
      await act(async () => undefined);
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });
});
