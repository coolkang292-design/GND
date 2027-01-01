import type { NotificationRow } from "@/lib/social";

/** DB `notifications_type_check`와 같은 목록 (`NotificationRow`가 원본) */
export type NotificationType = NotificationRow["type"];

export type PushPayload = {
  title: string;
  body: string;
  url: string;
};

/**
 * `reference_id`가 **챌린지 id**인 유형 (0088).
 *
 * 이 유형들만 `/challenge?open=<id>`로 보낸다. 챌린지를 여러 개 가진 사람에게
 * `/challenge`만 주면 `pickPrimaryRow`가 **대표 챌린지**를 고르므로,
 * 알림이 말한 그 방이 아니라 엉뚱한 방이 열린다.
 *
 * ⚠️⚠️ **`challenge_dropped`를 여기 넣지 마라.** 운영 데이터를 세어 보니
 * 그 유형의 `reference_id`는 **챌린지 id가 아니다**(3건 중 0건만 일치).
 * 넣으면 존재하지 않는 방으로 보낸다 — `cheer_received`와 같은 함정이다.
 *
 * ⚠️ `challenge_peek_unlocked`도 뺀다. 그건 목적지가 `/home`이다(열람 카드가
 * 거기 있다) — 딥링크를 붙이면 목적지가 바뀐다.
 */
const CHALLENGE_DEEP_LINK_TYPES = new Set([
  // 2026-12-08 — 순위 알림도 방 id를 싣는다(`api/challenge/rank-check` `reference_id: challengeId`).
  // 빠져 있어서 챌린지가 여러 개인 사람은 그 방이 아니라 목록(대표 방)으로 떨어졌다.
  // ⚠️ `rank_drop`은 넣지 않는다 — 목적지가 기록 탭의 추월 제안이다(아래 표).
  "rank_change",
  "challenge_started",
  "challenge_ended",
  "challenge_invite",
  "challenge_starting_soon",
  "challenge_cancelled", // 0088
  "challenge_joined", // 0088
]);

/**
 * `reference_id`가 **세션 id**인 유형 (0082).
 *
 * 이 유형들만 `/feed?session=<id>`로 보낸다. 나머지는 목적지가 유형만으로
 * 정해진다.
 *
 * ⚠️⚠️ **`cheer_received`를 여기 넣지 마라.** `send_cheer`는
 * `notify(..., c.id, ...)`로 **cheers 행 id**를 넘긴다 — 세션 id가 아니다.
 * 넣으면 존재하지 않는 게시물로 보내게 된다. 응원은 아래 `?cheer=`로 따로 보내고,
 * 피드가 그 응원 행에서 세션을 찾는다 (2026-11-29).
 *
 * `workout_started`는 세션 id다(운영 920/920 일치, 2026-11-29 실측). 진행 중 세션이라
 * 게시물이 아직 없을 수 있다 — 그 판단은 **누르는 순간 피드가** 한다(진행 중이면 응원 시트,
 * 끝났으면 게시물). 주소는 "무엇"만 말하고, "어떻게 보일지"는 화면이 정한다.
 */
const SESSION_DEEP_LINK_TYPES = new Set([
  "comment_received", // 0082
  "reaction_received",
  "record_beaten",
  "workout_started", // 2026-11-29
  // 0142 — 크루원의 레벨업·진화. `notify_progress`가 그 사건을 일으킨 운동 게시물의 id를 넣는다.
  // 그 게시물에 `progress_note`("⬆️ Lv.4 → Lv.5 레벨업")가 붙어 피드 카드에 보인다.
  // ⚠️ 0142 이전 알림 143건과 크루에게 안 보이는(비공개) 운동의 알림은 `reference_id`가 없다 →
  //    아래 `PUSH_URL_BY_TYPE.level_up`(/feed)으로 떨어진다.
  "level_up",
]);

/**
 * 알림 유형별 푸시 탭 이동 목적지 (설계 §3)
 *
 * ⚠️ 2026-12-08 — `Record<string, string>` → **모든 유형을 적어야 컴파일된다.** 예전엔 빠진 유형이
 *    에러 없이 `/home`으로 조용히 떨어졌다(콕 찌르기·아침 브리핑이 그랬다). 새 유형을 DB에 넣으면
 *    `NotificationRow["type"]`에 더하고 여기 목적지를 적는다. `push.test.ts`가 DB 제약(마이그레이션의
 *    `notifications_type_check`)과 이 표를 대조해, 타입만 빼먹은 경우도 잡는다.
 */
const PUSH_URL_BY_TYPE: Record<NotificationType, string> = {
  // 2026-12-08 — 예전엔 표에 없어 `/home`으로 떨어졌다. "오늘 운동 어때요?" → 바로 운동을 시작할 곳.
  poke: "/record",
  // 아침 브리핑은 홈 요약이 목적지다(`domain/briefing.ts` 주석). 예전과 같은 곳 — 이제 명시한다.
  morning_briefing: "/home",
  // 0011부터 유형만 있고 보내는 곳이 없다(운영 0건). 보내게 되면 그때 정한다 — 지금은 예전과 같은 곳.
  record_viewed: "/home",
  // 2026-11-29 — 둘 다 예전엔 표에 없어서 `/home`으로 떨어졌다. id가 있으면 아래에서 붙는다.
  workout_started: "/feed",
  cheer_received: "/feed",
  reaction_received: "/feed",
  record_beaten: "/feed",
  // 0082 — 댓글. reference_id가 있으면 아래에서 `?session=`이 붙는다.
  comment_received: "/feed",
  // ⚠️ **2026-08-14 정정: `/record` → `/profile`.** 옛 주석은 "배지 진열대가
  //    기록 탭 달력에 있다(2026-07-21)"였는데, 그 뒤 진열대가 `GrowthHub`로
  //    들어가면서 **내 정보 탭으로 옮겨졌다.** 라우팅만 안 따라와서, 알림은
  //    "내 정보에서 확인해 보세요"라고 말하면서 기록 탭으로 보내고 있었다.
  badge_earned: "/profile",
  // 크루의 레벨업·진화 (0029). ⚠️ 2026-11-20(0142): `/profile` → `/feed`. 이 알림은 **크루원**이 받는다 —
  // 내 정보 탭으로 보내면 누가 무엇을 했는지 볼 곳이 없었다. 게시물이 있으면 아래에서 `?session=`이 붙는다.
  level_up: "/feed",
  rank_change: "/challenge",
  challenge_started: "/challenge",
  challenge_ended: "/challenge",
  // 배포·업데이트 소식 → 새 소식 상세 (A)
  app_update: "/whats-new",
  // 크루 요청·수락 → 크루 화면 (0038). 요청은 받은함에서 바로 수락해야 하고,
  // 수락 알림은 새 크루원을 목록에서 확인하게 된다.
  crew_request: "/crew",
  crew_accepted: "/crew",
  // 챌린지 초대 → 챌린지 탭에서 수락·거절한다 (0044)
  challenge_invite: "/challenge",
  // 0052 — 새 신고는 관리자에게만 간다. 1단계에는 아직 /admin 신고 패널이 없어서
  // 알림 **본문에 신고 내용을 통째로** 싣는다(notify_bug_report_watchers). 그래서
  // 목적지가 어디든 읽는 데 지장이 없다. 2단계에서 /admin/reports로 바꾼다.
  bug_reported: "/admin",
  // 고쳐졌다는 소식은 신고자에게 간다. 무엇이 바뀌었는지는 새 소식에 적혀 있다.
  bug_fixed: "/whats-new",
  // 0054 — 5일 연속 달성으로 열린 2시간 열람창. 카드가 홈에 있다.
  // 창이 짧아서(2h) 목적지를 틀리면 도착 전에 닫힌다.
  challenge_peek_unlocked: "/home",
  // 0077 — 시작 예고·탈락 통보. 둘 다 챌린지 탭에서 할 일이 있다
  // (목표 세우기 / 다음 챌린지 찾기).
  challenge_starting_soon: "/challenge",
  challenge_dropped: "/challenge",
  // 0088 — 방장이 취소 · 공개 모집에 새 참가자. 아래에서 `?open=`이 붙는다.
  challenge_cancelled: "/challenge",
  challenge_joined: "/challenge",
  // 0177 — 참가자 11명 이상인 방의 하루 모음. 그 방의 활동 목록을 보러 간다.
  challenge_daily_digest: "/challenge",
  // 2026-08-16 — 계획 없는 날 제안. 기록 탭이 `?suggest`를 읽어 종목을 담고
  // 주소에서 지운다(`record/page.tsx`). 값 자체엔 의미가 없다 — 존재 플래그다.
  workout_suggestion: "/record?suggest=1",
  // 2026-11-15 — 챌린지 순위가 **내려간** 사람. 기록 탭이 `?suggest=overtake`를 읽고,
  // 오늘 계획이 없을 때만 추월 제안 운동을 담는다(계획이 있으면 아무것도 안 담는다).
  rank_drop: "/record?suggest=overtake",
};

/** 그 방의 피드 칸. `sessionId`가 있으면 그 운동을 맨 위에 강조한다 (2027-01-01). */
export function challengeActivityUrl(challengeId: string, sessionId?: string): string {
  return `/challenge?open=${challengeId}&tab=feed${sessionId ? `&workout=${sessionId}` : ""}`;
}

/** 앱보다 DB에 먼저 생긴 새 유형(배포 전 마이그레이션) — 표에 없으면 여기로 간다 */
const DEFAULT_PUSH_URL = "/home";

/** 표에 적힌 유형인가. 표 밖 유형도 앱이 죽지 않게 받아서 홈으로 보낸다. */
export function isKnownNotificationType(type: string): type is NotificationType {
  return Object.prototype.hasOwnProperty.call(PUSH_URL_BY_TYPE, type);
}

// 저장 시점에서 이 시간이 지난 알림은 푸시하지 않는다(재전송·지연 방어).
const PUSH_FRESH_WINDOW_MS = 10 * 60 * 1000;

export function pushPayloadFor(notification: {
  type: string;
  title: string | null;
  body: string | null;
  /**
   * `notifications.reference_id` (0082). 넘기면 게시물 딥링크가 붙는다.
   *
   * 선택 인자인 이유 — 안 넘기면 예전과 똑같이 유형별 고정 주소로 떨어진다.
   * 호출부(알림함·푸시 라우트)를 한 번에 다 고치지 않아도 안전하다.
   */
  referenceId?: string | null;
}): PushPayload {
  const base = isKnownNotificationType(notification.type)
    ? PUSH_URL_BY_TYPE[notification.type]
    : DEFAULT_PUSH_URL;
  let deepLink = base;
  if (notification.referenceId) {
    if (SESSION_DEEP_LINK_TYPES.has(notification.type)) {
      deepLink = `/feed?session=${notification.referenceId}`;
    } else if (CHALLENGE_DEEP_LINK_TYPES.has(notification.type)) {
      deepLink = `/challenge?open=${notification.referenceId}`;
    } else if (notification.type === "challenge_daily_digest") {
      // 0177 — "누가 했는지 보러 갈까요?"의 답은 그 방의 피드 칸에 있다. 방만 열면 랭킹 칸이 뜬다.
      deepLink = challengeActivityUrl(notification.referenceId);
    } else if (notification.type === "cheer_received") {
      // 응원 행 id — 세션 id가 아니다. 피드가 `cheers`에서 세션을 찾는다(받는 사람은 그 행을 읽을 수 있다).
      // 아직 운동 중이면 기록 탭(지금 하는 운동)으로, 끝났으면 내 게시물로 간다.
      deepLink = `/feed?cheer=${notification.referenceId}`;
    }
  }

  return {
    title: notification.title || "GND",
    body: notification.body ?? "",
    url: deepLink,
  };
}

export function shouldDispatchPush(input: {
  createdAt: Date;
  pushedAt: Date | null;
  now: Date;
}): boolean {
  if (input.pushedAt !== null) return false;
  return input.now.getTime() - input.createdAt.getTime() <= PUSH_FRESH_WINDOW_MS;
}
