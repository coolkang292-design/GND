/**
 * 개인전 대결 대기실의 **배치 규칙** — 인원수 → 화면 모양 (계획서 §12.2, 2026-12-06).
 *
 * ⚠️ 화면 모양만 정한다. 모드 이름(TRIPLE BATTLE·BATTLE ROYALE)은 장식이고,
 *    점수·순위·탈락 규칙은 하나도 바꾸지 않는다(탈락은 없다 — 각자 점수로 순위를 겨룬다).
 * ⚠️ 단체전은 여기서 고르지 않는다 — `team`이 있으면 화면이 팀 배치를 쓴다.
 * 순수 함수만 둔다(hook 없음, 입력 배열을 바꾸지 않음).
 */

export type BattleLineupKind =
  | "waiting" // 1명 — 내 캐릭터 + 빈 자리
  | "duel" // 2명 — 좌우 VS
  | "triple" // 3명 — 삼각 배치
  | "quad" // 4명 — 2×2
  | "royale-grid" // 5~6명 — 3열
  | "royale-scroll"; // 7명 이상 — 가로로 밀어 보기

export const BATTLE_MODE_LABEL: Record<BattleLineupKind, string> = {
  waiting: "WAITING",
  duel: "DUEL",
  triple: "TRIPLE BATTLE",
  quad: "QUAD BATTLE",
  "royale-grid": "BATTLE ROYALE",
  "royale-scroll": "BATTLE ROYALE",
};

/** 7명부터 가로 스크롤 — 3열 격자로 세우면 세로가 너무 길어진다 */
export const SCROLL_FROM = 7;

export function battleLineupKind(count: number): BattleLineupKind | null {
  if (!Number.isFinite(count) || count < 1) return null;
  if (count === 1) return "waiting";
  if (count === 2) return "duel";
  if (count === 3) return "triple";
  if (count === 4) return "quad";
  if (count < SCROLL_FROM) return "royale-grid";
  return "royale-scroll";
}

/** 3명 이상 개인 난전의 모양들 */
export type FreeForAllKind = Exclude<BattleLineupKind, "waiting" | "duel">;

/** 3명 이상 개인 난전(FREE FOR ALL)인가 — 모두가 각자의 경쟁자다 */
export function isFreeForAll(kind: BattleLineupKind | null): kind is FreeForAllKind {
  return kind === "triple" || kind === "quad" || kind === "royale-grid" || kind === "royale-scroll";
}

/**
 * 나를 맨 앞에, 나머지는 원래 순서대로. 같은 사람은 한 번만.
 * 내가 명단에 없으면 가짜 나를 만들지 않는다(그때 화면은 카드를 숨긴다).
 */
export function freeForAllOrder<T extends { id: string }>(members: readonly T[], userId: string): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const m of members) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    unique.push(m);
  }
  const me = unique.find((m) => m.id === userId);
  return me ? [me, ...unique.filter((m) => m.id !== userId)] : unique;
}

/** 명단 안에서 목표를 저장한 사람 수 (READY = 목표 저장. 시작 승인과는 다르다) */
export function countReady(
  members: readonly { id: string }[],
  goalUserIds: ReadonlySet<string>,
): { ready: number; total: number } {
  const ids = new Set(members.map((m) => m.id));
  let ready = 0;
  for (const id of ids) if (goalUserIds.has(id)) ready += 1;
  return { ready, total: ids.size };
}
