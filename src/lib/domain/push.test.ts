import { describe, expect, it } from "vitest";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isKnownNotificationType, pushPayloadFor, shouldDispatchPush } from "./push";

describe("pushPayloadFor", () => {
  it("uses the notification title and body as-is", () => {
    expect(
      pushPayloadFor({ type: "cheer_received", title: "응원 도착", body: "화이팅!" }),
    ).toEqual({ title: "응원 도착", body: "화이팅!", url: "/feed" });
  });

  it("falls back to GND title and empty body", () => {
    expect(pushPayloadFor({ type: "poke", title: "", body: null })).toEqual({
      title: "GND",
      body: "",
      url: "/record",
    });
  });

  it.each([
    // 2026-11-29 — 둘 다 예전엔 `/home`이었다. id 없는 옛 알림도 피드로 간다
    ["cheer_received", "/feed"],
    // 2026-12-08 — "오늘 운동 어때요?" → 바로 운동을 시작할 곳. 예전엔 표에 없어 홈으로 떨어졌다
    ["poke", "/record"],
    ["morning_briefing", "/home"],
    ["workout_started", "/feed"],
    ["record_viewed", "/home"],
    ["reaction_received", "/feed"],
    ["record_beaten", "/feed"],
    // ⚠️ 2026-08-14 정정: `/record` → `/profile`. 배지 진열대가 `GrowthHub`로
    //    들어가면서 내 정보 탭으로 옮겨졌는데 라우팅만 안 따라왔었다.
    ["badge_earned", "/profile"],
    // 0142: 크루원의 레벨업·진화 — 게시물이 없는 옛 알림도 내 정보가 아니라 피드로 간다
    ["level_up", "/feed"],
    ["rank_change", "/challenge"],
    ["challenge_started", "/challenge"],
    ["challenge_ended", "/challenge"],
    ["app_update", "/whats-new"],
    ["crew_request", "/crew"],
    ["crew_accepted", "/crew"],
    ["unknown_type", "/home"],
  ])("maps %s to url %s", (type, url) => {
    expect(pushPayloadFor({ type, title: "t", body: "b" }).url).toBe(url);
  });
});

describe("shouldDispatchPush", () => {
  const now = new Date("2026-07-19T12:00:00Z");

  it("dispatches a fresh unpushed notification", () => {
    expect(
      shouldDispatchPush({
        createdAt: new Date("2026-07-19T11:59:00Z"),
        pushedAt: null,
        now,
      }),
    ).toBe(true);
  });

  it("skips an already pushed notification", () => {
    expect(
      shouldDispatchPush({
        createdAt: new Date("2026-07-19T11:59:00Z"),
        pushedAt: new Date("2026-07-19T11:59:30Z"),
        now,
      }),
    ).toBe(false);
  });

  it("skips a notification older than ten minutes", () => {
    expect(
      shouldDispatchPush({
        createdAt: new Date("2026-07-19T11:49:59Z"),
        pushedAt: null,
        now,
      }),
    ).toBe(false);
  });

  it("dispatches exactly at the ten minute boundary", () => {
    expect(
      shouldDispatchPush({
        createdAt: new Date("2026-07-19T11:50:00Z"),
        pushedAt: null,
        now,
      }),
    ).toBe(true);
  });
});

describe("0077 새 알림 유형의 목적지", () => {
  /**
   * 2026-12-08 이전엔 `PUSH_URL_BY_TYPE`이 `Record<string, string>`이라 유형을 늘려도
   * 컴파일러가 안 잡았다. 이제 표가 모든 유형을 요구하고 맨 아래 대조 테스트가 DB와 맞춘다.
   * 이 단언들은 **값**(어디로 가는가)을 지킨다.
   */
  it("시작 예고는 챌린지 탭으로 간다", () => {
    expect(
      pushPayloadFor({ type: "challenge_starting_soon", title: null, body: null }).url,
    ).toBe("/challenge");
  });

  it("탈락 통보도 챌린지 탭으로 간다", () => {
    expect(
      pushPayloadFor({ type: "challenge_dropped", title: null, body: null }).url,
    ).toBe("/challenge");
  });

  /**
   * ⚠️ **이건 정정이다.** 옛 값은 `/record`였고 주석은 *"배지 진열대가 기록 탭
   * 달력에 있다(2026-07-21)"*였다. 그 뒤 진열대가 `GrowthHub`로 들어가면서
   * **`/profile`(내 정보) 탭으로 옮겨졌는데 라우팅이 안 따라왔다.**
   * 알림 본문도 "내 정보에서 확인해 보세요"라고 말하면서 기록 탭으로 보냈다.
   */
  it("배지 알림은 진열대가 있는 내 정보 탭으로 간다", () => {
    expect(
      pushPayloadFor({ type: "badge_earned", title: null, body: null }).url,
    ).toBe("/profile");
  });
});

/**
 * 2026-08-16 — 계획 없는 날 제안.
 *
 * ⚠️ 목적지가 `/home`이 되면 알림은 "담아 뒀어요"라고 말하면서 홈으로 보내고,
 * 사용자는 담긴 것을 못 찾는다. (표는 2026-12-08부터 모든 유형을 요구한다.)
 */
describe("workout_suggestion — 계획 없는 날 제안", () => {
  it("기록 탭으로 보내고 제안 표식을 싣는다", () => {
    const payload = pushPayloadFor({
      type: "workout_suggestion",
      title: "🚶 오늘은 10분 걷기부터",
      body: "오래 하는 것보다, 하루도 빼먹지 않는 게 중요해요",
    });
    expect(payload.url).toBe("/record?suggest=1");
  });

  it("홈으로 떨어지지 않는다", () => {
    const payload = pushPayloadFor({
      type: "workout_suggestion",
      title: "t",
      body: "b",
    });
    expect(payload.url).not.toBe("/home");
  });
});

describe("rank_drop — 순위가 내려간 사람 (0140)", () => {
  it("기록 탭의 추월 제안으로 보내고 홈으로 떨어지지 않는다", () => {
    const payload = pushPayloadFor({
      type: "rank_drop",
      title: "t",
      body: "b",
      referenceId: "11111111-1111-1111-1111-111111111111",
    });
    // reference_id(챌린지 id)가 있어도 `/challenge?open=`으로 덮이지 않는다
    expect(payload.url).toBe("/record?suggest=overtake");
  });

  it("올라감·그대로(rank_change)는 챌린지 탭 — 방 id가 없는 옛 알림", () => {
    expect(pushPayloadFor({ type: "rank_change", title: "t", body: "b" }).url).toBe(
      "/challenge",
    );
  });

  /** 2026-12-08 — 방 id가 있는데도 목록(대표 방)으로 떨어졌다. 챌린지가 여럿이면 엉뚱한 방이 열렸다 */
  it("rank_change는 그 방으로 보낸다", () => {
    const CID = "11111111-1111-1111-1111-111111111111";
    expect(
      pushPayloadFor({ type: "rank_change", title: "t", body: "b", referenceId: CID }).url,
    ).toBe(`/challenge?open=${CID}`);
  });
});

/**
 * 0082 — 알림에서 **그 게시물**로 돌아오는 길.
 *
 * 이게 없으면 댓글 알림을 눌러도 피드 최상단으로 떨어져서, 누가 무엇에 댓글을
 * 달았는지 사용자가 찾을 수 없다. 대화가 왕복하지 않는다.
 */
describe("게시물 딥링크 (reference_id)", () => {
  it.each(["comment_received", "reaction_received", "record_beaten", "level_up"])(
    "%s는 그 세션으로 보낸다",
    (type) => {
      expect(
        pushPayloadFor({
          type,
          title: "t",
          body: "b",
          referenceId: "11111111-2222-3333-4444-555555555555",
        }).url,
      ).toBe("/feed?session=11111111-2222-3333-4444-555555555555");
    },
  );

  /**
   * ⚠️⚠️ 회귀 방어. `send_cheer`는 `notify(..., c.id, ...)`로 **cheers 행 id**를
   * 넘긴다 — 세션 id가 아니다. 응원을 **세션** 딥링크 목록에 넣으면 존재하지 않는
   * 게시물로 보내게 된다. 그래서 `?session=`이 아니라 `?cheer=`다.
   */
  it("cheer_received는 세션이 아니라 응원 id로 보낸다 (?cheer=)", () => {
    expect(
      pushPayloadFor({
        type: "cheer_received",
        title: "t",
        body: "b",
        referenceId: "11111111-2222-3333-4444-555555555555",
      }).url,
    ).toBe("/feed?cheer=11111111-2222-3333-4444-555555555555");
  });

  it("workout_started는 세션 딥링크다 (reference_id = 세션 id)", () => {
    expect(
      pushPayloadFor({
        type: "workout_started",
        title: "t",
        body: "b",
        referenceId: "aaaaaaaa-2222-3333-4444-555555555555",
      }).url,
    ).toBe("/feed?session=aaaaaaaa-2222-3333-4444-555555555555");
  });

  it("reference_id가 없으면 예전 그대로 유형별 고정 주소", () => {
    expect(
      pushPayloadFor({ type: "comment_received", title: "t", body: "b" }).url,
    ).toBe("/feed");
    expect(
      pushPayloadFor({
        type: "reaction_received",
        title: "t",
        body: "b",
        referenceId: null,
      }).url,
    ).toBe("/feed");
  });

  it("딥링크 대상이 아닌 유형은 reference_id를 무시한다", () => {
    expect(
      pushPayloadFor({
        type: "badge_earned",
        title: "t",
        body: "b",
        referenceId: "11111111-2222-3333-4444-555555555555",
      }).url,
    ).toBe("/profile");
  });
});

/**
 * 0088 — 챌린지 알림에서 **그 방**으로.
 *
 * 챌린지를 여러 개 가진 사람에게 `/challenge`만 주면 `pickPrimaryRow`가
 * 대표 챌린지를 고른다 — 알림이 말한 방이 아니라 엉뚱한 방이 열린다.
 */
describe("챌린지 딥링크 (0088)", () => {
  const CID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  it.each([
    "rank_change",
    "challenge_started",
    "challenge_ended",
    "challenge_invite",
    "challenge_starting_soon",
    "challenge_cancelled",
    "challenge_joined",
  ])("%s는 그 챌린지로 보낸다", (type) => {
    expect(
      pushPayloadFor({ type, title: "t", body: "b", referenceId: CID }).url,
    ).toBe(`/challenge?open=${CID}`);
  });

  /**
   * ⚠️⚠️ 회귀 방어. 운영 데이터를 세어 보니 `challenge_dropped`의
   * `reference_id`는 **챌린지 id가 아니다**(3건 중 0건 일치). 딥링크에 넣으면
   * 존재하지 않는 방으로 보낸다 — `cheer_received`와 같은 함정이다.
   */
  it("challenge_dropped는 딥링크로 만들지 않는다", () => {
    expect(
      pushPayloadFor({
        type: "challenge_dropped",
        title: "t",
        body: "b",
        referenceId: CID,
      }).url,
    ).toBe("/challenge");
  });

  /** ⚠️ 열람창 카드는 홈에 있다. 딥링크를 붙이면 목적지가 바뀐다 */
  it("challenge_peek_unlocked는 홈 그대로", () => {
    expect(
      pushPayloadFor({
        type: "challenge_peek_unlocked",
        title: "t",
        body: "b",
        referenceId: CID,
      }).url,
    ).toBe("/home");
  });

  it("reference_id가 없으면 예전 그대로 /challenge", () => {
    expect(
      pushPayloadFor({ type: "challenge_cancelled", title: "t", body: "b" }).url,
    ).toBe("/challenge");
  });

  /** 세션 딥링크와 섞이지 않는다 */
  it("게시물 유형은 여전히 피드로 간다", () => {
    expect(
      pushPayloadFor({
        type: "comment_received",
        title: "t",
        body: "b",
        referenceId: CID,
      }).url,
    ).toBe(`/feed?session=${CID}`);
  });
});

/**
 * 0142 — 레벨업·진화 알림은 **그 운동 게시물**로 간다 (사용자 요청 2026-11-20).
 * 크루원이 받는 알림이라 내 정보 탭(`/profile`)으로 보내면 누가 무엇을 했는지 볼 곳이 없었다.
 */
describe("level_up — 레벨업·진화는 해당 피드 게시물로 (0142)", () => {
  const ID = "11111111-2222-3333-4444-555555555555";
  const level = (referenceId?: string | null) =>
    pushPayloadFor({ type: "level_up", title: "t", body: "b", referenceId }).url;

  it("게시물이 있으면 그 게시물로 간다 — 내 정보 탭이 아니다 (부정 확인)", () => {
    expect(level(ID)).toBe(`/feed?session=${ID}`);
    expect(level(ID)).not.toContain("/profile");
  });

  it("게시물이 없으면(0142 이전 알림 143건·비공개 운동) 피드 맨 위로 간다", () => {
    expect(level()).toBe("/feed");
    expect(level(null)).toBe("/feed");
  });

  it("기록 갱신(이전보다 좋아짐)도 같은 길이다 — 그 게시물로 간다", () => {
    expect(
      pushPayloadFor({ type: "record_beaten", title: "t", body: "b", referenceId: ID }).url,
    ).toBe(`/feed?session=${ID}`);
  });

  it("배지 알림은 그대로 내 정보 탭이다 — 레벨업만 바뀌었다", () => {
    expect(
      pushPayloadFor({ type: "badge_earned", title: "t", body: "b", referenceId: ID }).url,
    ).toBe("/profile");
  });
});

/**
 * 2026-12-08 — 갈 곳 표가 DB의 알림 유형을 **전부** 아는가.
 *
 * 예전 표는 `Record<string, string>`이라 빠진 유형이 에러 없이 `/home`으로 떨어졌다(콕 찌르기·
 * 아침 브리핑). 이제 표가 `NotificationRow["type"]` 전부를 요구하지만, **DB에 유형을 넣고 그 타입에
 * 안 더하면** 컴파일러도 모른다. 그래서 DB 제약의 원본(가장 나중 마이그레이션)을 직접 읽어 대조한다.
 */
describe("갈 곳 표 ↔ DB 알림 유형", () => {
  const dir = join(process.cwd(), "supabase", "migrations");
  const latest = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .filter((sql) => /add\s+constraint\s+notifications_type_check/i.test(sql))
    .at(-1);
  const body =
    latest?.match(/add\s+constraint\s+notifications_type_check\s+check\s*\(\s*type\s+in\s*\(([\s\S]*?)\)\s*\)/i)?.[1] ??
    "";
  const dbTypes = [...body.replace(/--[^\n]*/g, "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

  it("DB 제약에서 유형을 읽었다 (개수 가드 — 비면 아무것도 검사하지 않고 통과한다)", () => {
    expect(dbTypes.length).toBeGreaterThanOrEqual(26); // 0140 기준 26종
  });

  it("DB의 모든 유형에 목적지가 적혀 있다", () => {
    expect(dbTypes.filter((t) => !isKnownNotificationType(t))).toEqual([]);
  });

  it("표에 없는 유형은 앱이 죽지 않고 홈으로 간다", () => {
    expect(isKnownNotificationType("unknown_type")).toBe(false);
    expect(pushPayloadFor({ type: "unknown_type", title: "t", body: "b" }).url).toBe("/home");
  });
});

it("아직 운동 중인지 묻는 알림은 기록 탭의 질문 화면으로 간다 (0186)", () => {
  expect(pushPayloadFor({ type: "workout_check", title: "t", body: "b" }).url).toBe("/record?check=1");
});
