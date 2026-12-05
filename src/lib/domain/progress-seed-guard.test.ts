import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 레벨·단계는 **서버가 계산하는 값**이다 — 스크립트가 직접 써 넣으면 안 된다 (2026-12-05).
 *
 * 2026-11-22 단계 진화(0133~0137) 이후 레벨은 `gnd_evolution.settle_level`이 "현재 단계에 들어온 뒤
 * 원장(xp_transactions)에 쌓인 XP"로, 단계는 습관 관문(`stage_status`)으로 정한다.
 * 그런데 `poke-levelup-check`는 `user_progress`에 `current_level`·`total_xp`를 직접 써서 "레벨업 직전"을
 * 흉내 냈다. 서버는 그 캐시를 무시하므로 레벨업이 영영 안 일어나 **2주 동안 5건씩 실패**했고, 그 실패가
 * "원래 실패하는 것"으로 굳어 배포 때마다 예외 처리됐다. 같은 옛 규칙("총 XP → 레벨")을 품은
 * `recalculate-user-progress.mjs`는 `--apply` 한 번에 실사용자 레벨·단계를 옛 규칙으로 덮을 수 있었다.
 *
 * 이 테스트는 그 **패턴 자체**를 막는다: `scripts/*.mjs`가 REST로 `user_progress`에 쓰면서
 * `current_level`/`current_stage`를 함께 넣으면 실패한다. 레벨업 상황이 필요하면 원장에 거래를 넣고
 * `refresh_my_stage_evolution`으로 서버가 정하게 하라(`poke-levelup-check.mjs`의 `seedLedger`).
 */
const SCRIPTS = path.join(process.cwd(), "scripts");

/** 예외 — 왜 괜찮은지 한 줄씩. 늘리기 전에 정말 서버 계산을 우회해야 하는지 먼저 물어라 */
const ALLOW: Record<string, string> = {
  // 남의 프로필에 "캐시된 값이 그대로 보이는지"만 보는 읽기 경로 검사다. 레벨 계산을 기대하지 않는다.
  "crew-profile-check.mjs": "표시 경로 — 캐시 값 노출만 확인",
  // 단계 진화가 켜져 있으면 레벨·단계를 쓰지 않는다(SERVER_OWNS_LEVEL). 아래 별도 단언이 지킨다.
  "recalculate-user-progress.mjs": "단계 진화가 꺼졌을 때만 레벨·단계를 쓴다",
};

/** REST로 user_progress에 쓰는 호출 하나의 본문(다음 `})`까지)을 뽑는다 — 읽기(select=)는 뺀다 */
function progressWrites(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\/rest\/v1\/user_progress[^`"']*[`"']/g)) {
    const start = m.index ?? 0;
    const head = src.slice(Math.max(0, start - 60), start);
    if (!/(POST|PATCH|patch\(|post\()/.test(head) && !/,\s*\{/.test(src.slice(start, start + 120))) continue;
    if (/select=/.test(m[0])) continue;
    const end = src.indexOf("})", start);
    out.push(src.slice(start, end === -1 ? start + 400 : end));
  }
  return out;
}

describe("검증 스크립트는 레벨·단계를 직접 써 넣지 않는다", () => {
  const files = readdirSync(SCRIPTS).filter((f) => f.endsWith(".mjs"));

  it("스크립트를 실제로 읽었다 — 0개면 아무것도 검사하지 않은 것이다", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("user_progress에 current_level·current_stage를 쓰는 스크립트가 없다 (예외 목록 제외)", () => {
    const offenders = files
      .filter((f) => !(f in ALLOW))
      .filter((f) =>
        progressWrites(readFileSync(path.join(SCRIPTS, f), "utf8")).some((body) =>
          /current_level|current_stage/.test(body),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("검출기가 진짜로 잡는다 — 옛 poke-levelup-check 방식은 걸린다", () => {
    const old = `await api(SERVICE_KEY, "POST", "/rest/v1/user_progress", {
    user_id: userId, total_xp: totalXp, current_level: level, current_stage: stage,
  });`;
    expect(progressWrites(old).some((b) => /current_level/.test(b))).toBe(true);
    const read = `await get("/rest/v1/user_progress?select=user_id,total_xp,current_level")`;
    expect(progressWrites(read)).toEqual([]);
  });

  it("recalculate-user-progress는 단계 진화가 켜져 있으면 레벨·단계를 덮지 않는다", () => {
    const src = readFileSync(path.join(SCRIPTS, "recalculate-user-progress.mjs"), "utf8");
    expect(src).toContain("stage_evolution_settings");
    expect(src).toMatch(/SERVER_OWNS_LEVEL\s*\n?\s*\?\s*\{\s*total_xp: ledgerXp, updated_at/);
  });

  it("poke-levelup-check는 원장으로 시드하고 서버가 레벨을 정하게 한다", () => {
    const src = readFileSync(path.join(SCRIPTS, "poke-levelup-check.mjs"), "utf8");
    expect(src).toContain("/rest/v1/xp_transactions");
    expect(src).toContain("refresh_my_stage_evolution");
  });
});
