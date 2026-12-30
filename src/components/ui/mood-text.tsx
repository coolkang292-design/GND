import { CAPTION_CHIPS } from "@/lib/domain/session-caption";

/** `CAPTION_CHIPS`와 같은 순서 */
const ICONS = ["wrecked", "fire", "barely", "target", "light", "heavy"];

/** 고르는 기분이면 앱 아이콘과 글자로 나눈다. 직접 쓴 말이면 `null` */
export function moodParts(caption: string): { icon: string; label: string } | null {
  const index = CAPTION_CHIPS.indexOf(caption);
  if (index < 0) return null;
  return {
    icon: `/record-assets/mood-${ICONS[index]}.webp`,
    label: caption.slice(caption.indexOf(" ") + 1),
  };
}

/** 검은 바탕의 둥근 아이콘이라 밝은 화면·사진 위 어디서나 같은 모습이다 */
export function MoodIcon({ src, size, className = "" }: { src: string; size: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={`inline-block flex-none rounded-full bg-black ${className}`}
    />
  );
}

/**
 * 한마디를 그린다 (2026-12-30 사용자 지시 — 기분 이모지를 앱 아이콘으로).
 *
 * ⚠️ 저장된 말은 그대로 이모지로 시작한다(`session-caption.ts` — 문구를 저장한다). 바꾸는 것은
 *    **보이는 모습뿐**이라 옛 게시물도 같이 새 아이콘으로 보인다.
 */
export function MoodText({ caption, size = 26 }: { caption: string; size?: number }) {
  const mood = moodParts(caption);
  if (!mood) return <>{caption}</>;
  return (
    <>
      <MoodIcon src={mood.icon} size={size} className="mr-1.5 align-middle" />
      <span className="align-middle">{mood.label}</span>
    </>
  );
}
