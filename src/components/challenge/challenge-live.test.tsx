// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/challenge", async (orig) => ({
  ...(await orig<typeof import("@/lib/challenge")>()),
  getChallengeActivity: m.get,
}));
vi.mock("@/components/feed/story-tray", () => ({
  StoryCheerSheet: ({ session, isMine }: { session: { nickname: string }; isMine: boolean }) => (
    <div role="dialog">{isMine ? "내 시트" : `${session.nickname} 시트`}</div>
  ),
}));

import { liveParticipants } from "@/lib/domain/challenge-live";
import { challengeActivityUrl, pushPayloadFor } from "@/lib/domain/push";
import { ChallengeActivity } from "./challenge-activity";
import { ChallengeDetail } from "./challenge-detail";
import { ChallengeLiveStrip } from "./challenge-live-strip";

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const row = (id: string, over: object = {}) => ({
  session_id: id, user_id: `u-${id}`, nickname: id, avatar_url: null, status: "active",
  title: null, workout_type: null, started_at: ago(12), completed_at: null, has_photo: false,
  cheer_count: 0, my_cheers: 0, is_mine: false, ...over,
});

beforeEach(() => void m.get.mockReset());
afterEach(cleanup);

describe("liveParticipants", () => {
  it("끝난 운동·6시간 넘은 운동은 빼고, 나는 맨 뒤, 사람당 하나", () => {
    const out = liveParticipants(
      [
        row("me", { is_mine: true, started_at: ago(1) }),
        row("done", { status: "completed" }),
        row("forgot", { started_at: ago(361) }),
        row("old", { user_id: "u-a", started_at: ago(50) }),
        row("new", { user_id: "u-a", started_at: ago(5) }),
      ] as never,
      Date.now(),
    );
    expect(out.map((p) => p.sessionId)).toEqual(["new", "me"]);
  });
});

describe("지금 운동 중 줄", () => {
  it("인원과 몇 분째를 보여 주고, 누르면 그 사람 응원 시트가 열린다", async () => {
    m.get.mockResolvedValue([row("민수"), row("지연")]);
    render(<ChallengeLiveStrip challengeId="c1" />);
    expect(await screen.findByText("지금 2명 운동 중")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "민수님 12분째 운동 중 — 응원하기" }));
    expect(screen.getByRole("dialog").textContent).toBe("민수 시트");
  });
  it("아무도 없으면 그리지 않는다", async () => {
    m.get.mockResolvedValue([row("끝", { status: "completed" })]);
    const { container } = render(<ChallengeLiveStrip challengeId="c1" />);
    await act(async () => undefined);
    expect(container.innerHTML).toBe("");
  });
});

describe("알림에서 온 운동", () => {
  it("접힌 목록 밖(7번째)이어도 맨 위에 한 번만 보인다", async () => {
    m.get.mockResolvedValue(Array.from({ length: 8 }, (_, i) => row(`p${i}`, { status: "completed" })));
    render(<ChallengeActivity challengeId="c1" landing={{ sessionId: "p6" }} />);
    await screen.findByText("알림에서 온 운동");
    const list = screen.getByText("알림에서 온 운동").closest("ul")!;
    expect(list.children[0].textContent).toContain("p6");
    expect(list.children).toHaveLength(6);
  });

  it("방을 피드 칸으로 열고, 다른 칸을 고르면 표식을 지운다", async () => {
    m.get.mockResolvedValue([row("민수")]);
    const left = vi.fn();
    const noop = vi.fn();
    const props = { challenge: { id: "c", name: "t", status: "active", myStatus: "joined", live_ranking: true, scoring_version: 2, start_date: "2026-11-01", end_date: "2026-11-30", created_by: "o" }, userId: "me", todayKey: "2026-11-13", detailsAreCurrent: true, members: [], goals: [], approvals: new Set(), stats: new Map(), sessionRows: [], plans: [], timeZone: "Asia/Seoul", completedAts: [], busy: false, share: null, onBack: noop } as unknown as Parameters<typeof ChallengeDetail>[0];
    const view = render(<ChallengeDetail {...props} landing={{ sessionId: "민수" }} onLandingLeft={left} />);
    expect(screen.getByRole("tab", { name: "피드" }).getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("알림에서 온 운동")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "미션" }));
    expect(left).toHaveBeenCalledTimes(1);
    view.rerender(<ChallengeDetail {...props} landing={null} onLandingLeft={left} />);
    expect(screen.getByRole("tab", { name: "미션" }).getAttribute("aria-selected")).toBe("true");
  });

  it("하루 모음 알림은 그 방 피드 칸으로 간다", () => {
    const p = pushPayloadFor({ type: "challenge_daily_digest", title: null, body: null, referenceId: "c1" });
    expect(p.url).toBe("/challenge?open=c1&tab=feed");
    expect(challengeActivityUrl("c1", "s1")).toBe("/challenge?open=c1&tab=feed&workout=s1");
  });
});
