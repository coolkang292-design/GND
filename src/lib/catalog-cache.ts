import type { CatalogExercise } from "./types";

/**
 * 운동 종목 목록 보관본 (2026-11-29, 기록 탭 첫 화면 성능).
 *
 * 기록 탭은 종목 목록(`exercise_catalog`)을 다 받기 전에는 오늘 계획을 읽지 않는다 —
 * 계획을 목록에 담을 때 인터벌 종목·사진을 종목 목록에서 찾기 때문이다(`runFirstPull`).
 * 운영 로그에서 이 목록 응답이 최대 1.9초 걸렸고(DB 실행은 평균 7ms — 시간은 전송·폰 쪽),
 * 그동안 오늘 계획 카드도 비어 있었다.
 *
 * 그래서 다시 방문할 때는 이 폰에 남겨 둔 목록으로 바로 시작하고, 새 목록은 늘 하던 대로 받아
 * 내용이 다를 때만 바꾼다. 보관본은 **빨리 시작하기 위한 것**일 뿐 정답이 아니다 —
 * 매번 서버에서 새로 받는 흐름은 그대로다.
 *
 * - 사용자별로 둔다: 직접 만든 종목은 본인에게만 보인다(RLS `catalog_select_seed_or_own`).
 *   한 폰에서 계정을 바꿔도 남의 종목이 보이면 안 된다
 * - 빈 목록은 저장하지 않는다: 빈 보관본이 "목록 있음"으로 읽히면 안 된다
 * - 7일이 지나면 쓰지 않는다: 오래 안 연 폰이 옛 이름으로 계획을 맞추지 않게
 */

const VERSION = 1;
export const CATALOG_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1_000;

const cacheKey = (userId: string) => `gnd-catalog:${userId}`;

function isCatalogRow(value: unknown): value is CatalogExercise {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.name === "string" &&
    typeof row.body_part === "string" &&
    typeof row.exercise_type === "string" &&
    typeof row.is_custom === "boolean"
  );
}

export function loadCatalogCache(userId: string, nowMs = Date.now()): CatalogExercise[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as { v?: unknown; savedAt?: unknown; rows?: unknown };
    if (value.v !== VERSION || typeof value.savedAt !== "number") return null;
    if (nowMs - value.savedAt > CATALOG_CACHE_MAX_AGE_MS) return null;
    if (!Array.isArray(value.rows) || value.rows.length === 0) return null;
    if (!value.rows.every(isCatalogRow)) return null;
    return value.rows;
  } catch {
    return null;
  }
}

export function saveCatalogCache(
  userId: string,
  rows: CatalogExercise[],
  nowMs = Date.now(),
): void {
  if (rows.length === 0) return;
  try {
    localStorage.setItem(
      cacheKey(userId),
      JSON.stringify({ v: VERSION, savedAt: nowMs, rows }),
    );
  } catch {
    // 저장소가 꽉 찼거나 막혔다 — 다음 방문도 서버 목록을 기다릴 뿐이다
  }
}

/** 새로 받은 목록이 지금 것과 같은가 — 같으면 상태를 바꾸지 않는다(화면 다시 그리기·이펙트 재실행 방지) */
export function sameCatalog(a: CatalogExercise[], b: CatalogExercise[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}
