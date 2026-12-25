"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import {
  DONATION_CHECK_DAY_KM,
  formatKm,
  formatWon,
  toDonationCsv,
  type DonationExportRow,
  type DonationSummary,
} from "@/lib/domain/challenge-donation";
import { CREATOR_BASE_PATH } from "@/lib/domain/creator-return";
import type { Challenge } from "@/lib/types";
import { card, CreatorChallengeCard, KpiCard, SectionTitle } from "./creator-ui";

/**
 * 방장 정산 화면 (0165, 2026-12-23) — 참가자별 거리와 엑셀용 파일(CSV).
 * ⚠️ 합계는 참가자 카드와 같은 `buildDonationSummary`에서 온다. 여기서 다시 더하지 않는다.
 */
export function CreatorDonationExport({
  challenge,
  summary,
  rows,
  todayKey,
}: {
  challenge: Pick<
    Challenge,
    "id" | "name" | "status" | "start_date" | "end_date" | "recruit_image_url" | "recruit_note" | "goal_style" | "donation_enabled"
  >;
  summary: DonationSummary;
  rows: readonly DonationExportRow[];
  todayKey: string;
}) {
  const checkCount = rows.filter((r) => r.needsCheck).length;

  function download() {
    // 앞의 BOM이 있어야 엑셀이 한글을 깨뜨리지 않고 연다
    const blob = new Blob(["\uFEFF" + toDonationCsv(rows, summary)], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gnd-donation-${todayKey}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 바로 지우면 일부 폰에서 저장이 시작되기 전에 주소가 사라진다
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="flex flex-col gap-3.5 pb-6 text-text">
      <header className="flex items-start gap-2">
        <Link
          href={`${CREATOR_BASE_PATH}/${encodeURIComponent(challenge.id)}`}
          aria-label="운영 홈"
          className="-ml-1 grid h-10 w-8 shrink-0 place-items-center text-muted"
        >
          <Icon name="back" size={22} />
        </Link>
        <div>
          <h1 className="text-[24px] font-black leading-tight">
            <span className="text-accent">기부</span> 현황
          </h1>
          <p className="mt-0.5 text-[12.5px] text-muted">
            참가자별 걷기·달리기 거리를 확인하고 파일로 받아요.
          </p>
        </div>
      </header>

      <CreatorChallengeCard challenge={challenge} />

      <section className="grid grid-cols-2 gap-1.5" aria-label="기부 합계">
        <KpiCard icon="shoe" label="전체 누적 거리" value={formatKm(summary.totalKm)} unit="km" />
        <KpiCard icon="heart" label="예상 기부금" value={formatWon(summary.estimatedWon ?? 0)} />
        <KpiCard icon="users" label="참가자 (방장 제외)" value={summary.participantCount} unit="명" />
        {/* 목표를 안 정한 방(0168)은 달성률이 없다 — 0%라고 하지 않는다 */}
        {summary.goalRatePct !== null && (
          <KpiCard icon="target" label="공동 목표 달성률" value={summary.goalRatePct} unit="%" />
        )}
      </section>

      <button
        type="button"
        onClick={download}
        disabled={rows.length === 0}
        className="flex min-h-14 items-center justify-center gap-2 rounded-card bg-accent px-3 text-[15px] font-extrabold text-accent-ink disabled:opacity-40"
      >
        엑셀용 파일 받기 (CSV)
      </button>

      {checkCount > 0 && (
        <p className="flex items-start gap-2 rounded-card-sm bg-gold/10 px-3 py-2.5 text-[12.5px] text-gold">
          <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
          하루 {DONATION_CHECK_DAY_KM}km 이상 적은 참가자가 {checkCount}명 있어요. 오타일 수 있으니
          정산 전에 확인해 주세요.
        </p>
      )}

      <section className={`${card} p-3.5`}>
        <SectionTitle icon="users" title={`참가자 ${rows.length}명`} />
        {rows.length === 0 ? (
          <p className="mt-3 text-[12.5px] text-muted">아직 참가자가 없어요.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {rows.map((r) => (
              <li key={r.userId} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[13.5px] font-bold">
                    <span className="truncate">{r.nickname}</span>
                    {r.needsCheck && (
                      <span className="shrink-0 rounded-full border border-gold/70 bg-gold/10 px-2 text-[10.5px] text-gold">
                        확인 필요
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    인증 {r.proofDays}일 · 하루 최대 {formatKm(r.maxDayKm)}km ·{" "}
                    {r.goalCount === 0
                      ? "목표 없음"
                      : `목표 ${r.achievedGoalCount}/${r.goalCount} ${r.goalAchieved} (${r.achievementPct}%)`}
                  </p>
                </div>
                <strong className="shrink-0 text-[15px] tabular-nums">{formatKm(r.totalKm)}km</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-[11px] leading-relaxed text-muted">
        {challenge.status === "setup"
          ? "챌린지가 시작되면 거리가 쌓여요."
          : "금액은 예상치예요. 앱에서 돈을 받거나 보내지 않아요."}
      </p>
    </div>
  );
}
