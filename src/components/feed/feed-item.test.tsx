// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Phase D의 사진 상호작용만 서버를 건드린다. 나머지 테스트는 순수 렌더라
// 부분 모킹으로 충분하다.
const mocks = vi.hoisted(() => ({
  toggleReaction: vi.fn(),
  clearMyReactions: vi.fn(),
  getUncheeredLiveSession: vi.fn(),
  sendCheer: vi.fn(),
}));
vi.mock("@/lib/social", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/social")>()),
  toggleReaction: mocks.toggleReaction,
  clearMyReactions: mocks.clearMyReactions,
  getUncheeredLiveSession: mocks.getUncheeredLiveSession,
  sendCheer: mocks.sendCheer,
}));
import type { BreakdownExercise } from "@/components/workout/set-breakdown";
import { EMPTY_SESSION_THREAD } from "@/lib/domain/session-comments";
import type { FeedItem } from "@/lib/social";
import { FeedItemCard } from "./feed-item";

// vitest globals가 꺼져 있어 RTL 자동 정리가 안 돈다 (CLAUDE.md §함정)
afterEach(cleanup);

/** 세트 상세 — getCrewFeed가 이미 받아 오던 것을 버리지 않고 남긴 값 (2026-08-04) */
const BREAKDOWN: BreakdownExercise[] = [
  {
    name: "벤치프레스",
    exerciseType: "weight",
    measure: null,
    sets: [
      { weightKg: 60, reps: 8, distanceKm: 0, durationMin: 0, done: true },
      { weightKg: 60, reps: 4, distanceKm: 0, durationMin: 0, done: false },
    ],
  },
  {
    name: "랫풀다운",
    exerciseType: "weight",
    measure: null,
    sets: [
      { weightKg: 45, reps: 12, distanceKm: 0, durationMin: 0, done: true },
    ],
  },
];

function feedItem(
  photoUrl: string | null,
  breakdown: BreakdownExercise[] = BREAKDOWN,
): FeedItem {
  return {
    breakdown,
    sessionId: "session-1",
    sessionIds: ["session-1"],
    cursorAt: new Date("2026-07-18T21:20:00+09:00"),
    userId: "friend-1",
    nickname: "오빙크",
    avatarUrl: "🙂",
    title: null,
    completedAt: new Date("2026-07-18T21:20:00+09:00"),
    durationMinutes: 45,
    exerciseNames: ["벤치프레스", "랫풀다운"],
    volume: {
      weightVolumeKg: 1_200,
      bodyweightReps: 0,
      cardioDistanceMeters: 0,
      cardioDurationSeconds: 0,
      completedSetCount: 3,
    },
    // 0103 다중사진 — 픽스처는 아직 0장/1장만 만든다. 2장 이상 캐러셀은 Phase 5.
    photos: photoUrl
      ? [{ id: "img-1", url: photoUrl, source: "camera" as const, sortOrder: 0 }]
      : [],
    streak: 3,
    recordNote: null,
    progressNote: null,
    progressEvent: null,
    tabataMinutes: null,
    reactions: { fire: 1, clap: 0, like: 0 },
    myReactions: new Set(),
    thread: EMPTY_SESSION_THREAD,
    likers: [],
    people: new Map(),
  };
}

describe("FeedItemCard", () => {
  it("사진 기록은 날짜를 위에, 사용자와 완료 시간을 사진 아래쪽에 겹쳐 표시한다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={feedItem("https://example.com/workout.jpg")}
        userId="me"
        onProfileClick={() => {}}
      />,
    );

    expect(html).toContain("absolute inset-x-0 top-0");
    expect(html).toContain("absolute inset-x-0 bottom-0");
    expect(html).toContain("오빙크");
    expect(html).toContain("운동 완료");
  });

  it("사진 카드에서 닉네임을 프로필 버튼으로 감싼다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={feedItem("https://example.com/workout.jpg")}
        userId="me"
        onProfileClick={() => {}}
      />,
    );
    expect(html).toContain('aria-label="오빙크 프로필 보기"');
  });

  it("일반 카드에서도 닉네임을 프로필 버튼으로 감싼다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard item={feedItem(null)} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).toContain('aria-label="오빙크 프로필 보기"');
  });
});

describe("FeedItemCard — 레벨업·진화 표시 (0142, 2026-11-20)", () => {
  const withNote = (photoUrl: string | null, progressNote: string | null) => ({
    ...feedItem(photoUrl),
    progressNote,
  });
  const render = (item: ReturnType<typeof feedItem>) =>
    renderToStaticMarkup(<FeedItemCard item={item} userId="me" onProfileClick={() => {}} />);

  it("일반 카드에 레벨업 문구가 보인다", () => {
    const html = render(withNote(null, "⬆️ Lv.4 → Lv.5 레벨업"));
    expect(html).toContain('data-testid="feed-progress-note"');
    expect(html).toContain("⬆️ Lv.4 → Lv.5 레벨업");
  });

  it("사진 카드에도 진화 문구가 보인다 — 알림이 가리키는 게시물이 사진 카드여도 표시가 있다", () => {
    const html = render(withNote("https://example.com/workout.jpg", "🎉 각성자 단계로 진화! (Lv.5)"));
    expect(html).toContain('data-testid="feed-progress-note"');
    expect(html).toContain("🎉 각성자 단계로 진화! (Lv.5)");
  });

  it("레벨업·진화가 없으면 표시가 없다 (부정 확인)", () => {
    expect(render(withNote(null, null))).not.toContain("feed-progress-note");
    expect(render(withNote("https://example.com/workout.jpg", null))).not.toContain("feed-progress-note");
  });

  it("기록 갱신과 함께 있으면 둘 다 보인다 — 서로 덮지 않는다", () => {
    const html = render({ ...withNote(null, "⬆️ Lv.4 → Lv.5 레벨업"), recordNote: "벤치프레스 5kg 더 들었어요" });
    expect(html).toContain("feed-progress-note");
    expect(html).toContain("기록 갱신");
    expect(html).toContain("벤치프레스 5kg 더 들었어요");
  });
});

describe("FeedItemCard — 캐릭터 진화 배지 (0143, 시안 '피드 도착')", () => {
  const event = {
    kind: "evolution" as const, level: 16, prevLevel: 15, stage: 4, stageName: "개척자", prevStage: 3, prevStageName: "각성자",
  };
  const withEvent = (photoUrl: string | null) => ({
    ...feedItem(photoUrl),
    progressNote: "🎉 개척자 단계로 진화! (Lv.16)",
    progressEvent: event,
  });
  const render = (item: ReturnType<typeof feedItem>) =>
    renderToStaticMarkup(<FeedItemCard item={item} userId="me" onProfileClick={() => {}} />).replace(/%2F/gi, "/");

  it("사진 카드도 사진 위가 아니라 본문(숫자 줄 아래)에 배지가 나온다 — 사진 없는 카드와 같은 모양", () => {
    const h = render(withEvent("https://example.com/workout.jpg"));
    expect(h.match(/data-testid="progress-badge"/g)).toHaveLength(1); // 배지는 한 번만
    expect(h).toContain("개척자");
    expect(h).toContain("Lv.16 달성");
    // 사진 위에 겹치는 래퍼가 없다 (부정 확인)
    expect(h).not.toContain("absolute inset-x-0 top-[72px]");
    expect(h).not.toContain("backdrop-blur");
    // 본문 배지는 운동 숫자 줄(전체 볼륨) 뒤, 운동 목록 앞에 있다
    expect(h.indexOf("전체 볼륨")).toBeLessThan(h.indexOf('data-testid="progress-badge"'));
    expect(h.indexOf('data-testid="progress-badge"')).toBeLessThan(h.indexOf("운동 상세"));
    expect(h).not.toContain("feed-progress-note"); // 글자 칩과 겹쳐 쓰지 않는다
  });

  it("사진 없는 카드: 본문에 같은 배지(inline)가 들어간다", () => {
    const h = render(withEvent(null));
    expect(h).toContain("개척자");
    expect(h).toContain("Lv.16 달성");
    expect(h.match(/data-testid="progress-badge"/g)).toHaveLength(1);
    expect(h).not.toContain("feed-progress-note");
  });

  it("이벤트 값이 없고 글자 문구만 있으면(0142 때 값) 글자 칩으로 보인다 — 아무것도 안 사라진다", () => {
    const h = render({ ...feedItem(null), progressNote: "⬆️ Lv.4 → Lv.5 레벨업", progressEvent: null });
    expect(h).toContain("feed-progress-note");
    expect(h).not.toContain('data-testid="progress-badge"');
  });

  it("둘 다 없으면 아무 표시도 없다 (부정 확인)", () => {
    const h = render(feedItem("https://example.com/workout.jpg"));
    expect(h).not.toContain("progress-badge");
    expect(h).not.toContain("feed-progress-note");
  });
});

/**
 * ④ 지난 운동 기록 상세보기 — 피드 경로 (2026-08-04).
 *
 * 세트는 이미 손에 있다. 카드를 눌러 펼치기만 하면 되고 새 질의가 없다.
 */
describe("FeedItemCard — 기록 상세 펼치기", () => {
  const renderCard = (photoUrl: string | null = null, breakdown?: BreakdownExercise[]) =>
    render(
      <FeedItemCard
        item={feedItem(photoUrl, breakdown)}
        userId="me"
        onProfileClick={() => {}}
      />,
    );

  const toggle = () => screen.getByRole("button", { name: /운동 상세/ });

  it("펼치기 전에는 세트가 보이지 않는다", () => {
    renderCard();

    expect(screen.queryByText("60kg 8회")).toBeNull();
  });

  it("펼쳐도 중복 세트 상세 카드를 표시하지 않는다 — 사진·일반 카드 공통", () => {
    for (const photo of [null, "https://example.com/workout.jpg"]) {
      const view = renderCard(photo);
      fireEvent.click(toggle());
      expect(screen.queryByText("60kg 8회")).toBeNull();
      expect(screen.queryByText("45kg 12회")).toBeNull();
      expect(screen.queryByLabelText("1세트 완료")).toBeNull();
      expect(screen.queryByRole("button", { name: /세트 상세 접기/ })).toBeNull();
      expect(screen.getByText(/^1세트 × 60kg · 약 \d+분$/)).toBeTruthy();
      view.unmount();
    }
  });

  it("목록을 다시 누르면 접힌다", () => {
    renderCard();
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  /**
   * 2026-10-05 Performance Social — 종목 요약 한 줄(`벤치프레스 · 랫풀다운`)이
   * 시안의 **번호 목록**(`1 벤치프레스 … 1세트 × 60kg ›`)으로 바뀌었다.
   * 완료 세트만 센다 — 벤치프레스의 미완료 1세트는 요약에 안 들어간다.
   */
  it("종목을 번호 목록으로 적고 오른쪽에 완료 세트 요약을 붙인다", () => {
    renderCard();

    const items = screen.getAllByRole("listitem");
    expect(items[0].textContent).toContain("1벤치프레스1세트 × 60kg");
    expect(items[1].textContent).toContain("2랫풀다운1세트 × 45kg");
  });

  it("4종 이상이면 3개만 보이고 나머지는 `+N종 더 보기`", () => {
    const four = ["A", "B", "C", "D"].map((name) => ({ ...BREAKDOWN[1], name }));
    renderCard(null, four);
    expect(screen.getByText("+1종 더 보기")).toBeTruthy();
    expect(screen.queryByText("D")).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getAllByText("D").length).toBeGreaterThan(0);
  });

  it("숫자 줄 — 시간·세트·볼륨 (0인 칸은 없다)", () => {
    renderCard();
    expect(screen.getByText("운동 시간")).toBeTruthy();
    expect(screen.getByText("전체 세트")).toBeTruthy();
    expect(screen.getByText("1,200")).toBeTruthy();
    expect(screen.queryByText("전체 반복")).toBeNull();
  });
});

/**
 * 명칭 통일 (2026-08-12, 사용자 지시) — 피드 배지도 "타바타" 대신
 * "전신 인터벌"로 부른다. 내부 필드명(`tabataMinutes`)은 그대로다.
 */
describe("FeedItemCard — 전신 인터벌 배지", () => {
  const intervalItem = (): FeedItem => ({ ...feedItem(null), tabataMinutes: 8 });

  it("인터벌 세션이면 코스 분수를 전신 인터벌로 적는다", () => {
    render(
      <FeedItemCard item={intervalItem()} userId="me" onProfileClick={() => {}} />,
    );

    expect(screen.getByText(/전신 인터벌 8분/)).toBeTruthy();
  });

  it("옛 용어 '타바타'는 남지 않는다", () => {
    // 제거 검증 — 새 문구만 찾으면 옛 문구가 사라졌는지 확인한 게 아니다.
    render(
      <FeedItemCard item={intervalItem()} userId="me" onProfileClick={() => {}} />,
    );

    expect(screen.queryByText(/타바타/)).toBeNull();
  });

  it("일반 세션에는 인터벌 배지를 그리지 않는다", () => {
    render(
      <FeedItemCard item={feedItem(null)} userId="me" onProfileClick={() => {}} />,
    );

    expect(screen.queryByText(/전신 인터벌/)).toBeNull();
  });
});

/**
 * 캡션 + 댓글 (2026-08-30, 0082).
 *
 * 캡션은 `workout_sessions.title`이다 — 0004부터 있던 컬럼인데 **렌더하는 곳이
 * 한 군데도 없었다.** 피드는 이미 조회해서 손에 들고 있으면서 버리고 있었다.
 */
describe("FeedItemCard — 캡션", () => {
  it("캡션이 있으면 닉네임과 함께 그린다 (인스타 캡션 형식)", () => {
    const item = { ...feedItem(null), title: "💀 오늘 다 털렸다" };
    const html = renderToStaticMarkup(
      <FeedItemCard item={item} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).toContain("💀 오늘 다 털렸다");
  });

  it("사진 카드에서도 같은 캡션이 나온다 — 두 변형이 같은 footer를 쓴다", () => {
    const item = {
      ...feedItem("https://example.com/workout.jpg"),
      title: "🔥 컨디션 좋았다",
    };
    const html = renderToStaticMarkup(
      <FeedItemCard item={item} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).toContain("🔥 컨디션 좋았다");
  });

  /**
   * ⚠️ 회귀 방어. 남의 게시물에 캡션 칩이 뜨면 **남의 운동에 내 말을 쓰려다
   * 서버 RLS에 막힌다** — 사용자에게는 그냥 안 되는 버튼으로 보인다.
   */
  it("남의 게시물에는 캡션 칩을 내주지 않는다", () => {
    const item = { ...feedItem(null), userId: "friend-1" };
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={item}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(html).not.toContain("직접 쓰기");
  });

  /**
   * ⚠️⚠️ 회귀 방어 (사용자 결정 2026-08-30):
   * > "표시된 기분은 피드에서 다 보여 주지 말고 선택한 기분만 표시하게 해줘"
   *
   * 피드 카드에서는 칩 6개가 **접혀 있어야** 한다. 펼쳐 두면 카드마다 가로
   * 스크롤 편집 도구가 깔려서 게시물보다 도구가 더 커진다.
   */
  it("피드 카드에서는 기분 칩을 다 펼치지 않는다 — 버튼 하나만", () => {
    const item = { ...feedItem(null), userId: "me", title: null };
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={item}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(html).toContain("오늘 기분 남기기");
    expect(html).not.toContain("💀 오늘 다 털렸다"); // CAPTION_CHIPS[0]
    expect(html).not.toContain("🧊 몸이 무거웠다"); // CAPTION_CHIPS[5]
    expect(html).not.toContain("직접 쓰기");
  });

  it("버튼을 누르면 그때 칩이 펼쳐진다", () => {
    const item = { ...feedItem(null), userId: "me", title: null };
    render(
      <FeedItemCard
        item={item}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(screen.queryByText("💀 오늘 다 털렸다")).toBeNull();
    fireEvent.click(screen.getByText("오늘 기분 남기기"));
    expect(screen.getByText("💀 오늘 다 털렸다")).toBeTruthy();
  });

  it("이미 고른 기분이 있으면 그것만 캡션 줄에 보이고 칩은 접혀 있다", () => {
    const item = {
      ...feedItem(null),
      userId: "me",
      title: "🔥 컨디션 좋았다",
    };
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={item}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(html).toContain("🔥 컨디션 좋았다");
    expect(html).not.toContain("💀 오늘 다 털렸다");
    expect(html).toContain("기분 바꾸기");
  });

  /**
   * ⚠️ `onItemChange`가 없으면 카드는 읽기 전용이다. 저장할 곳이 없는데 칩을
   * 열어 두면 사용자가 누른 것이 다음 렌더에 조용히 사라진다.
   */
  it("onItemChange가 없으면 칩을 열지 않는다", () => {
    const item = { ...feedItem(null), userId: "me", title: null };
    const html = renderToStaticMarkup(
      <FeedItemCard item={item} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).not.toContain("직접 쓰기");
  });
});

describe("FeedItemCard — 댓글", () => {
  const withComments = (count: number): FeedItem => ({
    ...feedItem(null),
    thread: {
      comments: Array.from({ length: count }, (_, i) => ({
        id: `c${i}`,
        senderId: "friend-1",
        body: `댓글 ${i}`,
        createdAt: new Date("2026-08-30T10:00:00Z"),
        fromCheer: false,
        parentId: null,
        replies: [],
        editedAt: null,
      })),
      cheerTally: [],
      cheerTotal: 0,
    },
    likers: [],
    people: new Map([["friend-1", { nickname: "오빙크", avatarUrl: null }]]),
  });

  const withLiveCheer = (photoUrl: string | null): FeedItem => ({
    ...withComments(0),
    photos: feedItem(photoUrl).photos,
    thread: {
      comments: [{
        id: "live-1",
        senderId: "cheerer",
        body: "끝까지 파이팅!",
        createdAt: new Date("2026-11-02T11:32:00Z"),
        fromCheer: true,
        parentId: null,
        replies: [],
        editedAt: null,
      }],
      cheerTally: [],
      cheerTotal: 0,
    },
    people: new Map([["cheerer", { nickname: "운동친구", avatarUrl: null }]]),
  });

  it.each([null, "https://example.com/workout.jpg"])(
    "운동 중 받은 한마디를 사진 유무(%s)에 관계없이 피드에 보여주고 클릭하면 스레드를 연다",
    (photoUrl) => {
      render(
        <FeedItemCard
          item={withLiveCheer(photoUrl)}
          userId="me"
          onProfileClick={() => {}}
          onItemChange={() => {}}
        />,
      );
      expect(screen.getByRole("button", { name: "댓글 1개" })).toBeTruthy();
      expect(screen.getByText(/끝까지 파이팅!/)).toBeTruthy();
      const preview = screen.getByRole("button", { name: "운동 중 받은 한마디 댓글 보기" });
      expect(preview.textContent).toContain("운동친구");
      fireEvent.click(preview);
      // 접힌 미리보기만 사라진다. 실제 댓글은 기존 스레드의 같은 행이다.
      expect(screen.queryByRole("button", { name: "운동 중 받은 한마디 댓글 보기" })).toBeNull();
      expect(screen.getByLabelText("댓글 입력")).toBeTruthy();
      expect(screen.getByText(/끝까지 파이팅!/)).toBeTruthy();
    },
  );

  it("완료 후 일반 댓글만 있는 게시물에는 운동 중 한마디 미리보기를 넣지 않는다", () => {
    render(
      <FeedItemCard
        item={withComments(1)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(screen.queryByRole("button", { name: "운동 중 받은 한마디 댓글 보기" })).toBeNull();
  });

  it("읽기 전용 카드에는 동작하지 않는 미리보기 버튼을 넣지 않는다", () => {
    render(
      <FeedItemCard
        item={withLiveCheer(null)}
        userId="me"
        onProfileClick={() => {}}
      />,
    );
    expect(screen.queryByRole("button", { name: "운동 중 받은 한마디 댓글 보기" })).toBeNull();
  });

  it("댓글 수를 액션 줄에 표시한다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={withComments(3)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(html).toContain('aria-label="댓글 3개"');
  });

  it("접혀 있을 때는 스레드를 그리지 않는다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard
        item={withComments(2)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(html).not.toContain("댓글 남기기");
  });

  it("💬를 누르면 스레드와 입력창이 열린다", () => {
    render(
      <FeedItemCard
        item={withComments(2)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "댓글 2개" }));
    expect(screen.getByLabelText("댓글 입력")).toBeTruthy();
    expect(screen.getByText("댓글 0")).toBeTruthy();
  });

  /**
   * ⚠️ 알림에서 들어온 게시물(`/feed?session=<id>`)은 **댓글이 펼쳐진 채로**
   * 열려야 한다. 접혀 있으면 사용자가 알림을 누르고도 한 번 더 눌러야 한다 —
   * 무엇 때문에 왔는지 못 찾는다.
   */
  it("openComments면 처음부터 펼쳐서 연다", () => {
    render(
      <FeedItemCard
        item={withComments(1)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
        openComments
      />,
    );
    expect(screen.getByLabelText("댓글 입력")).toBeTruthy();
  });

  it("댓글이 3개를 넘으면 '모두 보기'로 접는다", () => {
    render(
      <FeedItemCard
        item={withComments(5)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
        openComments
      />,
    );
    expect(screen.getByText("댓글 5개 모두 보기")).toBeTruthy();
    // 최신 2개만 — 앞에서 자르면 가장 오래된 것이 남는다
    expect(screen.queryByText("댓글 0")).toBeNull();
    expect(screen.getByText("댓글 4")).toBeTruthy();
  });
});

/**
 * 액션 줄 (2026-08-30) — 인스타식 민무늬 아이콘.
 *
 * 사용자가 인스타 화면을 첨부하며 "감정을 남기는 것도 심플하게",
 * "공유하기만 빼면 되겠네"라고 했다.
 */
describe("FeedItemCard — 액션 줄", () => {
  it("공유·북마크 버튼을 두지 않는다", () => {
    render(
      <FeedItemCard
        item={feedItem(null)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    const labels = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent ?? "");
    expect(labels.some((l) => /공유|share|저장|북마크/.test(l))).toBe(false);
  });

  /** 사용자 결정 2026-08-30: "감정을 하트와 코멘트만 남기고 나머지 제거" */
  it("하트와 댓글 둘만 내준다 — 🔥·👏 버튼은 없다", () => {
    render(
      <FeedItemCard
        item={feedItem(null)}
        userId="me"
        onProfileClick={() => {}}
        onItemChange={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: /좋아요/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /댓글/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /불태웠다/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /멋지다/ })).toBeNull();
  });

  /**
   * ⚠️⚠️ 회귀 방어. 하트가 `like`만 세면 운영 DB에 쌓인 🔥 12건·👏 3건이
   * 화면에서 사라진다 — 눌러 준 사람의 반응이 없어진 것이다.
   */
  /**
   * 2026-11-29 — 하트 숫자 = **반응한 사람 수**(`likers`). 예전엔 종류별 개수를 더해
   * 🔥와 ❤️를 둘 다 누른 한 사람이 2로 세져 "누가 좋아했나" 명단과 어긋났다.
   * 옛 🔥·👏만 누른 사람도 명단에 있으므로 여전히 센다.
   */
  it("하트 숫자는 반응한 사람 수다 — 한 사람이 🔥와 ❤️를 둘 다 눌러도 1", () => {
    const item = {
      ...feedItem(null),
      reactions: { fire: 2, clap: 1, like: 1 },
      likers: ["a", "b", "c"],
    };
    render(
      <FeedItemCard item={item} userId="me" onProfileClick={() => {}} />,
    );
    expect(screen.getByRole("button", { name: "좋아요 3" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "좋아요 3개 모두 보기" })).toBeTruthy();
  });

  /**
   * 2026-11-29 — 같은 날 묶음 카드에서 하트를 끄면 **묶인 세션 전부**에서 내 반응을 지운다.
   * 대표 세션만 지우면, 둘째 운동에 남은 내 좋아요(응원 → 좋아요 포함) 때문에 하트가 안 꺼진다.
   * 끄면 명단 줄도 같이 줄어야 한다(하트 숫자와 같은 목록).
   */
  it("묶음 카드에서 하트를 끄면 묶인 세션 전부에서 지우고 명단도 준다", async () => {
    mocks.clearMyReactions.mockReset();
    mocks.clearMyReactions.mockResolvedValue(undefined);
    let current: FeedItem = {
      ...feedItem(null),
      sessionIds: ["s-early", "s-late"],
      likers: ["me", "b"],
    };
    const onItemChange = (next: FeedItem) => {
      current = next;
    };
    const { rerender } = render(
      <FeedItemCard item={current} userId="me" onProfileClick={() => {}} onItemChange={onItemChange} />,
    );
    const heart = screen.getByRole("button", { name: "좋아요 2" });
    expect(heart.getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      fireEvent.click(heart);
    });
    expect(mocks.clearMyReactions).toHaveBeenCalledWith(["s-early", "s-late"], "me");
    expect(current.likers).toEqual(["b"]);

    rerender(
      <FeedItemCard item={current} userId="me" onProfileClick={() => {}} onItemChange={onItemChange} />,
    );
    expect(screen.getByRole("button", { name: "좋아요 1" }).getAttribute("aria-pressed")).toBe("false");
  });

  /** 0을 그리면 안 누른 것이 `0`으로 줄을 채워 지저분해진다 */
  it("0이면 숫자를 그리지 않는다", () => {
    const item = { ...feedItem(null), reactions: { fire: 0, clap: 0, like: 0 } };
    const html = renderToStaticMarkup(
      <FeedItemCard item={item} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).not.toContain(">0<");
  });
});


/**
 * Phase D — 사진 상호작용 (2026-08-31).
 *
 * 한 번 탭과 두 번 탭이 **같은 자리**에 있다. 터치에서 더블탭은 click을 두 번
 * 쏘므로, 첫 click을 곧바로 처리하면 라이트박스가 열린 뒤에 좋아요가 붙는다.
 * 그 분기를 여기서 못 박는다.
 */
describe("FeedItemCard — 사진 탭 (Phase D)", () => {
  const PHOTO = "https://example.com/workout.jpg";

  beforeEach(() => {
    mocks.toggleReaction.mockReset();
    mocks.toggleReaction.mockResolvedValue(undefined);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function renderPhotoCard(item = feedItem(PHOTO)) {
    return render(
      <FeedItemCard item={item} userId="me" onProfileClick={() => {}} />,
    );
  }

  /**
   * ⚠️ 계획서는 4/5(인스타 세로)를 적었지만 사용자가 화면을 보고 되돌렸다 —
   *    *"이전게 더 나은거 같은데 너무 길쭉함"* (2026-08-31). GND 카드는 사진
   *    아래에 종목·세트·캡션·액션 줄이 붙어서, 사진이 길어지면 그것들이 접힘선
   *    밖으로 밀린다. 다시 4/5로 바꾸려면 화면을 보고 판단하라.
   */
  it("사진 비율이 4/3이다 — 4/5는 너무 길쭉하다(사용자 판단)", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard item={feedItem(PHOTO)} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).toContain("aspect-[4/3]");
    expect(html).not.toContain("aspect-[4/5]");
  });

  it("한 번 탭하면 잠깐 뒤에 라이트박스가 열린다", () => {
    renderPhotoCard();
    fireEvent.click(screen.getByLabelText(/인증사진 크게 보기/));
    // 곧바로 열면 더블탭의 첫 click에 반응해 버린다
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("두 번 탭하면 라이트박스가 열리지 않고 좋아요가 나간다", async () => {
    renderPhotoCard();
    const photo = screen.getByLabelText(/인증사진 크게 보기/);
    fireEvent.click(photo);
    fireEvent.doubleClick(photo);
    act(() => vi.advanceTimersByTime(500));

    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() =>
      expect(mocks.toggleReaction).toHaveBeenCalledWith(
        "session-1",
        "me",
        "like",
        true,
      ),
    );
  });

  /**
   * 이게 이 묶음에서 가장 중요한 단언이다. 인스타의 더블탭은 **켜기만** 한다.
   * 토글로 만들면 사진을 크게 보려고 두 번 친 사람이 자기 좋아요를 지운다.
   */
  it("이미 좋아요한 글을 두 번 탭해도 꺼지지 않는다", async () => {
    const liked = feedItem(PHOTO);
    liked.myReactions = new Set(["like"]);
    liked.reactions = { fire: 0, clap: 0, like: 1 };
    liked.likers = ["me"]; // 하트가 켜졌는지는 명단에 내가 있는가로 본다 (2026-11-29)
    renderPhotoCard(liked);

    fireEvent.doubleClick(screen.getByLabelText(/인증사진 크게 보기/));
    act(() => vi.advanceTimersByTime(500));
    await Promise.resolve();

    expect(mocks.toggleReaction).not.toHaveBeenCalled();
  });

  it("사진이 없는 기록에는 사진 탭 판이 없다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard item={feedItem(null)} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).not.toContain("인증사진 크게 보기");
  });

  // ── 다중 사진 (0103) ────────────────────────────────────────────
  //
  // ⚠️ 사진마다 게시물이 생기는 게 아니다. 아래 단언들은 전부 **한 카드** 안의
  //    이야기다 — 좋아요·댓글·운동 데이터는 같은 sessionId 하나에 붙어 있다.

  /** 사진 N장짜리 아이템 (픽스처는 1장까지만 만들어서 여기서 늘린다) */
  function withPhotos(n: number): FeedItem {
    return {
      ...feedItem(PHOTO),
      photos: Array.from({ length: n }, (_, i) => ({
        id: `img-${i}`,
        url: `https://example.com/w${i}.jpg`,
        source: "camera" as const,
        sortOrder: i,
      })),
    };
  }

  /**
   * ⚠️⚠️ **부정 확인이다.** 사진 1장인 기존 사용자의 화면이 안 바뀌어야 한다는
   *    요구(계획 §12)를 지킨다. 점·카운터가 새로 생기면 여기서 걸린다.
   */
  it("사진 1장이면 캐러셀 장치가 안 붙는다 (점·카운터 없음)", () => {
    renderPhotoCard(withPhotos(1));
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText(/^\d+ \/ \d+$/)).toBeNull();
  });

  it("사진 2장 이상이면 캐러셀이 된다 — 카운터와 점이 붙는다", () => {
    renderPhotoCard(withPhotos(3));
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });

  it("사진이 5장이어도 카드 비율은 4/3 그대로다", () => {
    const html = renderToStaticMarkup(
      <FeedItemCard item={withPhotos(5)} userId="me" onProfileClick={() => {}} />,
    );
    expect(html).toContain("aspect-[4/3]");
    expect(html).not.toContain("aspect-[4/5]");
  });

  it("탭한 그 사진이 라이트박스에 열린다 (늘 첫 장이 아니다)", () => {
    renderPhotoCard(withPhotos(4));
    fireEvent.click(screen.getAllByLabelText(/크게 보기/)[2]);
    act(() => vi.advanceTimersByTime(300));

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-label")).toContain("3/4");
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.com/w2.jpg",
    );
  });

  it("여러 장이어도 더블탭 좋아요는 같은 세션 하나에 붙는다", async () => {
    renderPhotoCard(withPhotos(3));
    fireEvent.doubleClick(screen.getAllByLabelText(/크게 보기/)[1]);
    act(() => vi.advanceTimersByTime(500));

    await vi.waitFor(() =>
      expect(mocks.toggleReaction).toHaveBeenCalledWith(
        "session-1",
        expect.anything(),
        expect.anything(),
        expect.anything(),
      ),
    );
  });
});


/**
 * 이 운동 따라하기 — 보이는 조건 (2026-08-31 사용자 지시).
 *
 * > *"상세 토글이 펼쳐지면 같이 보이도록 수정을 하고, 내가 운동한 상세에는
 * >  이 버튼이 필요없을거 같아"*
 *
 * 둘 다 **부정 조건**이라 화면을 대충 보면 놓친다 — "접었을 때 없는가",
 * "내 것에 없는가"는 눈에 안 띈다. 그래서 테스트가 지킨다.
 */
describe("FeedItemCard — 따라하기 버튼", () => {
  const PHOTO2 = "https://example.com/w.jpg";

  function html(photo: string | null, mine: boolean) {
    const it = feedItem(photo);
    return renderToStaticMarkup(
      <FeedItemCard
        item={it}
        userId={mine ? it.userId : "someone-else"}
        onProfileClick={() => {}}
      />,
    );
  }

  it("접혀 있으면 안 보인다 — 사진 카드", () => {
    expect(html(PHOTO2, false)).not.toContain("이 운동 따라하기");
  });

  it("접혀 있으면 안 보인다 — 요약 카드", () => {
    expect(html(null, false)).not.toContain("이 운동 따라하기");
  });

  it("상세를 펼치면 보인다", () => {
    render(
      <FeedItemCard
        item={feedItem(null)}
        userId="someone-else"
        onProfileClick={() => {}}
      />,
    );
    expect(screen.queryByText(/이 운동 따라하기/)).toBeNull();
    fireEvent.click(screen.getByLabelText(/운동 상세/));
    expect(screen.getByText(/이 운동 따라하기/)).toBeTruthy();
  });

  /**
   * ⚠️ 내가 한 운동을 내가 따라하는 것은 말이 안 될 뿐 아니라,
   *    `workout_plans_insert_own`의 WITH CHECK가 `source_session_id`에 남의
   *    세션만 허용한다(인수인계서 함정 ⑦). 화면에서 막는 것이 맞다.
   */
  it("내 기록은 펼쳐도 안 보인다", () => {
    render(
      <FeedItemCard item={feedItem(null)} userId={feedItem(null).userId} onProfileClick={() => {}} />,
    );
    fireEvent.click(screen.getByLabelText(/운동 상세/));
    // 세트 상세는 열렸는데 따라하기만 없어야 한다
    expect(screen.getByLabelText(/운동 상세/).getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByText("60kg 8회")).toBeNull();
    expect(screen.queryByText(/이 운동 따라하기/)).toBeNull();
  });
});

/** 2026-10-05 사용자 지적 — "펼친 다음에 접기가 없네" */
describe("FeedItemCard — 접기", () => {
  it("펼치면 목록 끝의 접기로 다시 접을 수 있다", () => {
    render(<FeedItemCard item={feedItem(null)} userId="me" onProfileClick={() => {}} />);
    expect(screen.queryByText("접기")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /운동 상세/ }));
    expect(screen.getByText("접기")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /운동 상세/ }));
    expect(screen.queryByText("60kg 8회")).toBeNull();
    expect(screen.queryByText("접기")).toBeNull();
  });
});

/**
 * 2026-12-22 — 운동 중인 사람의 **지난** 게시물에 누른 하트. 오늘 운동은 좋아요 0개로
 * 끝나고, 받는 사람은 "분명 응원을 받았는데 없다"고 느꼈다.
 */
describe("운동 중인 크루의 지난 게시물에 하트를 누르면", () => {
  const live = {
    sessionId: "live-1",
    userId: "friend-1",
    nickname: "오빙크",
    avatarUrl: null,
    startedAt: new Date(Date.now() - 43 * 60_000),
    exerciseNames: [],
  };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.toggleReaction.mockResolvedValue(undefined);
    mocks.clearMyReactions.mockResolvedValue(undefined);
    mocks.getUncheeredLiveSession.mockResolvedValue(live);
    mocks.sendCheer.mockResolvedValue({ pointsAwarded: 0 });
  });
  const tapHeart = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^좋아요 \d+$/ }));
    });
  };
  const card = (item: FeedItem, userId = "me") =>
    render(<FeedItemCard item={item} userId={userId} onProfileClick={vi.fn()} />);

  it("하트는 지난 글에 두고, 응원은 지금 운동으로 보낸다", async () => {
    card(feedItem(null));
    await tapHeart();
    expect(mocks.toggleReaction).toHaveBeenCalledWith("session-1", "me", "like", true);
    expect(screen.getByText(/지금 운동 중/)).toBeTruthy();
    expect(mocks.sendCheer).not.toHaveBeenCalled(); // 묻기만 한다

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /불태워/ }));
    });
    expect(mocks.sendCheer).toHaveBeenCalledWith("live-1", "fire", undefined);
  });

  it("운동 중이 아니면(또는 이미 응원했으면) 묻지 않는다", async () => {
    mocks.getUncheeredLiveSession.mockResolvedValue(null);
    card(feedItem(null));
    await tapHeart();
    expect(screen.queryByText(/지금 운동 중/)).toBeNull();
  });

  it("하트 저장에 실패하면 묻지 않는다", async () => {
    mocks.toggleReaction.mockRejectedValue(new Error("x"));
    card(feedItem(null));
    await tapHeart();
    expect(mocks.getUncheeredLiveSession).not.toHaveBeenCalled();
  });

  it("내 글이거나 하트를 끌 때는 묻지 않는다", async () => {
    card(feedItem(null), "friend-1");
    await tapHeart();
    cleanup();
    card({ ...feedItem(null), likers: ["me"] });
    await tapHeart();
    expect(mocks.getUncheeredLiveSession).not.toHaveBeenCalled();
  });
});
