// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GREETINGS } from "@/lib/domain/greeting";
import { HomeGreeting } from "./home-greeting";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const expectGreeting = (text: string | null, from: number) =>
  expect(GREETINGS.find((g) => g.from === from)!.lines.map((l) => `${l}, 형님`)).toContain(text);

it("닉네임 뒤에 님을 붙이고, 켜 둔 채 시간이 지나면 인사말이 바뀐다", () => {
  vi.setSystemTime(new Date(2026, 11, 30, 10, 59, 30));
  const { container } = render(<HomeGreeting nickname="형" />);
  expectGreeting(container.textContent, 5);
  act(() => void vi.advanceTimersByTime(60_000));
  expectGreeting(container.textContent, 11);
});

it("다시 열면 바로 지금 시각에 맞춘다", () => {
  vi.setSystemTime(new Date(2026, 11, 30, 9));
  const { container } = render(<HomeGreeting nickname="형" />);
  vi.setSystemTime(new Date(2026, 11, 30, 19));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expectGreeting(container.textContent, 18);
});
