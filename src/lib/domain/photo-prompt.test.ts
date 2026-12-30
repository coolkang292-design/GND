import { describe, expect, it } from "vitest";
import { shouldShowPhotoPrompt } from "./photo-prompt";

const base = { enabled: true, replay: false, photoCount: 0 as number | null, pendingUploads: 0 };

describe("운동이 끝나면 사진 화면을 보여 줄까", () => {
  it("방금 끝냈고 사진이 없으면 보여 준다", () => {
    expect(shouldShowPhotoPrompt(base)).toBe(true);
  });
  it("운동 중에 찍었어도 자리가 남았으면 보여 준다", () => {
    expect(shouldShowPhotoPrompt({ ...base, photoCount: 1 })).toBe(true);
    expect(shouldShowPhotoPrompt({ ...base, photoCount: 3, pendingUploads: 1 })).toBe(true);
  });
  it.each([
    ["설정에서 껐다", { enabled: false }],
    ["이미 끝난 운동이다", { replay: true }],
    ["사진 자리가 다 찼다", { photoCount: 5 }],
    ["사진 수를 못 읽었다", { photoCount: null }],
    ["올라가는 것까지 치면 다 찼다", { photoCount: 3, pendingUploads: 2 }],
  ])("%s → 안 보여 준다", (_name, over) => {
    expect(shouldShowPhotoPrompt({ ...base, ...over })).toBe(false);
  });
});
