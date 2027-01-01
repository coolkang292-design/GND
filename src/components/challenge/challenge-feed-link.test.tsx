// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { pushPayloadFor } from "@/lib/domain/push";
import { ChallengeDetail } from "./challenge-detail";

afterEach(cleanup);

describe("방 안의 피드 칸과 운동 중 줄을 없앴다 (2027-01-01)", () => {
  it("피드 탭은 없고, 아래쪽 메뉴의 피드로 가는 버튼이 있다", async () => {
    const props = { challenge: { id: "c", name: "t", status: "active", myStatus: "joined", live_ranking: true, scoring_version: 2, start_date: "2026-11-01", end_date: "2026-11-30", created_by: "o" }, userId: "me", todayKey: "2026-11-13", detailsAreCurrent: true, members: [], goals: [], approvals: new Set(), stats: new Map(), sessionRows: [], plans: [], timeZone: "Asia/Seoul", completedAts: [], busy: false, share: null, onBack: vi.fn() } as unknown as Parameters<typeof ChallengeDetail>[0];
    render(<ChallengeDetail {...props} />);
    await act(async () => undefined);
    expect(screen.getAllByRole("tab").map((t) => t.textContent).slice(0, 3)).toEqual(["개요", "랭킹", "미션"]);
    expect(screen.queryByRole("tab", { name: "피드" })).toBeNull();
    expect(screen.getByRole("link", { name: /피드에서 봐요/ }).getAttribute("href")).toBe("/feed");
    expect(screen.queryByText("챌린지 활동")).toBeNull();
    expect(screen.queryByText(/명 운동 중/)).toBeNull();
  });

  it("하루 모음 알림은 피드로 간다", () => {
    const p = pushPayloadFor({ type: "challenge_daily_digest", title: null, body: null, referenceId: "c1" });
    expect(p.url).toBe("/feed");
  });
});
