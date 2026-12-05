// @vitest-environment jsdom

/**
 * 대결 대기실 BATTLE READY (2026-12-05) — 표현만 한다. 시작 조건·버튼은 다른 카드가 맡는다.
 * 계획서 §5: 혼자면 빈 자리 + 초대(가짜 상대 금지) · 2명이면 1:1 · 3명 이상이면 줄 세우기 · 단체전은 레드 vs 블루.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChallengeParticipantProfile as Profile } from "@/lib/challenge";
import type { UserGoal } from "@/lib/types";

const looks = vi.hoisted(() => new Map<string, { stage: number; variant: "male" | "female" }>());
vi.mock("@/lib/character-faces", () => ({
  useCharacterFace: () => null,
  useCharacterLook: (id: string | null | undefined) => (id ? (looks.get(id) ?? null) : null),
}));

import { BattleReadyCard } from "./battle-ready-card";

afterEach(() => {
  cleanup();
  looks.clear();
});

const p = (id: string, nickname: string): Profile =>
  ({ id, nickname, avatar_url: null });

const g = (goal_type: UserGoal["goal_type"], target_value: number, qualifier: number | null = null): UserGoal => ({
  id: `g-${goal_type}`,
  user_id: "me",
  challenge_id: "c1",
  group_id: "grp",
  goal_type,
  target_value,
  unit: "일",
  planned_days: 3,
  qualifier,
  created_at: "2026-12-05T00:00:00Z",
  updated_at: "2026-12-05T00:00:00Z",
});

/** 형 화면 목표 — 기본 + 웨이트 일수 + 유산소 시간 + 자동 유산소 일수 → 109점 */
const myGoals = [g("workout_days", 12), g("weight_days", 12, 1), g("cardio_time", 360), g("cardio_days", 12, 1)];

function renderCard(over: Partial<Parameters<typeof BattleReadyCard>[0]> = {}) {
  const onInvite = vi.fn();
  const onProfile = vi.fn();
  render(
    <BattleReadyCard
      startDate="2026-12-12"
      endDate="2027-01-08"
      scoringVersion={2}
      members={[p("me", "헬스장주주"), p("b", "근육은퇴근중")]}
      userId="me"
      goalUserIds={new Set(["me"])}
      myGoals={myGoals}
      canInvite
      onInvite={onInvite}
      onProfile={onProfile}
      {...over}
    />,
  );
  return { onInvite, onProfile };
}

describe("BattleReadyCard", () => {
  it("2명 개인전 — 나 VS 상대, 각자 목표 상태와 내 기본 점수(109점)를 보여 준다", () => {
    renderCard();
    const card = screen.getByTestId("battle-ready-card");
    expect(card.textContent).toContain("BATTLE READY");
    expect(card.textContent).toContain("12월 12일 ~ 1월 8일 · 28일");
    const left = screen.getByTestId("battle-fighter-left");
    const right = screen.getByTestId("battle-fighter-right");
    expect(left.textContent).toContain("헬스장주주");
    expect(left.textContent).toContain("목표 설정 완료");
    expect(right.textContent).toContain("근육은퇴근중");
    expect(right.textContent).toContain("목표 설정 중");
    expect(screen.getByTestId("battle-my-score").textContent).toContain("109점");
    expect(screen.getByTestId("battle-my-score").textContent).toContain("활동 점수");
    // 시작 버튼을 여기 또 두지 않는다 (부정 확인)
    expect(within(card).queryByRole("button", { name: /시작/ })).toBeNull();
  });

  it("진화 단계를 알면 전신 캐릭터를, 모르면 기존 아바타를 그린다 — 상대는 좌우를 뒤집는다", () => {
    looks.set("b", { stage: 3, variant: "female" });
    renderCard();
    const right = screen.getByTestId("battle-fighter-right");
    const img = right.querySelector("img");
    expect(img?.getAttribute("src")).toContain("female");
    expect(img?.getAttribute("src")).toContain("char-3");
    expect(img?.className).toContain("-scale-x-100");
    expect(screen.getByTestId("battle-fighter-left").querySelector("img[src*='char-']")).toBeNull();
  });

  it("혼자면 가짜 상대 없이 빈 자리 + 친구 초대 버튼", () => {
    const { onInvite } = renderCard({ members: [p("me", "헬스장주주")] });
    expect(screen.queryByTestId("battle-fighter-right")).toBeNull();
    expect(screen.getByTestId("battle-empty-slot").textContent).toContain("도전자를 기다리는 중");
    fireEvent.click(screen.getByRole("button", { name: "친구 초대하기" }));
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it("초대할 수 없으면 초대 버튼이 없다", () => {
    renderCard({ members: [p("me", "헬스장주주")], canInvite: false });
    expect(screen.queryByRole("button", { name: "친구 초대하기" })).toBeNull();
  });

  it("3명 이상이면 특정 1명과의 대결로 보이지 않게 '2명과 대결'로 줄 세운다", () => {
    renderCard({
      members: [p("me", "나"), p("b", "B"), p("c", "C")],
      goalUserIds: new Set(["me", "c"]),
    });
    expect(screen.queryByTestId("battle-fighter-right")).toBeNull();
    const side = screen.getByTestId("battle-group-side");
    expect(side.textContent).toContain("2명과 대결");
    expect(side.textContent).toContain("목표 설정 1/2");
  });

  it("단체전은 레드 팀 VS 블루 팀, 팀마다 목표 설정 인원을 센다", () => {
    renderCard({
      members: [p("me", "나"), p("b", "B"), p("c", "C"), p("d", "D")],
      goalUserIds: new Set(["me", "b", "c"]),
      team: {
        teams: [
          { id: "t2", challenge_id: "c1", slot: 2, name: "파랑불꽃", color: "blue", locked_member_count: null },
          { id: "t1", challenge_id: "c1", slot: 1, name: "빨강번개", color: "red", locked_member_count: null },
        ],
        assignments: [
          { userId: "me", teamId: "t1" },
          { userId: "b", teamId: "t1" },
          { userId: "c", teamId: "t2" },
          { userId: "d", teamId: "t2" },
        ],
      },
    });
    const red = screen.getByTestId("battle-team-1");
    const blue = screen.getByTestId("battle-team-2");
    expect(red.textContent).toContain("레드 팀 · 내 팀");
    expect(red.textContent).toContain("빨강번개");
    expect(red.textContent).toContain("목표 설정 2/2명");
    expect(blue.textContent).toContain("블루 팀");
    expect(blue.textContent).not.toContain("내 팀");
    expect(blue.textContent).toContain("목표 설정 1/2명");
    // 레드가 먼저(왼쪽)
    expect(red.compareDocumentPosition(blue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("옛 규칙(v1)은 활동 점수를 말하지 않는다", () => {
    renderCard({ scoringVersion: 1 });
    expect(screen.getByTestId("battle-my-score").textContent).not.toContain("활동 점수");
  });
});
