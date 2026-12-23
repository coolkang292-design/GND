// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodSessionRow } from "@/lib/challenge";

vi.mock("@/lib/challenge-rewards", () => ({
  getMyRewardLedgers: vi.fn().mockResolvedValue({
    currentTotalXp: 0, xpRows: [], pointRows: [], badgeEarnedAts: [],
  }),
}));

import { ChallengeDetail } from "./challenge-detail";

type Props = Parameters<typeof ChallengeDetail>[0];
const noop = vi.fn();
const run = (userId: string, iso: string, km: number): PeriodSessionRow => ({
  userId,
  completedAt: iso,
  exercises: [
    {
      exerciseType: "cardio", exerciseName: "러닝", bodyPart: null,
      sets: [{ weightKg: null, reps: null, distanceMeters: km * 1000, durationSeconds: 1800, isCompleted: true }],
    },
  ],
});
const base = {
  challenge: {
    id: "c", name: "함께 달리기", status: "active", myStatus: "joined", live_ranking: false, scoring_version: 2,
    start_date: "2027-01-01", end_date: "2027-01-30", created_by: "host", recruit_image_url: null, photo_required: true,
    donation_enabled: true, donation_per_km: 100, community_goal_km: 200, donation_sponsor: "랩장",
  },
  userId: "me", todayKey: "2027-01-10", detailsAreCurrent: true,
  members: [], goals: [], approvals: new Set(), stats: new Map(),
  sessionRows: [
    run("me", "2027-01-05T03:00:00Z", 30),
    run("b", "2027-01-10T01:00:00Z", 10),
    run("host", "2027-01-10T01:00:00Z", 99),
  ],
  participants: [
    { user_id: "host", role: "host", status: "joined" },
    { user_id: "me", role: "member", status: "joined" },
    { user_id: "b", role: "member", status: "joined" },
  ],
  plans: [], timeZone: "Asia/Seoul", completedAts: [], busy: false, share: null,
  onBack: noop, onOpenGoals: noop, onAcceptInvite: noop, onDeclineInvite: noop, onStart: noop, onApprove: noop,
  onLeave: noop, onCancelChallenge: noop, onFinalize: noop, onShare: noop, onOpenManage: noop, onProfile: noop,
  onDiscover: noop, onGoalRaised: noop,
} as unknown as Props;
const show = (over: Partial<Props> = {}, challenge: Record<string, unknown> = {}) =>
  render(<ChallengeDetail {...base} {...over} challenge={{ ...base.challenge, ...challenge } as Props["challenge"]} />);
const card = () => within(screen.getByRole("region", { name: "기부 현황" }));
/** 이름표 옆의 값 */
const fact = (label: string) => card().getByText(label).nextElementSibling?.textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T05:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("기부 현황 카드", () => {
  it("진행 중 — 방장을 뺀 합계·금액·오늘 거리·내 기여를 보여 준다", () => {
    const onRefresh = vi.fn();
    show({ onRefresh });
    expect(fact("전체 누적 거리")).toBe("40.0km");
    expect(fact("예상 기부금")).toBe("4,000원");
    expect(fact("참가자 (방장 제외)")).toBe("2명");
    expect(fact("오늘 거리")).toBe("10.0km");
    expect(card().getByText("20% 달성")).toBeTruthy();
    expect(card().getByRole("progressbar").getAttribute("aria-valuenow")).toBe("20");
    expect(card().getByText(/내가 보탠 거리/).textContent).toContain("30.0km · 전체의 75.0%");
    expect(card().getByText("1km마다 100원, 랩장님이 기부해요")).toBeTruthy();
    fireEvent.click(card().getByRole("button", { name: "기부 현황 새로고침" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("일반 챌린지에는 어느 상태에서도 카드가 없다", () => {
    for (const status of ["setup", "active", "ended"]) {
      show({}, { status, donation_enabled: false });
      expect(screen.queryByRole("region", { name: "기부 현황" })).toBeNull();
      cleanup();
    }
  });

  it("시작 전 — 약속만 말하고 아직 없는 숫자는 안 그린다", () => {
    show({ sessionRows: null, participants: null }, { status: "setup" });
    expect(fact("공동 목표")).toBe("200km");
    expect(card().getByText(/사진을 올린 걷기·달리기만/)).toBeTruthy();
    expect(card().queryByText("예상 기부금")).toBeNull();
    expect(card().queryByRole("progressbar")).toBeNull();
    cleanup();
    show({}, { status: "setup", photo_required: false });
    expect(card().queryByText(/사진을 올린/)).toBeNull();
  });

  it("종료 — 결과 화면에도 최종 숫자가 남는다", () => {
    show({}, { status: "ended" });
    expect(screen.getByText("챌린지 결과")).toBeTruthy();
    expect(fact("최종 누적 거리")).toBe("40.0km");
    expect(fact("최종 예상 기부금")).toBe("4,000원");
    expect(card().queryByText("오늘 거리")).toBeNull();
    expect(card().queryByRole("button")).toBeNull();
  });

  it("못 읽었으면 0원이 아니라 못 읽었다고 말한다", () => {
    const onRefresh = vi.fn();
    show({ participants: null, onRefresh });
    expect(card().queryByText("예상 기부금")).toBeNull();
    fireEvent.click(card().getByRole("button", { name: "다시 시도" }));
    expect(onRefresh).toHaveBeenCalled();
    cleanup();
    show({ detailsAreCurrent: false, detailsFailed: true, sessionRows: null, participants: null });
    expect(card().getByText("기부 현황을 불러오지 못했어요")).toBeTruthy();
    cleanup();
    show({ detailsAreCurrent: false, sessionRows: null, participants: null });
    expect(card().getByText("기부 현황을 불러오는 중…")).toBeTruthy();
  });

  it("공동 목표를 넘기면 막대는 꽉 차고 숫자는 넘은 대로 보인다", () => {
    show({}, { community_goal_km: 32 });
    expect(card().getByText("125% 달성")).toBeTruthy();
    expect(card().getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  });
});
