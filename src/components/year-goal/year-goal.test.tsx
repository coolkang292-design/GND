// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  pathname: "/record",
  sessionId: null as string | null,
  profile: { id: "u" } as unknown,
  getYearGoal: vi.fn(),
  getYearRecord: vi.fn(),
  saveYearGoal: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));
vi.mock("@/components/auth-provider", () => ({
  useAuth: () => ({ userId: "u", loading: false, configured: true }),
}));
vi.mock("@/lib/crew", () => ({ getMyProfile: async () => m.profile }));
vi.mock("@/lib/run-session", () => ({ loadRun: () => null }));
vi.mock("@/lib/workout", () => ({ loadDraft: () => ({ sessionId: m.sessionId }) }));
vi.mock("@/lib/year-goal", () => ({
  YEAR_GOAL_CHANGED_EVENT: "gnd:year-goal-changed",
  getYearGoal: m.getYearGoal,
  getYearRecord: m.getYearRecord,
  saveYearGoal: m.saveYearGoal,
}));

import { YearGoalCard } from "./year-goal-card";
import { YearGoalPrompt } from "./year-goal-prompt";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00+09:00"));
  m.pathname = "/record";
  m.sessionId = null;
  m.profile = { id: "u" };
  m.getYearGoal.mockReset().mockResolvedValue(null);
  m.getYearRecord.mockReset().mockResolvedValue([]);
  m.saveYearGoal.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const settle = () => new Promise((r) => setTimeout(r, 30));

describe("올해 목표 창", () => {
  it("예시를 누르고 저장하면 그 숫자가 남는다", async () => {
    render(<YearGoalPrompt />);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: /제대로/ }));
    fireEvent.click(screen.getByRole("button", { name: "이걸로 간다" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(m.saveYearGoal).toHaveBeenCalledWith("u", 2027, { workoutDays: 261, distanceKm: 1200 });
  });

  it("거리를 안 하면 일수만 남는다", async () => {
    render(<YearGoalPrompt />);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "안 해" }));
    fireEvent.click(screen.getByRole("button", { name: "이걸로 간다" }));
    await waitFor(() =>
      expect(m.saveYearGoal).toHaveBeenCalledWith("u", 2027, { workoutDays: 156, distanceKm: null }),
    );
  });

  it("예시를 고른 뒤 타자로 고친 숫자가 저장된다", async () => {
    render(<YearGoalPrompt />);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: /제대로/ }));
    fireEvent.change(screen.getByLabelText("올해 운동 (일)"), { target: { value: "180" } });
    fireEvent.change(screen.getByLabelText("올해 거리 (km)"), { target: { value: "1,234" } });
    expect(screen.getByRole("button", { name: /제대로/ }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "이걸로 간다" }));
    await waitFor(() =>
      expect(m.saveYearGoal).toHaveBeenCalledWith("u", 2027, { workoutDays: 180, distanceKm: 1234 }),
    );
  });

  it("한 해보다 많은 날은 365일로, 글자는 버린다", async () => {
    render(<YearGoalPrompt />);
    await screen.findByRole("dialog");
    const days = screen.getByLabelText("올해 운동 (일)") as HTMLInputElement;
    fireEvent.change(days, { target: { value: "999" } });
    expect(days.value).toBe("365");
    fireEvent.change(days, { target: { value: "2백0" } });
    expect(days.value).toBe("20");
  });

  it("빈칸이면 저장을 막고, 칸을 고르면 다시 풀린다", async () => {
    render(<YearGoalPrompt />);
    await screen.findByRole("dialog");
    const days = screen.getByLabelText("올해 운동 (일)") as HTMLInputElement;
    const save = screen.getByRole("button", { name: "이걸로 간다" }) as HTMLButtonElement;
    fireEvent.change(days, { target: { value: "" } });
    expect(days.value).toBe("");
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "3일" }));
    expect(days.value).toBe("156");
    expect(save.disabled).toBe(false);
  });

  it("1월이 아니어도 뜬다", async () => {
    vi.setSystemTime(new Date("2027-08-10T12:00:00+09:00"));
    render(<YearGoalPrompt />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("'나중에'는 빈 목표로 남긴다", async () => {
    render(<YearGoalPrompt />);
    fireEvent.click(await screen.findByRole("button", { name: "나중에 정할게" }));
    expect(m.saveYearGoal).toHaveBeenCalledWith("u", 2027, { workoutDays: null, distanceKm: null });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("저장에 실패하면 창을 닫지 않고 알린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.saveYearGoal.mockRejectedValue(new Error("x"));
    render(<YearGoalPrompt />);
    fireEvent.click(await screen.findByRole("button", { name: "이걸로 간다" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it.each([
    ["이미 정했거나 미뤘으면", () => m.getYearGoal.mockResolvedValue({ year: 2027, workoutDays: null, distanceKm: null, setAt: new Date() })],
    ["운동 중이면", () => void (m.sessionId = "s")],
    ["가입이 안 끝났으면", () => void (m.profile = null)],
    ["다른 화면이면", () => void (m.pathname = "/challenge")],
  ])("%s 안 뜬다", async (_, arrange) => {
    arrange();
    render(<YearGoalPrompt />);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("진행 카드", () => {
  it("한 만큼과 목표를 보여 준다", async () => {
    m.getYearGoal.mockResolvedValue({ year: 2027, workoutDays: 156, distanceKm: 360, setAt: new Date() });
    m.getYearRecord.mockResolvedValue([{ day: "2027-01-01", meters: 5200 }]);
    render(<YearGoalCard userId="u" />);
    const card = await screen.findByRole("region", { name: "2027년 목표" });
    expect(card.textContent).toContain("1 / 156일");
    expect(card.textContent).toContain("5.2 / 360km");
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("미뤘으면 정하러 가는 문이 남고, 누르면 창이 열린다", async () => {
    m.getYearGoal.mockResolvedValue({ year: 2027, workoutDays: null, distanceKm: null, setAt: new Date() });
    render(<YearGoalCard userId="u" />);
    fireEvent.click(await screen.findByRole("button", { name: /2027년 목표 정하기/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "나중에 정할게" })).toBeNull();
  });
});

describe("올해 목표 막대 색", () => {
  it("버튼색(accent)이 아니라 다른 진행 막대와 같은 막대색을 쓴다 — 흰 바탕에서 라임은 안 보인다", async () => {
    m.getYearGoal.mockResolvedValue({ workoutDays: 160, distanceKm: 360 });
    render(<YearGoalCard userId="u" />);
    const bars = await screen.findAllByRole("progressbar");
    expect(bars).toHaveLength(2);
    for (const bar of bars) {
      expect(bar.classList.contains("bg-surface-3")).toBe(true);
      expect(bar.firstElementChild!.classList.contains("bg-accent-fill")).toBe(true);
    }
  });
});
