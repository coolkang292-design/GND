// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodSessionRow } from "@/lib/challenge";

vi.mock("@/lib/challenge-rewards", () => ({
  getMyRewardLedgers: vi.fn().mockResolvedValue({
    currentTotalXp: 0, xpRows: [], pointRows: [], badgeEarnedAts: [],
  }),
}));

import { TOGETHER_ART } from "@/lib/domain/challenge-art";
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
  it("진행 중 — 방장까지 모두 더한 합계·금액·오늘 거리·내 기여를 보여 준다", () => {
    const onRefresh = vi.fn();
    show({ onRefresh });
    expect(fact("전체 누적 거리")).toBe("139.0km");
    expect(fact("예상 기부금")).toBe("13,900원");
    expect(fact("함께하는 사람")).toBe("3명");
    expect(fact("오늘 거리")).toBe("109.0km");
    expect(card().getByText("69% 달성")).toBeTruthy();
    expect(card().getByRole("progressbar").getAttribute("aria-valuenow")).toBe("69");
    expect(fact("내가 보탠 거리")).toBe("30.0km");
    expect(fact("내가 달린 날")).toBe("1일 / 30일");
    expect(card().getByText("1km마다 100원, 랩장님이 기부해요")).toBeTruthy();
    fireEvent.click(card().getByRole("button", { name: "기부 현황 새로고침" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("내 몫과 달린 날 도장 — 거리를 보탠 날에만 찍힌다", () => {
    show();
    expect(card().getByRole("img", { name: "다 같이 139.0km 가운데 나 30.0km" })).toBeTruthy();
    expect(card().getByText("21.6%")).toBeTruthy();
    const days = () => within(card().getByRole("region", { name: "달린 날 도장" })).getAllByRole("img").map((e) => e.getAttribute("aria-label"));
    expect(days()).toHaveLength(31);
    expect(days().filter((d) => d?.includes("달림"))).toEqual(["1월 5일 30.0km 달림"]);
    expect(card().queryByRole("button", { name: "다음 달" })).toBeNull();
    cleanup();
    // 두 달에 걸치면 달을 넘길 수 있고, 기간 밖 달로는 못 간다
    show({ sessionRows: [run("me", "2027-02-02T03:00:00Z", 4)] }, { end_date: "2027-02-05" });
    expect(card().getByText("1월 달린 날 도장")).toBeTruthy();
    expect((card().getByRole("button", { name: "이전 달" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(card().getByRole("button", { name: "다음 달" }));
    expect(days()).toHaveLength(28);
    expect(days().filter((d) => d?.includes("달림"))).toEqual(["2월 2일 4.0km 달림"]);
    expect((card().getByRole("button", { name: "다음 달" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    // 아직 안 달렸으면 도장도 퍼센트도 없다
    show({ sessionRows: [run("b", "2027-01-05T03:00:00Z", 9)] });
    expect(card().getByText("아직 보탠 거리가 없어요")).toBeTruthy();
    expect(days().filter((d) => d?.includes("달림"))).toEqual([]);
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

  it("함께 모으는 방이라 겨루기 화면을 안 쓴다 — 일반 방은 그대로다", () => {
    const goals = [{ id: "g", user_id: "me", goal_type: "workout_days", target_value: 12, qualifier: null, planned_days: 3, unit: "일" }] as unknown as Props["goals"];
    const members = [{ id: "me", nickname: "나", avatar_url: null }, { id: "b", nickname: "나비", avatar_url: null }] as unknown as Props["members"];
    // 사진이 없는 방(머리)과 있는 방(아래 카드) 둘 다
    for (const recruit_image_url of [null, "/x.png"]) {
      show({ goals, members }, { status: "setup", recruit_image_url, donation_enabled: false });
      expect(screen.getByLabelText("대결 준비")).toBeTruthy();
      cleanup();
      show({ goals, members }, { status: "setup", recruit_image_url });
      expect(screen.queryByLabelText("대결 준비")).toBeNull();
      expect(screen.getByRole("heading", { level: 1, name: "함께 달리기" })).toBeTruthy();
      cleanup();
    }
    // 진행 중 — 점수·미션 칸 없이 셋만 있고, 달리기 버튼이 바로 보인다 (0169)
    show({ goals, members });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["현황", "순위", "피드"]);
    expect(screen.queryByRole("heading", { name: "내 진행" })).toBeNull();
    expect(screen.getByRole("button", { name: /뛰고 왔어요/ })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/종합점수|미션/);
    cleanup();
    show({ goals, members }, { donation_enabled: false });
    expect(screen.getAllByRole("tab").length).toBeGreaterThan(3);
    expect(screen.queryByRole("button", { name: /뛰고 왔어요/ })).toBeNull();
  });

  it("기여 순위 — 위 3명과 나만 보이고, 누르면 모두 보인다", () => {
    const ids = ["b", "c", "d", "e", "me", "idle"];
    const members = ["host", ...ids].map((id) => ({ id, nickname: `이름-${id}`, avatar_url: null })) as unknown as Props["members"];
    const participants = [{ user_id: "host", role: "host" as const, status: "joined" }, ...ids.map((user_id) => ({ user_id, role: "member" as const, status: "joined" }))];
    const sessionRows = [50, 40, 30, 20, 10].map((km, i) => run(ids[i], "2027-01-05T03:00:00Z", km));
    const onProfile = vi.fn();
    show({ members, participants, sessionRows, onProfile });
    fireEvent.click(screen.getByRole("tab", { name: "순위" }));
    const box = within(screen.getByRole("region", { name: "기부 기여 순위" }));
    const names = () => box.getAllByRole("listitem").map((li) => li.textContent?.match(/이름-\w+?(?=\(|\d)/)?.[0]);
    expect(names()).toEqual(["이름-b", "이름-c", "이름-d", "이름-me"]);
    expect(box.getByRole("button", { name: "5위 이름-me 10.0km 달린 날 1일 1,000원" })).toBeTruthy();
    expect(box.getByText("10.0km만 더 보태면 바로 위 사람과 같아져요.")).toBeTruthy();
    expect(box.getByText("아직 시작 전 2명")).toBeTruthy(); // idle + 방장
    expect(box.queryByText(/이름-idle|이름-host/)).toBeNull();
    fireEvent.click(box.getByRole("button", { name: "5명 모두 보기" }));
    expect(box.getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(box.getByRole("button", { name: /^1위/ }));
    expect(onProfile).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
    cleanup();
    show({ members, participants, sessionRows }, { status: "ended" });
    expect(within(screen.getByRole("region", { name: "기부 기여 순위" })).queryByText(/더 보태면/)).toBeNull();
    cleanup();
    show({ members, participants, sessionRows }, { donation_enabled: false });
    for (const tab of screen.getAllByRole("tab")) {
      fireEvent.click(tab);
      expect(screen.queryByRole("region", { name: "기부 기여 순위" })).toBeNull();
    }
  });

  it("공동 목표 방 (0166) — 돈 이야기 없이 거리만, 방장도 함께 센다", () => {
    const over = { donation_enabled: false, goal_style: "together" as const };
    show({ members: [{ id: "host", nickname: "방장", avatar_url: null }] as unknown as Props["members"] }, over);
    const box = within(screen.getByRole("region", { name: "공동 목표 현황" }));
    const value = (label: string) => box.getByText(label).nextElementSibling?.textContent;
    expect(value("전체 누적 거리")).toBe("139.0km");
    expect(value("목표까지")).toBe("61.0km");
    expect(value("함께하는 사람")).toBe("3명");
    expect(box.getByText("69% 달성")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "순위" }));
    expect(within(screen.getByRole("region", { name: "기여 순위" })).getByRole("button", { name: "1위 방장 99.0km 달린 날 1일" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/기부|\d원/);
    cleanup();
    // 사진이 없으면 어느 상태에서나 함께 모으는 방의 그림이다
    for (const status of ["setup", "active", "ended"]) {
      show({}, { ...over, status });
      expect(document.querySelector(`img[src="${TOGETHER_ART}"]`), status).toBeTruthy();
      cleanup();
    }
    show({}, { ...over, community_goal_km: 139 });
    expect(within(screen.getByRole("region", { name: "공동 목표 현황" })).getByText("달성!")).toBeTruthy();
    cleanup();
    show({}, { ...over, status: "setup" });
    expect(screen.getByRole("region", { name: "공동 목표 현황" }).textContent).toContain("200km");
    expect(document.body.textContent).not.toMatch(/기부|BATTLE/);
  });

  it("목표를 안 정한 방(0168) — 모은 거리만 보이고 목표·달성률·막대는 없다", () => {
    const over = { donation_enabled: false, goal_style: "together", community_goal_km: null };
    for (const status of ["active", "ended"]) {
      show({}, { ...over, status });
      const box = within(screen.getByRole("region", { name: "함께 모은 거리" }));
      expect(box.getByText(status === "ended" ? "최종 누적 거리" : "전체 누적 거리").nextElementSibling?.textContent).toBe("139.0km");
      expect(box.getByText("함께하는 사람").nextElementSibling?.textContent).toBe("3명");
      expect(box.getByText("내가 보탠 거리").nextElementSibling?.textContent).toBe("30.0km");
      expect(box.getByText("내가 달린 날").nextElementSibling?.textContent).toBe("1일 / 30일");
      expect(box.queryByRole("progressbar")).toBeNull();
      expect(document.body.textContent).not.toMatch(/목표까지|공동 목표|% 달성|2,000km/);
      cleanup();
    }
    show({}, { ...over, status: "setup" });
    const text = screen.getByRole("region", { name: "함께 모은 거리" }).textContent;
    expect(text).toContain("정해진 목표 거리는 없어요");
    expect(text).not.toMatch(/공동 목표|2,000/);
    cleanup();
    // 기부 방도 목표 없이 쓸 수 있다 — 금액은 그대로 나온다
    show({}, { community_goal_km: null });
    expect(fact("예상 기부금")).toBe("13,900원");
    expect(card().queryByRole("progressbar")).toBeNull();
  });

  it("종료 — 결과 화면에도 최종 숫자가 남는다", () => {
    show({}, { status: "ended" });
    expect(screen.getByText("챌린지 결과")).toBeTruthy();
    expect(fact("최종 누적 거리")).toBe("139.0km");
    expect(fact("최종 예상 기부금")).toBe("13,900원");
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
    show({}, { community_goal_km: 111.2 });
    expect(card().getByText("125% 달성")).toBeTruthy();
    expect(card().getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  });
});
