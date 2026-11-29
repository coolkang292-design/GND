// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";

import {
  CATALOG_CACHE_MAX_AGE_MS,
  loadCatalogCache,
  saveCatalogCache,
  sameCatalog,
} from "./catalog-cache";
import type { CatalogExercise } from "./types";

const row = (id: string, name = `종목${id}`): CatalogExercise => ({
  id,
  name,
  body_part: "가슴",
  exercise_type: "weight",
  measure: null,
  is_custom: false,
  created_by: null,
  created_at: "2026-07-14T00:00:00Z",
});

beforeEach(() => localStorage.clear());

/**
 * 운동 종목 목록 보관본 (2026-11-29 기록 탭 첫 화면 성능).
 *
 * 기록 탭은 종목 목록을 다 받기 전에는 오늘 계획을 읽지 않는다(`runFirstPull`). 운영 로그에서
 * 종목 목록 응답이 최대 1.9초 걸렸다. 다시 방문할 때는 이 폰에 남긴 목록으로 바로 시작하고,
 * 새 목록은 뒤에서 받아 바꾼다.
 */
describe("종목 목록 보관본", () => {
  it("저장한 목록을 같은 사용자로 다시 꺼낸다", () => {
    saveCatalogCache("u1", [row("a"), row("b")], 1_000);
    expect(loadCatalogCache("u1", 2_000)).toEqual([row("a"), row("b")]);
  });

  it("다른 사용자에게는 보이지 않는다 — 직접 만든 종목은 본인 것만 보여야 한다", () => {
    saveCatalogCache("u1", [row("a")], 1_000);
    expect(loadCatalogCache("u2", 2_000)).toBeNull();
  });

  it("오래된 보관본은 쓰지 않는다", () => {
    saveCatalogCache("u1", [row("a")], 1_000);
    expect(loadCatalogCache("u1", 1_000 + CATALOG_CACHE_MAX_AGE_MS + 1)).toBeNull();
  });

  it("빈 목록은 저장하지 않는다 — 빈 보관본이 '목록 있음'으로 읽히면 안 된다", () => {
    saveCatalogCache("u1", [], 1_000);
    expect(loadCatalogCache("u1", 2_000)).toBeNull();
  });

  it("깨진 값·모양이 다른 값은 없는 것으로 본다", () => {
    localStorage.setItem("gnd-catalog:u1", "{not json");
    expect(loadCatalogCache("u1", 2_000)).toBeNull();
    localStorage.setItem("gnd-catalog:u1", JSON.stringify({ v: 1, savedAt: 1_000, rows: [{ id: 3 }] }));
    expect(loadCatalogCache("u1", 2_000)).toBeNull();
    localStorage.setItem("gnd-catalog:u1", JSON.stringify({ v: 999, savedAt: 1_000, rows: [row("a")] }));
    expect(loadCatalogCache("u1", 2_000)).toBeNull();
  });

  it("저장소를 못 쓰는 환경에서도 던지지 않는다", () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("QuotaExceeded");
    };
    try {
      expect(() => saveCatalogCache("u1", [row("a")], 1_000)).not.toThrow();
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});

describe("같은 목록인가", () => {
  it("내용이 같으면 같다 — 새로 받아도 화면을 다시 그리지 않는다", () => {
    expect(sameCatalog([row("a"), row("b")], [row("a"), row("b")])).toBe(true);
  });

  it("이름이 바뀌었거나 개수·순서가 다르면 다르다", () => {
    expect(sameCatalog([row("a")], [row("a", "새 이름")])).toBe(false);
    expect(sameCatalog([row("a")], [row("a"), row("b")])).toBe(false);
    expect(sameCatalog([row("a"), row("b")], [row("b"), row("a")])).toBe(false);
  });
});
