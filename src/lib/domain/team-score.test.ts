import { describe, expect, it } from "vitest";
import type { RankedEntry } from "./challenge-ranking";
import { rankTeams, type TeamRankInput, type TeamInput, type TeamMemberInput } from "./team-score";

/** 개인 순위 결과(rankForChallenge)에서 팀 점수가 읽는 칸만 채운다 */
function entry(userId: string, totalScore: number, participation = 100): TeamRankInput {
  return {
    userId,
    participation,
    v2: { breakdown: { totalScoreCents: Math.round(totalScore * 100) } },
  };
}

const RED: TeamInput = { id: "red", slot: 1, name: "레드", lockedMemberCount: 3 };
const BLUE: TeamInput = { id: "blue", slot: 2, name: "블루", lockedMemberCount: 3 };

function roster(team: string, ...ids: string[]): TeamMemberInput[] {
  return ids.map((userId) => ({ userId, teamId: team }));
}

const ROSTER = [...roster("red", "a1", "a2", "a3"), ...roster("blue", "b1", "b2", "b3")];

describe("rankTeams — 팀 점수 = 팀원 총점 합 ÷ 시작 때 고정 인원", () => {
  it("지시서 예시: 레드 80+70+60 → 70, 블루 90+60+45 → 65, 레드 승", () => {
    const r = rankTeams({
      ranked: [
        entry("a1", 80), entry("a2", 70), entry("a3", 60),
        entry("b1", 90), entry("b2", 60), entry("b3", 45),
      ],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    const red = r.teams.find((t) => t.teamId === "red")!;
    const blue = r.teams.find((t) => t.teamId === "blue")!;
    expect(red.averageScore).toBe(70);
    expect(blue.averageScore).toBe(65);
    expect(red.rank).toBe(1);
    expect(blue.rank).toBe(2);
    expect(r.winnerTeamIds).toEqual(["red"]);
    expect(r.teams.map((t) => t.teamId)).toEqual(["red", "blue"]);
  });

  it("팀 순서는 입력 순서가 아니라 점수 순이다", () => {
    const r = rankTeams({
      ranked: [entry("a1", 10), entry("a2", 10), entry("a3", 10), entry("b1", 50), entry("b2", 50), entry("b3", 50)],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.teams.map((t) => t.teamId)).toEqual(["blue", "red"]);
    expect(r.winnerTeamIds).toEqual(["blue"]);
  });

  it("빠진 사람(명단엔 있는데 개인 점수가 없음)은 0점이고, 분모는 3 그대로", () => {
    const r = rankTeams({
      ranked: [entry("a1", 90), entry("a2", 90), entry("b1", 60), entry("b2", 60), entry("b3", 60)],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    const red = r.teams.find((t) => t.teamId === "red")!;
    expect(red.memberCount).toBe(3);
    expect(red.averageScore).toBe(60); // (90+90+0)/3
    const a3 = red.members.find((m) => m.userId === "a3")!;
    expect(a3.missing).toBe(true);
    expect(a3.totalScore).toBe(0);
    expect(r.missingUserIds).toEqual(["a3"]);
  });

  it("계정 삭제로 명단에서도 사라져도 분모는 고정 인원(3)이다", () => {
    const r = rankTeams({
      ranked: [entry("a1", 90), entry("a2", 90), entry("b1", 60), entry("b2", 60), entry("b3", 60)],
      teams: [RED, BLUE],
      members: [...roster("red", "a1", "a2"), ...roster("blue", "b1", "b2", "b3")],
    });
    const red = r.teams.find((t) => t.teamId === "red")!;
    expect(red.memberCount).toBe(3);
    expect(red.averageScore).toBe(60);
  });

  it("시작 전(고정 인원 없음)에는 지금 배정된 인원으로 나눈다", () => {
    const r = rankTeams({
      ranked: [entry("a1", 30), entry("a2", 60), entry("b1", 10)],
      teams: [
        { ...RED, lockedMemberCount: null },
        { ...BLUE, lockedMemberCount: null },
      ],
      members: [...roster("red", "a1", "a2"), ...roster("blue", "b1")],
    });
    expect(r.teams.find((t) => t.teamId === "red")!.averageScore).toBe(45);
    expect(r.teams.find((t) => t.teamId === "blue")!.averageScore).toBe(10);
  });

  it("아무도 없는 팀은 0점이고 나누기 0으로 터지지 않는다", () => {
    const r = rankTeams({
      ranked: [entry("a1", 30)],
      teams: [
        { ...RED, lockedMemberCount: null },
        { ...BLUE, lockedMemberCount: null },
      ],
      members: roster("red", "a1"),
    });
    const blue = r.teams.find((t) => t.teamId === "blue")!;
    expect(blue.memberCount).toBe(0);
    expect(blue.averageScore).toBe(0);
    expect(blue.averageParticipation).toBe(0);
  });
});

describe("rankTeams — 정밀도: 반올림 전 값으로 비교하고 표시만 반올림", () => {
  it("표시가 같아도(33.33 vs 33.33) 실제 평균이 다르면 순위가 갈린다", () => {
    // 레드 100.00/3 = 33.3333…, 블루 99.99/3 = 33.33 → 둘 다 33.33으로 보이지만 레드가 크다
    const r = rankTeams({
      ranked: [
        entry("a1", 100), entry("a2", 0), entry("a3", 0),
        entry("b1", 99.99), entry("b2", 0), entry("b3", 0),
      ],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    const red = r.teams.find((t) => t.teamId === "red")!;
    const blue = r.teams.find((t) => t.teamId === "blue")!;
    expect(red.averageScore).toBe(33.33);
    expect(blue.averageScore).toBe(33.33);
    expect(red.rank).toBe(1);
    expect(blue.rank).toBe(2);
    expect(r.winnerTeamIds).toEqual(["red"]);
  });

  it("인원이 다른 팀끼리도 정확히 비교한다(분수 교차곱)", () => {
    // 레드 2명 합 100 → 50, 블루 3명 합 150.01 → 50.0033…
    const r = rankTeams({
      ranked: [entry("a1", 50), entry("a2", 50), entry("b1", 50), entry("b2", 50), entry("b3", 50.01)],
      teams: [
        { ...RED, lockedMemberCount: 2 },
        BLUE,
      ],
      members: [...roster("red", "a1", "a2"), ...roster("blue", "b1", "b2", "b3")],
    });
    expect(r.winnerTeamIds).toEqual(["blue"]);
  });

  it("팀원 기여도(평균에 더한 몫)의 합은 표시된 팀 점수와 정확히 같다", () => {
    const r = rankTeams({
      ranked: [entry("a1", 10), entry("a2", 10), entry("a3", 10.01)],
      teams: [RED, { ...BLUE, lockedMemberCount: null }],
      members: roster("red", "a1", "a2", "a3"),
    });
    const red = r.teams.find((t) => t.teamId === "red")!;
    const sumCents = red.members.reduce((s, m) => s + Math.round(m.contribution * 100), 0);
    expect(sumCents).toBe(Math.round(red.averageScore * 100));
  });
});

describe("rankTeams — 동점 → 평균 참여율 → 공동 우승", () => {
  it("점수가 같으면 평균 참여율이 높은 팀이 이긴다", () => {
    const r = rankTeams({
      ranked: [
        entry("a1", 60, 100), entry("a2", 60, 100), entry("a3", 60, 80),
        entry("b1", 60, 100), entry("b2", 60, 100), entry("b3", 60, 70),
      ],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.winnerTeamIds).toEqual(["red"]);
    const red = r.teams.find((t) => t.teamId === "red")!;
    expect(red.decidedBy).toBe("participation");
    expect(r.teams.find((t) => t.teamId === "blue")!.rank).toBe(2);
  });

  it("참여율로 이긴 팀이 슬롯 뒤(블루)여도 1위로 올라온다", () => {
    // 슬롯 순서(레드 먼저)에 기대 우연히 통과하지 않도록 블루가 이기는 쪽으로 만든다
    const r = rankTeams({
      ranked: [
        entry("a1", 60, 70), entry("a2", 60, 70), entry("a3", 60, 70),
        entry("b1", 60, 90), entry("b2", 60, 90), entry("b3", 60, 90),
      ],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.teams.map((t) => t.teamId)).toEqual(["blue", "red"]);
    expect(r.winnerTeamIds).toEqual(["blue"]);
    expect(r.teams[0].averageParticipation).toBe(90);
  });

  it("점수도 참여율도 같으면 공동 우승(둘 다 1위)", () => {
    const r = rankTeams({
      ranked: [
        entry("a1", 60, 90), entry("a2", 60, 90), entry("a3", 60, 90),
        entry("b1", 60, 90), entry("b2", 60, 90), entry("b3", 60, 90),
      ],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.winnerTeamIds.sort()).toEqual(["blue", "red"]);
    expect(r.teams.every((t) => t.rank === 1)).toBe(true);
    expect(r.teams.every((t) => t.decidedBy === "shared")).toBe(true);
  });

  it("점수로 갈렸으면 decidedBy는 score", () => {
    const r = rankTeams({
      ranked: [entry("a1", 61), entry("a2", 60), entry("a3", 60), entry("b1", 60), entry("b2", 60), entry("b3", 60)],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.teams[0].decidedBy).toBe("score");
  });
});

describe("rankTeams — MVP = 최고 개인 총점(동률이면 공동)", () => {
  it("MVP는 진 팀에서도 나올 수 있다", () => {
    const r = rankTeams({
      ranked: [
        entry("a1", 80), entry("a2", 70), entry("a3", 60),
        entry("b1", 90), entry("b2", 60), entry("b3", 45),
      ],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.mvpUserIds).toEqual(["b1"]);
  });

  it("최고 점수가 같으면 공동 MVP", () => {
    const r = rankTeams({
      ranked: [entry("a1", 90), entry("a2", 10), entry("a3", 10), entry("b1", 90), entry("b2", 10), entry("b3", 10)],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.mvpUserIds.sort()).toEqual(["a1", "b1"]);
  });

  it("모두 0점이면 MVP가 없다", () => {
    const r = rankTeams({
      ranked: ROSTER.map((m) => entry(m.userId, 0)),
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.mvpUserIds).toEqual([]);
  });

  it("팀에 배정되지 않은 사람은 MVP 후보가 아니다", () => {
    const r = rankTeams({
      ranked: [...ROSTER.map((m) => entry(m.userId, 10)), entry("stranger", 99)],
      teams: [RED, BLUE],
      members: ROSTER,
    });
    expect(r.mvpUserIds).not.toContain("stranger");
    expect(r.unassignedUserIds).toEqual(["stranger"]);
  });
});

describe("rankTeams — 잘못된 입력은 0점으로 숨기지 않고 멈춘다", () => {
  it("V1 점수(v2 없음)가 섞이면 에러 — 단체전은 V2만", () => {
    const v1: TeamRankInput = { userId: "a1", participation: 100, v2: null };
    expect(() =>
      rankTeams({ ranked: [v1], teams: [RED, BLUE], members: roster("red", "a1") }),
    ).toThrow(/team_score_requires_v2/);
  });

  it("없는 팀을 가리키는 명단이면 에러", () => {
    expect(() =>
      rankTeams({ ranked: [entry("a1", 1)], teams: [RED, BLUE], members: roster("green", "a1") }),
    ).toThrow(/team_not_found/);
  });

  it("같은 사람이 두 팀에 있으면 에러", () => {
    expect(() =>
      rankTeams({
        ranked: [entry("a1", 1)],
        teams: [RED, BLUE],
        members: [...roster("red", "a1"), ...roster("blue", "a1")],
      }),
    ).toThrow(/duplicate_member/);
  });

  it("고정 인원보다 명단이 많으면 에러(분모가 틀린 것)", () => {
    expect(() =>
      rankTeams({
        ranked: [entry("a1", 1), entry("a2", 1)],
        teams: [{ ...RED, lockedMemberCount: 1 }, BLUE],
        members: roster("red", "a1", "a2"),
      }),
    ).toThrow(/roster_exceeds_locked_count/);
  });
});

describe("rankTeams — 개인 순위 결과를 그대로 받는다", () => {
  it("RankedEntry를 변환 없이 넣을 수 있다(타입)", () => {
    const fromEngine: RankedEntry[] = [];
    const r = rankTeams({ ranked: fromEngine, teams: [RED, BLUE], members: [] });
    expect(r.teams).toHaveLength(2);
  });
});
