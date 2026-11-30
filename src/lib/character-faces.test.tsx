// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({ rpc: mocks.rpc }),
}));

import {
  __resetCharacterFacesForTest,
  getCharacterStage,
  refreshCharacterFace,
  useCharacterFace,
} from "./character-faces";

function Face({ id }: { id: string }) {
  const src = useCharacterFace(id);
  return <span data-testid="face">{src ?? "none"}</span>;
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetCharacterFacesForTest();
});
afterEach(() => cleanup());

describe("캐릭터 얼굴 — 프로필 편집이 쓰는 두 도우미 (2026-12-01)", () => {
  it("getCharacterStage는 그 사람의 단계만 준다", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ user_id: "me", stage: 4, variant: "female" }], error: null });
    expect(await getCharacterStage("me")).toBe(4);
    expect(mocks.rpc).toHaveBeenCalledWith("get_character_faces", { p_user_ids: ["me"] });
  });

  it("getCharacterStage는 모르면 null이다 — 오류·빈 결과 모두", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect(await getCharacterStage("me")).toBeNull();
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect(await getCharacterStage("me")).toBeNull();
  });

  /**
   * ⚠️ 이게 없으면 무쇠→하루로 바꿔 저장해도 위쪽 프로필 동그라미가 새로고침 전까지
   *    세션 캐시의 무쇠 얼굴로 남는다.
   */
  it("refreshCharacterFace는 캐시를 버리고 다시 물어 화면을 새 외형으로 바꾼다", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ user_id: "me", stage: 2, variant: "male" }], error: null });
    render(<Face id="me" />);
    await waitFor(() =>
      expect(screen.getByTestId("face").textContent).toBe("/characters/avatar/evolution_avatar_02.webp"),
    );

    // 새 답을 붙잡아 두고 그 사이의 화면을 본다 — 옛 얼굴이 남아야지 이모지(none)로 번쩍이면 안 된다
    let answer!: (v: unknown) => void;
    mocks.rpc.mockReturnValue(new Promise((r) => (answer = r)));
    await act(async () => refreshCharacterFace("me"));
    expect(screen.getByTestId("face").textContent).toBe("/characters/avatar/evolution_avatar_02.webp");
    await act(async () => answer({ data: [{ user_id: "me", stage: 2, variant: "female" }], error: null }));
    await waitFor(() =>
      expect(screen.getByTestId("face").textContent).toBe("/characters/female/avatar/evolution_avatar_02.webp"),
    );
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});
