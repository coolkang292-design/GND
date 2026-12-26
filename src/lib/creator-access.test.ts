import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  challenge: null as Record<string, unknown> | null,
  managers: [] as { challenge_id: string; user_id: string }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user }, error: null }) },
    from: (table: string) => {
      const filters: Record<string, string> = {};
      const q = {
        select: () => q,
        eq: (k: string, v: string) => { filters[k] = v; return q; },
        maybeSingle: async () => ({
          data: table === "challenges"
            ? state.challenge
            : state.managers.find((m) => Object.entries(filters).every(([k, v]) => m[k as "user_id"] === v)) ?? null,
          error: null,
        }),
      };
      return q;
    },
  }),
}));
import { requireHostChallenge } from "./creator-access";

const open = () => requireHostChallenge("c1", "/challenge/creator/c1");

beforeEach(() => {
  state.user = { id: "me" };
  state.challenge = { id: "c1", created_by: "host", status: "setup" };
  state.managers = [];
});

describe("운영 화면의 문", () => {
  it("방장은 들어간다", async () => {
    state.user = { id: "host" };
    expect((await open()).challenge.id).toBe("c1");
  });

  it("함께 운영하는 사람도 들어간다", async () => {
    state.managers = [{ challenge_id: "c1", user_id: "me" }];
    expect((await open()).challenge.id).toBe("c1");
  });

  it("그냥 참가자, 다른 방 운영자, 남의 자격으로는 못 들어간다", async () => {
    await expect(open()).rejects.toThrow("NOT_FOUND");
    state.managers = [{ challenge_id: "c2", user_id: "me" }, { challenge_id: "c1", user_id: "other" }];
    await expect(open()).rejects.toThrow("NOT_FOUND");
  });

  it("취소된 방은 운영자에게도 닫혀 있다", async () => {
    state.managers = [{ challenge_id: "c1", user_id: "me" }];
    state.challenge = { id: "c1", created_by: "host", status: "cancelled" };
    await expect(open()).rejects.toThrow("NOT_FOUND");
  });
});
