// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordPoster } from "./record-poster";

afterEach(cleanup);

const base = {
  photoUrl: null,
  backdrop: "/b.webp",
  workoutDays: 24,
  minutes: 45,
  amount: { value: "1,040kg", label: "든 무게" },
  xp: 120,
  achievementLine: null,
  recordNote: null,
  caption: null,
  onMood: () => {},
};

describe("RecordPoster", () => {
  it("쌓인 날을 가장 크게, 시간·무게·XP를 아래에 보여 준다", () => {
    render(<RecordPoster {...base} />);
    expect(screen.getByRole("heading").textContent).toContain("24일째");
    for (const text of ["45분", "1,040kg", "+120"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("모르는 값은 칸을 빼고 0을 지어내지 않는다", () => {
    render(<RecordPoster {...base} workoutDays={null} amount={null} xp={null} />);
    expect(screen.getByRole("heading").textContent).toContain("45분");
    expect(screen.queryByRole("term")).toBeNull();
    expect(screen.queryByText("XP")).toBeNull();
  });

  it("올린 땀샷이 있으면 그 사진이 배경이다", () => {
    render(<RecordPoster {...base} photoUrl="https://x/me.jpg" />);
    expect(screen.getByAltText("오늘 찍은 땀샷").getAttribute("src")).toBe("https://x/me.jpg");
  });

  it("기록 갱신은 있을 때만 말하고, 기분을 누르면 다시 고를 수 있다", () => {
    const onMood = vi.fn();
    const { rerender } = render(<RecordPoster {...base} onMood={onMood} />);
    expect(screen.queryByText(/기록 갱신/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /오늘 기분 남기기/ }));
    expect(onMood).toHaveBeenCalledTimes(1);
    rerender(<RecordPoster {...base} recordNote="3회 더 하셨어요" caption="🎯 목표 채웠다" />);
    expect(screen.getByText(/기록 갱신! 지난번보다 3회 더/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /목표 채웠다/ })).toBeTruthy();
  });
});
