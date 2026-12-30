// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  uploadWorkoutImage: vi.fn(),
  finalizeWorkoutVerification: vi.fn(),
  awardWorkoutPhotoXp: vi.fn(),
}));
vi.mock("@/lib/workout", () => api);
vi.mock("@/lib/image", () => ({ compressImage: async (f: Blob) => f }));

import { WorkoutPhotoPrompt } from "./workout-photo-prompt";

const on = { onToast: vi.fn(), onUploaded: vi.fn(), onFailed: vi.fn(), onClose: vi.fn() };
const show = (required = false) =>
  render(<WorkoutPhotoPrompt userId="u" sessionId="s" durationMinutes={32} required={required} {...on} />);
const pick = (selector: string) =>
  fireEvent.change(document.querySelector(selector) as HTMLInputElement, {
    target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] },
  });
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  api.uploadWorkoutImage.mockResolvedValue({});
  api.finalizeWorkoutVerification.mockResolvedValue({});
  api.awardWorkoutPhotoXp.mockResolvedValue({ awarded: true, xpAwarded: 10 });
  URL.createObjectURL = vi.fn(() => "blob:p");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe("운동 완료 직후 사진 화면", () => {
  it("셔터를 눌러야 카메라가 열린다 — 저절로 열지 않는다", () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    show();
    expect(screen.getByRole("heading", { name: "32분, 해냈어요" })).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(button("땀샷 찍기"));
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.instances[0] as unknown as HTMLInputElement).hasAttribute("capture")).toBe(true);
    click.mockRestore();
  });

  it("올리면 알리고, 사진을 잠깐 보여 준 뒤 한 번만 닫는다", async () => {
    show();
    pick("input[capture]");
    await screen.findByRole("heading", { name: "오늘을 남겼어요" });
    expect(on.onUploaded).toHaveBeenCalledTimes(1);
    expect(on.onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(on.onClose).toHaveBeenCalledTimes(1), { timeout: 2000 });
  });

  it("못 올리면 같은 사진으로 다시 시도할 수 있고, 그 사진을 밖에 넘긴다", async () => {
    api.uploadWorkoutImage.mockRejectedValueOnce(new Error("network"));
    show();
    pick("input:not([capture])");
    await screen.findByRole("heading", { name: "사진을 올리지 못했어요" });
    expect(on.onFailed).toHaveBeenCalledWith(expect.objectContaining({ source: "album", stored: false }));
    fireEvent.click(button("다시 시도"));
    await screen.findByRole("heading", { name: "오늘을 남겼어요" });
    expect(api.uploadWorkoutImage).toHaveBeenCalledTimes(2);
  });

  it("올리는 중에 나중에를 눌러 닫아도, 끝나면 알려 주고 또 닫지는 않는다", async () => {
    let finish = () => {};
    api.uploadWorkoutImage.mockReturnValue(new Promise<void>((r) => { finish = r; }));
    const view = show();
    pick("input[capture]");
    await waitFor(() => expect(api.uploadWorkoutImage).toHaveBeenCalled());
    fireEvent.click(button("나중에"));
    view.unmount();
    await act(async () => finish());
    await waitFor(() => expect(on.onUploaded).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 1000));
    expect(on.onClose).toHaveBeenCalledTimes(1);
  });

  it("사진 필수 챌린지가 있으면 그렇다고 말한다", () => {
    show(true);
    expect(screen.getByText("사진을 올려야 챌린지에 더해져요")).toBeTruthy();
  });

  it("종료 버튼에서 찍어 온 사진은 셔터 없이 한 번만 올린다", async () => {
    const shot = { file: new File(["x"], "a.jpg", { type: "image/jpeg" }), at: new Date(1000) };
    const ui = (s: typeof shot | null) => (
      <WorkoutPhotoPrompt userId="u" sessionId="s" durationMinutes={32} required={false} shot={s} {...on} />
    );
    const { rerender } = render(ui(null));
    expect(api.uploadWorkoutImage).not.toHaveBeenCalled();
    rerender(ui(shot));
    await screen.findByRole("heading", { name: "오늘을 남겼어요" });
    rerender(ui(shot));
    expect(api.uploadWorkoutImage).toHaveBeenCalledTimes(1);
    expect(api.uploadWorkoutImage.mock.calls[0][0]).toMatchObject({ source: "camera", clientCapturedAt: shot.at });
  });
});
