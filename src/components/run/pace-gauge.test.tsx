// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PaceGauge, paceTick } from "./pace-gauge";

afterEach(cleanup);
const lit = (root: HTMLElement) => root.querySelectorAll("line.stroke-accent").length;

describe("PaceGauge", () => {
  it("빠를수록 눈금이 많이 켜지고, 범위 밖은 끝에 붙는다", () => {
    expect(paceTick(15 * 60)).toBe(0);
    expect(paceTick(9 * 60)).toBe(24);
    expect(paceTick(6 * 60)).toBe(36);
    expect(paceTick(3 * 60)).toBe(48);
    expect(paceTick(40 * 60)).toBe(0);
    expect(paceTick(130)).toBe(48);
  });

  it("1km 시간을 분·초로 크게 보여 주고 눈금을 그만큼 켠다", () => {
    const { container } = render(<PaceGauge pace={360} hint="안내" />);
    expect(screen.getByTestId("run-pace").textContent).toContain("6분 00초");
    expect(lit(container)).toBe(37);
    expect(screen.queryByText("안내")).toBeNull();
  });

  it("아직 모르면 눈금을 켜지 않고 안내만 보여 준다", () => {
    const { container } = render(<PaceGauge pace={null} hint="적어 주세요" />);
    expect(lit(container)).toBe(0);
    expect(screen.getByText("적어 주세요")).toBeTruthy();
  });
});
