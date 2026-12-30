// @vitest-environment jsdom

import { existsSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CAPTION_CHIPS } from "@/lib/domain/session-caption";
import { MoodText, moodParts } from "./mood-text";

afterEach(cleanup);

describe("MoodText", () => {
  it("고르는 기분마다 서로 다른 아이콘 파일이 있고, 글자에는 이모지가 없다", () => {
    const parts = CAPTION_CHIPS.map((chip) => moodParts(chip)!);
    expect(parts).toHaveLength(6);
    expect(new Set(parts.map((p) => p.icon)).size).toBe(6);
    for (const { icon, label } of parts) {
      expect(existsSync(`public${icon}`), icon).toBe(true);
      expect(label).toMatch(/^[가-힣 ]+$/);
    }
  });

  it("뜻과 그림이 짝이 맞는다", () => {
    expect(moodParts("🎯 목표 채웠다")?.icon).toContain("target");
    expect(moodParts("🧊 몸이 무거웠다")?.icon).toContain("heavy");
    expect(moodParts("💪 가볍게 몸풀기")?.icon).toContain("light");
  });

  it("직접 쓴 말은 이모지까지 그대로 둔다", () => {
    const { container } = render(<MoodText caption="🎯 내 맘대로" />);
    expect(container.textContent).toBe("🎯 내 맘대로");
    expect(container.querySelector("img")).toBeNull();
  });
});
