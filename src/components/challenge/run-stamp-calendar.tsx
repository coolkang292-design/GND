"use client";

import { useState } from "react";

import { WorkoutCompleteStamp } from "@/components/record/workout-complete-stamp";
import { Icon } from "@/components/ui/icon";
import { formatKm } from "@/lib/domain/challenge-donation";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * 달린 날 도장 달력 (사용자 요청 2026-12-26) — 함께 모으는 방의 내 칸.
 *
 * 기록 탭과 같은 도장을 쓰되 **이 챌린지에 거리를 보탠 날만** 찍는다. 웨이트만 한 날이나
 * 사진이 없어 거리가 안 더해진 날은 도장이 없다(`myDailyKm`이 이미 걸러 준다).
 * 챌린지가 두 달에 걸치면 달을 넘기는 단추가 생긴다.
 */
export function RunStampCalendar({
  startDate,
  endDate,
  todayKey,
  dailyKm,
}: {
  startDate: string;
  endDate: string;
  /** 서울 기준 오늘 */
  todayKey: string;
  dailyKm: ReadonlyMap<string, number>;
}) {
  const first = startDate.slice(0, 7);
  const last = endDate.slice(0, 7);
  const now = todayKey.slice(0, 7);
  const [month, setMonth] = useState(now < first ? first : now > last ? last : now);
  const [year, m] = month.split("-").map(Number);
  const lead = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const move = (delta: number) => setMonth(new Date(Date.UTC(year, m - 1 + delta, 1)).toISOString().slice(0, 7));

  return (
    <section aria-label="달린 날 도장" className="rounded-card-sm bg-surface-2 px-2.5 py-3">
      <div className="flex min-h-7 items-center justify-between px-0.5">
        <h3 className="text-[14px] font-extrabold">{m}월 달린 날 도장</h3>
        {first !== last && (
          <div className="flex gap-1">
            {(["이전 달", "다음 달"] as const).map((label, i) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                disabled={i === 0 ? month <= first : month >= last}
                onClick={() => move(i === 0 ? -1 : 1)}
                className="tap-44 grid h-8 w-8 place-items-center rounded-full border border-line disabled:opacity-35"
              >
                <Icon name="chevron" size={14} className={i === 0 ? "rotate-180" : ""} />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <span key={w} aria-hidden className="text-[11px] font-bold text-muted">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} aria-hidden />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1;
          const key = `${month}-${pad(day)}`;
          const km = dailyKm.get(key);
          const outside = key < startDate || key > endDate;
          return (
            <div
              key={key}
              role="img"
              aria-label={`${m}월 ${day}일 ${km ? `${formatKm(km)}km 달림` : "도장 없음"}`}
              className={`flex h-14 min-w-0 flex-col items-center justify-center rounded-[9px] leading-none ${
                km ? "bg-accent-weak ring-1 ring-accent/45" : outside ? "opacity-30" : "bg-bg/50"
              } ${key === todayKey ? "outline-2 outline-accent" : ""}`}
            >
              {km ? (
                <>
                  <span className="text-[11px] font-bold text-text tabular-nums">{day}</span>
                  <WorkoutCompleteStamp seed={key} className="h-7 w-7 max-w-full" />
                  <span className="text-[11px] font-black text-accent tabular-nums">{formatKm(km)}</span>
                </>
              ) : (
                <span className={`text-[13px] font-bold tabular-nums ${key > todayKey ? "text-muted" : "text-text"}`}>
                  {day}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2.5 px-0.5 text-[12px] text-muted">도장 아래는 그날 보탠 거리(km)</p>
    </section>
  );
}
