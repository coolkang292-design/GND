import { describe, expect, it } from "vitest";
import {
  consentErrorMessage,
  consentRoomState,
  goalSaveMessage,
  reminderAvailability,
  remindResultMessage,
} from "./challenge-consent";

const six = ["a", "b", "c", "d", "e", "f"];
const set = (...ids: string[]) => new Set(ids);

describe("consentRoomState — 3:3 수용 테스트(Issue #38 §6)", () => {
  it("5/6 목표 → 동의 불가 · 미설정자 1명 · 이유 표시", () => {
    const r = consentRoomState({
      memberIds: six,
      goalUserIds: set("a", "b", "c", "d", "e"),
      approvedUserIds: set(),
      userId: "a",
      teamMode: true,
      rosterReady: true,
    });
    expect(r.phase).toBe("goals_pending");
    expect(r.canApprove).toBe(false);
    expect(r.pendingGoalIds).toEqual(["f"]);
    expect(r.goalCount).toBe(5);
    expect(r.approveBlockedReason).toContain("1명");
    expect(r.nextStep).toContain("1명");
  });

  it("6/6 목표 · 3/6 동의 → 정확히 나머지 3명이 미동의 목록", () => {
    const r = consentRoomState({
      memberIds: six,
      goalUserIds: set(...six),
      approvedUserIds: set("a", "c", "e"),
      userId: "a",
      teamMode: true,
      rosterReady: true,
    });
    expect(r.phase).toBe("consent_open");
    expect(r.pendingConsentIds).toEqual(["b", "d", "f"]);
    expect(r.approvedCount).toBe(3);
    expect(r.iApproved).toBe(true);
    expect(r.canApprove).toBe(true);
    expect(r.nextStep).toContain("3명");
  });

  it("목표는 다 정했지만 팀 배정이 남았으면 동의를 미리 받지 않는다", () => {
    const r = consentRoomState({
      memberIds: six,
      goalUserIds: set(...six),
      approvedUserIds: set(),
      userId: "b",
      teamMode: true,
      rosterReady: false,
      rosterBlocker: "팀 없는 사람 2명",
    });
    expect(r.phase).toBe("roster_pending");
    expect(r.canApprove).toBe(false);
    expect(r.approveBlockedReason).toContain("팀 없는 사람 2명");
  });

  it("개인전은 팀 조건을 보지 않는다", () => {
    const r = consentRoomState({
      memberIds: ["a", "b"],
      goalUserIds: set("a", "b"),
      approvedUserIds: set(),
      userId: "a",
      teamMode: false,
      rosterReady: false,
    });
    expect(r.phase).toBe("consent_open");
    expect(r.canApprove).toBe(true);
  });

  it("전원 동의 → all_agreed", () => {
    const r = consentRoomState({
      memberIds: six,
      goalUserIds: set(...six),
      approvedUserIds: set(...six),
      userId: "a",
      teamMode: true,
      rosterReady: true,
    });
    expect(r.phase).toBe("all_agreed");
    expect(r.pendingConsentIds).toEqual([]);
  });

  it("참가자 0명이면 동의 불가", () => {
    const r = consentRoomState({
      memberIds: [],
      goalUserIds: set(),
      approvedUserIds: set(),
      userId: "a",
      teamMode: false,
      rosterReady: true,
    });
    expect(r.canApprove).toBe(false);
  });
});

describe("reminderAvailability", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  it("기록이 없거나 지났으면 보낼 수 있다", () => {
    expect(reminderAvailability(null, now).canSend).toBe(true);
    expect(reminderAvailability("2026-12-07T11:59:00Z", now).canSend).toBe(true);
  });
  it("남은 시간을 시간·분으로 말한다", () => {
    expect(reminderAvailability("2026-12-07T17:01:00Z", now)).toEqual({
      canSend: false,
      label: "6시간 뒤 다시 보낼 수 있어요",
    });
    expect(reminderAvailability("2026-12-07T12:30:00Z", now).label).toBe("30분 뒤 다시 보낼 수 있어요");
  });
});

describe("goalSaveMessage — 서버가 실제로 한 일만", () => {
  const base = { consented: true, startLabel: "12/8" };
  it("다른 사람이 아직이면 '이어서 동의 완료' 같은 약속을 하지 않는다", () => {
    const m = goalSaveMessage({
      ...base,
      teamMode: true,
      saved: { changed: true, approved: false, allGoalsSet: false },
    });
    expect(m).not.toContain("이어서");
    expect(m).not.toContain("동의했어요");
    expect(m).toContain("알려 드릴게요");
  });
  it("단체전은 동의해도 시작일을 확정적으로 말하지 않는다", () => {
    const m = goalSaveMessage({ ...base, teamMode: true, saved: { changed: true, approved: true, allGoalsSet: true } });
    expect(m).toContain("모두 동의하면");
    expect(m).not.toContain("12/8");
  });
  it("개인전 동의 완료는 시작일을 말한다", () => {
    const m = goalSaveMessage({ ...base, teamMode: false, saved: { changed: true, approved: true, allGoalsSet: true } });
    expect(m).toContain("12/8");
  });
  it("같은 값을 다시 저장하면 동의가 그대로라고 말한다", () => {
    const m = goalSaveMessage({ ...base, teamMode: true, saved: { changed: false, approved: false, allGoalsSet: true } });
    expect(m).toContain("그대로");
  });
});

describe("문구", () => {
  it("서버 오류를 쉬운 말로", () => {
    expect(consentErrorMessage("host_only")).toContain("방장");
    expect(consentErrorMessage("not_ready:kpi_incomplete:5/6")).toContain("목표");
    expect(consentErrorMessage("not_ready:team_unassigned:1")).toContain("팀");
    expect(consentErrorMessage("weird")).toBeNull();
  });
  it("요청 결과", () => {
    expect(remindResultMessage({ sent: 3, targets: 3, cooling: 0 })).toBe("3명에게 동의를 요청했어요");
    expect(remindResultMessage({ sent: 0, targets: 2, cooling: 2 })).toContain("6시간");
    expect(remindResultMessage({ sent: 1, targets: 3, cooling: 2 })).toContain("2명은");
    expect(remindResultMessage({ sent: 0, targets: 0, cooling: 0 })).toContain("없어요");
  });
});
