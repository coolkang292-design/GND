import type { StreakStage } from "@/lib/domain/streak";
import { streakHeadline } from "@/lib/domain/streak-messages";
import { weekTotals, type DayBar } from "@/lib/domain/today-status";

/**
 * 기록 화면 맨 위 **오늘 상태 카드** (2026-08-19 사용자 요청).
 *
 * 앱을 켜면 여기로 떨어진다(`domain/landing.ts`). 그래서 이 카드가 **첫 화면의
 * 첫 문장**이다.
 *
 *   · 오늘 완료 → 완료 메시지 + 칭찬 + **최근 7일 막대**
 *   · 아직     → 응원 메시지 + 오늘 할 일 한 줄
 *
 * ⚠️ **두 상태는 배타적이다.** 둘을 섞으면 "완료했는데 오늘 뭐 하라는 안내"가
 *    같이 떠서 화면이 스스로 모순된다.
 *
 * ⚠️ 막대는 **SVG가 아니라 div**다. 7칸에 라이브러리(+150KB)나 좌표계산을 들일
 *    이유가 없다 — 이 앱의 다른 진행바도 전부 div다. 높이 계산은
 *    `domain/today-status.ts`에 있고 테스트가 지킨다.
 *
 * 2026-12-30 사용자 요청("이 화면도 수정해줘") — **누를 수 있는 것만 네모로 그린다.** 이 카드는
 * 누르는 것이 아니라서 테두리·바탕을 걷고 배경 사진 위에 바로 크게 쓴다. 라임은 **오늘** 칸에만
 * 쓴다 — 일곱 칸이 다 라임이면 오늘이 안 보인다.
 *
 * ⚠️ 운동 **중**에는 이 카드를 그리지 않는다(부르는 쪽이 판단). 진행 중 화면이
 *    이미 상태를 말하는데 그 위에 "오늘은 아직"을 얹으면 거짓말이 된다.
 */
export function TodayStatusCard({
  didWorkoutToday,
  bars,
  streak,
  stage,
  gap,
  todayKey,
  todayLine,
}: {
  didWorkoutToday: boolean;
  /** 7칸. 마지막이 오늘 */
  bars: DayBar[];
  streak: number;
  stage: StreakStage;
  gap: number | null;
  todayKey: string;
  /** 미완료일 때 "오늘 할 일" 한 줄. 없으면 안 그린다 */
  todayLine?: string | null;
}) {
  // 홈 스트릭 카드와 **같은 문구 원천**이다. 두 화면이 다른 말을 하면
  // 사용자는 어느 쪽이 맞는지 확인하러 탭을 오간다.
  const headline = streakHeadline({ stage, streak, gap, todayKey });

  const totals = weekTotals(bars);
  const hours = Math.floor(totals.minutes / 60);
  const mins = totals.minutes % 60;
  const totalLabel =
    totals.minutes === 0
      ? `${totals.days}일`
      : hours > 0
        ? `${totals.days}일 · ${hours}시간${mins > 0 ? ` ${mins}분` : ""}`
        : `${totals.days}일 · ${mins}분`;

  /*
    ⚠️ 막대는 **지난 7일 기록**이라 "아직"과 모순되지 않는다 — 두 상태 모두 그린다. 섞지 않는
       것은 문장이다: 운동 전엔 `오늘의 운동` 한 줄, 완료엔 칭찬 문구만.
    ⚠️ 이모지(💪·🎉)는 쓰지 않는다(기획안 17-A).
  */
  return (
    <section className="px-1 pt-2 pb-3">
      {/* 연속 일수는 아래 문장이 이미 말한다 — 알약으로 한 번 더 쓰지 않는다 */}
      <h2 className="text-[38px] leading-[1.1] font-black tracking-[-0.045em] break-keep">
        {didWorkoutToday ? "오늘 운동 완료!" : "오늘은 아직이에요"}
      </h2>
      <p className="mt-2 text-[14px] leading-[1.5] break-keep text-text/80">{headline}</p>

      {/* 막대 7칸. 눈이 아니라 **글자로도** 읽히게 aria-label을 붙인다 —
          스크린리더에 높이는 아무 의미가 없다. */}
      <div
        role="img"
        aria-label={`최근 7일 운동: ${bars
          .map((b) => `${b.label} ${b.done ? `${b.minutes}분` : "쉼"}`)
          .join(", ")}`}
        className="mt-5 grid grid-cols-7 gap-1.5"
      >
        {bars.map((b) => (
          <div key={b.dayKey} className="min-w-0 text-center">
            {/* 위 20px은 가장 긴 막대의 숫자 자리 */}
            <div className="flex h-[116px] items-end pt-5">
              <div
                className={`relative w-full rounded-[7px] ${
                  b.done ? (b.isToday ? "bg-accent-fill" : "bg-text/35") : "bg-text/15"
                }`}
                // 안 한 날도 바닥 선이 보이게 최소 높이를 남긴다 — 칸이 아예 없으면
                // 요일 글자만 떠 있어 "그래프가 깨졌나" 싶다.
                style={{ height: b.done ? `${b.heightPercent}%` : "4px" }}
              >
                {/* 0분으로 적힌 날(지난 운동을 나중에 적음)은 숫자를 안 쓴다 — "0분"은 안 했다로 읽힌다 */}
                {b.done && b.minutes > 0 && (
                  <span
                    className={`absolute inset-x-0 bottom-full mb-1 text-[11px] leading-none font-bold tabular-nums ${
                      b.isToday ? "text-accent" : "text-text/75"
                    }`}
                  >
                    {b.minutes}분
                  </span>
                )}
              </div>
            </div>
            <span
              className={`mt-1.5 block text-[12px] ${
                b.isToday ? "font-extrabold text-accent" : "font-semibold text-muted"
              }`}
            >
              {b.label}
            </span>
          </div>
        ))}
      </div>

      {didWorkoutToday ? (
        <p className="mt-3 text-[14px] font-bold">이번 7일 {totalLabel}</p>
      ) : (
        todayLine && (
          <p className="mt-3 text-[14px] font-bold">오늘의 운동 · {todayLine}</p>
        )
      )}
    </section>
  );
}
