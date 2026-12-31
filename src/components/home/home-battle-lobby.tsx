"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { useCharacterLook } from "@/lib/character-faces";
import { characterSrc } from "@/lib/domain/character-variant";

/**
 * 홈의 작은 빈 대결 대기실 — NEXT BATTLE (2026-12-06, 계획서 `2026-12-06-challenge-empty-battle-lobby.md` P2).
 *
 * 지금 할 챌린지(진행·준비·초대)가 없을 때 홈의 `ACTIVE CHALLENGE` 자리에 선다. 누르면 챌린지 탭으로
 * 간다 — 크루 고르기·친구 불러오기는 챌린지 탭의 큰 대기실(`battle-lobby-card.tsx`)이 맡는다.
 * 홈에서 크루를 또 읽지 않는다(홈 조회를 늘리지 않으려고).
 *
 * ⚠️ 가짜 상대 없음 — 맞은편은 "?" 빈 자리. ⚠️ 숫자(통계·점수)를 적지 않는다.
 */
export function HomeBattleLobby({ userId }: { userId: string }) {
  const look = useCharacterLook(userId);
  const src = look ? characterSrc(`/characters/char-${look.stage}.png`, look.variant) : null;
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const showImage = src !== null && brokenSrc !== src;

  return (
    <section data-testid="home-battle-lobby">
      <h3 className="px-0.5 text-[18px] font-black italic tracking-tight">
        <span aria-hidden>ACTIVE CHALLENGE</span>
        <span className="sr-only">진행 중 챌린지</span>
      </h3>
      <Link
        href="/challenge"
        aria-label="지금 하는 챌린지가 없어요. 챌린지 탭에서 친구 불러오기"
        data-theme="dark"
        className="relative mt-2.5 flex items-center gap-2 overflow-hidden rounded-card border border-accent/50 bg-[#0d0f0a] px-3 py-3 shadow-card"
      >
        {/* 사선 배경 — 장식이다 (BATTLE READY와 같은 무늬) */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-25 [background:repeating-linear-gradient(115deg,transparent_0_14px,rgba(200,255,61,0.08)_14px_16px)]"
        />
        <span aria-hidden className="relative flex flex-none items-center gap-1">
          <span className="grid h-16 w-14 place-items-end justify-center" data-testid="home-lobby-me">
            {showImage ? (
              <Image
                src={src}
                alt=""
                width={64}
                height={64}
                sizes="64px"
                onError={() => setBrokenSrc(src)}
                style={{ width: 64, height: 64 }}
                className="object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)]"
              />
            ) : (
              <UserAvatar
                userId={userId}
                src={null}
                className="mb-1 grid h-11 w-11 place-items-center overflow-hidden rounded-full border-2 border-line bg-surface-2 text-xl"
              />
            )}
          </span>
          <span className="font-mono text-[20px] font-black italic leading-none text-accent [text-shadow:0_2px_0_#000]">
            VS
          </span>
          <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-dashed border-line text-[18px] text-faint">
            ?
          </span>
        </span>
        <span className="relative flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="whitespace-nowrap font-mono text-[14px] font-black italic tracking-wide text-accent min-[360px]:text-[17px]">
            NEXT BATTLE
          </span>
          <span className="break-keep text-[12px] leading-snug text-muted">다음 상대, 누구로 할까요?</span>
          <span className="mt-0.5 whitespace-nowrap rounded-full bg-accent px-3 py-1 text-[12px] font-extrabold text-accent-ink">
            친구 불러오기 ›
          </span>
        </span>
      </Link>
    </section>
  );
}
