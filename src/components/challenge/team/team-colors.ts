/**
 * 단체전 팀 색 — 레드(slot 1) · 블루(slot 2).
 *
 * 앱 테마에 파랑 토큰이 없어서 여기 한 곳에 둔다. 화면마다 색을 따로 적으면
 * 같은 팀이 곳마다 다른 색으로 보인다.
 * ⚠️ Tailwind는 클래스 이름을 **문자열 그대로** 찾는다 — 템플릿으로 조립하지 마라.
 */
export type TeamColor = "red" | "blue";

export const TEAM_COLOR: Record<
  TeamColor,
  { text: string; bg: string; border: string; weak: string; label: string }
> = {
  red: {
    text: "text-[#ff6b6b]",
    bg: "bg-[#ff6b6b]",
    border: "border-[#ff6b6b]/60",
    weak: "bg-[#ff6b6b]/12",
    label: "레드",
  },
  blue: {
    text: "text-[#5aa9ff]",
    bg: "bg-[#5aa9ff]",
    border: "border-[#5aa9ff]/60",
    weak: "bg-[#5aa9ff]/12",
    label: "블루",
  },
};
