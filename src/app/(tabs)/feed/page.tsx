"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { openUrl, useUrlParam } from "@/lib/url-state";
import { AuthFailureNotice } from "@/components/auth-failure-notice";
import { useAuth } from "@/components/auth-provider";
import { MemberProfileSheet } from "@/components/crew/member-profile-sheet";
import type { CommentAuthor } from "@/components/feed/comment-thread";
import { StoryTray } from "@/components/feed/story-tray";
import {
  DiscoverableChallengeList,
  useDiscoverableChallenges,
} from "@/components/feed/discoverable-challenges";
import { FeedTabs, type FeedTab } from "@/components/feed/feed-tabs";
import { FeedItemCard, FeedPreviewCard } from "@/components/feed/feed-item";
import { NotificationBell } from "@/components/notification-bell";
import { challengeActivityUrl } from "@/lib/domain/push";
import { feedDateLabel, groupByDay } from "@/lib/domain/social";
import { dayKey, resolveTimeZone } from "@/lib/domain/time";
import { findActiveChallengeIdForSession } from "@/lib/challenge";
import { mergeSameDayFeed, mergeSameDayPreviews } from "@/lib/domain/feed-merge";
import {
  FEED_PAGE_SIZE,
  getActiveCrewSessions,
  getCheerSessionId,
  getCrewFeed,
  getMySessionStatus,
  type FeedItem,
  type FeedPreview,
} from "@/lib/social";
import Image from "next/image";
import { Icon } from "@/components/ui/icon";

export default function FeedPage() {
  const auth = useAuth();
  return <FeedContent key={auth.userId} auth={auth} />;
}

function FeedContent({ auth }: { auth: ReturnType<typeof useAuth> }) {
  const { userId, loading, configured } = auth;
  const router = useRouter();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [previews, setPreviews] = useState<FeedPreview[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // 시트는 화면당 1개만 띄운다 — 카드마다 두면 DOM이 항목 수만큼 늘어난다
  const [selected, setSelected] = useState<FeedItem | null>(null);
  /**
   * 댓글 작성자를 탭해서 연 사람 (2026-08-31).
   *
   * ⚠️ `selected`(게시물 주인)와 **따로 둔다.** 하나로 합치면 FeedItem이 없는
   *    사람을 담으려고 가짜 FeedItem을 만들게 되고, 그 가짜가 streak·반응 같은
   *    엉뚱한 값을 시트에 흘린다.
   */
  const [author, setAuthor] = useState<CommentAuthor | null>(null);

  /*
    피드 / 챌린지 모집 탭 (2026-08-31 사용자 결정).

    ⚠️ 모집을 피드 위에 얹었더니 화면 위쪽을 통째로 먹어 **첫 운동 게시물이
       접힘선 밖으로 밀렸다.** 피드에 온 사람은 크루의 운동을 보러 온 것이다.

    ⚠️ 조회는 탭과 **무관하게** 마운트 때 한 번 돈다 — 모집 개수를 탭 배지에
       띄워야 탭이 있는 줄 알고 누른다. 안 보이면 나눈 의미가 사라진다.
  */
  const [tabState, setTabState] = useState<{ tab: FeedTab; key: string | null }>({
    tab: "feed",
    key: null,
  });
  const { items: recruits, setItems: setRecruits } = useDiscoverableChallenges();

  /**
   * 알림에서 온 대상 (0082, 2026-11-29 확장) — `/feed?session=<id>` 또는 `/feed?cheer=<id>`.
   *
   * 그 세션이 첫 페이지 20건 밖에 있을 수 있어서 **따로 한 건을 집어 와**
   * 상단에 고정한다. 목록에도 있으면 아래에서 빼서 두 번 그리지 않는다.
   *
   * `view`
   *  - FeedItem: 끝난 운동 → 게시물 고정
   *  - `"live"`: 아직 운동 중인 크루(운동 시작 알림) → 위 진행 중 줄에서 응원 시트를 연다
   *  - `"missing"`: 못 찾았다. 합치면 지워졌거나 크루가 끊긴 게시물로 들어왔을 때 **아무 말 없이
   *    그냥 피드가 뜨고**, 사용자는 알림이 고장 났다고 생각한다.
   *
   * ⚠️ `key`를 같이 둔다. 피드에 있는 채로 다른 알림을 누르면 주소만 바뀐다 — 옛 결과를
   *    지우는 effect 대신 **key가 지금 주소와 다르면 "불러오는 중"으로 읽는다**
   *    (`react-hooks/set-state-in-effect` 규칙). 옛 카드가 새 알림 밑에 남지 않는다.
   */
  const [resolved, setResolved] = useState<{
    key: string;
    sessionId: string | null;
    view: FeedItem | "live" | "missing";
  } | null>(null);

  /**
   * ⚠️ `useSearchParams`를 쓰지 않는다 — Suspense 경계를 요구해 빌드가 깨진다.
   *    이 저장소가 그 훅을 세 번 거부했다(`login/page.tsx:50`·`auth/callback`·
   *    `record-view.ts`).
   *
   * ⚠️ `useEffect` + `setState`도 아니다. `react-hooks/set-state-in-effect`가
   *    막고, 초기값을 `window`에서 읽으면 서버가 그린 것과 달라져 하이드레이션이
   *    깨진다. `useSyncExternalStore`(→ `@/lib/url-state`의 `useUrlParam`)가 정확히 이 경우를 위한 것이다 —
   *    서버 스냅샷은 null, 하이드레이션 뒤 클라이언트 값으로 한 번 다시 그린다.
   *    (`login/page.tsx`의 `fromInstalled`와 같은 수법)
   *
   * ⚠️ **주소에서 파라미터를 지우지 않는다.** `history.replaceState`로 지우면
   *    다음 렌더의 스냅샷이 달라져 고정 카드가 **스스로 사라진다.** 남겨 두면
   *    그 게시물의 고정 링크가 되고, 탭바로 `/feed`에 다시 오면 알아서 풀린다.
   */
  const sessionParam = useUrlParam("session");
  /** 응원 알림 (2026-11-29) — 응원 행 id. 세션은 `cheers`에서 찾는다 (`domain/push.ts`) */
  const cheerParam = useUrlParam("cheer");
  const deepKey = sessionParam
    ? `session:${sessionParam}`
    : cheerParam
      ? `cheer:${cheerParam}`
      : null;
  const target = resolved && resolved.key === deepKey ? resolved : null;
  /** 목록에서 뺄 세션 — 응원 알림은 세션을 찾기 전까지 모른다 */
  const pinnedId = sessionParam ?? target?.sessionId ?? null;
  const pinned = target?.view ?? null;

  /**
   * 새 알림으로 들어오면 모집 탭에 있었어도 **피드 탭으로** 보여 준다 (2026-11-29).
   * 고정 카드는 피드 탭에만 있어서, 모집 탭이 열려 있으면 알림을 눌러도 아무것도 안 보였다.
   * 사용자가 그 뒤에 탭을 고르면 그 선택을 따른다(`key`가 같아진다).
   */
  const tab: FeedTab =
    deepKey && tabState.key !== deepKey ? "feed" : tabState.tab;
  const setTab = useCallback(
    (next: FeedTab) => setTabState({ tab: next, key: deepKey }),
    [deepKey],
  );
  /**
   * 운동 완료 화면에서 왔는가 (2026-10-19) — `&from=complete`.
   * 고정 카드 제목이 "알림에서 열어 본 운동"이면 방금 운동을 끝내고 온 사람에게
   * 틀린 말이 된다. 알림 딥링크(`domain/push.ts`)는 이 값을 붙이지 않는다.
   */
  const pinnedFromCompletion = useUrlParam("from") === "complete";

  useEffect(() => {
    if (!configured || loading || !userId) return;
    let cancelled = false;

    async function load() {
      setReady(false);
      setLoadError(false);
      setItems([]);
      setPreviews([]);
      setHasMore(false);
      try {
        // 0039: 그룹 소속이 아니라 크루 연결 기준. 크루가 없어도 내 운동은 보이므로
        // 그룹 유무로 피드 전체를 접던 가드를 없앴다.
        const page = await getCrewFeed(userId!, {
          onPreview: (next) => {
            if (!cancelled) setPreviews(mergeSameDayPreviews(next, resolveTimeZone()));
          },
        });
        if (cancelled) return;
        // 같은 날 운동은 첫 운동 카드 하나로 묶는다 (2026-11-11). 더 불러올지는 **묶기 전** 개수로 본다
        setItems(mergeSameDayFeed(page, resolveTimeZone()));
        setHasMore(page.length === FEED_PAGE_SIZE);
        setReady(true);
      } catch {
        if (!cancelled) setLoadError(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [configured, loading, userId, retry]);

  useEffect(() => {
    if (!configured || loading || !userId || !deepKey) return;
    let cancelled = false;
    const key = deepKey;

    async function load() {
      const done = (sessionId: string | null, view: FeedItem | "live" | "missing") => {
        if (!cancelled) setResolved({ key, sessionId, view });
      };
      try {
        const sid = sessionParam ?? (cheerParam ? await getCheerSessionId(cheerParam) : null);
        if (!sid) return done(null, "missing");

        // 끝난 운동이면 게시물. 같은 질의에 id 조건만 더한 것이라 가시성 규칙이 갈라지지 않는다
        const found = await getCrewFeed(userId!, { onlySessionId: sid });
        if (found[0]) return done(sid, found[0]);

        if (cheerParam) {
          // 응원은 **내** 운동에 온다. 아직 운동 중이면 지금 하고 있는 운동 화면으로 보낸다
          const status = await getMySessionStatus(sid, userId!);
          if (status === "active") {
            if (!cancelled) openUrl(router, "/record", "replace");
            return;
          }
          return done(sid, "missing");
        }

        // 운동 시작 알림 — 아직 운동 중이면 진행 중 줄에서 그 사람 응원 시트를 연다
        const active = await getActiveCrewSessions(userId!);
        if (active.some((a) => a.sessionId === sid)) return done(sid, "live");

        // 크루가 아닌 챌린지 참가자의 운동 (0176) — 피드에는 없고 챌린지 화면에 있다
        const challengeId = await findActiveChallengeIdForSession(sid, userId!);
        if (!challengeId) return done(sid, "missing");
        if (!cancelled) openUrl(router, challengeActivityUrl(challengeId, sid), "replace");
      } catch {
        done(sessionParam, "missing");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [configured, loading, userId, deepKey, sessionParam, cheerParam, router]);

  /**
   * 앱으로 돌아오면 첫 페이지를 다시 읽는다 (2026-11-29).
   *
   * 피드를 띄워 둔 채 폰을 잠갔다가 돌아오면, 그 사이 크루가 운동을 끝내 생긴 좋아요
   * (응원 → 좋아요, 0153)·댓글이 안 보였다. 피드 조회는 마운트 때 한 번뿐이라서다.
   *
   * ⚠️ 목록을 통째로 갈아 끼우지 않는다 — 스크롤 위치·더 불러온 페이지·열린 댓글이 날아간다.
   *    같은 카드(`sessionId`)는 새 값으로 바꾸고, 처음 보는 카드만 맨 위에 붙인다.
   * ⚠️ Realtime 구독을 쓰지 않는다. 크루가 한 자릿수라 돌아올 때 한 번 읽으면 충분하고,
   *    구독은 이벤트마다 RLS 판정을 더 돌린다(계획서 §2).
   */
  useEffect(() => {
    if (!configured || loading || !userId) return;
    let last = Date.now();
    let cancelled = false;
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < 30_000) return;
      last = Date.now();
      try {
        const page = mergeSameDayFeed(await getCrewFeed(userId!), resolveTimeZone());
        if (cancelled) return;
        const fresh = new Map(page.map((i) => [i.sessionId, i]));
        setItems((prev) => {
          const known = new Set(prev.map((i) => i.sessionId));
          const added = page.filter((i) => !known.has(i.sessionId));
          return [...added, ...prev.map((i) => fresh.get(i.sessionId) ?? i)];
        });
        setResolved((prev) => {
          if (!prev || typeof prev.view !== "object") return prev;
          const next = fresh.get(prev.view.sessionId);
          return next ? { ...prev, view: next } : prev;
        });
      } catch {
        /* 다시 읽기는 덤이다 — 실패해도 지금 화면을 그대로 둔다 */
      }
    }
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [configured, loading, userId]);

  // 날짜별 히스토리 그룹 — 크루 운동을 날짜 단위로 훑어볼 수 있게 (2026-07-18)
  // 기준 시각은 마운트 시 1회 고정 (렌더 중 Date.now()는 purity 규칙 위반)
  const [dateRef] = useState(() => {
    const tz = resolveTimeZone();
    const now = Date.now();
    return {
      tz,
      todayKey: dayKey(new Date(now), tz),
      yesterdayKey: dayKey(new Date(now - 24 * 60 * 60 * 1000), tz),
    };
  });
  const dayGroups = useMemo(
    () =>
      groupByDay<FeedItem | FeedPreview>(
        // 상단에 고정한 것은 목록에서 뺀다 — 안 그러면 같은 카드가 둘이다
        (ready ? items : previews).filter((i) => !pinnedId || !i.sessionIds.includes(pinnedId)),
        dateRef.tz,
      ),
    [items, previews, ready, dateRef, pinnedId],
  );

  /** 카드가 스스로 바꾼 것(캡션·댓글)을 목록에 되돌린다 */
  const updateItem = useCallback((next: FeedItem) => {
    setItems((prev) =>
      prev.map((i) => (i.sessionId === next.sessionId ? next : i)),
    );
    setResolved((prev) =>
      prev && typeof prev.view === "object" && prev.view.sessionId === next.sessionId
        ? { ...prev, view: next }
        : prev,
    );
  }, []);

  /**
   * 무한 스크롤 감시자 (Phase D).
   *
   * ⚠️ `loadMore`가 `items`에 의존해서 페이지마다 새 함수가 된다. 그래서 관찰도
   *    매번 다시 건다 — 이게 맞다. 옛 클로저를 붙들고 있으면 **같은 20건을
   *    무한히 다시 부른다.**
   * ⚠️ `loadingMore` 중에는 관찰을 걸지 않는다. 이게 없으면 응답이 오기 전에
   *    관찰자가 여러 번 발화해 같은 페이지를 겹쳐 붙인다.
   */
  const sentinelRef = useRef<HTMLButtonElement>(null);

  const loadMore = useCallback(async () => {
    if (!userId || items.length === 0) return;
    setLoadingMore(true);
    try {
      // 묶인 카드의 `completedAt`은 가장 늦은 운동이다 — 커서는 **가장 이른** 시각이어야 겹치지 않는다
      const before = items[items.length - 1].cursorAt.toISOString();
      const page = await getCrewFeed(userId, { before });
      setItems((prev) =>
        mergeSameDayFeed([...prev, ...page], resolveTimeZone()),
      );
      setHasMore(page.length === FEED_PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  }, [userId, items]);

  // 감시자 부착. loadMore가 바뀔 때마다 다시 건다(위 주석 참조).
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loadingMore) return;
    if (typeof IntersectionObserver === "undefined") return; // 버튼으로 폴백
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMore();
      },
      // 화면에 닿기 전에 미리 부른다 — 바닥을 보고 나서 부르면 빈 화면이 보인다
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, hasMore, loadingMore]);

  return (
    <div className="flex flex-col gap-3">
      {/* 시안 머리 (2026-10-05 Performance Social): 로고 줄 + `피드 오늘도, 더 강한 우리가.`
          ⚠️ 시안의 검색·필터 아이콘은 넣지 않는다 — 피드에 그 기능이 없다(적용 지침:
             없는 필터·저장 기능을 임의로 추가하지 않는다). 그 자리에는 알림 벨을 둔다. */}
      <header className="pt-1 pb-0.5">
        <div className="flex items-center justify-between">
          <Image
            src="/gnd/brand/logo.png"
            alt="GND"
            width={240}
            height={80}
            unoptimized
            className="h-[26px] w-auto"
          />
          <NotificationBell />
        </div>
        <div className="mt-2 flex items-baseline gap-2.5">
          <h1 className="text-[26px] font-black tracking-tight">피드</h1>
          <p className="text-[13px] text-muted">오늘도, 더 강한 우리가.</p>
        </div>
      </header>

      <FeedTabs value={tab} onChange={setTab} recruitCount={recruits.length} />

      {configured && !loading && !userId ? (
        <AuthFailureNotice />
      ) : tab === "recruit" ? (
        <DiscoverableChallengeList items={recruits} setItems={setRecruits} />
      ) : (
        <>
      {/* Phase C: 진행 중 크루를 카드 대신 가로 한 줄로. 카드는 1명당 ~180px라
          3명이 운동 중이면 첫 화면에 게시물이 하나도 안 보였다. 홈은 그대로 카드다. */}
      <StoryTray focusSessionId={pinned === "live" ? pinnedId : null} />

      {deepKey && pinned !== "live" && (
        <section className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs font-extrabold text-accent">
            {pinnedFromCompletion ? (
              <>
                <Icon name="feed" size={14} /> 방금 끝낸 내 운동
              </>
            ) : (
              <>
                <Icon name="bell" size={14} /> 알림에서 열어 본 운동
              </>
            )}
          </p>
          {pinned === null ? (
            <p className="py-4 text-center text-sm text-muted">불러오는 중…</p>
          ) : pinned === "missing" ? (
            <p className="rounded-card border border-line bg-surface p-4 text-center text-sm text-muted shadow-card">
              지금은 볼 수 없는 운동이에요. 지워졌거나, 챌린지가 끝났거나, 땀짝이 아니게 됐어요.
            </p>
          ) : (
            <FeedItemCard
              item={pinned}
              userId={userId!}
              onProfileClick={() => setSelected(pinned)}
              onAuthorTap={setAuthor}
              onItemChange={updateItem}
              openComments
            />
          )}
        </section>
      )}

      {loadError && (
        <div role="status" className="rounded-card border border-line bg-surface p-4 text-center text-sm">
          <p>운동 기록을 다 불러오지 못했어요.</p>
          <button type="button" className="mt-2 font-bold text-accent" onClick={() => setRetry((value) => value + 1)}>
            다시 시도
          </button>
        </div>
      )}
      {!ready && !loadError && dayGroups.length === 0 && (
        <p className="py-10 text-center text-sm text-muted">불러오는 중…</p>
      )}
      {ready && items.length === 0 && (
        <section className="rounded-card border border-line bg-surface p-5 text-center shadow-card">
          <p className="text-sm font-bold">피드가 아직 차가워요. 첫 땀으로 달궈 주세요</p>
          <p className="mt-1 text-xs text-muted">
            운동을 끝내면 여기에 나타나요
          </p>
          <p className="mt-1 text-xs text-muted">
            내 정보 › 땀짝에서 닉네임으로 땀짝을 추가하면 서로의 운동도 보여요.
          </p>
        </section>
      )}
      {dayGroups.length > 0 && (
        <>
          {dayGroups.map((g) => (
            <section key={g.dateKey} className="flex flex-col gap-3">
              <p className="mt-1 flex items-center gap-2 text-xs font-extrabold text-muted">
                <Icon name="calendar" size={14} className="text-accent" />
                {feedDateLabel(g.dateKey, dateRef.todayKey, dateRef.yesterdayKey)}
                <span className="font-bold text-faint">
                  운동 {g.items.length}
                </span>
              </p>
              {g.items.map((item) => "breakdown" in item ? (
                <FeedItemCard
                  key={item.sessionId}
                  item={item}
                  userId={userId!}
                  onProfileClick={() => setSelected(item)}
                  onAuthorTap={setAuthor}
                  onItemChange={updateItem}
                />
              ) : <FeedPreviewCard key={item.sessionId} item={item} pending={!loadError} />)}
            </section>
          ))}
          {/* Phase D: 무한 스크롤. 이 자리가 화면에 들어오면 다음 20건을 부른다.
              ⚠️ 버튼을 **없애지 않았다.** IntersectionObserver가 없는 환경(아주 옛
                 브라우저)과 자동 로드가 실패했을 때 손으로 이어갈 길이 남아야
                 한다. 관찰 중에는 문구만 "불러오는 중…"으로 바뀐다. */}
          {hasMore && (
            <button
              ref={sentinelRef}
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="h-11 w-full rounded-card-sm border border-line text-sm font-bold text-accent disabled:opacity-60"
            >
              {loadingMore ? "불러오는 중…" : "더 보기"}
            </button>
          )}
        </>
      )}
        </>
      )}

      {selected && (
        <MemberProfileSheet
          userId={selected.userId}
          nickname={selected.nickname}
          avatarUrl={selected.avatarUrl}
          streak={selected.streak}
          viewerId={userId ?? undefined}
          source="feed"
          onClose={() => setSelected(null)}
        />
      )}

      {/* 댓글 작성자. 크루가 아니면 시트가 "크루 신청"으로 무너진다. */}
      {author && (
        <MemberProfileSheet
          userId={author.userId}
          nickname={author.nickname}
          avatarUrl={author.avatarUrl}
          viewerId={userId ?? undefined}
          source="feed"
          onClose={() => setAuthor(null)}
        />
      )}
    </div>
  );
}
