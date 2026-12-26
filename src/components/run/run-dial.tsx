import type { ReactNode } from "react";

/**
 * 뛰는 동안의 동그란 시계 — 1분에 한 바퀴. 시계가 가고 있다는 것이 멀리서도 보인다.
 * 챌린지에서 바로 달리기(`RunPanel`)와 기록 탭의 유산소(`CardioSetCard`)가 같이 쓴다
 * (사용자 요청 2026-12-26 "일반 유산소 운동할 때도 동일하게").
 */
export function RunDial({
  seconds,
  paused = false,
  children,
}: {
  seconds: number;
  /** 멈췄거나 아직 안 켰다 — 눈금을 흐리게 */
  paused?: boolean;
  /** 원 안의 글자 */
  children: ReactNode;
}) {
  return (
    <div className="relative mx-auto flex aspect-square w-full max-w-[300px] flex-col items-center justify-center text-center">
      <svg viewBox="0 0 300 300" aria-hidden="true" className="absolute inset-0 -rotate-90">
        {Array.from({ length: 60 }, (_, i) => (
          <line
            key={i}
            x1={i % 5 === 0 ? 274 : 279}
            y1={150}
            x2={294}
            y2={150}
            strokeWidth={5}
            strokeLinecap="round"
            transform={`rotate(${i * 6} 150 150)`}
            className={i <= seconds % 60 ? (paused ? "stroke-muted" : "stroke-accent") : "stroke-surface-3"}
          />
        ))}
      </svg>
      {children}
    </div>
  );
}

/** 원 안의 큰 숫자 크기 — `1:02:05`처럼 길면 줄여 원 밖으로 나가지 않게 */
export const dialClockClass = (text: string) =>
  `leading-none font-black tabular-nums ${text.length > 5 ? "text-[54px]" : "text-[72px]"}`;
