import {
  EMPTY_STATS,
  buildParticipantInput,
  foldPeriodStats,
  type PeriodSessionRow,
} from "@/lib/challenge";
import { rowsWithinPace } from "@/lib/domain/challenge-pace";
import { inclusiveDays } from "@/lib/domain/challenge-time";
import { scoreParticipant } from "@/lib/domain/goal-score";
import { dayKey, DEFAULT_TIMEZONE } from "@/lib/domain/time";
import type { Challenge, UserGoal } from "@/lib/types";

/**
 * 공동 목표(0166) · 기부형(0165) 챌린지 계산 (2026-12-23 — 리부트랩 30일 기부 챌린지에서 시작).
 *
 * 공동 목표 = 걷기·달리기 거리를 다 같이 모으는 방. 기부 방은 거기에 1km당 금액이 붙은 것이다.
 * ⚠️ 방장: 공동 목표 방에서는 함께 달리는 한 사람이라 센다. 기부 방에서는 운영자라 뺀다.
 * ⚠️ **여기 숫자는 실제로 낼 돈의 근거다.** 참가자 카드와 방장 정산표가 다른 값을 말하면 안 되므로
 *    거리 합계는 `donationDistances` 한 곳에서만 만든다.
 * ⚠️ 거리 규칙을 새로 쓰지 않는다 — `foldPeriodStats`의 `cardioDistanceKm`(걷기·달리기만, 싸이클 제외).
 *    페이스 기준이 있는 방(0172)은 세기 전에 `rowsWithinPace`로 걸러 낸다.
 * ⚠️ 날짜는 보는 사람의 시간대가 아니라 **언제나 서울**이다. 사람마다 합계가 달라지면 안 된다.
 */

type DonationFields = Pick<
  Challenge,
  "goal_style" | "donation_enabled" | "donation_per_km" | "community_goal_km" | "donation_sponsor" | "pace_limit_seconds"
>;
type DonationChallenge = DonationFields & Pick<Challenge, "start_date" | "end_date">;

export type DonationParticipant = { user_id: string; role: "host" | "member"; status: string };

/** perKm이 null이면 기부 없는 공동 목표 방이다 — 금액을 말하지 않는다 */
/** goalKm이 null이면 목표 없이 모은 거리만 보여 주는 방이다 (0168) — 목표·남은 거리·달성률을 말하지 않는다 */
/** paceLimit이 있으면 1km당 그 초까지의 달리기만 센다 (0172) */
export type DonationTerms = {
  perKm: number | null;
  goalKm: number | null;
  sponsor: string | null;
  paceLimit: number | null;
};

export type DonationSummary = {
  totalKm: number;
  /** 오늘(서울) 거리. 기간 밖이면 0 */
  todayKm: number;
  /** 기부 방이 아니면 null */
  estimatedWon: number | null;
  participantCount: number;
  /** 목표 없는 방이면 null (0168) */
  goalKm: number | null;
  /** 100을 넘을 수 있다. 버림이다 — 99.6%를 "100% 달성"이라고 하지 않는다. 목표가 없으면 null */
  goalRatePct: number | null;
  /** 내가 대상 참가자가 아니면(방장 등) null */
  myKm: number | null;
  mySharePct: number;
  /** 내가 달린 날 — 걷기·달리기 거리가 있는 서울 날짜 수. 대상 참가자가 아니면 null (0169) */
  myRunDays: number | null;
  /** 내가 달린 날마다의 거리(`2027-01-05` → 5.2) — 도장 달력의 재료. `myRunDays`와 같은 곳에서 나온다 */
  myDailyKm: ReadonlyMap<string, number>;
  /** 챌린지 전체 날짜 수 */
  totalDays: number;
};

export type DonationExportRow = {
  userId: string;
  nickname: string;
  totalKm: number;
  /** 걷기·달리기 거리가 있는 날 수 (0169) */
  runDays: number;
  proofDays: number;
  goalCount: number;
  achievedGoalCount: number;
  achievementPct: number;
  goalAchieved: "달성" | "미달성" | "목표 없음";
  /** 하루에 가장 많이 적은 거리 — 오타를 찾는 재료 */
  maxDayKm: number;
  needsCheck: boolean;
};

/**
 * 하루 거리가 이 이상이면 방장 표에 "확인 필요"를 붙인다. 막지는 않는다 — 울트라러너도 있다.
 * 거리는 손으로 적고(5.2 → 52) 끝낸 운동을 고치는 화면이 없어서, 정산 전에 사람이 봐야 한다.
 */
export const DONATION_CHECK_DAY_KM = 50;

/** 거리(0.1km 단위). 저장 단위가 m라서 m로 맞춘 뒤 반올림해 소수 오차를 없앤다 */
function round1(km: number): number {
  return Math.round(Math.round(km * 1000) / 100) / 10;
}

/** 겨루지 않고 함께 모으는 방인가 — 기부 방은 언제나 그렇다 */
export function isTogetherChallenge(
  c: Pick<Challenge, "goal_style" | "donation_enabled">,
): boolean {
  return c.goal_style === "together" || c.donation_enabled === true;
}

/** 공동 목표·기부 조건. 경쟁 방은 null — 부르는 쪽은 null이면 아무것도 그리지 않는다 */
export function donationTerms(challenge: DonationFields): DonationTerms | null {
  if (!isTogetherChallenge(challenge)) return null;
  return {
    perKm: challenge.donation_enabled ? (challenge.donation_per_km ?? 100) : null,
    // ⚠️ 없는 목표를 2000으로 지어내지 않는다 — NULL은 "정하지 않음"이다 (0168)
    goalKm: challenge.community_goal_km == null ? null : Number(challenge.community_goal_km),
    sponsor: challenge.donation_sponsor ?? null,
    paceLimit: challenge.pace_limit_seconds ?? null,
  };
}

/** 대상 참가자 — 기부 방은 Creator Studio의 참여자 수(`buildCreatorSnapshot`)와 같이 방장을 뺀다 */
function donationMemberIds(
  challenge: DonationFields,
  participants: readonly DonationParticipant[],
): string[] {
  return participants
    .filter((p) => p.status === "joined" && !(challenge.donation_enabled && p.role === "host"))
    .map((p) => p.user_id);
}

/**
 * 사람별 거리와 합계. 합계는 **사람별 0.1km 값의 합**이다 — 방장이 엑셀에서 더해도
 * 카드의 숫자가 그대로 나온다.
 */
function donationDistances(input: {
  challenge: DonationChallenge;
  rows: readonly PeriodSessionRow[];
  memberIds: readonly string[];
}) {
  const { start_date: start, end_date: end } = input.challenge;
  // 인증 일수·목표는 모든 기록으로, 거리는 페이스 기준에 맞는 기록으로만 센다
  const stats = foldPeriodStats([...input.rows], start, end, DEFAULT_TIMEZONE);
  const limit = input.challenge.pace_limit_seconds;
  const counted =
    limit == null
      ? stats
      : foldPeriodStats([...rowsWithinPace(input.rows, limit)], start, end, DEFAULT_TIMEZONE);
  const kmOf = new Map(
    input.memberIds.map((id) => [id, round1(counted.get(id)?.cardioDistanceKm ?? 0)]),
  );
  const totalKm = round1([...kmOf.values()].reduce((a, b) => a + b, 0));
  return { stats, kmOf, totalKm };
}

/**
 * 사람별 · 서울 날짜별 거리(0.1km). 달린 날 수와 하루 최대 거리가 여기서 나온다.
 * ⚠️ 0km인 날은 넣지 않는다 — 웨이트만 한 날이나 거리를 안 적은 날은 "달린 날"이 아니다.
 */
function dailyDistances(
  challenge: DonationChallenge,
  rows: readonly PeriodSessionRow[],
): Map<string, Map<string, number>> {
  const byDay = new Map<string, PeriodSessionRow[]>();
  for (const row of rowsWithinPace(rows, challenge.pace_limit_seconds)) {
    const key = dayKey(new Date(row.completedAt), DEFAULT_TIMEZONE);
    byDay.set(key, [...(byDay.get(key) ?? []), row]);
  }
  const out = new Map<string, Map<string, number>>();
  for (const [day, dayRows] of byDay) {
    const stats = foldPeriodStats(dayRows, challenge.start_date, challenge.end_date, DEFAULT_TIMEZONE);
    for (const [id, s] of stats) {
      const km = round1(s.cardioDistanceKm);
      if (km <= 0) continue;
      out.set(id, (out.get(id) ?? new Map<string, number>()).set(day, km));
    }
  }
  return out;
}

export function buildDonationSummary(input: {
  challenge: DonationChallenge;
  rows: readonly PeriodSessionRow[];
  participants: readonly DonationParticipant[];
  myUserId: string;
  /** 서울 기준 오늘 */
  todayKey: string;
}): DonationSummary | null {
  const terms = donationTerms(input.challenge);
  if (!terms) return null;
  const memberIds = donationMemberIds(input.challenge, input.participants);
  const { kmOf, totalKm } = donationDistances({ ...input, memberIds });
  const todayRows = input.rows.filter(
    (r) => dayKey(new Date(r.completedAt), DEFAULT_TIMEZONE) === input.todayKey,
  );
  const today = donationDistances({ ...input, rows: todayRows, memberIds });
  const myKm = kmOf.get(input.myUserId) ?? null;
  const myDailyKm: ReadonlyMap<string, number> =
    (myKm === null ? null : dailyDistances(input.challenge, input.rows).get(input.myUserId)) ?? new Map();
  return {
    totalKm,
    todayKm: today.totalKm,
    estimatedWon: terms.perKm === null ? null : Math.round(totalKm * terms.perKm),
    participantCount: memberIds.length,
    goalKm: terms.goalKm,
    goalRatePct: terms.goalKm ? Math.floor((totalKm / terms.goalKm) * 100 + 1e-9) : null,
    myKm,
    mySharePct: myKm !== null && totalKm > 0 ? (myKm / totalKm) * 100 : 0,
    myRunDays: myKm === null ? null : myDailyKm.size,
    myDailyKm,
    totalDays: inclusiveDays(input.challenge.start_date, input.challenge.end_date),
  };
}

export type DonationRankEntry = {
  userId: string;
  /** 같은 거리는 같은 순위 (1, 2, 2, 4) */
  rank: number;
  km: number;
  /** 기부 방이 아니면 null */
  won: number | null;
  sharePct: number;
  /** 달린 날 수 (0169) */
  runDays: number;
};

export type DonationRanking = {
  /** 거리를 보탠 사람만, 많은 순 */
  entries: DonationRankEntry[];
  /** 아직 0km인 사람 수 — 이름을 줄 세우지 않는다 */
  idleCount: number;
  /** 내 거리. 대상 참가자가 아니면(방장 등) null */
  mineKm: number | null;
  /** 바로 위 사람까지 남은 거리. 1위거나 아직 0km면 null */
  gapKm: number | null;
};

/** 기부 기여 순위 — 카드·정산표와 같은 거리로 만든다. 꺼진 챌린지는 null */
export function buildDonationRanking(input: {
  challenge: DonationChallenge;
  rows: readonly PeriodSessionRow[];
  participants: readonly DonationParticipant[];
  myUserId: string;
}): DonationRanking | null {
  const terms = donationTerms(input.challenge);
  if (!terms) return null;
  const memberIds = donationMemberIds(input.challenge, input.participants);
  const { kmOf, totalKm } = donationDistances({ ...input, memberIds });
  const daily = dailyDistances(input.challenge, input.rows);
  const moved = [...kmOf].filter(([, km]) => km > 0).sort((a, b) => b[1] - a[1]);
  const entries = moved.map(([userId, km]) => ({
    userId,
    rank: moved.findIndex(([, other]) => other === km) + 1,
    km,
    won: terms.perKm === null ? null : Math.round(km * terms.perKm),
    sharePct: (km / totalKm) * 100,
    runDays: daily.get(userId)?.size ?? 0,
  }));
  const mineKm = kmOf.get(input.myUserId) ?? null;
  const above = mineKm ? moved.filter(([, km]) => km > mineKm).at(-1) : undefined;
  return {
    entries,
    idleCount: memberIds.length - moved.length,
    mineKm,
    gapKm: above && mineKm !== null ? round1(above[1] - mineKm) : null,
  };
}

/** 방장 정산표 — 참가자 1명당 한 줄, 거리 많은 순 → 닉네임 순 */
export function buildDonationExportRows(input: {
  challenge: DonationChallenge;
  participants: readonly DonationParticipant[];
  profiles: readonly { id: string; nickname: string }[];
  goals: readonly UserGoal[];
  rows: readonly PeriodSessionRow[];
}): DonationExportRow[] {
  const { challenge } = input;
  const memberIds = donationMemberIds(input.challenge, input.participants);
  const { stats, kmOf } = donationDistances({ challenge, rows: input.rows, memberIds });
  const daily = dailyDistances(challenge, input.rows);
  const nicknameOf = new Map(input.profiles.map((p) => [p.id, p.nickname]));
  const periodDays = inclusiveDays(challenge.start_date, challenge.end_date);

  return memberIds
    .map((userId): DonationExportRow => {
      const goals = input.goals.filter((g) => g.user_id === userId);
      const mine = stats.get(userId) ?? EMPTY_STATS;
      const score = scoreParticipant(
        buildParticipantInput({ userId, goals, stats: mine, periodDays }),
      );
      const myDays = daily.get(userId);
      const maxDayKm = Math.max(0, ...(myDays?.values() ?? []));
      return {
        userId,
        nickname: nicknameOf.get(userId) ?? "참가자",
        totalKm: kmOf.get(userId) ?? 0,
        runDays: myDays?.size ?? 0,
        proofDays: mine.workoutDays,
        goalCount: goals.length,
        achievedGoalCount: score.completedGoalCount,
        achievementPct: goals.length > 0 ? Math.round(score.achievement) : 0,
        goalAchieved:
          goals.length === 0
            ? "목표 없음"
            : score.completedGoalCount === goals.length
              ? "달성"
              : "미달성",
        maxDayKm,
        needsCheck: maxDayKm >= DONATION_CHECK_DAY_KM,
      };
    })
    .sort((a, b) => b.totalKm - a.totalKm || a.nickname.localeCompare(b.nickname, "ko"));
}

export function formatKm(n: number): string {
  return n.toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatWon(n: number): string {
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
}

const CSV_HEADER = [
  "닉네임",
  "걷기·달리기 거리(km)",
  "달린 날",
  "인증 일수",
  "목표 수",
  "달성 목표 수",
  "달성률(%)",
  "목표 달성 여부",
  "하루 최대(km)",
  "확인 필요",
];

function csvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  // 닉네임은 사용자가 적은 글이다. 엑셀이 수식으로 실행하지 않게 작은따옴표를 붙인다
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** 정산용 CSV. 엑셀 한글 표시(BOM)는 내려받는 쪽이 붙인다 */
export function toDonationCsv(
  rows: readonly DonationExportRow[],
  summary: Pick<DonationSummary, "totalKm" | "estimatedWon">,
): string {
  const lines: (string | number)[][] = [
    CSV_HEADER,
    ...rows.map((r) => [
      r.nickname,
      r.totalKm,
      r.runDays,
      r.proofDays,
      r.goalCount,
      r.achievedGoalCount,
      r.achievementPct,
      r.goalAchieved,
      r.maxDayKm,
      r.needsCheck ? "확인 필요" : "",
    ]),
    [],
    ["합계 거리(km)", summary.totalKm],
    ["예상 기부금(원)", summary.estimatedWon ?? 0],
  ];
  return lines.map((cells) => cells.map(csvCell).join(",")).join("\r\n");
}
