import { pickWorkoutPhoto, type WorkoutKind } from "@/lib/domain/workout-photo-pick";

/**
 * 땀샷 화면의 사진을 **완료하는 순간 한 번** 뽑는다 (2026-09-29 사용자 요청 —
 * "운동할 때마다 랜덤으로 노출", 2026-12-30 — 한 운동의 갈래에 맞춰서).
 *
 * 직전에 본 사진을 브라우저에 기억해 두고 다음엔 빼고 뽑는다. 기억은 편의일
 * 뿐이다 — 저장소가 막혀 있거나(사생활 모드 등) 값이 깨져 있으면 그냥 무작위다.
 */
export const COMPLETION_HERO_LAST_KEY = "gnd:completion-hero:last";

export function pickNextWorkoutPhoto(
  kind: WorkoutKind,
  random: () => number = Math.random,
): string {
  let previous: string | null = null;
  try {
    previous = window.localStorage.getItem(COMPLETION_HERO_LAST_KEY);
  } catch {
    /* 기억 못 해도 된다 — 직전 제외만 빠진다 */
  }
  const picked = pickWorkoutPhoto(kind, random(), previous);
  try {
    window.localStorage.setItem(COMPLETION_HERO_LAST_KEY, picked);
  } catch {
    /* 위와 같다 */
  }
  return picked;
}
