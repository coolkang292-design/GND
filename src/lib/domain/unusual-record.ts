import type { ExerciseType } from "@/lib/types";
import { cardioKindOf } from "./cardio-kind";
import { MAX_PACE_SECONDS, MIN_PACE_SECONDS } from "./cardio-pace";
import { DONATION_CHECK_DAY_KM } from "./challenge-donation";
import { isWalkName } from "./challenge-pace";
import { formatDurationAmount } from "./set-timer";

/**
 * 사람이 하기 어려운 기록이면 저장 전에 **한 번 되묻는다** (사용자 지시 2027-01-01).
 *
 * 왜 — 뛰고 온 사람이 거리만 적고 시계를 1초 만에 끝내면 "20.27km를 1초에"가 저장되고,
 * 기부 챌린지에도 그대로 더해졌다(리부트랩 2027-01-01). 끝낸 운동은 고치는 화면이 없다.
 *
 * ⚠️ 막지 않는다. 드물어도 진짜일 수 있다 — "네, 맞아요"를 누르면 그대로 저장한다.
 * ⚠️ 기준은 넉넉하게 둔다. 멀쩡한 기록에 자꾸 물으면 안 읽고 누르게 된다.
 *    (운영 최고 무게 290kg · 싸이클 가장 빠른 1km 2분 28초, 2027-01-01 조회)
 * ⚠️ 시간이 0초인 거리는 묻지 않는다 — 시간을 모르고 거리만 적는 프로그램이 있다.
 * 말투 — 제목은 농담, 본문은 무엇을 고칠지 (사용자 지시 2027-01-01 "우사인 볼트도 불가능").
 *    ⚠️ 농담은 기록을 향한다. 느리거나 적게 한 **사람**을 놀리지 마라.
 */
export const UNUSUAL_WEIGHT_KG = 400;
export const UNUSUAL_REPS = 300;
/** 서버가 유효한 운동으로 보지 않기 시작하는 길이(`complete_workout_v2`) */
export const UNUSUAL_SECONDS = 6 * 3_600;
/** 걷기 1km 4분 — 경보 선수 속도 */
const MIN_WALK_PACE_SECONDS = 240;
/** 우사인 볼트 100m 9.58초. 이보다 느리면 "볼트도 못 한다"는 거짓말이 된다 */
const BOLT_PACE_SECONDS = 95.8;
/** 싸이클 1km 45초 — 시속 80km */
const MIN_CYCLE_PACE_SECONDS = 45;
const UNUSUAL_CYCLE_KM = 200;

export type UnusualRecord = { title: string; body: string };

export type RecordToCheck = {
  name: string;
  exerciseType: ExerciseType;
  measure?: "reps" | "time" | null;
  weightKg: number;
  reps: number;
  distanceKm: number;
  seconds: number;
};

const num = (n: number) => String(Math.round(n * 100) / 100);

/** 되물을 까닭. 괜찮으면 null */
export function unusualRecord(r: RecordToCheck): UnusualRecord | null {
  if (r.exerciseType === "cardio") return unusualCardio(r);
  if (r.exerciseType === "weight" && r.weightKg >= UNUSUAL_WEIGHT_KG) {
    return { title: `${num(r.weightKg)}kg이요? 북극곰 한 마리를 드신 건가요?`, body: "숫자가 하나 더 들어갔는지 봐 주세요." };
  }
  const countsReps = r.exerciseType === "weight" || r.measure !== "time";
  if (countsReps && r.reps >= UNUSUAL_REPS) {
    return { title: `한 세트에 ${r.reps}회요? 혹시 로봇이세요?`, body: "숫자가 하나 더 들어갔는지 봐 주세요." };
  }
  return null;
}

function tooFastTitle(name: string, what: string, pace: number): string {
  if (cardioKindOf(name) === "cycle") return `${what}요? 자전거에 로켓을 다셨나요?`;
  if (isWalkName(name)) return `${what} 걸었다고요? 혹시 날아오셨나요?`;
  return pace < BOLT_PACE_SECONDS
    ? `${what} 뛰는 건 우사인 볼트도 불가능하지 않을까요?`
    : `${what} 뛰셨다고요? 국가대표도 깜짝 놀라겠는데요?`;
}

function unusualCardio({ name, distanceKm: km, seconds }: RecordToCheck): UnusualRecord | null {
  const kind = cardioKindOf(name);
  if (seconds >= UNUSUAL_SECONDS) {
    return { title: `${Math.floor(seconds / 3_600)}시간째 운동이요? 시계 혼자 운동한 거 아닐까요?`, body: "시계를 켜 둔 채 잊었다면 실제로 한 시간으로 고쳐 주세요." };
  }
  if (!(km > 0) || kind === "other") return null;
  if (seconds > 0) {
    const pace = seconds / km;
    const fastest = kind === "cycle" ? MIN_CYCLE_PACE_SECONDS : isWalkName(name) ? MIN_WALK_PACE_SECONDS : MIN_PACE_SECONDS;
    if (pace < fastest) {
      return {
        title: tooFastTitle(name, `${num(km)}km를 ${formatDurationAmount(seconds)}에`, pace),
        body: "실제로 걸린 시간과 거리를 적어 주세요.",
      };
    }
    if (pace > MAX_PACE_SECONDS) {
      return {
        title: `${num(km)}km를 ${formatDurationAmount(seconds)} 동안이요? 거북이랑 산책하셨나요?`,
        body: "거리를 km로 적었는지 봐 주세요.",
      };
    }
  }
  if (km >= (kind === "cycle" ? UNUSUAL_CYCLE_KM : DONATION_CHECK_DAY_KM)) {
    const far = kind === "cycle" ? "서울에서 대전보다" : "마라톤보다";
    return { title: `${num(km)}km면 ${far} 먼데, 정말 다녀오셨어요?`, body: "소수점이 빠졌는지 봐 주세요. 예: 5.2" };
  }
  return null;
}
