// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAPTION_CHIPS } from "@/lib/domain/session-caption";
import type { PraiseNote } from "@/lib/domain/workout-praise";
import { WorkoutMoodScreen, type MoodPhoto } from "./workout-mood-screen";

const { save, upload } = vi.hoisted(() => ({ save: vi.fn(), upload: vi.fn() }));
vi.mock("@/hooks/use-proof-upload", () => ({
  useProofUpload: ({ sessionId }: { sessionId: string }) => ({
    state: upload.mock.calls.length ? "uploading" : "idle",
    previewUrl: null,
    onPick: () => upload(sessionId),
  }),
}));
vi.mock("@/lib/workout", () => ({ updateSessionCaption: save }));

beforeEach(() => {
  save.mockReset().mockResolvedValue(undefined);
  upload.mockReset();
});
afterEach(cleanup);

function open(caption: string | null = null, praise: PraiseNote | null = null, photo: MoodPhoto | null = null) {
  const onSaved = vi.fn();
  const onDone = vi.fn();
  render(
    <WorkoutMoodScreen sessionId="s1" caption={caption} backdrop="/b.webp" note={null} praise={praise} photo={photo} onSaved={onSaved} onDone={onDone} />,
  );
  return { onSaved, onDone };
}

describe("WorkoutMoodScreen", () => {
  it("땀샷 화면에서 못 본 칭찬을 먼저 보여 주고, 누르면 기분을 고른다", () => {
    const praises = [{ fact: "사실1", effort: "행동1" }, { fact: "사실2", effort: "행동2" }];
    open(null, { nickname: "오뎅", praises });
    expect(screen.getByRole("heading").textContent).toBe("오뎅님,사실1");
    expect(screen.getByText("행동1")).toBeTruthy();
    expect(screen.getByText("사실2")).toBeTruthy();
    expect(screen.queryByText("오늘 땀맛, 어땠어요?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "오늘 기분만 남기기" }));
    expect(document.activeElement?.textContent).toBe("오늘 땀맛, 어땠어요?");
    expect(screen.queryByText("사실1")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(CAPTION_CHIPS.length);
  });

  describe("칭찬 다음에 땀샷", () => {
    const praise = { nickname: "오뎅", praises: [{ fact: "사실1", effort: "행동1" }] };
    const photo = { userId: "me", sessionId: "just-now", required: true, onUploaded: vi.fn(), onFailed: vi.fn() };

    it("찍으면 방금 끝낸 운동에 올리면서 바로 기분을 고른다. 카메라를 닫으면 그대로 있다", () => {
      open(null, praise, photo);
      expect(screen.getByText("사진을 올려야 챌린지에 더해져요")).toBeTruthy();
      const camera = screen.getByLabelText("땀샷") as HTMLInputElement;
      const click = vi.spyOn(camera, "click").mockImplementation(() => undefined);
      fireEvent.click(screen.getByRole("button", { name: "땀 식기 전에 땀샷 인증" }));
      expect(click).toHaveBeenCalledTimes(1);
      fireEvent.change(camera, { target: { files: [] } });
      expect(upload).not.toHaveBeenCalled();
      expect(screen.getByText("사실1")).toBeTruthy();
      fireEvent.change(camera, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
      expect(upload).toHaveBeenCalledWith("just-now"); // 한마디가 붙는 s1이 아니다
      expect(screen.getByText("오늘 땀맛, 어땠어요?")).toBeTruthy();
      expect(screen.getByText("땀샷 올리는 중…")).toBeTruthy();
    });

    it("사진 없이도 기분을 고를 수 있다", () => {
      open(null, praise, photo);
      fireEvent.click(screen.getByRole("button", { name: "오늘 기분만 남기기" }));
      expect(screen.getByText("오늘 땀맛, 어땠어요?")).toBeTruthy();
      expect(upload).not.toHaveBeenCalled();
    });
  });

  it("피드에 보이는 운동에서만 피드에 올린다고 말한다", () => {
    const praise = { nickname: null, praises: [{ fact: "사실1", effort: "행동1" }] };
    render(<WorkoutMoodScreen sessionId="s1" caption={null} backdrop="/b.webp" note={null} praise={praise} inFeed onSaved={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByRole("button", { name: "기분 고르고 피드 달구기" })).toBeTruthy();
    cleanup();
    open(null, praise);
    expect(screen.queryByText(/피드/)).toBeNull();
  });

  it("칭찬이 없으면 바로 기분을 고른다", () => {
    open(null, { nickname: "오뎅", praises: [] });
    expect(screen.getByText("오늘 땀맛, 어땠어요?")).toBeTruthy();
  });

  it("기분을 한 번 누르면 저장하고 저절로 넘어간다", async () => {
    const { onSaved, onDone } = open();
    expect(screen.getAllByRole("listitem")).toHaveLength(CAPTION_CHIPS.length);
    fireEvent.click(screen.getByRole("button", { name: "컨디션 좋았다" }));
    fireEvent.click(screen.getByRole("button", { name: "목표 채웠다" })); // 저장 중의 두 번째 탭은 무시한다
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(save.mock.calls).toEqual([["s1", "🔥 컨디션 좋았다"]]);
    expect(onSaved).toHaveBeenCalledWith("🔥 컨디션 좋았다");
  });

  it("저장에 실패하면 넘어가지 않고 알리며, 다시 누를 수 있다", async () => {
    save.mockRejectedValueOnce(new Error("offline"));
    const { onSaved, onDone } = open();
    fireEvent.click(screen.getByRole("button", { name: "목표 채웠다" }));
    expect((await screen.findByRole("alert")).textContent).toContain("저장하지 못했어요");
    await act(() => new Promise((r) => setTimeout(r, 700)));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "목표 채웠다" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("건너뛰면 아무것도 저장하지 않는다", () => {
    const { onDone } = open();
    fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it("입력 칸은 '직접 쓰기'를 눌러야 나오고, 쓴 말을 저장한다", async () => {
    const { onSaved } = open();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "직접 쓰기" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  등이 터질 뻔  " } });
    fireEvent.click(screen.getByRole("button", { name: "남기기" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("등이 터질 뻔"));
    expect(save).toHaveBeenCalledWith("s1", "등이 터질 뻔");
  });
});
