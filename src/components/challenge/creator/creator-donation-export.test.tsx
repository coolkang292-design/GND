// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DonationExportRow } from "@/lib/domain/challenge-donation";
import { CreatorDonationExport } from "./creator-donation-export";

const challenge = {
  id: "c1", name: "함께 달리기", status: "active" as const, start_date: "2027-01-01", end_date: "2027-01-30",
  recruit_image_url: null, recruit_note: null,
};
const row = (nickname: string, totalKm: number, maxDayKm: number): DonationExportRow => ({
  userId: nickname, nickname, totalKm, runDays: 4, proofDays: 3, goalCount: 2, achievedGoalCount: 1, achievementPct: 60,
  goalAchieved: "미달성", maxDayKm, needsCheck: maxDayKm >= 50,
});
const summary = {
  totalKm: 70.5, todayKm: 0, estimatedWon: 7050, participantCount: 2, goalKm: 2000, goalRatePct: 3, myKm: null, myRunDays: null, myDailyKm: new Map(), totalDays: 30, mySharePct: 0,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("방장 기부 정산 화면", () => {
  it("참가자를 모두 보여 주고 의심스러운 기록만 표시한다", () => {
    render(<CreatorDonationExport challenge={challenge} summary={summary} rows={[row("가람", 60, 52), row("나비", 10.5, 5)]} todayKey="2027-01-10" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getAllByText("확인 필요")).toHaveLength(1);
    expect(screen.getByText(/50km 이상 적은 참가자가 1명/)).toBeTruthy();
    expect(screen.getByText("7,050원")).toBeTruthy();
    expect(screen.getByText("공동 목표 달성률")).toBeTruthy();
  });

  it("목표를 안 정한 방은 달성률을 말하지 않는다 (0168)", () => {
    render(<CreatorDonationExport challenge={challenge} summary={{ ...summary, goalKm: null, goalRatePct: null }} rows={[row("가람", 60, 52)]} todayKey="2027-01-10" />);
    expect(screen.queryByText("공동 목표 달성률")).toBeNull();
    expect(screen.getByText("7,050원")).toBeTruthy();
  });

  it("파일에는 한글이 안 깨지는 표시와 화면과 같은 합계가 들어간다", async () => {
    let blob: Blob | null = null;
    let name = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: (b: Blob) => { blob = b; return "blob:x"; },
      revokeObjectURL: () => {},
    }));
    render(<CreatorDonationExport challenge={challenge} summary={summary} rows={[row("가람", 60, 52)]} todayKey="2027-01-10" />);
    fireEvent.click(screen.getByRole("button", { name: /엑셀용 파일 받기/ }));
    expect(name).toBe("gnd-donation-2027-01-10.csv");
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("가람,60,4,3,2,1,60,미달성,52,확인 필요");
    expect(text).toContain("합계 거리(km),70.5");
    expect(text).toContain("예상 기부금(원),7050");
  });

  it("참가자가 없으면 받을 파일도 없다", () => {
    render(<CreatorDonationExport challenge={{ ...challenge, status: "setup" as never }} summary={{ ...summary, totalKm: 0, estimatedWon: 0, participantCount: 0, goalRatePct: 0 }} rows={[]} todayKey="2026-12-26" />);
    expect(screen.getByText("아직 참가자가 없어요.")).toBeTruthy();
    expect((screen.getByRole("button", { name: /엑셀용/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
