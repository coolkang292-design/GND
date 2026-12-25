import { describe, expect, it } from "vitest";

import { planContributionRankChange, seoulDayStart, type ContributionRow } from "./contribution-rank-change";

const now = new Date("2027-01-05T03:00:00Z"); // 서울 1/5 12:00
const row = (userId: string, rank: number, km: number): ContributionRow => ({ userId, rank, km });
const plan = (over: Partial<Parameters<typeof planContributionRankChange>[0]>) =>
  planContributionRankChange({
    challengeName: "리부트랩 기부챌린지",
    prev: [{ userId: "a", rank: 1 }, { userId: "b", rank: 2 }, { userId: "c", rank: 3 }],
    next: [row("b", 1, 12.3), row("a", 2, 10.2), row("c", 3, 4)],
    told: {},
    lastNotifiedAt: {},
    now,
    ...over,
  });

describe("함께 모으는 방 거리 순위 알림", () => {
  it("순위가 바뀐 두 사람에게만 보내고, 그대로인 사람에게는 안 보낸다", () => {
    const { notifications, told } = plan({});
    expect(notifications).toEqual([
      {
        userId: "b", type: "rank_change", meta: null,
        title: "📈 리부트랩 기부챌린지 · 기여 순위 1위로 올랐어요",
        body: "2위 → 1위 · 지금까지 12.3km 보탰어요",
      },
      {
        userId: "a", type: "rank_change", meta: null,
        title: "📉 리부트랩 기부챌린지 · 기여 순위 2위로 내려갔어요",
        body: "1위 → 2위 · 2.1km 더 보태면 바로 위 사람과 같아져요",
      },
    ]);
    expect(told).toEqual([{ userId: "b", rank: 1 }, { userId: "a", rank: 2 }]);
  });

  it("하루 한 번 — 서울 날짜가 같으면 건너뛰고, 자정이 지나면 다시 보낸다", () => {
    const sentTo = (last: string) =>
      plan({ lastNotifiedAt: { b: last } }).notifications.map((n) => n.userId);
    expect(sentTo("2027-01-04T15:00:00Z")).toEqual(["a"]); // 서울 1/5 00:00
    expect(sentTo("2027-01-04T14:59:59Z")).toEqual(["b", "a"]); // 서울 1/4 23:59
    expect(seoulDayStart(now).toISOString()).toBe("2027-01-04T15:00:00.000Z");
  });

  it("오늘 못 전한 변화는 들은 순위 기준으로 다음에 전하고, 제자리로 돌아왔으면 말하지 않는다", () => {
    const same = [{ userId: "a", rank: 2 }, { userId: "b", rank: 1 }, { userId: "c", rank: 3 }];
    const later = plan({ prev: same, told: { b: 5, a: 2, c: 3 } });
    expect(later.notifications.map((n) => n.body)).toEqual(["5위 → 1위 · 지금까지 12.3km 보탰어요"]);
    expect(plan({ told: { a: 2, b: 1, c: 3 } }).notifications).toEqual([]);
  });

  it("첫 계산과 첫 거리는 기준만 남긴다 — 밀린 사람에게는 알린다", () => {
    expect(plan({ prev: [] }).notifications).toEqual([]);
    const joined = plan({ prev: [{ userId: "a", rank: 1 }, { userId: "c", rank: 2 }] });
    expect(joined.notifications.map((n) => n.userId)).toEqual(["a", "c"]);
  });

  it("거리가 같으면 공동 순위라고 말하고, 바로 위 사람은 거리가 더 많은 사람이다", () => {
    const tied = plan({ next: [row("c", 1, 20), row("a", 2, 10), row("b", 2, 10)] });
    expect(tied.notifications.map((n) => n.body)).toEqual([
      "3위 → 1위 · 지금까지 20.0km 보탰어요",
      "1위 → 공동 2위 · 10.0km 더 보태면 바로 위 사람과 같아져요",
    ]);
  });

  it("300명 방에서 한 명이 꼴찌에서 1등이 되어도 한 사람에 한 건씩이다", () => {
    const ids = Array.from({ length: 300 }, (_, i) => `u${i}`);
    const prev = ids.map((userId, i) => ({ userId, rank: i + 1 }));
    const next = [row("u299", 1, 999), ...ids.slice(0, 299).map((id, i) => row(id, i + 2, 500 - i))];
    const { notifications } = plan({ prev, next });
    expect(notifications).toHaveLength(300);
    expect(new Set(notifications.map((n) => n.userId)).size).toBe(300);
  });
});
