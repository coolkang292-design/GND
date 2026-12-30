import { MAX_WORKOUT_PHOTOS } from "./workout-photos";

/**
 * 운동이 끝나자마자 "사진 찍기" 화면을 보여 줄까 (2026-12-30 사용자 결정).
 *
 * 카메라를 저절로 켜지 않는다. 화면만 바꾸고, 찍는 것은 사용자가 버튼을 눌러서 한다 —
 * 홈 화면에 설치한 아이폰 앱은 앱 안 카메라에 허락 창을 따로 띄운다(실물 확인).
 *
 * 운동 중에 찍은 사진이 있어도 묻는다 — 끝난 뒤의 땀샷은 다른 사진이다 (사용자 신고 2026-12-31).
 * 자리가 다 찼을 때만 건너뛴다.
 */
export function shouldShowPhotoPrompt(input: {
  enabled: boolean;
  /** 서버가 "이미 끝난 운동"이라고 답했다 — 방금 끝낸 게 아니다 */
  replay: boolean;
  /** 이 운동에 붙은 사진 수. null = 못 읽었다. 모르면 조르지 않는다 */
  photoCount: number | null;
  /** 운동 중에 찍어 아직 올라가는 사진 수 */
  pendingUploads: number;
}): boolean {
  return (
    input.enabled &&
    !input.replay &&
    input.photoCount !== null &&
    input.photoCount + input.pendingUploads < MAX_WORKOUT_PHOTOS
  );
}
