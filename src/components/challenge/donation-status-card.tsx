"use client";

import { RunStampCalendar } from "@/components/challenge/run-stamp-calendar";
import { Icon } from "@/components/ui/icon";
import {
  formatKm,
  formatWon,
  type DonationSummary,
  type DonationTerms,
} from "@/lib/domain/challenge-donation";
import { paceLimitLabel } from "@/lib/domain/challenge-pace";
import { formatPeriod } from "@/lib/domain/challenge-report";

/**
 * 기부 현황(0165) · 공동 목표 현황(0166) · 함께 모은 거리(0168, 목표 없는 방) 카드. 함께 모으는 방(`isTogetherChallenge`)에만 그린다.
 * 기부 방이 아니면 금액 대신 남은 거리를 보여 준다.
 * 목표를 안 정한 방은 목표·남은 거리·달성률·막대를 **아예 그리지 않는다** — 모은 거리만 말한다.
 *
 * ⚠️ 숫자는 `buildDonationSummary`에서만 온다 — 여기서 더하거나 곱하지 마라(방장 정산표와 갈라진다).
 * ⚠️ 자료가 다 오기 전이나 못 읽었을 때 0을 그리지 않는다. "0원"은 기록이 없다는 뜻이다.
 * ⚠️ 금액은 언제나 **예상**이다. 앱은 돈을 받지도 보내지도 않는다.
 */
export function DonationStatusCard({
  phase,
  title,
  startDate,
  endDate,
  todayKey,
  photoRequired,
  terms,
  summary,
  failed = false,
  onRefresh,
}: {
  phase: "setup" | "active" | "ended";
  title: string;
  startDate: string;
  endDate: string;
  /** 서울 기준 오늘 — 도장 달력이 오늘 칸을 짚는다 */
  todayKey: string;
  /** 사진 필수 방인가 — 아닌 방에서 "사진을 올린 것만"이라고 하면 거짓이다 */
  photoRequired: boolean;
  terms: DonationTerms;
  /** null = 아직 안 왔거나 못 읽었다 */
  summary: DonationSummary | null;
  /** 읽기에 실패했다 (null일 때만 뜻이 있다) */
  failed?: boolean;
  onRefresh?: () => void;
}) {
  const donation = terms.perKm !== null;
  const { goalKm, paceLimit } = terms;
  const topic = donation ? "기부 현황" : goalKm === null ? "함께 모은 거리" : "공동 목표 현황";
  const topicObject = topic === "함께 모은 거리" ? `${topic}를` : `${topic}을`;
  const promise = terms.perKm !== null && (
    <p className="text-[13px] font-bold">
      1km마다 {formatWon(terms.perKm)}
      {terms.sponsor ? `, ${terms.sponsor}님이 기부해요` : "이 기부금으로 쌓여요"}
    </p>
  );
  const rule = paceLimit !== null ? (
    <p className="text-[12.5px] leading-relaxed break-keep text-muted">
      {photoRequired && "사진을 올린 기록 중에서 "}
      <b className="text-text">1km {paceLimitLabel(paceLimit)} 이하 달리기만</b> 더해요. 더 느린 기록과 걷기는 여기에
      더하지 않아요.
    </p>
  ) : (
    <p className="text-[11.5px] leading-relaxed text-muted">
      {photoRequired ? "사진을 올린 걷기·달리기만 세요." : "걷기·달리기만 세요."} 싸이클은 거리에 넣지
      않아요.
    </p>
  );

  return (
    <section
      aria-label={topic}
      className="flex flex-col gap-3 rounded-card border border-accent/40 bg-surface p-4 shadow-card"
    >
      <div className="flex items-start gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-weak text-accent">
          <Icon name={donation ? "heart" : "handshake"} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-black">{title}</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            {donation
              ? "우리의 한 걸음이 누군가에게 희망이 됩니다."
              : `각자 ${paceLimit !== null ? "" : "걷고 "}달린 거리가 하나로 모여요.`}
          </p>
        </div>
        {phase === "active" && onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            aria-label={`${topic} 새로고침`}
            className="tap-44 grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted"
          >
            <Icon name="repeat" size={17} />
          </button>
        )}
      </div>

      {phase === "setup" ? (
        <>
          {promise}
          <dl className="grid grid-cols-2 gap-2">
            {goalKm !== null && (
              <Fact label="공동 목표" value={`${goalKm.toLocaleString("ko-KR")}km`} />
            )}
            <Fact wide={goalKm === null} label="기간" value={formatPeriod(startDate, endDate)} />
          </dl>
          {goalKm === null && (
            <p className="text-[12.5px] break-keep">
              정해진 목표 거리는 없어요. 시작하면 다 같이 모은 거리가 여기에 쌓여요.
            </p>
          )}
          {rule}
        </>
      ) : !summary ? (
        <div role="status" className="flex items-center justify-between gap-2 text-[12.5px] text-muted">
          <span>{failed ? `${topicObject} 불러오지 못했어요` : `${topicObject} 불러오는 중…`}</span>
          {failed && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-10 rounded-card-sm border border-line-strong px-3 text-[12.5px] font-bold text-text"
            >
              다시 시도
            </button>
          )}
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2">
            <Fact
              big
              wide={!donation && goalKm === null}
              label={phase === "ended" ? "최종 누적 거리" : "전체 누적 거리"}
              value={`${formatKm(summary.totalKm)}km`}
            />
            {summary.estimatedWon !== null ? (
              <Fact
                big
                accent
                label={phase === "ended" ? "최종 예상 기부금" : "예상 기부금"}
                value={formatWon(summary.estimatedWon)}
              />
            ) : (
              goalKm !== null && (
                <Fact
                  big
                  accent
                  label="목표까지"
                  value={
                    summary.totalKm >= goalKm
                      ? "달성!"
                      : `${formatKm(goalKm - summary.totalKm)}km`
                  }
                />
              )
            )}
            <Fact
              wide={phase === "ended"}
              label={donation ? "참가자 (방장 제외)" : "함께하는 사람"}
              value={`${summary.participantCount}명`}
            />
            {phase === "active" && (
              <Fact label="오늘 거리" value={`${formatKm(summary.todayKm)}km`} />
            )}
          </dl>

          {goalKm !== null && summary.goalRatePct !== null && (
            <div>
              <div
                role="progressbar"
                aria-label="공동 목표 달성률"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, summary.goalRatePct)}
                className="h-2.5 overflow-hidden rounded-full bg-surface-3"
              >
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${Math.min(100, summary.goalRatePct)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[12px] text-muted">
                공동 목표 {goalKm.toLocaleString("ko-KR")}km ·{" "}
                <strong className="text-text">{summary.goalRatePct}% 달성</strong>
              </p>
            </div>
          )}

          {summary.myKm !== null && (
            <div className="rounded-card-sm bg-accent-weak p-2.5">
              <dl className="grid grid-cols-2 gap-2">
                <Fact
                  big
                  accent
                  label="내가 달린 날"
                  value={`${summary.myRunDays ?? 0}일 / ${summary.totalDays}일`}
                />
                <Fact big accent label="내가 보탠 거리" value={`${formatKm(summary.myKm)}km`} />
              </dl>
              <ShareBar myKm={summary.myKm} totalKm={summary.totalKm} pct={summary.mySharePct} />
              <div className="mt-2">
                <RunStampCalendar
                  startDate={startDate}
                  endDate={endDate}
                  todayKey={todayKey}
                  dailyKm={summary.myDailyKm}
                />
              </div>
            </div>
          )}

          {promise}
          {rule}
        </>
      )}
    </section>
  );
}

/** 다 같이 모은 거리 가운데 내 몫 (사용자 요청 2026-12-26). 아주 작아도 보이게 최소 폭을 둔다 */
function ShareBar({ myKm, totalKm, pct }: { myKm: number; totalKm: number; pct: number }) {
  return (
    <div className="mt-2 rounded-card-sm bg-surface-2 px-3 py-3">
      {myKm > 0 ? (
        <p className="text-[14px] font-extrabold break-keep">
          전체의 <strong className="text-[26px] leading-none font-black text-accent tabular-nums">{formatKm(pct)}%</strong>를 내가
          보탰어요
        </p>
      ) : (
        <p className="text-[14px] font-extrabold break-keep">아직 보탠 거리가 없어요</p>
      )}
      <div
        role="img"
        aria-label={`다 같이 ${formatKm(totalKm)}km 가운데 나 ${formatKm(myKm)}km`}
        className="mt-2.5 h-4 overflow-hidden rounded-full bg-surface-3"
      >
        {myKm > 0 && (
          <div className="h-full min-w-4 rounded-full bg-accent" style={{ width: `${Math.min(100, pct)}%` }} />
        )}
      </div>
      <p aria-hidden className="mt-1.5 flex justify-between text-[12px] font-bold tabular-nums">
        <span className="text-accent">나 {formatKm(myKm)}km</span>
        <span className="text-muted">다 같이 {formatKm(totalKm)}km</span>
      </p>
    </div>
  );
}

function Fact({
  label,
  value,
  big = false,
  accent = false,
  wide = false,
}: {
  label: string;
  value: string;
  big?: boolean;
  accent?: boolean;
  /** 옆 칸이 비면 한 줄을 다 쓴다 */
  wide?: boolean;
}) {
  return (
    <div className={`min-w-0 rounded-card-sm bg-surface-2 px-3 py-2.5 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-[11.5px] font-bold text-muted">{label}</dt>
      <dd
        className={`mt-0.5 font-black break-words break-keep tabular-nums ${big ? "text-[20px] leading-tight" : "text-[14px]"} ${
          accent ? "text-accent" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
