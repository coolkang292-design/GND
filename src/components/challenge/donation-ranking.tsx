"use client";

import { useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Icon } from "@/components/ui/icon";
import type { ChallengeParticipantProfile } from "@/lib/challenge";
import { formatKm, formatWon, type DonationRanking } from "@/lib/domain/challenge-donation";

const TOP = 3;

/**
 * 기여 순위 (사용자 요청 2026-12-23 "본인이 얼마나 기여하는지 순위별로"). 기부 방이면 금액, 아니면 거리.
 *
 * ⚠️ 이긴 사람이 아니라 **보탠 만큼**을 보여 준다 — 왕관·시상대·VS를 쓰지 않는다.
 * ⚠️ 0km인 사람은 이름을 줄 세우지 않고 인원수만 말한다.
 * ⚠️ 숫자는 `buildDonationRanking`에서만 온다(카드·정산표와 같은 거리).
 */
export function DonationRankingCard({
  ranking,
  members,
  myUserId,
  donation,
  ended = false,
  onProfile,
}: {
  ranking: DonationRanking;
  members: readonly ChallengeParticipantProfile[];
  myUserId: string;
  /** 기부 방인가 — 아니면 금액 대신 거리를 크게 쓴다 */
  donation: boolean;
  ended?: boolean;
  onProfile: (p: ChallengeParticipantProfile) => void;
}) {
  const [open, setOpen] = useState(false);
  const { entries, idleCount, mineKm, gapKm } = ranking;
  const shown = open ? entries : entries.filter((e, i) => i < TOP || e.userId === myUserId);
  const title = donation ? "기부 기여 순위" : "기여 순위";
  const profileOf = new Map(members.map((m) => [m.id, m]));

  return (
    <section
      aria-label={title}
      className="rounded-card border border-line-strong bg-surface p-4 shadow-card"
    >
      <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
        <Icon name={donation ? "heart" : "handshake"} size={17} className="text-accent" /> {title}
      </h2>
      {!ended && mineKm !== null && (
        <p className="mt-1 text-[12px] text-muted">
          {mineKm === 0
            ? "거리를 보태면 여기에 내 이름이 올라가요."
            : gapKm !== null
              ? `${formatKm(gapKm)}km만 더 보태면 바로 위 사람과 같아져요.`
              : "지금 가장 많이 보태고 있어요!"}
        </p>
      )}

      {entries.length === 0 ? (
        <p className="mt-3 text-[12.5px] text-muted">
          {ended ? "보탠 거리가 없어요." : "첫 거리를 보탤 사람을 기다리고 있어요."}
        </p>
      ) : (
        <ol className="mt-2.5 flex flex-col gap-1.5">
          {shown.map((e) => {
            const p = profileOf.get(e.userId);
            const mine = e.userId === myUserId;
            return (
              <li key={e.userId}>
                <button
                  type="button"
                  onClick={() => p && onProfile(p)}
                  aria-label={`${e.rank}위 ${p?.nickname ?? "참가자"} ${formatKm(e.km)}km 달린 날 ${e.runDays}일${e.won !== null ? ` ${formatWon(e.won)}` : ""}`}
                  className={`flex w-full items-center gap-2.5 rounded-card-sm px-2.5 py-2 text-left ${
                    mine ? "bg-accent-weak ring-1 ring-accent/50" : "bg-surface-2"
                  }`}
                >
                  <span className="w-6 shrink-0 text-center text-[14px] font-black tabular-nums">
                    {e.rank}
                  </span>
                  <UserAvatar
                    userId={e.userId}
                    src={p?.avatar_url ?? null}
                    className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-surface-3 text-base"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-[13.5px] font-bold">
                        {p?.nickname ?? "참가자"}
                        {mine && <span className="ml-1 text-muted">(나)</span>}
                      </span>
                      <span className="shrink-0 text-[13.5px] font-black text-accent tabular-nums">
                        {e.won !== null ? formatWon(e.won) : `${formatKm(e.km)}km`}
                      </span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <span
                        className="block h-full rounded-full bg-accent-fill"
                        style={{ width: `${Math.min(100, e.sharePct)}%` }}
                      />
                    </span>
                    <span className="mt-1 block text-[11px] text-muted tabular-nums">
                      달린 날 {e.runDays}일 · {e.won !== null && `${formatKm(e.km)}km · `}전체의{" "}
                      {formatKm(e.sharePct)}%
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {(open || shown.length < entries.length) && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="mt-2 h-10 w-full rounded-card-sm border border-line-strong text-[12.5px] font-bold"
        >
          {open ? "접기" : `${entries.length}명 모두 보기`}
        </button>
      )}
      {idleCount > 0 && (
        <p className="mt-2 text-[11.5px] text-muted">
          {ended ? `거리를 보태지 않은 사람 ${idleCount}명` : `아직 시작 전 ${idleCount}명`}
        </p>
      )}
    </section>
  );
}
