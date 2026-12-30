// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPhotoPrompt } from "@/lib/photo-prompt";
import { AppPreferences } from "./app-preferences";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const sw = () => screen.getByRole("switch", { name: "운동 끝나면 사진 화면 보기" });

describe("앱 환경설정", () => {
  it("처음엔 켜져 있고, 끄면 이 계정에만 남는다", () => {
    render(<AppPreferences userId="a" />);
    expect(sw().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sw());
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(loadPhotoPrompt("a")).toBe(false);
    expect(loadPhotoPrompt("b")).toBe(true);
  });

  it("저장하지 못하면 바뀐 척하지 않고 알린다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<AppPreferences userId="a" />);
    fireEvent.click(sw());
    expect(sw().getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
