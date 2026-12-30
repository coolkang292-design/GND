// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKOUT_PHOTOS } from "@/lib/domain/workout-photo-pick";
import { COMPLETION_HERO_LAST_KEY, pickNextWorkoutPhoto } from "./completion-hero-pick";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("pickNextWorkoutPhoto", () => {
  it("뽑은 사진을 기억해 두고, 같은 난수여도 연달아 주지 않는다", () => {
    const first = pickNextWorkoutPhoto("cardio", () => 0);
    expect(window.localStorage.getItem(COMPLETION_HERO_LAST_KEY)).toBe(first);
    expect(pickNextWorkoutPhoto("cardio", () => 0)).not.toBe(first);
  });

  it("옛 앱이 번호로 남긴 기억이 있어도 사진을 고른다", () => {
    window.localStorage.setItem(COMPLETION_HERO_LAST_KEY, "3");
    expect(WORKOUT_PHOTOS.weight).toContain(pickNextWorkoutPhoto("weight", () => 0.5));
  });

  it("저장소가 막혀 있어도 죽지 않고 사진을 준다", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(WORKOUT_PHOTOS.mixed).toContain(pickNextWorkoutPhoto("mixed", () => 0.3));
  });
});
