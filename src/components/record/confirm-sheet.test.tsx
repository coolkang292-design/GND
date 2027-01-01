// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmSheet } from "./confirm-sheet";

afterEach(cleanup);

describe("되묻는 창", () => {
  const show = () => {
    const f = { onClose: vi.fn(), onConfirm: vi.fn(), onKeep: vi.fn() };
    render(<ConfirmSheet onClose={f.onClose} ask={{ title: "20.27km를 1초에 뛰는 건 우사인 볼트도 불가능하지 않을까요?", body: "실제로 걸린 시간을 적어 주세요.", keepLabel: "고칠게요", confirmLabel: "네, 맞아요", onConfirm: f.onConfirm, onKeep: f.onKeep }} />);
    return f;
  };
  it("고칠게요 — 저장하지 않고 돌아간다", () => {
    const f = show();
    fireEvent.click(screen.getByRole("button", { name: "고칠게요" }));
    expect([f.onClose, f.onKeep, f.onConfirm].map((m) => m.mock.calls.length)).toEqual([1, 1, 0]);
  });
  it("네, 맞아요 — 그대로 이어 간다", () => {
    const f = show();
    fireEvent.click(screen.getByRole("button", { name: "네, 맞아요" }));
    expect([f.onClose, f.onKeep, f.onConfirm].map((m) => m.mock.calls.length)).toEqual([1, 0, 1]);
  });
});
