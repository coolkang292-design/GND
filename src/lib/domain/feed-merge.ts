import { mergeProgressEvents } from "./progress-event";
import type { FeedItem, FeedPreview } from "@/lib/social";
import { dayKey } from "./time";
import { mergeThreads } from "./session-comments";

/**
 * 같은 사람이 **같은 날** 한 운동들을 피드 카드 하나로 묶는다 (사용자 지시 2026-11-11:
 * "오늘 추가 운동을 하면 기존 생성된 피드에 추가가 되는 구조").
 *
 * ⚠️ **DB 세션은 합치지 않는다.** 세션을 하나로 합치면 운동 기록·XP·기록 갱신·챌린지 집계·
 *    시각이 한꺼번에 얽힌다. 세션은 그대로 두고 **읽을 때 한 카드로 보여 줄 뿐**이다.
 *    그래서 되돌리기도 쉽다(이 함수를 안 거치면 예전 그대로다).
 *
 * 대표 세션 = 그날 **첫 운동**. 좋아요·댓글·한마디·사진은 거기에 붙는다 — 둘째 운동 뒤에
 * 새로 단 댓글도 같은 카드에 쌓인다. 둘째 운동에 이미 달려 있던 댓글·좋아요·사진은
 * 합쳐서 보여 준다.
 *
 * 입력은 **최신순**이다. 결과 카드의 자리는 묶인 것 중 가장 늦은 운동의 자리라, 오늘 추가
 * 운동을 하면 카드가 맨 위로 올라온다. 이미 묶인 카드를 다시 넣어도 같은 결과다(페이지를
 * 이어 붙일 때 쓴다).
 */
export function mergeSameDayFeed(
  items: FeedItem[],
  timeZone: string,
): FeedItem[] {
  return groupByAuthorAndDay(items, timeZone).map(mergeGroup);
}

export function mergeSameDayPreviews(items: FeedPreview[], timeZone: string): FeedPreview[] {
  return groupByAuthorAndDay(items, timeZone).map(mergePreview);
}

function groupByAuthorAndDay<T extends FeedPreview>(items: T[], timeZone: string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = `${item.userId}|${dayKey(item.completedAt, timeZone)}`;
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  // 대표는 가장 이른 운동이다. 그룹의 배열 순서는 가장 늦은 운동이 정한다.
  return [...groups.values()].map((group) =>
    group.sort((a, b) => a.cursorAt.getTime() - b.cursorAt.getTime()),
  );
}

function mergePreview(sorted: FeedPreview[]): FeedPreview {
  const anchor = sorted[0];
  if (sorted.length === 1) return anchor;
  const latest = sorted.reduce((a, b) =>
    b.completedAt.getTime() > a.completedAt.getTime() ? b : a,
  );
  return {
    ...anchor,
    sessionIds: [...new Set(sorted.flatMap((i) => i.sessionIds))],
    completedAt: latest.completedAt,
    title: sorted.find((i) => i.title)?.title ?? null,
    durationMinutes: sorted.reduce((minutes, item) => minutes + item.durationMinutes, 0),
  };
}

function mergeGroup(sorted: FeedItem[]): FeedItem {
  if (sorted.length === 1) return sorted[0];
  const anchor = sorted[0];
  const unique = <T,>(list: T[]) => [...new Set(list)];

  const reactions = { fire: 0, clap: 0, like: 0 } as FeedItem["reactions"];
  for (const i of sorted) {
    for (const k of Object.keys(reactions) as (keyof typeof reactions)[]) {
      reactions[k] += i.reactions[k] ?? 0;
    }
  }

  const notes = unique(
    sorted.map((i) => i.recordNote).filter((n): n is string => Boolean(n)),
  );
  // 레벨업·진화 문구 (0142) — 두 번째 운동에서 올라도 묶인 카드에 남는다. 알림이 어느 운동을 가리키든 보인다
  const progressNotes = unique(
    sorted.map((i) => i.progressNote).filter((n): n is string => Boolean(n)),
  );
  const tabata = sorted
    .map((i) => i.tabataMinutes)
    .filter((n): n is number => typeof n === "number");

  return {
    ...anchor,
    ...mergePreview(sorted),
    exerciseNames: unique(sorted.flatMap((i) => i.exerciseNames)),
    volume: {
      weightVolumeKg: sum(sorted, (i) => i.volume.weightVolumeKg),
      bodyweightReps: sum(sorted, (i) => i.volume.bodyweightReps),
      cardioDistanceMeters: sum(sorted, (i) => i.volume.cardioDistanceMeters),
      cardioDurationSeconds: sum(sorted, (i) => i.volume.cardioDurationSeconds),
      completedSetCount: sum(sorted, (i) => i.volume.completedSetCount),
    },
    photos: sorted.flatMap((i) => i.photos),
    streak: Math.max(...sorted.map((i) => i.streak)),
    recordNote: notes.length ? notes.join(" / ") : null,
    progressNote: progressNotes.length ? progressNotes.join(" / ") : null,
    // 배지는 묶음 중 **가장 큰 사건 하나** — 진화 > 레벨업, 같으면 레벨이 높은 쪽 (글자 문구는 전부 잇는다)
    progressEvent: mergeProgressEvents(sorted.map((i) => i.progressEvent)),
    tabataMinutes: tabata.length ? tabata.reduce((a, b) => a + b, 0) : null,
    breakdown: sorted.flatMap((i) => i.breakdown),
    reactions,
    // 내가 누른 표시는 묶인 세션 **어디든** 있으면 켜진다 (2026-11-29). 예전엔 대표 세션만 봐서
    // 둘째 운동에 응원·좋아요를 한 사람의 하트가 꺼져 보였다. 켤 때는 여전히 대표 세션에 건다.
    myReactions: new Set(sorted.flatMap((i) => [...i.myReactions])),
    thread: mergeThreads(sorted.map((i) => i.thread)),
    likers: unique(sorted.flatMap((i) => i.likers)),
    people: anchor.people,
  };
}

function sum(items: FeedItem[], pick: (i: FeedItem) => number): number {
  return items.reduce((s, i) => s + pick(i), 0);
}
