// @vitest-environment jsdom

/**
 * 단체전 대기실 (Issue #35 §4-4) — 레드/블루 슬롯 · 방장 배정 · 시작 조건 · 목표 확인.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/user-avatar", () => ({ UserAvatar: () => <span /> }));

import { TeamWaitingRoom } from "./team-waiting-room";

const TEAMS = [
  { id: "red", challenge_id: "c", slot: 1 as const, name: "레드", color: "red" as const, locked_member_count: null },
  { id: "blue", challenge_id: "c", slot: 2 as const, name: "블루", color: "blue" as const, locked_member_count: null },
];
const people = ["host", "b", "c", "d", "e", "f"];
const MEMBERS = people.map((id) => ({ id, nickname: `닉-${id}`, avatar_url: null }));

afterEach(cleanup);

function renderRoom(over: Partial<Parameters<typeof TeamWaitingRoom>[0]> = {}) {
  const props = {
    teamSize: 3,
    teams: TEAMS,
    assignments: [
      { userId: "host", teamId: "red" },
      { userId: "b", teamId: "red" },
      { userId: "c", teamId: "blue" },
      { userId: "d", teamId: null },
    ],
    members: MEMBERS,
    goalUserIds: new Set<string>(),
    approvedUserIds: new Set<string>(),
    userId: "host",
    isHost: true,
    busy: false,
    onAssign: vi.fn(),
    onRandomize: vi.fn(),
    onRename: vi.fn(),
    onApprove: vi.fn(),
    onProfile: vi.fn(),
    ...over,
  };
  render(<TeamWaitingRoom {...props} />);
  return props;
}

describe("TeamWaitingRoom", () => {
  it("두 팀 카드에 사람 수만큼 이름, 나머지는 빈자리로 그린다", () => {
    renderRoom();
    const red = screen.getByTestId("team-card-1");
    const blue = screen.getByTestId("team-card-2");
    expect(within(red).getByText(/닉-host/)).toBeTruthy();
    expect(within(red).getByText("닉-b")).toBeTruthy();
    expect(within(red).getAllByText("빈자리")).toHaveLength(1);
    expect(within(blue).getAllByText("빈자리")).toHaveLength(2);
    expect(screen.getByText("아직 팀이 없어요 (1명)")).toBeTruthy();
    expect(screen.getByText("4 / 6명")).toBeTruthy();
  });

  it("방장은 미배정자를 팀 버튼으로 넣고, ⇄로 옮기고, ×로 뺀다", () => {
    const p = renderRoom();
    const unassigned = screen.getByText("아직 팀이 없어요 (1명)").parentElement!;
    fireEvent.click(within(unassigned).getByRole("button", { name: "블루" }));
    expect(p.onAssign).toHaveBeenCalledWith("d", "blue");

    fireEvent.click(screen.getByRole("button", { name: "닉-b을(를) 블루 팀으로 옮기기" }));
    expect(p.onAssign).toHaveBeenCalledWith("b", "blue");

    fireEvent.click(screen.getByRole("button", { name: "닉-c을(를) 팀에서 빼기" }));
    expect(p.onAssign).toHaveBeenCalledWith("c", null);

    fireEvent.click(screen.getByRole("button", { name: /무작위로 나누기/ }));
    expect(p.onRandomize).toHaveBeenCalled();
  });

  it("다 찬 팀으로는 넣거나 옮길 수 없다(버튼 잠금)", () => {
    renderRoom({
      assignments: [
        { userId: "host", teamId: "red" },
        { userId: "b", teamId: "red" },
        { userId: "c", teamId: "red" },
        { userId: "d", teamId: null },
      ],
    });
    const unassigned = screen.getByText("아직 팀이 없어요 (1명)").parentElement!;
    expect((within(unassigned).getByRole("button", { name: "레드" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(unassigned).getByRole("button", { name: "블루" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("방장이 아니면 배정·무작위·이름 버튼이 없다", () => {
    renderRoom({ isHost: false, userId: "b" });
    expect(screen.queryByRole("button", { name: /무작위로 나누기/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /옮기기/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /빼기/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "이름" })).toBeNull();
    expect(screen.getByText(/팀은 방장이 정해요/)).toBeTruthy();
  });

  it("방장은 팀 이름을 바꿀 수 있다", () => {
    const p = renderRoom();
    fireEvent.click(within(screen.getByTestId("team-card-1")).getByRole("button", { name: "이름" }));
    fireEvent.change(screen.getByLabelText("팀 이름"), { target: { value: "불꽃" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(p.onRename).toHaveBeenCalledWith("red", "불꽃");
  });

  it("시작 조건 5줄을 서버와 같은 순서로 보이고, 남은 것을 숫자로 말한다", () => {
    renderRoom();
    const list = screen.getByRole("list", { name: "시작 조건" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "6명 모이기4/6명",
      "모두 팀 정하기팀 없는 사람 1명",
      "3:3 맞추기레드 2명 · 블루 1명",
      "모두 목표 정하기0/4명",
      "모두 목표 확인하기0/4명",
    ]);
    // 목표가 다 안 모였으면 확인 버튼은 아직 없다
    expect(screen.queryByRole("button", { name: /목표를 확인했어요/ })).toBeNull();
  });

  it("6명 3:3 · 목표가 다 모이면 확인 버튼이 생기고, 누르면 동의를 보낸다", () => {
    const all = new Set(people);
    const p = renderRoom({
      assignments: people.map((u, i) => ({ userId: u, teamId: i < 3 ? "red" : "blue" })),
      goalUserIds: all,
      approvedUserIds: new Set(["b"]),
    });
    const btn = screen.getByRole("button", { name: "모두의 목표를 확인했어요 (1/6명)" });
    fireEvent.click(btn);
    expect(p.onApprove).toHaveBeenCalledWith(false);
  });

  it("다 채우면 '준비 끝'을 말한다", () => {
    const all = new Set(people);
    renderRoom({
      assignments: people.map((u, i) => ({ userId: u, teamId: i < 3 ? "red" : "blue" })),
      goalUserIds: all,
      approvedUserIds: all,
    });
    expect(screen.getByText(/준비 끝!/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /✓ 목표 확인함 \(6\/6명\)/ })).toBeTruthy();
  });
});
