import { formatKm } from "./challenge-donation";
import { rankLabel, type RankChangeNotification, type RankRow } from "./rank-change";
import { dayKey, DEFAULT_TIMEZONE } from "./time";

/**
 * 함께 모으는 방의 거리 순위 알림 (사용자 결정 2026-12-25) — 순수 함수, I/O 없음.
 *
 * 겨루기 방(`rank-change.ts`)과 다른 점
 *  · 순위는 종합점수가 아니라 **화면의 기여 순위와 같은 거리**다(`buildDonationRanking`).
 *  · **내 순위가 바뀐 사람에게만** 보낸다. 전원에게 보내면 사람이 많은 방에서 종일 울린다.
 *  · 한 사람에게 **하루(서울 날짜) 한 번까지만** 보낸다.
 *  · 내려가도 유형은 `rank_change`다 — `rank_drop`은 기록 탭의 목표 점수 추월 제안으로 간다.
 *
 * ⚠️ 비교 기준은 그 사람이 **들은 순위**(`told`)다. 오늘 이미 받아서 못 전한 변화는 날이 바뀐 뒤
 *    다음 계산 때 전해지고, 그 사이 제자리로 돌아왔으면 아무 말도 하지 않는다.
 */

export type ContributionRow = RankRow & { km: number };

/** 서울 기준 오늘 0시 — 이 뒤에 받은 사람은 오늘 몫을 받은 것이다 */
export function seoulDayStart(now: Date): Date {
  return new Date(`${dayKey(now, DEFAULT_TIMEZONE)}T00:00:00+09:00`);
}

export function planContributionRankChange(input: {
  challengeName: string;
  /** 마지막 계산 순위. 여기 없던 사람(첫 거리)은 기준만 남기고 알리지 않는다 */
  prev: readonly RankRow[];
  /** 거리 많은 순. 0km인 사람은 순위가 없어 들어오지 않는다 */
  next: readonly ContributionRow[];
  told: Record<string, number | null | undefined>;
  lastNotifiedAt: Record<string, string | null | undefined>;
  now: Date;
}): { notifications: RankChangeNotification[]; told: RankRow[] } {
  const { challengeName, next } = input;
  const prevRank = new Map(input.prev.map((r) => [r.userId, r.rank]));
  const dayStart = seoulDayStart(input.now).getTime();

  const notifications: RankChangeNotification[] = [];
  const told: RankRow[] = [];
  for (const r of next) {
    const before = input.told[r.userId] ?? prevRank.get(r.userId);
    if (before === undefined || before === r.rank) continue;
    const last = input.lastNotifiedAt[r.userId];
    if (last && new Date(last).getTime() >= dayStart) continue;

    const label = rankLabel(r.rank, next);
    const up = r.rank < before;
    const above = next.filter((o) => o.km > r.km).at(-1);
    const hint =
      up || !above
        ? `지금까지 ${formatKm(r.km)}km 보탰어요`
        : `${formatKm(Math.round((above.km - r.km) * 10) / 10)}km 더 보태면 바로 위 사람과 같아져요`;
    notifications.push({
      userId: r.userId,
      type: "rank_change",
      title: `${up ? "📈" : "📉"} ${challengeName} · 기여 순위 ${label}로 ${up ? "올랐어요" : "내려갔어요"}`,
      body: `${before}위 → ${label} · ${hint}`,
      meta: null,
    });
    told.push({ userId: r.userId, rank: r.rank });
  }
  return { notifications, told };
}
