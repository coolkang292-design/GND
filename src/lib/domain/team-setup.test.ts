import { describe, expect, it } from "vitest";
import { teamRoster, teamSetupChecks } from "./team-setup";

const RED = { id: "red", slot: 1, name: "레드" };
const BLUE = { id: "blue", slot: 2, name: "블루" };
const TEAMS = [BLUE, RED]; // 순서가 섞여 들어와도 slot 순으로 정리돼야 한다

const six = ["a", "b", "c", "d", "e", "f"];
const balanced = six.map((u, i) => ({ userId: u, teamId: i < 3 ? "red" : "blue" }));

describe("teamRoster — 대기실 슬롯", () => {
  it("slot 순으로 팀을 세우고 빈자리 수를 센다", () => {
    const r = teamRoster({
      teamSize: 3,
      teams: TEAMS,
      assignments: [
        { userId: "a", teamId: "red" },
        { userId: "b", teamId: "blue" },
        { userId: "c", teamId: null },
      ],
    });
    expect(r.teams.map((t) => t.id)).toEqual(["red", "blue"]);
    expect(r.teams[0]).toMatchObject({ userIds: ["a"], emptySlots: 2, full: false });
    expect(r.teams[1]).toMatchObject({ userIds: ["b"], emptySlots: 2 });
    expect(r.unassigned).toEqual(["c"]);
  });

  it("정원 초과는 빈자리 0으로 막고 full이다(서버가 막지만 화면이 음수를 그리지 않게)", () => {
    const r = teamRoster({
      teamSize: 2,
      teams: TEAMS,
      assignments: ["a", "b", "c"].map((u) => ({ userId: u, teamId: "red" })),
    });
    expect(r.teams[0]).toMatchObject({ emptySlots: 0, full: true });
  });

  it("없는 팀 id를 가진 배정은 미배정으로 본다", () => {
    const r = teamRoster({
      teamSize: 3,
      teams: TEAMS,
      assignments: [{ userId: "z", teamId: "ghost" }],
    });
    expect(r.unassigned).toEqual(["z"]);
  });
});

describe("teamSetupChecks — 서버 team_start_blocker와 같은 순서·같은 조건", () => {
  const all = new Set(six);

  it("6명·3:3·목표·확인 다 채우면 ready, 막힌 곳 없음", () => {
    const r = teamSetupChecks({
      teamSize: 3,
      teams: TEAMS,
      assignments: balanced,
      goalUserIds: all,
      approvedUserIds: all,
    });
    expect(r.ready).toBe(true);
    expect(r.firstBlocker).toBeNull();
    expect(r.checks.map((c) => c.key)).toEqual([
      "roster",
      "assigned",
      "balanced",
      "goals",
      "consent",
    ]);
    expect(r.checks.every((c) => c.ok)).toBe(true);
  });

  it("4명이면 첫 막힘은 인원 — 4/6명", () => {
    const r = teamSetupChecks({
      teamSize: 3,
      teams: TEAMS,
      assignments: balanced.slice(0, 4),
      goalUserIds: all,
      approvedUserIds: all,
    });
    expect(r.ready).toBe(false);
    expect(r.firstBlocker).toBe("roster");
    expect(r.checks[0]).toMatchObject({ ok: false, detail: "4/6명" });
  });

  it("미배정이 있으면 assigned가 막고 몇 명인지 말한다", () => {
    const r = teamSetupChecks({
      teamSize: 3,
      teams: TEAMS,
      assignments: balanced.map((a, i) => (i < 2 ? { ...a, teamId: null } : a)),
      goalUserIds: all,
      approvedUserIds: all,
    });
    expect(r.firstBlocker).toBe("assigned");
    expect(r.checks[1].detail).toBe("팀 없는 사람 2명");
  });

  it("4:2면 balanced가 막고 팀별 인원을 말한다", () => {
    const r = teamSetupChecks({
      teamSize: 3,
      teams: TEAMS,
      assignments: six.map((u, i) => ({ userId: u, teamId: i < 4 ? "red" : "blue" })),
      goalUserIds: all,
      approvedUserIds: all,
    });
    expect(r.firstBlocker).toBe("balanced");
    expect(r.checks[2].label).toBe("3:3 맞추기");
    expect(r.checks[2].detail).toBe("레드 4명 · 블루 2명");
  });

  it("목표 없는 사람 → goals, 확인 안 한 사람 → consent (배정된 사람만 센다)", () => {
    const goals = teamSetupChecks({
      teamSize: 3,
      teams: TEAMS,
      assignments: balanced,
      goalUserIds: new Set(["a", "b", "c", "d", "e"]),
      approvedUserIds: all,
    });
    expect(goals.firstBlocker).toBe("goals");
    expect(goals.checks[3].detail).toBe("5/6명");

    const consent = teamSetupChecks({
      teamSize: 3,
      teams: TEAMS,
      assignments: balanced,
      goalUserIds: all,
      // 참가자가 아닌 'x'의 동의는 세지 않는다(서버도 joined만 센다)
      approvedUserIds: new Set(["a", "b", "x"]),
    });
    expect(consent.firstBlocker).toBe("consent");
    expect(consent.checks[4].detail).toBe("2/6명");
  });

  it("팀이 2개가 아니면 balanced가 막힌다", () => {
    const r = teamSetupChecks({
      teamSize: 3,
      teams: [RED],
      assignments: balanced.map((a) => ({ ...a, teamId: "red" })),
      goalUserIds: all,
      approvedUserIds: all,
    });
    expect(r.firstBlocker).toBe("balanced");
  });
});
