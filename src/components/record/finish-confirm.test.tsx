// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinishConfirm } from "./finish-confirm";

afterEach(cleanup);

describe("안 한 세트가 남았을 때 묻기", () => {
  it("몇 개 남았는지 말하고, 누르면 그 자리에서 이어 간다", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<FinishConfirm incomplete={3} withPhoto onConfirm={onConfirm} onClose={onClose} />);
    expect(screen.getByText("안 한 세트가 3개 남았어요")).toBeTruthy();
    expect(screen.getByText(/오늘 계획은 비워져요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "계속 운동하기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "끝내고 땀샷 인증" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("사진 없이 끝낼 때는 사진 얘기를 하지 않는다", () => {
    render(<FinishConfirm incomplete={1} withPhoto={false} onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: "이대로 끝내기" })).toBeTruthy();
    expect(screen.queryByText(/사진/)).toBeNull();
  });
});
