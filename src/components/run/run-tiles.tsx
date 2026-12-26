import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";

/** 거리·시간을 적는 큰 칸 — 챌린지의 적기 화면과 기록 탭의 유산소가 같이 쓴다 (2026-12-26) */
export function RunTile({
  icon,
  label,
  children,
}: {
  icon: "shoe" | "timer";
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-[16px] border border-line-strong bg-surface-2 px-2.5 pt-2.5 pb-1.5 text-left focus-within:border-accent">
      <span className="flex items-center gap-1.5 text-[13px] font-extrabold text-muted">
        <Icon name={icon} size={16} className="text-accent" /> {label}
      </span>
      {children}
    </div>
  );
}

/** 거리 칸 : 시간 칸 = 5 : 7 (시간은 분·초 두 칸이 들어간다) */
export const RUN_TILE_GRID = "grid grid-cols-[5fr_7fr] gap-2";

// ⚠️ 글자 크기 뒤의 `!`를 빼지 마라 — globals.css가 모든 입력 칸을 16px로 고정해서
//    (아이폰 자동 확대 방지) `!`가 없으면 숫자가 조용히 16px로 줄어든다 (2026-12-26에 그랬다)
//    긴 숫자(12.34km · 125분)는 작은 폰에서 잘리지 않게 줄인다
export const runNumberClass = (value: string, roomy: number) =>
  `h-12 w-full min-w-0 bg-transparent text-center leading-none font-black tabular-nums outline-none placeholder:text-faint/60 disabled:opacity-60 ${
    value.length > roomy ? "text-[24px]! tracking-tight" : "text-[34px]!"
  }`;

export const RUN_UNIT_CLASS = "flex-none text-[16px] font-extrabold";
