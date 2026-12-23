"use client";

import { Icon } from "@/components/ui/icon";
import {
  formatKm,
  formatWon,
  type DonationSummary,
  type DonationTerms,
} from "@/lib/domain/challenge-donation";
import { formatPeriod } from "@/lib/domain/challenge-report";

/**
 * 기부 현황 카드 (0165, 2026-12-23). `donation_enabled`인 방에만 그린다.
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
  /** 사진 필수 방인가 — 아닌 방에서 "사진을 올린 것만"이라고 하면 거짓이다 */
  photoRequired: boolean;
  terms: DonationTerms;
  /** null = 아직 안 왔거나 못 읽었다 */
  summary: DonationSummary | null;
  /** 읽기에 실패했다 (null일 때만 뜻이 있다) */
  failed?: boolean;
  onRefresh?: () => void;
}) {
  const promise = (
    <p className="text-[13px] font-bold">
      1km마다 {formatWon(terms.perKm)}
      {terms.sponsor ? `, ${terms.sponsor}님이 기부해요` : "이 기부금으로 쌓여요"}
    </p>
  );
  const rule = (
    <p className="text-[11.5px] leading-relaxed text-muted">
      {photoRequired ? "사진을 올린 걷기·달리기만 세요." : "걷기·달리기만 세요."} 싸이클은 거리에 넣지
      않아요.
    </p>
  );

  return (
    <section
      aria-label="기부 현황"
      className="flex flex-col gap-3 rounded-card border border-accent/40 bg-surface p-4 shadow-card"
    >
      <div className="flex items-start gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-weak text-accent">
          <Icon name="heart" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-black">{title}</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            우리의 한 걸음이 누군가에게 희망이 됩니다.
          </p>
        </div>
        {phase === "active" && onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            aria-label="기부 현황 새로고침"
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
            <Fact label="공동 목표" value={`${terms.goalKm.toLocaleString("ko-KR")}km`} />
            <Fact label="기간" value={formatPeriod(startDate, endDate)} />
          </dl>
          {rule}
        </>
      ) : !summary ? (
        <div role="status" className="flex items-center justify-between gap-2 text-[12.5px] text-muted">
          <span>{failed ? "기부 현황을 불러오지 못했어요" : "기부 현황을 불러오는 중…"}</span>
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
              label={phase === "ended" ? "최종 누적 거리" : "전체 누적 거리"}
              value={`${formatKm(summary.totalKm)}km`}
            />
            <Fact
              big
              accent
              label={phase === "ended" ? "최종 예상 기부금" : "예상 기부금"}
              value={formatWon(summary.estimatedWon)}
            />
            <Fact
              wide={phase === "ended"}
              label="참가자 (방장 제외)"
              value={`${summary.participantCount}명`}
            />
            {phase === "active" && (
              <Fact label="오늘 거리" value={`${formatKm(summary.todayKm)}km`} />
            )}
          </dl>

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
              공동 목표 {summary.goalKm.toLocaleString("ko-KR")}km ·{" "}
              <strong className="text-text">{summary.goalRatePct}% 달성</strong>
            </p>
          </div>

          {summary.myKm !== null && (
            <p className="rounded-card-sm bg-surface-2 px-3 py-2.5 text-[12.5px]">
              내가 보탠 거리 <strong className="text-accent">{formatKm(summary.myKm)}km</strong>
              {summary.myKm > 0 && (
                <span className="text-muted"> · 전체의 {formatKm(summary.mySharePct)}%</span>
              )}
            </p>
          )}

          {promise}
          {rule}
        </>
      )}
    </section>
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
        className={`mt-0.5 font-black break-words tabular-nums ${big ? "text-[20px] leading-tight" : "text-[14px]"} ${
          accent ? "text-accent" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
