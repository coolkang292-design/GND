import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, rooms } = vi.hoisted(() => ({
  rpc: vi.fn(),
  rooms: { data: [] as unknown[] },
}));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    rpc,
    from: () => ({
      select: () => ({ eq: () => ({ neq: async () => ({ data: rooms.data, error: null }) }) }),
    }),
  }),
}));

import { findActiveChallengeIdForSession } from "@/lib/challenge";

const room = (id: string, status = "active", mine = "joined") => ({
  role: "member",
  status: mine,
  challenges: { id, status },
});

/** 0176 — 크루가 아닌 챌린지 참가자의 운동 알림을 누르면 그 운동이 있는 방을 연다 */
describe("findActiveChallengeIdForSession", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation(async (_name: string, { p_challenge_id }: { p_challenge_id: string }) => ({
      data: p_challenge_id === "b" ? [{ session_id: "s1" }] : [],
      error: null,
    }));
  });

  it("여러 방 중 그 운동이 올라온 방을 찾는다", async () => {
    rooms.data = [room("a"), room("b")];
    expect(await findActiveChallengeIdForSession("s1", "me")).toBe("b");
  });

  it("어느 방에도 없으면 null", async () => {
    rooms.data = [room("a"), room("b")];
    expect(await findActiveChallengeIdForSession("s2", "me")).toBeNull();
  });

  it("끝난 방과 빠진 방은 묻지도 않는다", async () => {
    rooms.data = [room("b", "ended"), room("b", "active", "dropped")];
    expect(await findActiveChallengeIdForSession("s1", "me")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
