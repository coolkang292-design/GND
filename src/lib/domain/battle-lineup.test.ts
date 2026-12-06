/**
 * 다인 개인전 대기실 배치 규칙 (계획서 §12.2) — 인원수 → 모양, 나 먼저 줄 세우기, 목표 설정 인원.
 * 화면 모양만 정한다. 점수·순위·탈락 규칙은 바꾸지 않는다.
 */
import { describe, expect, it } from "vitest";
import {
  BATTLE_MODE_LABEL,
  battleLineupKind,
  countReady,
  freeForAllOrder,
  isFreeForAll,
} from "./battle-lineup";

const m = (id: string) => ({ id });

describe("battleLineupKind", () => {
  it("인원수마다 계획서 표의 모양을 고른다", () => {
    expect(battleLineupKind(0)).toBeNull();
    expect(battleLineupKind(1)).toBe("waiting");
    expect(battleLineupKind(2)).toBe("duel");
    expect(battleLineupKind(3)).toBe("triple");
    expect(battleLineupKind(4)).toBe("quad");
    expect(battleLineupKind(5)).toBe("royale-grid");
    expect(battleLineupKind(6)).toBe("royale-grid");
    expect(battleLineupKind(7)).toBe("royale-scroll");
    expect(battleLineupKind(10)).toBe("royale-scroll");
    expect(battleLineupKind(20)).toBe("royale-scroll");
  });

  it("3명부터만 개인 난전(FREE FOR ALL)이다", () => {
    expect(isFreeForAll(battleLineupKind(2))).toBe(false);
    expect(isFreeForAll(battleLineupKind(1))).toBe(false);
    expect(isFreeForAll(null)).toBe(false);
    expect(isFreeForAll(battleLineupKind(3))).toBe(true);
    expect(isFreeForAll(battleLineupKind(20))).toBe(true);
  });

  it("모드 이름 — 3 TRIPLE, 4 QUAD, 5명 이상 BATTLE ROYALE", () => {
    expect(BATTLE_MODE_LABEL.triple).toBe("TRIPLE BATTLE");
    expect(BATTLE_MODE_LABEL.quad).toBe("QUAD BATTLE");
    expect(BATTLE_MODE_LABEL["royale-grid"]).toBe("BATTLE ROYALE");
    expect(BATTLE_MODE_LABEL["royale-scroll"]).toBe("BATTLE ROYALE");
  });
});

describe("freeForAllOrder", () => {
  it("나를 맨 앞에, 나머지는 원래 순서 그대로", () => {
    const out = freeForAllOrder([m("b"), m("c"), m("me"), m("d")], "me");
    expect(out.map((x) => x.id)).toEqual(["me", "b", "c", "d"]);
  });

  it("같은 사람이 두 번 들어와도 한 번만 세운다", () => {
    const out = freeForAllOrder([m("b"), m("me"), m("b"), m("me")], "me");
    expect(out.map((x) => x.id)).toEqual(["me", "b"]);
  });

  it("입력 배열을 바꾸지 않는다", () => {
    const input = [m("b"), m("me")];
    freeForAllOrder(input, "me");
    expect(input.map((x) => x.id)).toEqual(["b", "me"]);
  });

  it("내가 명단에 없으면 가짜 나를 만들지 않는다", () => {
    const out = freeForAllOrder([m("b"), m("c")], "me");
    expect(out.map((x) => x.id)).toEqual(["b", "c"]);
  });

  it("20명이어도 한 명도 빠뜨리지 않는다", () => {
    const many = Array.from({ length: 20 }, (_, i) => m(`u${i}`));
    const out = freeForAllOrder(many, "u13");
    expect(out).toHaveLength(20);
    expect(out[0].id).toBe("u13");
    expect(new Set(out.map((x) => x.id)).size).toBe(20);
  });
});

describe("countReady", () => {
  it("명단 안에서 목표를 저장한 사람만 센다", () => {
    const r = countReady([m("me"), m("b"), m("c")], new Set(["me", "c", "outsider"]));
    expect(r).toEqual({ ready: 2, total: 3 });
  });

  it("중복된 사람은 한 번만 센다", () => {
    const r = countReady([m("me"), m("me"), m("b")], new Set(["me"]));
    expect(r).toEqual({ ready: 1, total: 2 });
  });
});
