/**
 * 진행 막대 — 앱의 막대는 이것 하나다 (디자인 통일 2027-01-02).
 *
 * 전에는 높이 4종·바닥색 4종·채움색 3종이 섞여 밝은 화면에서 몇 개가 안 보였다.
 * 막대 색을 바꾸고 싶으면 화면이 아니라 여기를 고친다(`progress-bar-usage.test.ts`가 지킨다).
 *
 * ⚠️ `transition-[width]`를 붙이지 마라 — 운동 중 화면에서 폭이 0px에 머물러 막대가
 *    안 보인 적이 있다(2026-08-07).
 * 버튼·링크 안에도 들어가므로 `div`가 아니라 `span`이다.
 */
const SIZE = { sm: "h-1.5", md: "h-2" } as const;
const TONE = { accent: "bg-accent-fill", good: "bg-good", idle: "bg-line-strong" } as const;

export function ProgressBar({
  percent,
  label,
  size = "md",
  tone = "accent",
  minFill = 0,
  className = "",
}: {
  /** 0~100. 넘거나 모자라면 잘라 낸다 */
  percent: number;
  /** 화면 낭독기가 읽는 이름 — 무엇의 진행인지 */
  label: string;
  size?: keyof typeof SIZE;
  tone?: keyof typeof TONE;
  /** 그리는 폭의 아래 한계(%). 1%처럼 안 그려진 듯 보이는 값에 쓴다. 읽어 주는 값은 그대로다 */
  minFill?: number;
  className?: string;
}) {
  const pct = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`block overflow-hidden rounded-full bg-surface-3 ${SIZE[size]} ${/(^|\s)w-/.test(className) ? "" : "w-full"} ${className}`}
    >
      <span className={`block h-full rounded-full ${TONE[tone]}`} style={{ width: `${Math.max(minFill, pct)}%` }} />
    </span>
  );
}
