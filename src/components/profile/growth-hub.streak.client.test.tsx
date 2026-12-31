// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 연속 일수는 **내 운동만** 센다.
 *
 * `workout_sessions`의 RLS는 크루가 공개한 기록도 돌려준다. 조회에 `user_id` 조건이
 * 없으면 크루가 운동한 날까지 섞여 홈보다 큰 값이 나온다(2026-12-31: 홈 50일 / 내 정보 54일).
 */
const db = vi.hoisted(() => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  return {
    sessions: [
      { user_id: "me", completed_at: ago(0) },
      { user_id: "crew", completed_at: ago(1) },
      { user_id: "me", completed_at: ago(2) },
    ] as Record<string, unknown>[],
  };
});
const stub = vi.hoisted(() => () => () => null);

vi.mock("@/lib/flags", () => ({ GROWTH_V2: false }));
vi.mock("@/components/auth-provider", () => ({
  useAuth: () => ({ userId: "me", loading: false, configured: true }),
}));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    from: () => {
      let rows = db.sessions;
      const b: Record<string, unknown> = {};
      for (const m of ["select", "is", "not"]) b[m] = () => b;
      // `user_id` 조건만 실제로 거른다 — 이 테스트가 보는 것이 그 조건의 유무다
      b.eq = (column: string, value: unknown) => {
        if (column === "user_id") rows = rows.filter((r) => r.user_id === value);
        return b;
      };
      b.then = (res: (v: unknown) => unknown) => res({ data: rows, error: null });
      return b;
    },
  }),
}));
vi.mock("@/lib/progression", () => ({
  getProgressSummary: async () => ({ totalXp: 1500, currentLevel: 7, currentStage: 2, characterVariant: "a" }),
  getLevelRewards: async () => [],
  getMyUnlocks: async () => new Set<string>(),
  getRecentXpTransactions: async () => [],
  getCrewMemberProfile: async () => ({ workoutCount: 2, joinedAt: null, levelUps: [], badges: [] }),
}));
vi.mock("@/lib/stage-evolution", () => ({ refreshMyStageEvolution: async () => null }));
vi.mock("@/lib/points", () => ({
  getMyWallet: async () => ({ balance: 0 }),
  getRecentPointTransactions: async () => [],
}));
vi.mock("@/lib/badges", () => ({
  getBadgeCatalog: async () => [],
  getMyBadges: async () => [],
  getMyBadgeMetrics: async () => ({}),
}));

vi.mock("@/components/profile/current-stage-card", () => ({ CurrentStageCard: stub() }));
vi.mock("@/components/profile/evolution-status-card", () => ({ EvolutionStatusCard: stub() }));
vi.mock("@/components/profile/growth-timeline", () => ({ GrowthTimeline: stub() }));
vi.mock("@/components/profile/level-growth-card", () => ({ LevelGrowthCard: stub() }));
vi.mock("@/components/profile/level-rewards", () => ({ LevelRewards: stub() }));
vi.mock("@/components/profile/next-stage-preview", () => ({ NextStagePreview: stub() }));
vi.mock("@/components/profile/stage-carousel", () => ({ StageCarousel: stub() }));
vi.mock("@/components/profile/stage-guide-sheet", () => ({ StageGuideSheet: stub() }));
vi.mock("@/components/profile/xp-guide-sheet", () => ({ XpGuideSheet: stub() }));
vi.mock("@/components/profile/xp-history", () => ({ XpHistory: stub(), XpHistoryList: stub() }));
vi.mock("@/components/profile/point-history", () => ({ PointHistory: stub(), PointHistoryList: stub() }));
vi.mock("@/components/profile/history-sheet", () => ({ HistorySheet: stub() }));
vi.mock("@/components/profile/badge-sheet", () => ({ BadgeSheet: stub() }));
vi.mock("@/components/profile/badge-showcase", () => ({ BadgeShowcase: stub() }));
vi.mock("@/components/profile/recent-achievement-history", () => ({ RecentAchievementHistory: stub() }));
vi.mock("@/components/profile/next-goal-card", () => ({ NextGoalCard: stub() }));
vi.mock("@/components/profile/growth-summary-card", () => ({
  GrowthSummaryCard: (p: { streakDays: number }) => <div data-testid="summary-streak">{p.streakDays}</div>,
}));
vi.mock("@/components/profile/point-summary", () => ({
  PointSummary: (p: { streakDays: number }) => <div data-testid="point-streak">{p.streakDays}</div>,
}));

import { GrowthHub } from "./growth-hub";

afterEach(() => cleanup());

describe("GrowthHub — 연속 일수", () => {
  it("땀짝이 공개한 운동은 세지 않고 내 운동일만 센다", async () => {
    render(<GrowthHub />);
    expect((await screen.findByTestId("summary-streak")).textContent).toBe("2");
    expect(screen.getByTestId("point-streak").textContent).toBe("2");
  });
});
