// @vitest-environment jsdom

/**
 * 대결 대기실 BATTLE READY (2026-12-05) — 표현만 한다. 시작 조건·버튼은 다른 카드가 맡는다.
 * 계획서 §5·§12: 혼자면 빈 자리 + 초대(가짜 상대 금지) · 2명이면 1:1 · 3명 이상이면 각자의 전신 캐릭터로
 * 개인 난전(FREE FOR ALL) · 단체전은 레드 vs 블루.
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
    expect(screen.getByTestId("battle-empty-slot").textContent).toContain("겁 없는 도전자를 기다리는 중");
    fireEvent.click(screen.getByRole("button", { name: "친구 초대하기" }));
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  it("초대할 수 없으면 초대 버튼이 없다", () => {
    renderCard({ members: [p("me", "헬스장주주")], canInvite: false });
    expect(screen.queryByRole("button", { name: "친구 초대하기" })).toBeNull();
  });

  // ── 3명 이상 개인전 = FREE FOR ALL (계획서 §12, 2026-12-06) ─────────────────────────
  // 옛 모양(나 VS "N명과 대결" + 동그라미 얼굴 4개)은 팀 대 개인처럼 보여서 바꿨다.

  it("3명이면 TRIPLE BATTLE — 가운데 VS 없이 세 명 모두 각자 칸, 나는 첫 칸(YOU)", () => {
    const { onProfile } = renderCard({
      members: [p("b", "B"), p("me", "나"), p("c", "C")],
      goalUserIds: new Set(["me", "c"]),
    });
    const card = screen.getByTestId("battle-ready-card");
    expect(card.querySelector("h2")?.textContent).toBe("TRIPLE BATTLE");
    expect(screen.getByTestId("battle-ffa-mode").textContent).toBe("FREE FOR ALL · 개인전 · 3명");
    // 옛 모양이 없어졌는지 (부정 확인)
    expect(screen.queryByTestId("battle-group-side")).toBeNull();
    expect(card.textContent).not.toContain("명과 대결");
    expect(screen.queryByTestId("battle-fighter-left")).toBeNull();
    expect(card.textContent).not.toContain("VS");
    const lineup = screen.getByTestId("battle-ffa-lineup");
    expect(lineup.getAttribute("data-layout")).toBe("triple");
    const players = within(lineup).getAllByTestId("battle-ffa-player");
    expect(players).toHaveLength(3);
    // 나 먼저, 나머지는 원래 순서
    expect(players.map((b) => b.getAttribute("title"))).toEqual(["나", "B", "C"]);
    expect(players[0].getAttribute("data-me")).toBe("true");
    expect(players[0].textContent).toContain("YOU");
    expect(players[0].className).toContain("col-span-2"); // 삼각형 꼭짓점
    expect(players.slice(1).every((b) => !b.textContent?.includes("YOU"))).toBe(true);
    // 준비 상태는 글자로도
    expect(players[0].textContent).toContain("READY");
    expect(players[1].textContent).toContain("준비 중");
    expect(players[1].getAttribute("aria-label")).toBe("B 프로필 보기, 목표 설정 중");
    expect(screen.getByTestId("battle-ffa-ready").textContent).toBe("목표 설정 2/3명");
    expect(lineup.textContent).toContain("탈락 없이 각자 점수로 순위를 겨뤄요");
    fireEvent.click(players[2]);
    expect(onProfile).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }));
    // 시작 버튼을 여기 두지 않는다
    expect(within(card).queryByRole("button", { name: /시작/ })).toBeNull();
  });

  it("다인 개인전도 각자의 진화 캐릭터 — 상대를 뒤집거나 진영 색으로 묶지 않는다, 모르면 아바타", () => {
    looks.set("me", { stage: 2, variant: "male" });
    looks.set("b", { stage: 7, variant: "female" });
    // c는 단계를 모른다 → 동그라미 아바타
    renderCard({ members: [p("me", "나"), p("b", "B"), p("c", "C")], goalUserIds: new Set(["me", "b", "c"]) });
    const players = screen.getAllByTestId("battle-ffa-player");
    const srcOf = (el: HTMLElement) => el.querySelector("img[src*='char-']")?.getAttribute("src") ?? null;
    expect(srcOf(players[0])).toContain("char-2");
    expect(srcOf(players[0])).not.toContain("female");
    expect(srcOf(players[1])).toContain("char-7");
    expect(srcOf(players[1])).toContain("female");
    expect(srcOf(players[2])).toBeNull();
    const imgs = [...screen.getByTestId("battle-ffa-lineup").querySelectorAll("img[src*='char-']")];
    expect(imgs.some((i) => i.className.includes("-scale-x-100"))).toBe(false);
    const html = screen.getByTestId("battle-ffa-lineup").innerHTML;
    expect(html).not.toMatch(/team-red|team-blue|레드|블루/);
    expect(screen.getByTestId("battle-ffa-ready").textContent).toBe("목표 설정 3/3명");
  });

  it("캐릭터 그림이 깨지면 그 사람만 아바타로 내려가고 칸은 남는다", () => {
    looks.set("b", { stage: 4, variant: "male" });
    renderCard({ members: [p("me", "나"), p("b", "B"), p("c", "C")] });
    const b = screen.getAllByTestId("battle-ffa-player")[1];
    const img = b.querySelector("img[src*='char-']") as HTMLImageElement;
    expect(img).not.toBeNull();
    fireEvent.error(img);
    expect(b.querySelector("img[src*='char-']")).toBeNull();
    expect(b.getAttribute("title")).toBe("B");
    expect(screen.getAllByTestId("battle-ffa-player")).toHaveLength(3);
  });

  const many = (n: number) => [p("me", "나"), ...Array.from({ length: n - 1 }, (_, i) => p(`u${i}`, `참가자${i + 1}`))];

  it.each([
    [4, "quad", "QUAD BATTLE", "battle-ffa-grid"],
    [5, "royale-grid", "BATTLE ROYALE", "battle-ffa-grid"],
    [6, "royale-grid", "BATTLE ROYALE", "battle-ffa-grid"],
    [7, "royale-scroll", "BATTLE ROYALE", "battle-ffa-scroll"],
    [10, "royale-scroll", "BATTLE ROYALE", "battle-ffa-scroll"],
    [20, "royale-scroll", "BATTLE ROYALE", "battle-ffa-scroll"],
  ])("%i명 — %s, 실제 참가자만 빠짐없이(가짜 칸 없음)", (n, layout, label, box) => {
    const members = many(n);
    const ready = new Set(members.filter((_, i) => i % 2 === 0).map((m) => m.id));
    renderCard({ members, goalUserIds: ready });
    expect(screen.getByTestId("battle-ready-card").querySelector("h2")?.textContent).toBe(label);
    expect(screen.getByTestId("battle-ffa-mode").textContent).toBe(`FREE FOR ALL · 개인전 · ${n}명`);
    const lineup = screen.getByTestId("battle-ffa-lineup");
    expect(lineup.getAttribute("data-layout")).toBe(layout);
    const players = within(screen.getByTestId(box)).getAllByTestId("battle-ffa-player");
    expect(players).toHaveLength(n);
    expect(new Set(players.map((b) => b.getAttribute("title"))).size).toBe(n);
    expect(players[0].getAttribute("data-me")).toBe("true");
    expect(players.filter((b) => b.getAttribute("data-me") === "true")).toHaveLength(1);
    expect(screen.getByTestId("battle-ffa-ready").textContent).toBe(`목표 설정 ${ready.size}/${n}명`);
    if (layout === "royale-grid") expect(screen.getByTestId(box).className).toContain("grid-cols-3");
    if (layout === "quad") expect(screen.getByTestId(box).className).toContain("grid-cols-2");
  });

  it("7명 이상은 가로로 밀어 보는 명단 — 이름표가 붙고 키보드로 닿는다, 페이지는 세로로만", () => {
    renderCard({ members: many(10) });
    const scroller = screen.getByRole("region", { name: "참가자 10명 명단, 옆으로 밀어 보기" });
    expect(scroller.getAttribute("tabindex")).toBe("0");
    expect(scroller.className).toContain("overflow-x-auto");
    expect(scroller.className).toContain("snap-x");
    expect(screen.getByTestId("battle-ffa-lineup").textContent).toContain("전체 10명 · 옆으로 밀어 보기");
    // 칸 폭이 고정이라 줄만 옆으로 넘친다
    expect(within(scroller).getAllByTestId("battle-ffa-player").every((b) => b.className.includes("flex-none"))).toBe(true);
  });

  it("다인 개인전에서도 내 점수는 한 번만, 다른 사람 점수는 보이지 않는다", () => {
    renderCard({ members: many(6) });
    const score = screen.getAllByTestId("battle-my-score");
    expect(score).toHaveLength(1);
    expect(score[0].textContent).toContain("109점");
    expect(screen.getByTestId("battle-ffa-lineup").textContent).not.toMatch(/\d+점/);
  });

  it("같은 사람이 명단에 두 번 와도 한 칸만", () => {
    renderCard({ members: [p("me", "나"), p("b", "B"), p("b", "B"), p("c", "C")] });
    expect(screen.getAllByTestId("battle-ffa-player")).toHaveLength(3);
    expect(screen.getByTestId("battle-ffa-mode").textContent).toContain("3명");
  });

  it("내가 명단에 없으면 카드를 숨긴다(가짜 나 없음)", () => {
    renderCard({ members: [p("b", "B"), p("c", "C"), p("d", "D")] });
    expect(screen.queryByTestId("battle-ready-card")).toBeNull();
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

  it("단체전도 1:1처럼 각자의 전신 캐릭터로 선다 — 내 팀은 내가 맨 앞, 상대 팀은 좌우를 뒤집고, 누르면 프로필", () => {
    // 2026-12-05 사용자 요청: "단체전도 이와 같은 형태로, 각자가 가지고 있는 캐릭터 이용해서"
    looks.set("me", { stage: 2, variant: "male" });
    looks.set("b", { stage: 5, variant: "female" });
    looks.set("c", { stage: 4, variant: "male" });
    looks.set("d", { stage: 6, variant: "female" });
    looks.set("e", { stage: 1, variant: "male" });
    const { onProfile } = renderCard({
      members: [p("b", "B"), p("me", "나"), p("c", "C"), p("d", "D"), p("e", "E")],
      goalUserIds: new Set(["me", "b", "c", "d"]),
      team: {
        teams: [
          { id: "t1", challenge_id: "c1", slot: 1, name: "빨강번개", color: "red", locked_member_count: null },
          { id: "t2", challenge_id: "c1", slot: 2, name: "파랑불꽃", color: "blue", locked_member_count: null },
        ],
        assignments: [
          { userId: "b", teamId: "t1" },
          { userId: "me", teamId: "t1" },
          { userId: "c", teamId: "t2" },
          { userId: "d", teamId: "t2" },
          { userId: "e", teamId: "t2" },
        ],
      },
    });
    const red = screen.getByTestId("battle-team-1");
    const blue = screen.getByTestId("battle-team-2");
    // 팀원 수만큼 각자의 캐릭터 (아바타 동그라미가 아니라 전신)
    const redImgs = [...red.querySelectorAll("img[src*='char-']")];
    const blueImgs = [...blue.querySelectorAll("img[src*='char-']")];
    expect(redImgs).toHaveLength(2);
    expect(blueImgs).toHaveLength(3);
    // 내 팀은 내가 맨 앞
    const front = within(red).getByTestId("battle-squad-front");
    expect(front.getAttribute("aria-label")).toBe("나 프로필 보기");
    expect(front.querySelector("img")?.getAttribute("src")).toContain("char-2");
    // 상대 팀은 왼쪽을 바라본다(뒤집기), 내 팀은 안 뒤집는다
    expect(blueImgs.every((i) => i.className.includes("-scale-x-100"))).toBe(true);
    expect(redImgs.some((i) => i.className.includes("-scale-x-100"))).toBe(false);
    // 목표를 아직 안 정한 사람은 흐리게
    const eBtn = within(blue).getByRole("button", { name: "E 프로필 보기" });
    expect(eBtn.className).toContain("opacity-");
    fireEvent.click(within(blue).getByRole("button", { name: "D 프로필 보기" }));
    expect(onProfile).toHaveBeenCalledWith(expect.objectContaining({ id: "d" }));
    expect(blue.textContent).toContain("목표 설정 2/3명");
  });

  it("옛 규칙(v1)은 활동 점수를 말하지 않는다", () => {
    renderCard({ scoringVersion: 1 });
    expect(screen.getByTestId("battle-my-score").textContent).not.toContain("활동 점수");
  });
});
