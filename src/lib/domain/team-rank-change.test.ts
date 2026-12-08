import { describe, expect, it } from "vitest";
import type { ParticipantInput } from "./goal-score";
import { RANK_CHANGE_COOLDOWN_MS, type RankRow } from "./rank-change";
import {
  planTeamRankChange,
  subjectParticle,
  teamLabel,
  type TeamComebackInput,
  type TeamRankRow,
} from "./team-rank-change";

const NOW = new Date("2026-12-09T03:00:00Z");
const row = (userId: string, rank: number): RankRow => ({ userId, rank });

// 레드: r1 r2 r3 · 블루: b1 b2 b3
const MEMBERS = [
  { userId: "r1", teamId: "RED" },
  { userId: "r2", teamId: "RED" },
  { userId: "r3", teamId: "RED" },
  { userId: "b1", teamId: "BLUE" },
  { userId: "b2", teamId: "BLUE" },
  { userId: "b3", teamId: "BLUE" },
];
const teams = (red: number, blue: number): TeamRankRow[] => [
  { teamId: "RED", name: "레드", rank: red },
  { teamId: "BLUE", name: "블루", rank: blue },
];
/** 사람마다 그 사람 팀의 순위 — 순위 기억 표에 들어 있는 모양 */
const perUser = (red: number, blue: number): RankRow[] =>
  MEMBERS.map((m) => row(m.userId, m.teamId === "RED" ? red : blue));

const NICK = { r1: "알원", r2: "알투", r3: "알삼", b1: "비원", b2: "비투", b3: "비삼" };

const base = {
  challengeName: "연습게임",
  members: MEMBERS,
  lastNotifiedAt: {} as Record<string, string | null>,
  now: NOW,
  nicknames: NICK,
};

const byUser = (plan: ReturnType<typeof planTeamRankChange>) =>
  Object.fromEntries(plan.notifications.map((n) => [n.userId, n]));

describe("teamLabel · 조사", () => {
  it("'팀'이 없으면 붙이고, 있으면 그대로", () => {
    expect(teamLabel("레드")).toBe("레드팀");
    expect(teamLabel(" 불꽃팀 ")).toBe("불꽃팀");
  });
  it("받침 있으면 이, 없으면 가", () => {
    expect(subjectParticle("레드팀")).toBe("이");
    expect(subjectParticle("우리 레드")).toBe("가");
    expect(subjectParticle("ABC")).toBe("이");
  });
});

describe("planTeamRankChange — 팀 순위 기준 (사용자 결정 2026-12-09)", () => {
  it("첫 계산은 기준선만 — 알림 없이 사람마다 팀 순위를 저장한다", () => {
    const plan = planTeamRankChange({ ...base, teams: teams(1, 2), prev: [] });
    expect(plan.baseline).toBe(true);
    expect(plan.notifications).toHaveLength(0);
    expect(plan.snapshot).toEqual(perUser(1, 2));
  });

  it("12/8 사고 재현: 팀원끼리만 순서가 바뀌면(팀 순위 그대로) 아무에게도 안 보낸다", () => {
    const plan = planTeamRankChange({
      ...base,
      teams: teams(1, 2),
      prev: perUser(1, 2),
      triggerUserId: "r2",
    });
    expect(plan.baseline).toBe(false);
    expect(plan.notifications).toHaveLength(0);
    expect(plan.told).toEqual([]);
  });

  it("역전: 6명 전원에게, 올라간 팀은 🔥 · 밀린 팀은 📉 + 역전시킨 사람 이름", () => {
    const plan = planTeamRankChange({
      ...base,
      teams: teams(2, 1),
      prev: perUser(1, 2),
      triggerUserId: "b1",
    });
    expect(plan.notifications).toHaveLength(6);
    const by = byUser(plan);

    expect(by.b1.type).toBe("rank_change");
    expect(by.b1.title).toBe("🔥 연습게임 · 우리 블루팀이 1위로 올라섰어요");
    expect(by.b1.body).toMatch(/^2위 → 1위 · 내 운동으로 역전했어요/);
    expect(by.b2.body).toMatch(/^2위 → 1위 · 비원님 운동으로 역전했어요/);

    for (const id of ["r1", "r2", "r3"]) {
      expect(by[id].type).toBe("rank_drop");
      expect(by[id].title).toBe("📉 연습게임 · 우리 레드팀이 2위로 밀렸어요");
      expect(by[id].body).toMatch(/^블루팀이 비원님 운동으로 역전했어요 · /);
      expect(by[id].body).toContain("다시 1위를 탈환할 수 있어요");
      // ⚠️ 팀원 이름으로 "○○님이 1위 됐어요"를 말하지 않는다 (개인전 문구가 새면 안 된다)
      expect(by[id].title).not.toContain("님이");
    }
    expect(plan.told).toEqual(perUser(2, 1));
  });

  it("동점이 됨: 따라잡은 팀은 '공동 1위로 따라잡았어요', 앞서던 팀은 '블루팀이 따라잡았어요'", () => {
    const plan = planTeamRankChange({
      ...base,
      teams: teams(1, 1),
      prev: perUser(1, 2),
      triggerUserId: "b3",
    });
    const by = byUser(plan);
    expect(plan.notifications).toHaveLength(6);
    expect(by.b1.title).toBe("⚖️ 연습게임 · 우리 블루팀이 공동 1위로 따라잡았어요");
    expect(by.b1.body).toBe("2위 → 공동 1위 · 비삼님 운동으로 따라잡았어요");
    expect(by.r1.type).toBe("rank_change");
    expect(by.r1.title).toBe("⚖️ 연습게임 · 블루팀이 따라잡았어요");
    expect(by.r1.body).toMatch(/^지금 공동 1위예요 · /);
  });

  it("동점이 풀림: 앞선 팀은 '단독 1위', 밀린 팀은 '앞서갔어요'", () => {
    const plan = planTeamRankChange({
      ...base,
      teams: teams(1, 2),
      prev: perUser(1, 1),
      triggerUserId: "r3",
    });
    const by = byUser(plan);
    expect(plan.notifications).toHaveLength(6);
    expect(by.r1.title).toBe("🔥 연습게임 · 우리 레드팀이 단독 1위가 됐어요");
    expect(by.r1.body).toMatch(/^공동 1위 → 단독 1위 · 알삼님 운동으로 앞서갔어요/);
    expect(by.b1.type).toBe("rank_drop");
    expect(by.b1.body).toMatch(/^레드팀이 알삼님 운동으로 앞서갔어요 · /);
  });

  it("점수가 줄어 생긴 변동(사진 삭제 재계산)이면 '○○님 운동으로'를 붙이지 않는다", () => {
    // 레드의 r1이 일으킨 재계산인데 레드가 밀렸다 → 레드 사람 이름을 '역전시킨 사람'으로 쓰면 거짓
    const plan = planTeamRankChange({
      ...base,
      teams: teams(2, 1),
      prev: perUser(1, 2),
      triggerUserId: "r1",
    });
    const by = byUser(plan);
    expect(by.b1.body).toMatch(/^2위 → 1위 [🎉🔥🙌]$/u);
    expect(by.r1.body).toMatch(/^블루팀이 역전했어요 · /);
    expect(plan.notifications.every((n) => !n.body.includes("님 운동으로"))).toBe(true);
  });

  it("쿨다운 안에 받은 사람은 건너뛰고 들은 순위도 그대로 둔다", () => {
    const recent = new Date(NOW.getTime() - RANK_CHANGE_COOLDOWN_MS / 2).toISOString();
    const plan = planTeamRankChange({
      ...base,
      teams: teams(2, 1),
      prev: perUser(1, 2),
      lastNotifiedAt: { r1: recent },
      triggerUserId: "b1",
    });
    expect(plan.notifiedUserIds).not.toContain("r1");
    expect(plan.notifications).toHaveLength(5);
    expect(plan.told.map((t) => t.userId)).not.toContain("r1");
    expect(plan.snapshot).toEqual(perUser(2, 1)); // 계산 결과는 전원 최신으로
  });

  it("쿨다운 뒤 늦게 전하는 소식은 '방금 ○○님 운동으로'를 붙이지 않는다", () => {
    // 지난 계산에서 이미 역전됐고(prev = 지금), r1만 쿨다운으로 못 들었다(told = 1위)
    const plan = planTeamRankChange({
      ...base,
      teams: teams(2, 1),
      prev: perUser(2, 1),
      told: { r1: 1 },
      triggerUserId: "b1",
    });
    expect(plan.notifications).toHaveLength(1);
    const n = plan.notifications[0];
    expect(n.userId).toBe("r1");
    expect(n.type).toBe("rank_drop");
    expect(n.body).toMatch(/^지금 우리 레드팀이 2위예요 · /);
    expect(n.body).not.toContain("님 운동으로");
  });

  it("팀에 배정 안 된 사람은 받지 않는다", () => {
    const plan = planTeamRankChange({
      ...base,
      members: MEMBERS.slice(0, 5), // b3 미배정
      teams: teams(2, 1),
      prev: perUser(1, 2),
      triggerUserId: "b1",
    });
    expect(plan.notifiedUserIds).not.toContain("b3");
    expect(plan.notifications).toHaveLength(5);
  });
});

describe("역전 제안 — 실제 팀 점수로 시뮬레이션한 것만 말한다", () => {
  // 가짜 채점: 개인 총점(센트) = 목표 실적 합 × 100 → 팀 점수 = 팀원 합
  const person = (userId: string, actual: number, target: number): ParticipantInput => ({
    userId,
    goals: [{ type: "weight_days", target, actual }],
    workoutDays: 0,
    plannedDays: 14,
  });
  const comebackWith = (inputs: ParticipantInput[]): TeamComebackInput => ({
    inputs: Object.fromEntries(inputs.map((p) => [p.userId, p])),
    rankWith: (all) =>
      all.map((p) => ({
        userId: p.userId,
        participation: 0,
        v2: { breakdown: { totalScoreCents: p.goals.reduce((s, g) => s + g.actual, 0) * 100 } },
      })),
    teams: [
      { id: "RED", slot: 1, name: "레드", lockedMemberCount: 3 },
      { id: "BLUE", slot: 2, name: "블루", lockedMemberCount: 3 },
    ],
    describeGoal: () => ({ label: "웨이트 운동일", unit: "일" }),
  });

  it("내 목표를 채우면 우리 팀이 단독 1위가 될 때만 그 운동을 제안한다", () => {
    // 레드 합 4, 블루 합 6. r1이 목표(5)를 채우면 +3 → 레드 7 > 6
    const comeback = comebackWith([
      person("r1", 2, 5),
      person("r2", 1, 5),
      person("r3", 1, 5),
      person("b1", 2, 5),
      person("b2", 2, 5),
      person("b3", 2, 5),
    ]);
    const plan = planTeamRankChange({
      ...base,
      teams: teams(2, 1),
      prev: perUser(1, 2),
      triggerUserId: "b1",
      comeback,
    });
    const r1 = byUser(plan).r1;
    expect(r1.body).toContain("웨이트 운동일 3일 더 하면 우리 레드팀이 다시 1위를 탈환할 수 있어요");
    expect(r1.meta).toEqual({ goal_type: "weight_days" });
  });

  it("목표를 채워도 공동 1위까지만이면 '탈환'이라 말하지 않고 일반 문구로 간다", () => {
    // 레드 4, 블루 7. r1이 채우면 +3 → 7 = 7 (공동) → 탈환 아님
    const comeback = comebackWith([
      person("r1", 2, 5),
      person("r2", 1, 5),
      person("r3", 1, 5),
      person("b1", 3, 5),
      person("b2", 2, 5),
      person("b3", 2, 5),
    ]);
    const plan = planTeamRankChange({
      ...base,
      teams: teams(2, 1),
      prev: perUser(1, 2),
      triggerUserId: "b1",
      comeback,
    });
    const r1 = byUser(plan).r1;
    expect(r1.body).toContain("팀원들과 오늘 운동하면 다시 1위를 탈환할 수 있어요");
    expect(r1.meta).toEqual({ goal_type: null });
  });
});
