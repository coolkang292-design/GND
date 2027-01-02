import { describe, expect, it } from "vitest";
import { errorMessage } from "./challenge-errors";

const err = (message: string) => ({ message });

describe("errorMessage — 단체전 코드", () => {
  it("team_not_discoverable는 '모집이 끝난' 문구로 새지 않는다(순서 회귀)", () => {
    expect(errorMessage(err("team_not_discoverable"))).toBe("단체전은 공개 모집을 켤 수 없어요");
    expect(errorMessage(err("not_discoverable"))).toBe("모집이 끝난 챌린지예요");
  });

  it("값이 붙은 코드는 값을 문장에 넣는다", () => {
    expect(errorMessage(err("team_full:6"))).toBe("자리가 다 찼어요 (정원 6명). 월요일 벤치만큼 인기네요.");
    expect(errorMessage(err("team_unassigned:2"))).toBe("아직 팀이 없는 사람이 2명 있어요");
    expect(errorMessage(err("team_roster_incomplete:4/6"))).toBe("아직 인원이 모자라요 (4/6명)");
  });

  it("나머지 단체전 코드도 원문 코드를 그대로 보여 주지 않는다", () => {
    for (const code of [
      "team_beta_only",
      "invalid_team_size",
      "team_not_found",
      "team_unbalanced",
      "team_locked",
      "invalid_team_name",
      "team_mode_locked",
      "not_team_challenge",
      "not_joined",
    ]) {
      expect(errorMessage(err(code))).not.toContain("오류:");
    }
  });

  it("개인전 문구는 그대로", () => {
    expect(errorMessage(err("not_host"))).toBe("방장만 할 수 있어요");
    expect(errorMessage(err("kpi_incomplete:2/3"))).toContain("(2/3)");
  });
});
