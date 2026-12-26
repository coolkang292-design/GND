import { formatPace } from "@/lib/domain/cardio-pace";

/**
 * 페이스 계기판 — 거리·시간을 적는 대로 눈금이 차오른다 (사용자 요청 2026-12-26 "인포그래픽으로").
 *
 * 눈금 한 칸 = 1km에 15초. 왼쪽 끝 15분(천천히 걷기) → 오른쪽 끝 3분(아주 빠르게).
 * ⚠️ 잘했다·못했다를 매기지 않는다. 빠르기를 그림으로 옮길 뿐이라 구간 이름·색을 나누지 않는다.
 */
const SLOWEST = 15 * 60;
const STEP = 15;
const TICKS = 48;
const CX = 160;
const CY = 146;

/** 켜질 눈금 번호(0~48). 범위를 벗어난 페이스는 끝에 붙인다 */
export function paceTick(pace: number): number {
  return Math.min(TICKS, Math.max(0, Math.round((SLOWEST - pace) / STEP)));
}

function at(tick: number, radius: number): [number, number] {
  const angle = Math.PI * (1 - tick / TICKS);
  // 서버와 브라우저의 소수점 끝자리가 달라 경고가 나지 않게 반올림한다
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(CX + Math.cos(angle) * radius), round(CY - Math.sin(angle) * radius)];
}

export function PaceGauge({ pace, hint }: { pace: number | null; hint: string }) {
  const lit = pace === null ? -1 : paceTick(pace);
  const [headX, headY] = at(Math.max(lit, 0), 126);
  return (
    <div data-testid="run-pace" className="relative mx-auto w-full max-w-[340px]">
      <svg viewBox="0 0 320 170" aria-hidden="true" className="block w-full">
        {Array.from({ length: TICKS + 1 }, (_, i) => {
          const major = i % 12 === 0;
          const [x1, y1] = at(i, major ? 112 : 117);
          const [x2, y2] = at(i, 135);
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={major ? 4.5 : 3.5}
              strokeLinecap="round"
              className={`transition-[stroke] duration-200 motion-reduce:transition-none ${
                i <= lit ? "stroke-accent" : "stroke-surface-3"
              }`}
              style={{ transitionDelay: `${i * 8}ms` }}
            />
          );
        })}
        {[12, 24, 36].map((i) => {
          const [x, y] = at(i, 98);
          return (
            <text key={i} x={x} y={y + 4} textAnchor="middle" className="fill-muted text-[12px] font-bold">
              {(SLOWEST - i * STEP) / 60}분
            </text>
          );
        })}
        <text x={at(0, 126)[0]} y={166} textAnchor="middle" className="fill-muted text-[12px] font-bold">
          천천히
        </text>
        <text x={at(TICKS, 126)[0]} y={166} textAnchor="middle" className="fill-muted text-[12px] font-bold">
          빠르게
        </text>
        {pace !== null && <circle cx={headX} cy={headY} r={9} className="fill-text stroke-bg" strokeWidth={4} />}
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center text-center">
        {pace !== null ? (
          <>
            <span className="text-[14px] font-extrabold">1km에</span>
            <PaceFigure pace={pace} className="mt-0.5 text-[44px]" />
            <span className="mt-1 text-[12px] font-bold text-muted tabular-nums">페이스 {formatPace(pace)}</span>
          </>
        ) : (
          <span className="mb-7 max-w-[150px] text-[14px] leading-snug font-bold break-keep text-muted">{hint}</span>
        )}
      </div>
    </div>
  );
}

/** `6분 00초` — 숫자는 크게, 분·초는 작게. `6'00"`은 처음 보는 사람이 못 읽는다 */
export function PaceFigure({ pace, className }: { pace: number; className: string }) {
  return (
    <b className={`leading-none font-black whitespace-nowrap text-accent tabular-nums ${className}`}>
      {Math.floor(pace / 60)}
      <span className="text-[0.45em]">분 </span>
      {String(pace % 60).padStart(2, "0")}
      <span className="text-[0.45em]">초</span>
    </b>
  );
}
