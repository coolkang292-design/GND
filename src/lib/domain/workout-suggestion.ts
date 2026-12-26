/**
 * 계획 없는 날의 운동 제안 — 분기와 문구 (2026-08-16).
 *
 * 설계: `docs/superpowers/specs/2026-08-16-empty-day-workout-suggestion-design.md`
 *
 * ⚠️⚠️ **이 모듈은 브리핑 라우트(서버)와 기록 탭(화면)이 같이 쓴다.**
 * `viewing-pass.ts`가 서버 규칙과 갈려서 `peek-reset-check.mjs`라는 감시
 * 스크립트를 낳았는데, 여기는 양쪽 다 TypeScript라 애초에 한 벌로 둘 수 있다.
 *
 * ⚠️ I/O를 하지 않는다. "무엇을 제안할까"만 정하고 조회는 부르는 쪽이 한다.
 */

import { pickByDay } from "./streak-messages";

/** 무엇을 제안하는가 */
export type SuggestionKind = "walk" | "repeat" | "interval";

/**
 * 새 사용자에게 걷기를 권하는 창(일). 이 뒤로도 기록이 없으면 **조용해진다.**
 *
 * ⚠️ 이 창을 지우거나 늘리기 전에 생각하라. 창이 없으면 기록 0건인 계정 전부가
 * 매일 알림을 받는다 — 가입만 하고 잊은 사람에게 영원히 가는 알림은 차단이나
 * 앱 삭제로 이어진다.
 */
export const NEW_USER_GRACE_DAYS = 7;

/**
 * `"YYYY-MM-DD"` 두 날짜의 차이(일).
 *
 * ⚠️ `Date.parse`를 쓰되 **양쪽 모두 `T00:00:00Z`로 못 박는다.** 기기 타임존이
 *    끼어들 자리를 없애려는 것이다. `Z`를 빼지 마라 — `"2026-08-16T00:00:00"`처럼
 *    **시각은 있는데 오프셋이 없는** 문자열은 기기 지역시로 읽혀서, KST 기기에서는
 *    `2026-08-15T15:00:00Z`가 되어 하루가 밀린다.
 *
 *    (날짜만 있는 `"2026-08-16"`은 명세상 이미 UTC라 그 자체로는 안 밀린다.
 *     여기서 위험한 건 `Z` 없는 **시각 붙은** 형태다 — 반례를 헷갈리지 마라.)
 */
function daysBetween(fromDayKey: string, toDayKey: string): number {
  const ms =
    Date.parse(`${toDayKey}T00:00:00Z`) - Date.parse(`${fromDayKey}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * 오늘 무엇을 제안할까. 제안할 것이 없으면 `null`.
 *
 * ⚠️ **종목을 반환하지 않는다.** `kind`만 돌려주고 무엇을 담을지는 화면이 정한다.
 *    서버가 종목까지 실어 보내면, 알림이 저장된 뒤 사용자가 운동을 하나 더 해도
 *    옛 제안이 그대로 온다.
 *
 * ⚠️ **입력에 `completedCount`를 쓰지 마라.** 화면은 완료 수를 모르고
 *    `hasHistory` 1비트만 갖고 있다(`record/page.tsx`의 `hasHistory`). 수를
 *    요구하면 화면이 새 질의를 하게 되고, 그 질의가 서버와 미묘하게 갈리는 순간
 *    **알림은 걷기를 말하는데 화면은 지난 운동을 담는다.**
 */
export function pickSuggestionKind(input: {
  hasPlanToday: boolean;
  didWorkoutToday: boolean;
  hasHistory: boolean;
  lastSessionWasInterval: boolean;
  isInActiveChallenge: boolean;
  /** 진행 중인 챌린지에 함께 모으는 방(걷기·달리기 거리)이 있는가 (0169) */
  isInTogetherChallenge?: boolean;
  signedUpDayKey: string;
  todayKey: string;
}): SuggestionKind | null {
  if (input.hasPlanToday) return null;
  if (input.didWorkoutToday) return null;

  if (!input.hasHistory) {
    // 되살릴 지난 운동이 없다. 챌린지 참가자는 창과 무관하게 인터벌로 보낸다 —
    // 이미 하겠다고 손 든 사람이라 "조용해지는" 규칙의 대상이 아니다.
    // 함께 모으는 방은 걷기·달리기 거리만 센다 — 인터벌을 권하면 0km가 쌓인다 (0169)
    if (input.isInTogetherChallenge) return "walk";
    if (input.isInActiveChallenge) return "interval";
    return daysBetween(input.signedUpDayKey, input.todayKey) <
      NEW_USER_GRACE_DAYS
      ? "walk"
      : null;
  }

  // 지난 세션이 인터벌이면 주 제안이 인터벌이다 — 아니면 주·보조가 같은 것 둘이 된다.
  if (input.lastSessionWasInterval) return "interval";
  return "repeat";
}

/**
 * 재료가 **다 왔을 때만** 제안한다 (2026-08-16).
 *
 * ⚠️⚠️ 이 함수가 있는 이유는 실제로 당했기 때문이다. 화면의 재료는 서로 다른
 *    질의에서 **시차를 두고** 도착한다 — `hasHistory`가 먼저 오고
 *    `lastSessionWasInterval`은 그 뒤에 온다. 그 사이의 순간값으로 계산하면
 *    마지막 운동이 인터벌인 사람에게 `"repeat"`이 나오고, 그 값이 `?suggest`
 *    경로에 그대로 소비돼 **인터벌 세션이 목록에 담긴다**(음원도 코스도 없는
 *    맨몸 4개). 2026-08-16 개발 서버 확인에서 실제로 이 경로로 들어왔다.
 *
 * ⚠️ `ready`는 "질의가 끝났다"가 아니라 **"세 값이 다 세워졌다"**를 뜻한다.
 *    실패하면 `false`로 남긴다 — 못 읽었으면 틀린 제안을 하느니 아무 말도 안 한다.
 */
export function pickSuggestionKindWhenReady(
  ready: boolean,
  input: Parameters<typeof pickSuggestionKind>[0],
): SuggestionKind | null {
  return ready ? pickSuggestionKind(input) : null;
}

/**
 * 푸시의 `?suggest` 표식을 **지금 써도 되는가** (2026-08-16).
 *
 * ⚠️⚠️ 표식을 읽는 일과 쓰는 일은 **다른 순간에 일어난다.** 마운트 첫 렌더의
 *    제안은 항상 `null`이다(재료가 아직 안 옴). 그때 표식을 소비해 버리면
 *    제안이 정해진 뒤에는 쓸 표식이 없어 **알림을 눌러도 아무것도 안 담긴다.**
 *    그래서 화면은 표식을 즉시 주소에서 지우되 `requested`로 들고 있다가,
 *    이 함수가 참을 줄 때 비로소 쓴다.
 *
 * ⚠️ `draftExerciseCount`·`workoutStarted` 가드는 기존 자동 담기와 **같은 규칙**이다 —
 *    사용자가 만든 상태를 덮지 않는다.
 */
export function shouldApplySuggestion(input: {
  requested: boolean;
  consumed: boolean;
  kind: SuggestionKind | null;
  draftExerciseCount: number;
  workoutStarted: boolean;
}): boolean {
  if (!input.requested || input.consumed) return false;
  if (input.kind === null) return false;
  if (input.draftExerciseCount > 0) return false;
  if (input.workoutStarted) return false;
  return true;
}

/**
 * 주 제안에 딸리는 보조 제안. 없으면 `null`.
 *
 * ⚠️ 보조 버튼은 주 버튼과 **하는 일이 다르다** — 주 제안은 목록에 담고,
 * 인터벌은 4분 시트를 연다. `recommended-picker.tsx`의 `interval` 칸이 같은
 * 함정을 겪었다(담기만 하면 3세트 10회짜리 일반 운동이 되어 버린다). 그래서
 * 화면 문구도 `담기`가 아니라 **`시작`** 이어야 한다.
 */
export function secondaryKind(primary: SuggestionKind): SuggestionKind | null {
  return primary === "repeat" ? "interval" : null;
}

/**
 * 순위가 **내려간** 사람의 알림(`rank_drop`)을 눌렀을 때 무엇을 담을까 (2026-11-15).
 *
 * `base`는 화면이 평소처럼 계산한 `pickSuggestionKind` 결과다 — 이 함수는 그 위에
 * **종류만 바꿀 수 있고, 제안 여부는 바꾸지 못한다.**
 *
 * ⚠️⚠️ **`base`가 `null`이면 `null`이다.** 오늘 계획이 있거나(`hasPlanToday`) 이미 운동한
 *    사람에게는 세팅하지 않는다(사용자 결정). 이 함수가 그 가드를 우회하면 계획을
 *    덮어쓰는 사고가 난다 — 그래서 목표 종류만 보고 새로 제안을 만들지 않는다.
 *
 * 목표 → 담는 것 (1차):
 *   · `tabata_count`        → 4분 인터벌 시트
 *   · `cardio_*`            → 걷기(유산소 종목)
 *   · 그 외                  → `base` 그대로 (지난 운동 등)
 * 목표량(예: 4km)을 세트에 미리 채우는 것은 2차다.
 *
 * ⚠️ 서버가 종목을 싣지 않는다 — 목표 **종류**만 받는다. 종목까지 싣으면 알림이
 *    저장된 뒤 사용자가 운동을 하나 더 해도 옛 제안이 그대로 온다(위 `pickSuggestionKind`).
 */
export function overtakeSuggestionKind(
  base: SuggestionKind | null,
  goalType: string | null,
): SuggestionKind | null {
  if (base === null) return null;
  if (goalType === "tabata_count") return "interval";
  if (
    goalType === "cardio_distance" ||
    goalType === "cardio_time" ||
    goalType === "cardio_days"
  ) {
    return "walk";
  }
  return base;
}

export type SuggestionCopy = { title: string; body: string };

/**
 * 공통 철학문 — **이 기능의 존재 이유다** (사용자 지시 2026-08-16).
 *
 * "오래 하는 게 중요한 게 아니라 하루라도 빼먹지 않는 게 중요하다."
 * 알림 본문과 화면 카드가 **같은 말**을 하도록 한 곳에 둔다.
 */
// ⚠️ `readonly`를 붙이지 마라. `pickByDay<T>(variants: T[], …)`가 **가변 배열**을
//    받는다(`streak-messages.ts:118` 실측). `readonly string[]`을 넘기면
//    `Argument of type 'readonly string[]' is not assignable to 'string[]'`로 막힌다.
export const SUGGESTION_PHILOSOPHY: string[] = [
  "오래 하는 것보다, 하루도 빼먹지 않는 게 중요해요",
  "길게 못 해도 괜찮아요 · 안 빼먹는 게 이겨요",
];

const WALK_TITLES: string[] = [
  "🚶 오늘은 10분 걷기부터",
  "🚶 딱 10분만 걸어볼까요?",
  "🚶 오늘의 한 걸음, 10분",
];

const INTERVAL_TITLES: string[] = [
  "⏱️ 딱 4분만 해볼까요?",
  "⏱️ 4분이면 충분해요",
  "⏱️ 오늘은 4분 인터벌 어때요?",
];

const REPEAT_TITLES: ((streak: number) => string)[] = [
  (n) => `🔥 ${n}일째 — 오늘이 아직 비어 있어요`,
  (n) => `🔥 ${n}일 이어왔어요, 오늘도 한 번?`,
  (n) => `🔥 오늘만 채우면 ${n + 1}일`,
];

/**
 * 스트릭이 **끊긴** 사람의 제목 (2026-08-16).
 *
 * ⚠️⚠️ `currentStreak`는 연속이 끊기면 **0**을 돌려준다(`streak.ts:42`). 그대로
 *    `REPEAT_TITLES`에 넣으면 `🔥 0일째` · `🔥 0일 이어왔어요`가 나간다 —
 *    **하필 재참여가 가장 필요한 사람에게** 말이 안 되는 문구다.
 *
 * ⚠️ 없는 연속을 숫자로 말하지 않는다. `streak-messages.ts` 머리주석이 같은
 *    규칙을 적어 두고 있다: 소멸 단계는 새 출발 효과를 쓰고, *"사실을 넘지 마라.
 *    화면이 거짓말하는 순간 다음 경고도 안 믿는다."*
 */
const REPEAT_RESTART_TITLES: string[] = [
  "🔥 오늘, 다시 시작해볼까요?",
  "🔥 지난번 그 운동부터 다시",
  "🔥 오늘 한 번이면 다시 1일",
];

const REPEAT_BODY = "지난번 그대로 담아 뒀어요 · 시간 없으면 4분만이라도";

/**
 * 알림과 화면 카드가 **같이 쓰는** 문구.
 *
 * ⚠️ 문구를 kind마다 하나로 고정하지 마라. 계획 없는 날이 이어지면 이 알림이
 * 매일 오는데, 같은 말이 반복되면 잔소리가 된다. 기존 브리핑이 `pickByDay`로
 * 이미 돌고 있어서(`briefing.ts`), 고정하면 **기존보다 후퇴**한다.
 *
 * ⚠️ 랜덤이 아니라 **날짜 기반 결정적 로테이션**이다. 렌더 중 랜덤은
 * 하이드레이션 불일치와 "재렌더마다 문구가 바뀜"을 만든다 —
 * `streak-messages.ts` 머리주석이 같은 이유를 적어 두고 있다.
 */
export function suggestionCopy(
  kind: SuggestionKind,
  todayKey: string,
  streak: number,
): SuggestionCopy {
  if (kind === "repeat") {
    return {
      // ⚠️ 스트릭 0은 **끊긴 상태**다. 숫자를 말하지 않는 쪽으로 간다 —
      //    위 `REPEAT_RESTART_TITLES` 주석 참조.
      title:
        streak > 0
          ? pickByDay(REPEAT_TITLES, todayKey)(streak)
          : pickByDay(REPEAT_RESTART_TITLES, todayKey),
      body: REPEAT_BODY,
    };
  }
  return {
    title: pickByDay(kind === "walk" ? WALK_TITLES : INTERVAL_TITLES, todayKey),
    body: pickByDay(SUGGESTION_PHILOSOPHY, todayKey),
  };
}
