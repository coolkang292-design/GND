import type { ExerciseType } from "@/lib/types";

import { isPaceExercise, paceSecondsPerKm } from "./cardio-pace";
import { PACE_GAIN_SECONDS, PACE_MIN_KM } from "./record-beaten";
import { formatDurationAmount } from "./set-timer";
import { STREAK_EXPIRY_DAYS } from "./streak";
import { dayKey } from "./time";
import { praiseHash } from "./workout-recap";

/**
 * 운동이 끝난 뒤의 **내 지난 기록에 근거한 칭찬** (2026-12-30 사용자 지시).
 * 설계와 연구 근거: docs/superpowers/specs/2026-12-30-specific-praise-design.md
 *
 * 문구를 고치거나 더할 때 지킬 것 (Henderlong & Lepper 2002, Deci 외 1999):
 * ⚠️ 사실만 — 기록으로 확인되지 않으면 그 칭찬을 빼라. 이력이 잘렸으면 "가장"·"처음"·"N번째"를 말하지 않는다.
 * ⚠️ 비교는 **지난 나**하고만 — 크루·평균과 견주지 않는다. 줄어든 기록은 꺼내지 않는다.
 * ⚠️ 재능·몸이 아니라 **해 온 행동과 선택**을 말한다 ("타고났어요" ✗).
 * ⚠️ 시키지 않는다 — "다음엔 더", "계속 해야 해요" ✗.
 */
export type Praise = {
  /** 기록에서 나온 사실 */
  fact: string;
  /** 그 사실을 만든 행동 */
  effort: string;
};

/** 운동이 끝난 화면에 건넬 말 한 묶음 */
export type PraiseNote = {
  /** 부를 이름. 못 읽었으면 null — 이름 없이 말한다 */
  nickname: string | null;
  /** 비었으면 공통 문구를 쓴다 */
  praises: readonly Praise[];
};

export type PraiseSet = {
  weightKg: number;
  reps: number;
  distanceKm: number;
  durationSec: number;
};

export type PraiseExercise = {
  name: string;
  exerciseType: ExerciseType;
  measure: "reps" | "time" | null;
  /** **완료한 세트만** */
  sets: PraiseSet[];
};

export type PastExercise = PraiseExercise & {
  sessionId: string;
  completedAtMs: number;
  /** 인터벌 블록 — 횟수가 라운드 수라 양은 비교하지 않고, "해 봤다"로만 센다 */
  intervalBlock: boolean;
};

export type PraiseHistory = {
  /** 이번 운동을 뺀 완료 시각 */
  completedAtMs: number[];
  /** 오늘 한 종목들의 지난 기록 */
  exercises: PastExercise[];
  /** 한 번에 받을 수 있는 양을 넘겨 옛 기록이 잘렸다 */
  truncated: boolean;
};

const MAX_PRAISES = 3;
const NAME_MAX = 12;
/** 이만큼 쉬었으면 날수를 세어 주지 않는다 — 칭찬이 아니라 지적으로 읽힌다 */
const LONG_BREAK_DAYS = 30;
/** 최근 2주에 이만큼 나왔으면 꾸준한 것이다 */
const STEADY_DAYS = 4;

type Kind = "best" | "growth" | "last" | "comeback" | "steady" | "days" | "times" | "week" | "new" | "today";
/**
 * **성과가 있으면 성과로, 없으면 다른 것으로** 칭찬한다 (사용자 지시 2026-12-31). 섞지 않는다.
 * 둘 다 앞에 있는 것부터 말한다.
 */
const GAINS: readonly Kind[] = ["best", "growth", "last"];
const OTHERS: readonly Kind[] = ["comeback", "steady", "days", "times", "week", "new", "today"];

/**
 * 핵심은 **해낸 것을 인정하는 것**이다 (사용자 지시 2026-12-31) — 인사말·표어로 채우지 않는다.
 * 말투는 친한 사람이 옆에서 건네는 말. "당신"이라 부르지 않는다.
 */
const EFFORTS: Record<Kind | "first", readonly string[]> = {
  first: ["시작이 제일 어려운데, 그걸 해냈네요", "첫 기록을 직접 만들었어요. 대단해요"],
  best: ["이건 진짜 대단한 거예요", "직접 쌓아서 만든 기록이에요", "충분히 자랑할 만해요"],
  growth: ["이만큼 키운 거, 정말 대단해요", "그동안 연습한 게 다 여기 있네요", "이 차이, 직접 만든 거예요"],
  last: ["그만큼 더 해낸 거예요. 잘했어요", "조금 더 하는 게 어려운 건데, 해냈네요", "나아진 거, 확실히 보여요"],
  comeback: ["오늘 나온 거, 진짜 잘했어요", "다시 시작하는 게 어려운 건데, 해냈네요", "이 한 번이 정말 큰 거예요"],
  // 요즘 기록이 안 느는 사람이 본다 — "안 늘었다"고 짚지 않고, 이어 온 것을 알아준다
  steady: ["이렇게 계속 나오는 게 제일 대단해요", "티 안 나는 날에도 해낸 거, 다 쌓이고 있어요", "오늘도 나온 거, 진짜 잘했어요"],
  days: ["하루하루 직접 채운 거예요. 대단해요", "이건 인정해야죠. 정말 잘해 왔어요", "이만큼 해 온 거, 진짜 멋져요"],
  times: ["한 운동을 이만큼 해 온 거, 대단해요", "이만큼 반복한 거, 인정이에요", "해 온 만큼 숫자로 보이네요"],
  week: ["이만큼 시간 낸 거, 대단해요", "이번 주, 진짜 잘하고 있어요", "말로만 한 게 아니라 진짜 해냈네요"],
  new: ["안 해 본 걸 해낸 거예요. 멋져요", "새 운동까지 해냈네요. 잘했어요", "처음인데 해냈네요. 대단해요"],
  today: ["이거 다 직접 해낸 거예요. 멋져요", "힘들었을 텐데 해냈네요. 고생했어요", "오늘 이만큼 한 거, 잘했어요"],
};

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const round = (value: number, digits = 100) => Math.round(value * digits) / digits;
const kg = (value: number) => `${round(value).toLocaleString("ko-KR")}kg`;
const short = (name: string) => {
  const chars = [...name.trim()];
  return chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX - 1).join("")}…` : chars.join("");
};
/** 5 · 10 · 20 · 30 · 50 · 100, 그 뒤로는 50마다 */
const isMilestone = (n: number) => [5, 10, 20, 30, 50].includes(n) || (n > 50 && n % 50 === 0);

const dayNumber = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;
/** 월요일에 시작하는 주의 번호. 1970-01-01은 목요일이다 */
const weekNumber = (day: number) => Math.floor((day + 3) / 7);

/** 같은 운동 안에서 같은 이름을 두 번 담았으면 합친다 */
function merge<T extends PraiseExercise>(rows: readonly T[], keyOf: (row: T) => string): T[] {
  const merged = new Map<string, T>();
  for (const row of rows) {
    if (row.sets.length === 0) continue;
    const key = keyOf(row);
    const before = merged.get(key);
    merged.set(key, before ? { ...before, sets: [...before.sets, ...row.sets] } : row);
  }
  return [...merged.values()];
}

function totalsOf(exercise: PraiseExercise) {
  const { sets } = exercise;
  const km = sum(sets.map((set) => set.distanceKm));
  const seconds = sum(sets.map((set) => set.durationSec));
  // 시간을 안 적은 거리가 섞이면 실제보다 빨라 보인다
  const timed = sets.every((set) => set.distanceKm > 0 && set.durationSec > 0);
  return {
    top: Math.max(...sets.map((set) => set.weightKg)),
    reps: sum(sets.map((set) => set.reps)),
    km,
    seconds,
    pace: isPaceExercise(exercise) && timed && km >= PACE_MIN_KM
      ? paceSecondsPerKm({ distanceKm: km, durationSec: seconds })
      : null,
  };
}
type Totals = ReturnType<typeof totalsOf>;

/** 종목의 대표 양 — "가장"과 "처음엔"을 말할 수 있는 것만. 횟수·시간은 세트 수에 휘둘려 쓰지 않는다 */
function headline(exercise: PraiseExercise, totals: Totals) {
  if (exercise.exerciseType === "weight") {
    return { value: totals.top, text: kg(totals.top), best: "지금까지 든 것 중에 제일 무거워요" };
  }
  if (exercise.exerciseType === "cardio") {
    return { value: round(totals.km), text: `${round(totals.km)}km`, best: "지금까지 중에 제일 멀리 갔어요" };
  }
  return null;
}

/** 지난번보다 나아진 것 하나. 나아진 게 없으면 null */
function gainSinceLast(exercise: PraiseExercise, before: Totals, now: Totals) {
  const gain = (from: number, to: number, text: string) => ({ ratio: (to - from) / from, text });
  if (exercise.exerciseType === "weight" && before.top > 0 && now.top > before.top) {
    return gain(before.top, now.top, `${kg(now.top - before.top)} 더 들었네요!`);
  }
  if (exercise.exerciseType === "cardio") {
    const farther = round(now.km) - round(before.km);
    if (before.km > 0 && farther >= 0.1) return gain(before.km, now.km, `${round(farther)}km 더 갔네요!`);
    if (before.pace && now.pace && before.pace - now.pace >= PACE_GAIN_SECONDS) {
      return gain(now.pace, before.pace, `1km에 ${formatDurationAmount(before.pace - now.pace)} 빨라졌네요!`);
    }
    // 거리를 적었는데 시간만 늘었으면 느려진 것일 수 있다
    if (before.km > 0 || now.km > 0) return null;
  }
  if (exercise.exerciseType === "cardio" || exercise.measure === "time") {
    return before.seconds > 0 && now.seconds > before.seconds
      ? gain(before.seconds, now.seconds, `${formatDurationAmount(now.seconds - before.seconds)} 더 했네요!`)
      : null;
  }
  return before.reps > 0 && now.reps > before.reps
    ? gain(before.reps, now.reps, `${now.reps - before.reps}회 더 했네요!`)
    : null;
}

type Candidate = { kind: Kind; subject: string; fact: string; weight: number };

function exerciseCandidates(exercise: PraiseExercise, history: PraiseHistory): Candidate[] {
  const seen = history.exercises.filter((row) => row.name === exercise.name && row.sets.length > 0);
  const past = merge(
    seen.filter(
      (row) =>
        !row.intervalBlock &&
        row.exerciseType === exercise.exerciseType &&
        row.measure === exercise.measure,
    ),
    (row) => row.sessionId,
  ).sort((a, b) => a.completedAtMs - b.completedAtMs);

  const found: Candidate[] = [];
  const name = short(exercise.name);
  const add = (kind: Kind, fact: string, weight: number) =>
    found.push({ kind, subject: `exercise:${exercise.name}`, fact, weight });

  const now = totalsOf(exercise);
  const last = past.at(-1);
  const gain = last ? gainSinceLast(exercise, totalsOf(last), now) : null;
  if (gain) add("last", `${name}, 지난번보다 ${gain.text}`, gain.ratio);
  if (history.truncated) return found;

  const today = headline(exercise, now);
  const values = past.map((row) => headline(row, totalsOf(row))?.value ?? 0).filter((v) => v > 0);
  if (today && today.value > 0 && values.length > 0) {
    const best = Math.max(...values);
    // 두 번째 기록은 "가장"이 아니라 "지난번보다"다
    if (values.length >= 2 && today.value > best) {
      add("best", `와, ${name} ${today.text}! ${today.best}`, today.value / best);
    }
    const first = headline(past[0], totalsOf(past[0]))!;
    if (past.length >= 4 && first.value > 0 && today.value > first.value) {
      add("growth", `${name}, 처음 ${first.text}에서 ${today.text}까지 왔어요!`, today.value / first.value);
    }
  }
  const times = new Set(seen.map((row) => row.sessionId)).size + 1;
  if (times === 1) add("new", `${name}, 오늘 처음 기록했네요!`, exercise.sets.length);
  else if (isMilestone(times)) add("times", `${name}, 오늘이 벌써 ${times}번째예요!`, times);
  return found;
}

function dayCandidates(history: PraiseHistory, completedAtMs: number, timeZone: string): Candidate[] {
  const today = dayNumber(dayKey(new Date(completedAtMs), timeZone));
  const past = [
    ...new Set(history.completedAtMs.map((ms) => dayNumber(dayKey(new Date(ms), timeZone)))),
  ].filter((day) => day <= today);
  const found: Candidate[] = [];
  const add = (kind: Kind, fact: string) => found.push({ kind, subject: kind, fact, weight: 0 });

  // 오늘 두 번째 운동이면 "며칠 만에"도 "오늘로 N일"도 앞에서 이미 말했다
  if (!past.includes(today)) {
    const gap = today - Math.max(...past);
    if (gap >= LONG_BREAK_DAYS) add("comeback", "오랜만이에요! 다시 와서 반가워요");
    else if (gap >= STREAK_EXPIRY_DAYS) add("comeback", `${gap}일 만이네요! 다시 와서 반가워요`);
    if (!history.truncated && isMilestone(past.length + 1)) {
      add("days", `운동한 날이 오늘로 벌써 ${past.length + 1}일이에요!`);
    }
  }
  const recent = new Set([...past.filter((day) => day > today - 14), today]).size;
  if (recent >= STEADY_DAYS) add("steady", `최근 2주 동안 ${recent}일이나 운동했네요!`);
  const week = weekNumber(today);
  const thisWeek = new Set([...past.filter((day) => weekNumber(day) === week), today]).size;
  const lastWeek = past.filter((day) => weekNumber(day) === week - 1).length;
  const more = thisWeek - lastWeek;
  if (lastWeek > 0 && more > 0) {
    add("week", `이번 주 벌써 ${thisWeek}일째네요! 지난주보다 ${more === 1 ? "하루" : `${more}일`} 더 했어요`);
  } else if (thisWeek >= 3) {
    add("week", `이번 주에 벌써 ${thisWeek}일째예요!`);
  }
  return found;
}

/** 오늘 해낸 양 — 비교할 기록이 없거나 못 읽은 날에도 해낸 것을 인정한다 */
function todayFact(exercises: readonly PraiseExercise[], intervalMinutes: number | null): string | null {
  const setsOf = (type: ExerciseType) =>
    exercises.filter((e) => e.exerciseType === type).flatMap((e) => e.sets);
  const volume = sum(setsOf("weight").map((set) => set.weightKg * set.reps));
  if (volume > 0) return `오늘 든 무게만 총 ${kg(volume)}이에요!`;
  const km = round(sum(setsOf("cardio").map((set) => set.distanceKm)));
  if (km > 0) return `오늘 ${km}km 해냈네요!`;
  if (intervalMinutes !== null) return `인터벌 ${intervalMinutes}분, 해냈네요!`;
  const sets = sum(exercises.map((e) => e.sets.length));
  return sets > 1 ? `오늘 ${sets}세트 해냈네요!` : null;
}

/**
 * 보여 줄 칭찬 — 최대 3개. 해당이 없으면 빈 배열(부르는 쪽이 공통 문구를 쓴다).
 */
export function pickPraises(input: {
  sessionId: string;
  completedAtMs: number;
  timeZone: string;
  /** 오늘 한 종목 — 인터벌 블록은 빼고 넣는다 */
  exercises: readonly PraiseExercise[];
  /** 인터벌을 했으면 그 길이 */
  intervalMinutes?: number | null;
  /** 못 읽었으면 null — 오늘 해낸 양만 말한다 */
  history: PraiseHistory | null;
}): Praise[] {
  const { sessionId, history } = input;
  const praise = (kind: Kind | "first", fact: string, turn = 0): Praise => {
    const lines = EFFORTS[kind];
    return { fact, effort: lines[(praiseHash(sessionId) + turn) % lines.length] };
  };
  const today = todayFact(input.exercises, input.intervalMinutes ?? null);
  if (!history) return today ? [praise("today", today)] : [];
  if (history.completedAtMs.length === 0) return [praise("first", "첫 운동 기록, 축하해요!")];

  const candidates: Candidate[] = [
    ...(today ? [{ kind: "today" as const, subject: "today", fact: today, weight: 0 }] : []),
    ...merge(input.exercises, (row) => row.name).flatMap((row) => exerciseCandidates(row, history)),
    ...dayCandidates(history, input.completedAtMs, input.timeZone),
  ];
  const gained = candidates.some((c) => GAINS.includes(c.kind));
  const picked: Candidate[] = [];
  for (const kind of gained ? GAINS : OTHERS) {
    for (const c of candidates.filter((c) => c.kind === kind).sort((a, b) => b.weight - a.weight)) {
      if (picked.some((p) => p.subject === c.subject)) continue;
      // 성과는 종목마다 말하고, 나머지는 종류마다 한 번만. "2주"와 "이번 주"는 같은 말이라 하나만
      if (!gained && picked.some((p) => p.kind === kind || (kind === "week" && p.kind === "steady"))) continue;
      picked.push(c);
    }
  }
  return picked.slice(0, MAX_PRAISES).map((c, i) => praise(c.kind, c.fact, i));
}

/**
 * **다음 날 퀘스트 알림**에 다시 건넬 성과 칭찬 한 줄 (사용자 지시 2027-01-01: "운동 끝나고 칭찬 문구를 활용").
 * 완료 화면이 맨 처음 보여 준 성과와 같은 말이다.
 *
 * ⚠️ 성과(`GAINS`)만 쓴다. 나머지는 "오늘이 벌써 5번째"처럼 그날에만 맞는 말이라 다음 날엔 거짓이 된다.
 *    성과 문구를 고칠 때 "오늘"을 넣지 마라 — 테스트가 막는다.
 */
export function pickGainPraise(input: {
  sessionId: string;
  exercises: readonly PraiseExercise[];
  history: PraiseHistory;
}): string | null {
  const candidates = merge(input.exercises, (row) => row.name).flatMap((row) =>
    exerciseCandidates(row, input.history),
  );
  for (const kind of GAINS) {
    const [top] = candidates.filter((c) => c.kind === kind).sort((a, b) => b.weight - a.weight);
    if (!top) continue;
    const lines = EFFORTS[kind];
    // "어제 와, 스쿼트"가 되지 않게 감탄사는 뗀다
    return `${top.fact.replace(/^와, /, "")} ${lines[praiseHash(input.sessionId) % lines.length]}`;
  }
  return null;
}

/**
 * 해낸 운동을 한 마디로 — "레그프레스 280kg 외 4종목" · "러닝 5km" · "전신 인터벌 4분".
 * 세트를 가장 많이 한 종목을 앞세운다(같으면 먼저 한 것). 기록이 없으면 null.
 *
 * ⚠️ 뒤에 조사(을/를·은/는)를 붙이지 마라 — 끝이 종목 이름·단위·숫자로 제각각이다.
 */
export function describeWorkout(
  exercises: readonly PraiseExercise[],
  intervalMinutes: number | null = null,
): string | null {
  const amounts = merge(exercises, (row) => row.name).flatMap((row) => {
    const { top, reps, km, seconds } = totalsOf(row);
    const amount =
      row.exerciseType === "weight" && top > 0 ? kg(top)
      : row.exerciseType === "cardio" && round(km) > 0 ? `${round(km)}km`
      : row.exerciseType !== "cardio" && row.measure !== "time" && reps > 0 ? `${reps}회`
      : seconds > 0 ? formatDurationAmount(seconds)
      : null;
    // 0km·0회만 남은 줄은 한 것이 아니다
    return amount ? [{ text: `${short(row.name)} ${amount}`, sets: row.sets.length }] : [];
  });
  if (intervalMinutes !== null) amounts.push({ text: `전신 인터벌 ${intervalMinutes}분`, sets: 0 });
  if (amounts.length === 0) return null;
  const main = amounts.reduce((best, row) => (row.sets > best.sets ? row : best));
  return amounts.length > 1 ? `${main.text} 외 ${amounts.length - 1}종목` : main.text;
}
