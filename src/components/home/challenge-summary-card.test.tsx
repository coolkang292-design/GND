// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 작은 대기실(2026-12-06)이 내 진화 단계를 묻는다 — 서버에 묻지 않게 막는다
const looks = vi.hoisted(() => new Map<string, { stage: number; variant: "male" | "female" }>());
vi.mock("@/lib/character-faces", () => ({
  useCharacterFace: () => null,
  useCharacterLook: (id: string | null | undefined) => (id ? (looks.get(id) ?? null) : null),
}));

import { ChallengeSummaryCard } from "./challenge-summary-card";
import type { MyChallenge, MyChallengeScore } from "@/lib/challenge";

const KST = "Asia/Seoul";
/** 2026-08-13(목) 21:00 KST */
const NOW = new Date("2026-08-13T12:00:00Z");

/**
 * ⚠️ **시계를 고정한다.** 이 카드는 안에서 `new Date()`를 부른다 — 고정하지 않으면
 * D-day 단언이 오늘만 맞고 내일 깨지는 테스트가 된다(첫 작성 때 실제로 그랬다).
 */
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

function challengeOf(over: Partial<MyChallenge> = {}): MyChallenge {
  return {
    id: "ch-1",
    name: "8월 챌린지",
    status: "active",
    start_date: "2026-08-01",
    end_date: "2026-08-28",
    created_at: "2026-08-01T00:00:00Z",
    myRole: "host",
    myStatus: "joined",
    ...over,
  } as MyChallenge;
}

const SCORE: MyChallengeScore = {
  achievement: 40.4,
  participation: 20,
  overall: 10.74,
  goalCount: 2,
};

function renderCard(
  challenges: MyChallenge[] | null,
  score: MyChallengeScore | null = null,
) {
  return render(
    <ChallengeSummaryCard
      challenges={challenges}
      timeZone={KST}
      score={score}
    />,
  );
}

describe("ChallengeSummaryCard — 진행 중 챌린지 요약", () => {
  it("조회 전에는 아무것도 그리지 않는다 — 빈 상태가 번쩍이지 않게", () => {
    const { container } = renderCard(null);
    expect(container.innerHTML).toBe("");
  });

  it("이름과 D-day를 적고 그 챌린지로 링크한다", () => {
    renderCard([challengeOf()]);
    expect(screen.getByText("8월 챌린지")).toBeTruthy();
    // 08-13 → 08-28 = 15일 남음. 챌린지 탭의 D-day와 같은 함수로 잰다.
    expect(screen.getByText(/D-15/)).toBeTruthy();
    // ⚠️ `?open=`이 있어야 홈에서 본 챌린지가 탭에서 그대로 열린다.
    //    없으면 탭이 스스로 대표를 골라 **다른 방**이 열릴 수 있다.
    // 2026-10-05: 시안의 `전체 보기 ›`(헤더)와 카드 본체가 **둘 다** 그 방으로 간다.
    expect(screen.getByText("전체 보기").closest("a")?.getAttribute("href")).toBe(
      "/challenge?open=ch-1",
    );
    expect(
      screen.getByText("8월 챌린지").closest("a")?.getAttribute("href"),
    ).toBe("/challenge?open=ch-1");
  });

  it("종료 당일은 D-0이다", () => {
    renderCard([challengeOf({ end_date: "2026-08-13" })]);
    expect(screen.getByText(/D-0/)).toBeTruthy();
  });

  /**
   * ⚠️ 종료일이 지났는데 아직 `active`인 것은 **결과 발표를 기다리는 중**이다.
   * `D-0`으로 뭉개면 종료 당일과 구별이 안 돼 할 일이 안 보인다.
   */
  it("종료일이 지난 진행 중 챌린지는 '종료'로 적는다", () => {
    renderCard([challengeOf({ end_date: "2026-08-12" })]);
    expect(screen.getByText("종료")).toBeTruthy();
    expect(screen.queryByText(/D-0/)).toBeNull();
  });

  it("아직 수락하지 않은 초대는 내 챌린지가 아니다", () => {
    renderCard([challengeOf({ myStatus: "invited" })]);
    expect(screen.queryByText("8월 챌린지")).toBeNull();
    expect(screen.getByText("혼자보다 같이가 더 오래 갑니다")).toBeTruthy();
  });

  it("setup·ended는 진행 중이 아니다", () => {
    renderCard([
      challengeOf({ id: "a", status: "setup" }),
      challengeOf({ id: "b", status: "ended" }),
    ]);
    expect(screen.queryByText("8월 챌린지")).toBeNull();
  });

  it("여러 개면 종료일이 가장 임박한 것을 고른다 — 챌린지 탭과 같은 규칙", () => {
    renderCard([
      challengeOf({ id: "far", name: "먼 챌린지", end_date: "2026-09-30" }),
      challengeOf({ id: "near", name: "가까운 챌린지", end_date: "2026-08-20" }),
    ]);
    expect(screen.getByText("가까운 챌린지")).toBeTruthy();
    expect(screen.queryByText("먼 챌린지")).toBeNull();
  });
});

/**
 * 2026-08-13 사용자 확정 — "한 개 + 외 N개 표시".
 *
 * ⚠️ **카드를 쌓지 않는다.** 진행 중 챌린지 수만큼 늘리면 3개일 때 351px라
 * 성장·스트릭·주간 통계가 접힘선 밖으로 밀린다. 그렇다고 아무 말도 안 하면
 * 사용자는 나머지 챌린지를 못 찾는다.
 */
describe("ChallengeSummaryCard — 진행 중이 여러 개일 때", () => {
  it("카드는 하나만 그린다", () => {
    const { container } = renderCard([
      challengeOf({ id: "a", name: "챌린지A", end_date: "2026-08-20" }),
      challengeOf({ id: "b", name: "챌린지B", end_date: "2026-08-25" }),
      challengeOf({ id: "c", name: "챌린지C", end_date: "2026-08-27" }),
    ]);
    expect(container.querySelectorAll("section")).toHaveLength(1);
  });

  it("나머지가 몇 개인지 말한다", () => {
    renderCard([
      challengeOf({ id: "a", name: "챌린지A", end_date: "2026-08-20" }),
      challengeOf({ id: "b", name: "챌린지B", end_date: "2026-08-25" }),
      challengeOf({ id: "c", name: "챌린지C", end_date: "2026-08-27" }),
    ]);
    expect(screen.getByText("외 2개 · 전체 보기")).toBeTruthy();
  });

  it("하나뿐이면 '외 0개'가 아니라 평소 문구다", () => {
    renderCard([challengeOf()]);
    expect(screen.getByText("전체 보기")).toBeTruthy();
    expect(screen.queryByText(/외 0개/)).toBeNull();
  });

  it("진행 중이 아닌 것은 세지 않는다", () => {
    renderCard([
      challengeOf({ id: "a", end_date: "2026-08-20" }),
      challengeOf({ id: "b", status: "ended" }),
      challengeOf({ id: "c", myStatus: "invited" }),
    ]);
    expect(screen.getByText("전체 보기")).toBeTruthy();
  });
});

/**
 * 2026-08-13 사용자 지시(시안 첨부) — 홈 카드에 목표 진행률과 내 종합점수를 적는다.
 *
 * ⚠️ **두 숫자는 반드시 `getMyChallengeScore`가 준 값이어야 한다.** 카드가 스스로
 * 계산하면 같은 챌린지가 홈에서 40%, 탭에서 38%로 보인다 — 이 저장소가 반복해서
 * 당한 종류의 사고다. 그래서 이 카드는 prop으로만 숫자를 받는다.
 */
describe("ChallengeSummaryCard — 진행률·종합점수", () => {
  it("달성률은 받은 값 그대로, 종합 점수는 내 것도 종료일 공개 (2026-10-08 사용자 결정)", () => {
    renderCard([challengeOf()], SCORE);
    expect(screen.getByText("40%")).toBeTruthy();
    expect(screen.queryByText("10.7")).toBeNull();
    expect(screen.getByText(/종합점수는 마지막 날 공개/)).toBeTruthy();
  });

  it("무엇을 센 숫자인지 글자로 적는다", () => {
    renderCard([challengeOf()], SCORE);
    expect(screen.getByText(/목표 진행률/)).toBeTruthy();
    expect(screen.getByText(/종합점수/)).toBeTruthy();
  });

  /**
   * ⚠️ 아직 안 온 값을 `0%`·`0.0`으로 채우면 **실패한 성적처럼** 읽힌다.
   * 주간 통계가 같은 이유로 `—`를 쓴다(`weekly-stats.tsx`).
   */
  it("점수가 아직 안 왔으면 0으로 채우지 않고 —를 그린다", () => {
    renderCard([challengeOf()], null);
    expect(screen.getAllByText("—")).toHaveLength(1);
    expect(screen.queryByText("0%")).toBeNull();
    expect(screen.queryByText("0.0")).toBeNull();
  });

  it("점수를 못 받아도 이름·기한은 그대로 그린다", () => {
    renderCard([challengeOf()], null);
    expect(screen.getByText("8월 챌린지")).toBeTruthy();
    expect(screen.getByText(/D-15/)).toBeTruthy();
  });

  it("없앤 성과 열람 약속을 하지 않는다 (2026-12-31)", () => {
    renderCard([challengeOf()], SCORE);
    expect(screen.queryByText(/성과 공개/)).toBeNull();
  });
});

/**
 * 2026-08-13 사용자 지시 — "챌린지가 없으면 함께 하면 운동을 지속하는 확률이
 * 올라간다는 마케팅 문구로 표시".
 */
describe("ChallengeSummaryCard — 챌린지가 없을 때", () => {
  /**
   * 2026-12-06 빈 대결 대기실 P2 — 지금 할 챌린지(진행·준비·초대)가 하나도 없으면
   * 권유 문구 대신 작은 NEXT BATTLE 대기실이 서고, 누르면 챌린지 탭(큰 대기실)으로 간다.
   */
  function renderWithUser(challenges: MyChallenge[]) {
    return render(<ChallengeSummaryCard challenges={challenges} timeZone={KST} score={null} userId="me" />);
  }

  it("챌린지가 0개면 작은 NEXT BATTLE 대기실이 서고 챌린지 탭으로 보낸다 — 옛 권유 문구는 없다", () => {
    renderWithUser([]);
    const lobby = screen.getByTestId("home-battle-lobby");
    expect(lobby.textContent).toContain("NEXT BATTLE");
    expect(lobby.textContent).toContain("친구 불러오기");
    expect(lobby.querySelector("a")?.getAttribute("href")).toBe("/challenge");
    expect(screen.queryByText("혼자보다 같이가 더 오래 갑니다")).toBeNull();
  });

  it("종료한 챌린지만 있어도 대기실이다", () => {
    renderWithUser([challengeOf({ status: "ended" })]);
    expect(screen.getByTestId("home-battle-lobby")).toBeTruthy();
  });

  it("준비 중이나 초대받은 챌린지가 있으면 대기실 대신 예전 권유 카드 — 그쪽이 먼저다", () => {
    renderWithUser([challengeOf({ status: "setup" })]);
    expect(screen.queryByTestId("home-battle-lobby")).toBeNull();
    expect(screen.getByText("혼자보다 같이가 더 오래 갑니다")).toBeTruthy();
    cleanup();
    renderWithUser([challengeOf({ status: "setup", myStatus: "invited" })]);
    expect(screen.queryByTestId("home-battle-lobby")).toBeNull();
  });

  it("진행 중이면 대기실이 아니라 요약 카드다", () => {
    renderWithUser([challengeOf()]);
    expect(screen.queryByTestId("home-battle-lobby")).toBeNull();
    expect(screen.getByText("8월 챌린지")).toBeTruthy();
  });

  it("내 진화 캐릭터가 있으면 그림, 없으면 아바타", () => {
    looks.set("me", { stage: 2, variant: "female" });
    const { container } = renderWithUser([]);
    expect(container.querySelector('[data-testid="home-lobby-me"] img')?.getAttribute("src") ?? "").toContain("char-2");
    looks.clear();
  });

  it("대기실도 지어낸 통계를 적지 않는다", () => {
    const { container } = renderWithUser([]);
    expect(container.textContent ?? "").not.toMatch(/\d+\s*(배|%)/);
  });

  it("함께하기를 권하고 챌린지 탭으로 보낸다", () => {
    renderCard([]);
    expect(screen.getByText("혼자보다 같이가 더 오래 갑니다")).toBeTruthy();
    expect(screen.getByText("챌린지 시작하기 ›").getAttribute("href")).toBe(
      "/challenge",
    );
  });

  /**
   * ⚠️ **출처 없는 수치를 쓰지 않는다.** `3배`·`87%` 같은 숫자는 근거가 있어야
   * 한다. 이 앱은 운동 처방 근거를 인용과 함께 적는 규약이 있어서, 앱이 스스로
   * 만든 통계는 그 규약을 무너뜨린다.
   */
  it("지어낸 통계를 적지 않는다", () => {
    const { container } = renderCard([]);
    expect(container.textContent ?? "").not.toMatch(/\d+\s*(배|%)/);
  });
});

/**
 * 2026-10-05 사용자 확정 — "진행 중 챌린지는 내 목표·활동을 표시하고, TOP 3는 종료 후".
 * 시안의 `#3 · 12명 중 · 1위까지 2회`를 그대로 옮기면 진행 중 참가자 공개 순위가 된다.
 * **부정 확인**이라 일부러 고장 내면(순위 문구를 넣으면) 이 단언이 실패한다.
 */
describe("ChallengeSummaryCard — 진행 중에는 순위를 말하지 않는다", () => {
  it("등수·인원 대비 순위·1위까지 남은 횟수를 그리지 않는다", () => {
    const { container } = renderCard([challengeOf()], SCORE);
    expect(container.textContent).not.toMatch(/#\d/);
    expect(container.textContent).not.toMatch(/\d+위/);
    expect(container.textContent).not.toMatch(/명 중/);
    expect(container.textContent).not.toMatch(/1위까지/);
  });
});

describe("함께 모으는 방 (0169)", () => {
  it("목표 진행률·점수 대신 며칠째인지와 달리러 가기를 보여 준다", () => {
    renderCard([challengeOf({ goal_style: "together" })], SCORE);
    expect(screen.getByText("달리러 가기")).toBeTruthy();
    expect(document.body.textContent).toMatch(/DAY 13 \/ 28/);
    expect(document.body.textContent).not.toMatch(/목표 진행률|종합점수|연속 시 성과 공개|40%/);
    cleanup();
    renderCard([challengeOf()], SCORE);
    expect(document.body.textContent).toMatch(/목표 진행률/);
    expect(screen.queryByText("달리러 가기")).toBeNull();
  });
});
