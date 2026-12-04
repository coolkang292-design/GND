import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCrewFeed } from "./social";

const getClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: getClient,
}));

const session = {
  id: "20000000-0000-4000-8000-000000000001",
  user_id: "crew",
  title: "아침 운동",
  completed_at: "2026-12-04T09:00:00Z",
  duration_minutes: 25,
};
const exercise = {
  session_id: session.id,
  exercise_name: "벤치프레스",
  exercise_type: "weight",
  sort_order: 0,
  workout_sets: [{ set_number: 1, weight_kg: 50, reps: 8, is_completed: true }],
};

function setUpFeed(exercises: Promise<unknown[]> = Promise.resolve([exercise])) {
  const requests: URL[] = [];
  const fetch = vi.fn(async (input: string | Request | URL) => {
    const url = new URL(input instanceof Request ? input.url : input);
    requests.push(url);
    const table = url.pathname.split("/").at(-1);
    if (table === "crew_links") return Response.json([{ user_a: "me", user_b: "crew" }]);
    if (table === "profiles") return Response.json([{ id: "crew", nickname: "하루", avatar_url: null }]);
    if (table === "workout_sessions" && url.searchParams.get("select") !== "user_id,completed_at") {
      return Response.json([session]);
    }
    if (table === "workout_exercises") return Response.json(await exercises);
    return Response.json([]);
  });
  getClient.mockReturnValue(createClient("https://feed-fixture.invalid", "test-key", {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch },
  }));
  return requests;
}

describe("피드 첫 카드 조회", () => {
  beforeEach(() => getClient.mockReset());

  it("운동 세트가 늦게 와도 공개 세션의 제목·작성자·시간을 먼저 보여 준다", async () => {
    let releaseExercises: (rows: unknown[]) => void = () => {};
    const exercises = new Promise<unknown[]>((resolve) => { releaseExercises = resolve; });
    const requests = setUpFeed(exercises);
    const onPreview = vi.fn();
    const ready = vi.fn();
    const result = getCrewFeed("me", { onPreview }).then((items) => {
      ready();
      return items;
    });

    try {
      await vi.waitFor(() => expect(onPreview).toHaveBeenCalledOnce(), { timeout: 150 });
      expect(onPreview).toHaveBeenCalledWith([
        expect.objectContaining({ sessionId: session.id, nickname: "하루", title: "아침 운동", durationMinutes: 25 }),
      ]);
      expect(ready).not.toHaveBeenCalled();
      const initial = requests.find((url) => url.pathname.endsWith("/workout_sessions"));
      expect(initial?.searchParams.get("select")).not.toMatch(/workout_sets|workout_images/);
    } finally {
      releaseExercises([exercise]);
      await result;
    }
    expect((await result)[0].volume.weightVolumeKg).toBe(400);
    expect((await result)[0].breakdown[0].sets[0].reps).toBe(8);
  });

  it("알림으로 열어도 공개 완료 조건을 유지하고 해당 운동의 상세만 읽는다", async () => {
    const requests = setUpFeed();
    const results = await getCrewFeed("me", { onlySessionId: session.id });
    expect(results[0].sessionId).toBe(session.id);

    const parent = requests.find((url) => url.pathname.endsWith("/workout_sessions"));
    expect(parent?.searchParams.get("id")).toBe(`eq.${session.id}`);
    expect(parent?.searchParams.get("status")).toBe("eq.completed");
    expect(parent?.searchParams.get("visibility")).toBe("eq.group");
    expect(parent?.searchParams.get("deleted_at")).toBe("is.null");
    expect(parent?.searchParams.get("user_id")).toBe("in.(crew,me)");
    for (const child of ["workout_exercises", "workout_images"]) {
      expect(requests.find((url) => url.pathname.endsWith(`/${child}`))?.searchParams.get("session_id"))
        .toBe(`in.(${session.id})`);
    }
  });

  it("같은 계정과 조회 범위의 동시 요청은 한 번만 읽고 두 화면에 미리보기를 보낸다", async () => {
    const requests = setUpFeed();
    const firstPreview = vi.fn();
    const secondPreview = vi.fn();
    const [first, second] = await Promise.all([
      getCrewFeed("me", { onPreview: firstPreview }),
      getCrewFeed("me", { onPreview: secondPreview }),
    ]);
    expect(firstPreview).toHaveBeenCalledOnce();
    expect(secondPreview).toHaveBeenCalledWith(firstPreview.mock.calls[0][0]);
    expect(second).toEqual(first);
    expect(requests.filter((url) => url.pathname.endsWith("/crew_links"))).toHaveLength(1);
    expect(requests.filter((url) => url.pathname.endsWith("/workout_exercises"))).toHaveLength(1);
  });
});
