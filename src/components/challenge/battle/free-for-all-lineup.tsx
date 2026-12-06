"use client";

import Image from "next/image";
import { useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { useCharacterLook } from "@/lib/character-faces";
import type { ChallengeParticipantProfile as Profile } from "@/lib/challenge";
import { countReady, type FreeForAllKind } from "@/lib/domain/battle-lineup";
import { characterSrc } from "@/lib/domain/character-variant";

/**
 * 3명 이상 개인전 — **FREE FOR ALL** (계획서 §12, 2026-12-06 사용자 승인).
 * 모두가 각자의 전신 진화 캐릭터로 선다. 상대끼리 한 팀처럼 묶지 않고, 가운데 VS도 두지 않는다.
 *
 * - 3명 삼각(나 위 가운데 + 둘 아래) · 4명 2×2 · 5~6명 3열 · 7명 이상 가로로 밀어 보기
 * - 나는 첫 칸, 라임 테두리 + YOU. 강조는 "내 칸"이라는 뜻뿐 — 순위·점수가 아니다
 * - 레드/블루 진영 색을 쓰지 않는다(그건 단체전 표시다)
 * - 빈 칸·가짜 참가자를 만들지 않는다(5명이면 5칸). 7명 이상도 한 명도 숨기지 않는다
 * - 캐릭터 조회는 기존 `useCharacterLook`(한 번에 모아 묻고 기억하는 경로) — 사람마다 새 요청을 만들지 않는다
 */

const PX: Record<FreeForAllKind, number> = {
  triple: 96,
  quad: 84,
  "royale-grid": 68,
  "royale-scroll": 72,
};

export function FreeForAllLineup({
  kind,
  lineup,
  userId,
  goalUserIds,
  onProfile,
}: {
  kind: FreeForAllKind;
  /** 나 먼저 정렬된 실제 참가자 전원 (`freeForAllOrder`) */
  lineup: readonly Profile[];
  userId: string;
  goalUserIds: ReadonlySet<string>;
  onProfile: (p: Profile) => void;
}) {
  const px = PX[kind];
  const { ready, total } = countReady(lineup, goalUserIds);
  const cards = lineup.map((m, i) => (
    <FreeForAllFighter
      key={m.id}
      profile={m}
      px={px}
      index={i}
      isMe={m.id === userId}
      ready={goalUserIds.has(m.id)}
      scroll={kind === "royale-scroll"}
      wide={kind === "triple" && i === 0}
      onProfile={onProfile}
    />
  ));

  return (
    <div className="mt-2.5" data-testid="battle-ffa-lineup" data-layout={kind}>
      {kind === "royale-scroll" ? (
        <>
          <p className="mb-1 text-right text-[11px] font-bold text-muted" aria-hidden>
            전체 {total}명 · 옆으로 밀어 보기 →
          </p>
          <div
            role="region"
            aria-label={`참가자 ${total}명 명단, 옆으로 밀어 보기`}
            tabIndex={0}
            // w-0 + min-w-full: 줄의 원래 길이(칸 20개)가 바깥 상자 폭 계산에 끼지 않게 한다.
            // 없으면 카드 전체가 화면 밖으로 늘어난다(개발 서버 375px에서 7명일 때 실측) — 넘치는 건 이 줄뿐이어야 한다
            className="flex w-0 min-w-full snap-x snap-proximity gap-1.5 overflow-x-auto overscroll-x-contain pb-1.5 outline-none focus-visible:ring-2 focus-visible:ring-accent"
            data-testid="battle-ffa-scroll"
          >
            {cards}
          </div>
        </>
      ) : (
        <div
          className={`grid gap-1.5 ${kind === "royale-grid" ? "grid-cols-3" : "grid-cols-2"}`}
          data-testid="battle-ffa-grid"
        >
          {cards}
        </div>
      )}
      <div className="mt-2 flex flex-col items-center gap-1">
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
            ready === total ? "bg-accent text-accent-ink" : "border border-line text-muted"
          }`}
          data-testid="battle-ffa-ready"
        >
          목표 설정 {ready}/{total}명
        </span>
        <span className="break-keep text-center text-[11px] text-muted">탈락 없이 각자 점수로 순위를 겨뤄요</span>
      </div>
    </div>
  );
}

function FreeForAllFighter({
  profile,
  px,
  index,
  isMe,
  ready,
  scroll,
  wide,
  onProfile,
}: {
  profile: Profile;
  px: number;
  index: number;
  isMe: boolean;
  ready: boolean;
  /** 가로 스크롤 줄의 한 칸 (폭 고정) */
  scroll: boolean;
  /** 삼각 배치의 꼭짓점(나) — 윗줄 가운데 한 칸 */
  wide: boolean;
  onProfile: (p: Profile) => void;
}) {
  const look = useCharacterLook(profile.id);
  const src = look ? characterSrc(`/characters/char-${look.stage}.png`, look.variant) : null;
  // 그림이 깨지면 그 그림만 동그라미 아바타로 내려간다(같은 크기 상자라 줄이 흔들리지 않는다)
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const showImage = src !== null && brokenSrc !== src;
  const status = ready ? "목표 설정 완료" : "목표 설정 중";

  return (
    <button
      type="button"
      onClick={() => onProfile(profile)}
      aria-label={`${profile.nickname}${isMe ? "(나)" : ""} 프로필 보기, ${status}`}
      title={profile.nickname}
      data-testid="battle-ffa-player"
      data-me={isMe ? "true" : undefined}
      data-ready={ready ? "true" : "false"}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      className={`gnd-battle-pop relative flex min-w-0 flex-col items-center gap-0.5 rounded-card-sm border px-1 pt-1 pb-1.5 ${
        isMe ? "border-2 border-accent bg-accent/10" : "border-line/70 bg-surface/40"
      } ${scroll ? "w-[88px] flex-none snap-start" : ""} ${wide ? "col-span-2 w-1/2 justify-self-center" : ""}`}
    >
      {isMe && (
        <span
          aria-hidden
          className="absolute top-1 left-1 z-10 rounded-sm bg-accent px-1 font-mono text-[9.5px] font-black leading-[14px] text-accent-ink"
        >
          YOU
        </span>
      )}
      <span
        className={`grid place-items-end justify-center ${ready ? "" : "opacity-50 grayscale"}`}
        style={{ width: px, height: px }}
      >
        {showImage ? (
          <Image
            src={src}
            alt=""
            width={px}
            height={px}
            sizes={`${px}px`}
            loading="lazy"
            onError={() => setBrokenSrc(src)}
            // grid 안에서 h-full이 풀려 원본 비율로 늘어난 적이 있다(단체전 실측) — 크기를 못 박는다
            style={{ width: px, height: px }}
            className="object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)]"
          />
        ) : (
          <span className="mb-1 block" style={{ width: Math.round(px * 0.62), height: Math.round(px * 0.62) }}>
            <UserAvatar
              userId={profile.id}
              src={profile.avatar_url}
              label={profile.nickname}
              className="grid h-full w-full place-items-center overflow-hidden rounded-full border-2 border-line bg-surface-2 text-xl"
            />
          </span>
        )}
      </span>
      <span className="w-full truncate text-center text-[12px] font-extrabold">
        {profile.nickname}
        {isMe && <span className="ml-0.5 text-faint">(나)</span>}
      </span>
      <span
        aria-hidden
        className={`rounded-full px-1.5 py-px text-[10px] font-extrabold ${
          ready ? "bg-accent text-accent-ink" : "border border-line text-muted"
        }`}
      >
        {ready ? "READY" : "준비 중"}
      </span>
    </button>
  );
}
