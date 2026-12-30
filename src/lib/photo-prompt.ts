/** "운동 끝나면 사진 화면 보기" — 이 기기에만, 계정별로 둔다. 기본은 켬 */
const key = (userId: string) => `gnd-photo-prompt:${userId}`;

export function loadPhotoPrompt(userId: string): boolean {
  try {
    return window.localStorage.getItem(key(userId)) !== "off";
  } catch {
    return true;
  }
}

/** 저장했으면 true. 저장소를 못 쓰면 false — 화면이 바뀐 척하지 않게 */
export function savePhotoPrompt(userId: string, on: boolean): boolean {
  try {
    window.localStorage.setItem(key(userId), on ? "on" : "off");
    return true;
  } catch {
    return false;
  }
}
