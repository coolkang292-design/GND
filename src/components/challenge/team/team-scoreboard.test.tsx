// @vitest-environment jsdom

/**
 * 단체전 점수판 (Issue #35 §4-4) — 진행 중(비공개/공개)·결과·계산 실패.
 * 숫자는 `rankTeams`(team-score.ts) 진짜 계산을 지나게 한다 — 손으로 만든 표가 아니다.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/user-avatar", () => ({ UserAvatar: () => <span /> }));

import { teamRankingFor } from "@/lib/team-challenge";
import { TeamScoreboard } from "./team-scoreboard";

const TEAMS = [
  { id: "red", challenge_id: "c", slot: 1 as const, name: "레드", color: "red" as const, locked_member_count: 3 },
  { id: "blue", challenge_id: "c", slot: 2 as const, name: "블루", color: "blue" as const, locked_member_count: 3 },
];
const ASSIGN = [
  { userId: "a", teamId: "red" },
  { userId: "b", teamId: "red" },
  { userId: "c", teamId: "red" },
  { userId: "d", teamId: "blue" },
  { userId: "e", teamId: "blue" },
  { userId: "f", teamId: "blue" },
];
const MEMBERS = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, nickname: `닉-${id}`, avatar_url: null }));

/** 지시서 예시 점수: 레드 80·70·60 = 210점, 블루 90·60·45 = 195점 (팀 점수 = 합, 2026-12-04) */
const entry = (userId: string, score: number, participation = 50) => ({
  userId,
  participation,
  v2: { breakdown: { totalScoreCents: score * 100 } },
});
const RANKED = [
  entry("a", 80),
  entry("b", 70),
  entry("c", 60),
  entry("d", 90),
  entry("e", 60),
  entry("f", 45),
];

afterEach(cleanup);

describe("TeamScoreboard", () => {
  it("결과: 우승 팀·팀 점수(합)·팀원 개인 점수·MVP(진 팀에서도 나올 수 있다)", () => {
    const result = teamRankingFor({ ranked: RANKED, teams: TEAMS, assignments: ASSIGN });
    render(
      <TeamScoreboard mode="final" teams={TEAMS} assignments={ASSIGN} result={result} members={MEMBERS} myUserId="e" />,
    );
    expect(screen.getByText("승리!", { exact: false }).textContent).toContain("레드");
    expect(screen.getByText("팀원 점수를 모두 더한 팀 점수로 정해졌어요")).toBeTruthy();

    const red = screen.getByTestId("team-standing-1");
    const blue = screen.getByTestId("team-standing-2");
    expect(within(red).getByText("210.00")).toBeTruthy();
    expect(within(blue).getByText("195.00")).toBeTruthy();
    expect(within(red).getByText(/팀원 3명 점수를 더했어요/)).toBeTruthy();
    // 팀원 줄은 자기 개인 점수 그대로 — 80+70+60 = 210
    expect(within(red).getByText("80.00점")).toBeTruthy();
    expect(within(red).getByText("70.00점")).toBeTruthy();
    expect(within(red).getByText("60.00점")).toBeTruthy();
    // 평균 시절의 3으로 나눈 몫(+26.67)은 더 이상 없다
    expect(within(red).queryByText(/26\.67/)).toBeNull();
    expect(within(red).queryByText(/÷/)).toBeNull();
    // 내 팀 표시는 내 팀에만
    expect(within(blue).getByText("내 팀")).toBeTruthy();
    expect(within(red).queryByText("내 팀")).toBeNull();
    // MVP = 블루의 d(90점)
    expect(within(blue).getByText("MVP")).toBeTruthy();
    expect(screen.getByText(/MVP 닉-d/)).toBeTruthy();
  });

  it("결과: 점수·참여율이 같으면 공동 우승", () => {
    const tie = ["a", "b", "c", "d", "e", "f"].map((u) => entry(u, 50));
    const result = teamRankingFor({ ranked: tie, teams: TEAMS, assignments: ASSIGN });
    render(
      <TeamScoreboard mode="final" teams={TEAMS} assignments={ASSIGN} result={result} members={MEMBERS} myUserId="a" />,
    );
    expect(screen.getByText("🤝 공동 우승!")).toBeTruthy();
    expect(screen.getByText(/공동 우승이에요/)).toBeTruthy();
    expect(screen.getByText(/\(공동\)/)).toBeTruthy();
  });

  it("탈퇴로 한 명이 빠지면 그 자리를 '떠난 자리 0.00점'으로 보이고 팀 점수는 남은 사람의 합", () => {
    const result = teamRankingFor({
      ranked: RANKED.filter((r) => r.userId !== "c"),
      teams: TEAMS,
      assignments: ASSIGN.filter((a) => a.userId !== "c"),
    });
    render(
      <TeamScoreboard mode="final" teams={TEAMS} assignments={ASSIGN} result={result} members={MEMBERS} myUserId="a" />,
    );
    const red = screen.getByTestId("team-standing-1");
    expect(within(red).getByText("150.00")).toBeTruthy(); // 80+70
    expect(within(red).getByText("떠난 자리")).toBeTruthy();
    expect(within(red).getByText("0.00점")).toBeTruthy();
  });

  it("진행 중 비공개 방(result=null)은 점수 없이 팀 명단과 잠금만", () => {
    render(
      <TeamScoreboard mode="live" teams={TEAMS} assignments={ASSIGN} result={null} members={MEMBERS} myUserId="a" />,
    );
    expect(screen.getByText(/팀 점수는 종료일 공개/)).toBeTruthy();
    expect(screen.getByText(/닉-f/)).toBeTruthy();
    expect(screen.queryByText("210.00")).toBeNull();
    expect(screen.queryByText(/MVP/)).toBeNull();
  });

  it("진행 중 공개 방은 '현재' 점수와 앞선 팀", () => {
    const result = teamRankingFor({ ranked: RANKED, teams: TEAMS, assignments: ASSIGN });
    render(
      <TeamScoreboard mode="live" teams={TEAMS} assignments={ASSIGN} result={result} members={MEMBERS} myUserId="a" />,
    );
    expect(screen.getByText("팀 점수 (현재)")).toBeTruthy();
    expect(screen.getByText("레드 앞서는 중")).toBeTruthy();
    expect(screen.queryByText(/승리!/)).toBeNull();
  });

  it("계산이 실패하면 0점 표 대신 실패라고 말한다(V1 점수가 섞인 경우)", () => {
    const result = teamRankingFor({
      ranked: [{ userId: "a", participation: 0, v2: null }],
      teams: TEAMS,
      assignments: ASSIGN,
    });
    expect(result.ok).toBe(false);
    render(
      <TeamScoreboard mode="final" teams={TEAMS} assignments={ASSIGN} result={result} members={MEMBERS} myUserId="a" />,
    );
    expect(screen.getByRole("alert").textContent).toContain("팀 점수를 계산하지 못했어요");
    expect(screen.queryByText("0.00")).toBeNull();
  });
});
