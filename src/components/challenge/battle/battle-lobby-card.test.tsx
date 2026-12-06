// @vitest-environment jsdom

/**
 * 빈 대결 대기실 NEXT BATTLE (2026-12-06) — 계획서 `2026-12-06-challenge-empty-battle-lobby.md` P0.
 * 진행 중·준비 중·초대받은 챌린지가 하나도 없을 때 챌린지 탭 맨 위에 선다.
 * ⚠️ 가짜 상대를 만들지 않는다 — 크루는 "부를 수 있는 사람"이지 상대·VS가 아니다.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const looks = vi.hoisted(() => new Map<string, { stage: number; variant: "male" | "female" }>());
vi.mock("@/lib/character-faces", () => ({
  useCharacterFace: () => null,
  useCharacterLook: (id: string | null | undefined) => (id ? (looks.get(id) ?? null) : null),
}));

import { BattleLobbyCard } from "./battle-lobby-card";

afterEach(() => {
  cleanup();
  looks.clear();
});

const crewOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `c${i}`, nickname: `크루${i}`, avatar_url: null }));

function renderCard(over: Partial<Parameters<typeof BattleLobbyCard>[0]> = {}) {
  const onInvite = vi.fn();
  const onDiscover = vi.fn();
  render(
    <BattleLobbyCard
      userId="me"
      myNickname="헬스장주주"
      myAvatarUrl={null}
      crew={[]}
      discoverCount={0}
      endedCount={0}
      onInvite={onInvite}
      onDiscover={onDiscover}
      {...over}
    />,
  );
  return { onInvite, onDiscover };
}

describe("BattleLobbyCard", () => {
  it("NEXT BATTLE 제목과 내 이름, 빈 도전자 자리를 그린다", () => {
    renderCard();
    expect(screen.getByRole("heading", { name: "NEXT BATTLE" })).toBeTruthy();
    expect(screen.getByText("헬스장주주")).toBeTruthy();
    const slot = screen.getByTestId("lobby-empty-slot");
    expect(within(slot).getByText("도전자 대기 중")).toBeTruthy();
  });

  it("내 진화 캐릭터가 있으면 그림으로, 없으면 아바타로 선다", () => {
    looks.set("me", { stage: 3, variant: "male" });
    const { container } = render(
      <BattleLobbyCard
        userId="me"
        myNickname="나"
        myAvatarUrl={null}
        crew={[]}
        discoverCount={0}
        endedCount={0}
        onInvite={() => {}}
        onDiscover={() => {}}
      />,
    );
    const img = container.querySelector('[data-testid="lobby-me"] img');
    expect(img?.getAttribute("src") ?? "").toContain("char-3");
    cleanup();
    looks.clear();
    const r = render(
      <BattleLobbyCard
        userId="me"
        myNickname="나"
        myAvatarUrl={null}
        crew={[]}
        discoverCount={0}
        endedCount={0}
        onInvite={() => {}}
        onDiscover={() => {}}
      />,
    );
    expect(r.container.querySelector('[data-testid="lobby-me"] img[src*="char-"]')).toBeNull();
  });

  it("친구 불러오기 버튼이 onInvite를 부른다", () => {
    const { onInvite } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "친구 불러오기" }));
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it("크루가 없으면 크루 줄을 숨긴다", () => {
    renderCard({ crew: [] });
    expect(screen.queryByTestId("lobby-crew")).toBeNull();
  });

  it("크루를 불러오는 중(null)이면 크루 줄을 숨긴다", () => {
    renderCard({ crew: null });
    expect(screen.queryByTestId("lobby-crew")).toBeNull();
  });

  it("크루는 전원 얼굴로 보이고, 상대·VS로 부르지 않는다", () => {
    renderCard({ crew: crewOf(8) });
    const row = screen.getByTestId("lobby-crew");
    expect(within(row).getByText("내 크루 8명")).toBeTruthy();
    expect(within(row).getByText("눌러서 같이 할 사람 고르기")).toBeTruthy();
    expect(row.querySelectorAll('[data-testid="lobby-crew-face"]').length).toBe(8);
    expect(row.textContent).not.toMatch(/VS|상대/);
  });

  it("아무도 안 고르고 누르면 빈 목록으로 onInvite (만들기만 연다)", () => {
    const { onInvite } = renderCard({ crew: crewOf(3) });
    fireEvent.click(screen.getByRole("button", { name: "친구 불러오기" }));
    expect(onInvite).toHaveBeenCalledWith([]);
  });

  it("크루를 눌러 고르면 버튼에 인원이 붙고, 고른 사람만 크루 순서대로 넘긴다", () => {
    const { onInvite } = renderCard({ crew: crewOf(4) });
    fireEvent.click(screen.getByRole("button", { name: "크루2 고르기" }));
    fireEvent.click(screen.getByRole("button", { name: "크루0 고르기" }));
    expect(screen.getByRole("button", { name: "크루0 고름" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("2명 골랐어요")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "친구 불러오기 (2명)" }));
    expect(onInvite).toHaveBeenCalledWith([
      { id: "c0", nickname: "크루0", avatar_url: null },
      { id: "c2", nickname: "크루2", avatar_url: null },
    ]);
  });

  it("한 번 더 누르면 고르기가 풀린다", () => {
    const { onInvite } = renderCard({ crew: crewOf(2) });
    fireEvent.click(screen.getByRole("button", { name: "크루1 고르기" }));
    fireEvent.click(screen.getByRole("button", { name: "크루1 고름" }));
    expect(screen.getByRole("button", { name: "크루1 고르기" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "친구 불러오기" }));
    expect(onInvite).toHaveBeenCalledWith([]);
  });

  it("모집 중인 챌린지가 0개면 둘러보기 링크를 숨긴다 (막다른 길 금지)", () => {
    renderCard({ discoverCount: 0 });
    expect(screen.queryByRole("button", { name: /둘러보기/ })).toBeNull();
  });

  it("모집 중인 챌린지가 있으면 개수와 함께 둘러보기를 보여주고 누르면 onDiscover", () => {
    const { onDiscover } = renderCard({ discoverCount: 2 });
    fireEvent.click(screen.getByRole("button", { name: "모집 중인 챌린지 2개 둘러보기 ›" }));
    expect(onDiscover).toHaveBeenCalledTimes(1);
  });

  it("지난 챌린지가 있으면 아래에서 결과를 볼 수 있다고 알려준다", () => {
    renderCard({ endedCount: 6 });
    expect(screen.getByText("지난 챌린지 6개 · 아래에서 결과 보기")).toBeTruthy();
  });

  it("지난 챌린지가 없으면 그 안내를 숨긴다", () => {
    renderCard({ endedCount: 0 });
    expect(screen.queryByText(/지난 챌린지/)).toBeNull();
  });
});
