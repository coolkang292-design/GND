"use client";

import Image from "next/image";
import { useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { useCharacterLook } from "@/lib/character-faces";
import { characterSrc } from "@/lib/domain/character-variant";

/**
 * 빈 대결 대기실 — **NEXT BATTLE** (2026-12-06, 사용자 요청 "챌린지가 없으면 배틀 화면과 친구 불러오기 버튼").
 * 계획서: `docs/superpowers/plans/2026-12-06-challenge-empty-battle-lobby.md` P0.
 *
 * 진행 중·준비 중·초대받은 챌린지가 하나도 없을 때(`needsBattleLobby`) 챌린지 탭 맨 위에 선다.
 * 모양은 준비 중 챌린지의 BATTLE READY 카드(`battle-ready-card.tsx`)를 그대로 빌린다 — 같은 무대에
 * 나 혼자 서 있고 맞은편 자리가 비어 있다.
 *
 * ⚠️ 가짜 상대를 만들지 않는다. 맞은편은 "?" 빈 자리뿐이다.
 * ⚠️ 크루는 **같이 할 수 있는 사람**이지 상대가 아니다 — 크루 줄에 VS·상대라는 말을 쓰지 않는다.
 * ⚠️ 모집 중인 챌린지가 0개면 둘러보기 링크를 숨긴다 — 눌러도 빈 목록이면 막다른 길이다.
 * ⚠️ 표현만 한다. 버튼은 기존 만들기 흐름(`CreateChallengeFlow`)과 둘러보기 탭을 여는 것뿐 — DB에 쓰지 않는다.
 */

export type LobbyCrewMember = { id: string; nickname: string; avatar_url: string | null };

const CREW_FACES = 5;

export function BattleLobbyCard({
  userId,
  myNickname,
  myAvatarUrl,
  crew,
  discoverCount,
  endedCount,
  onInvite,
  onDiscover,
}: {
  userId: string;
  myNickname: string;
  myAvatarUrl: string | null;
  /** null = 아직 불러오는 중 (줄을 숨긴다) */
  crew: readonly LobbyCrewMember[] | null;
  /** 지금 모집 중인 공개 챌린지 수 */
  discoverCount: number;
  /** 아래 목록에 남아 있는 종료 챌린지 수 */
  endedCount: number;
  onInvite: () => void;
  onDiscover: () => void;
}) {
  const shownCrew = crew ? crew.slice(0, CREW_FACES) : [];
  const moreCrew = crew ? crew.length - shownCrew.length : 0;

  return (
    <section
      aria-label="다음 대결 준비"
      data-testid="battle-lobby-card"
      className="relative overflow-hidden rounded-card border border-accent/50 bg-[#0d0f0a] px-3.5 pt-3 pb-3.5 shadow-card"
    >
      {/* 사선 배경 — 장식이다 (BATTLE READY와 같은 무늬) */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-25 [background:repeating-linear-gradient(115deg,transparent_0_14px,rgba(200,255,61,0.08)_14px_16px)]"
      />
      <div className="relative">
        <p className="text-center text-[10.5px] font-extrabold tracking-[0.2em] text-muted">GND CHALLENGE</p>
        <h2 className="text-center font-mono text-[24px] font-black italic tracking-wide text-accent">NEXT BATTLE</h2>
        <p className="text-center text-[11.5px] text-muted">다음 대결 상대를 불러오세요</p>

        <div className="mt-2 flex items-stretch gap-1">
          <LobbyMe userId={userId} nickname={myNickname} avatarUrl={myAvatarUrl} />
          <span
            aria-hidden
            className="gnd-battle-vs flex-none self-center font-mono text-[34px] font-black italic leading-none text-accent [text-shadow:0_2px_0_#000,0_0_14px_rgba(200,255,61,0.45)]"
          >
            VS
          </span>
          <div
            className="gnd-battle-right flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
            data-testid="lobby-empty-slot"
          >
            <span className="mb-1 grid h-20 w-20 place-items-center rounded-full border-2 border-dashed border-line text-[28px] text-faint">
              ?
            </span>
            <span className="break-keep text-center text-[12px] font-bold text-muted">도전자 대기 중</span>
          </div>
        </div>

        {shownCrew.length > 0 && (
          <div
            className="mt-3 flex items-center justify-center gap-2 rounded-card-sm bg-surface/60 px-3 py-2"
            data-testid="lobby-crew"
          >
            <span className="flex -space-x-2" aria-hidden>
              {shownCrew.map((c) => (
                <span key={c.id} data-testid="lobby-crew-face" title={c.nickname} className="block h-7 w-7">
                  <UserAvatar
                    userId={c.id}
                    src={c.avatar_url}
                    label={c.nickname}
                    className="grid h-full w-full place-items-center overflow-hidden rounded-full border-2 border-[#0d0f0a] bg-surface-2 text-[13px]"
                  />
                </span>
              ))}
              {moreCrew > 0 && (
                <span className="grid h-7 min-w-7 place-items-center rounded-full border-2 border-[#0d0f0a] bg-surface-2 px-1 text-[10.5px] font-extrabold text-muted">
                  +{moreCrew}
                </span>
              )}
            </span>
            {/* 두 줄로 나눠 둔다 — 한 줄이면 375px에서 "있어요"가 홀로 떨어진다(개발 서버 실측) */}
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-[12.5px] font-extrabold text-text">내 크루 {crew?.length ?? 0}명</span>
              <span className="text-[11px] text-muted">같이 할 수 있어요</span>
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onInvite}
          className="mt-3 flex h-12 w-full items-center justify-center rounded-card bg-accent text-[15px] font-extrabold text-accent-ink"
        >
          친구 불러오기
        </button>

        {discoverCount > 0 && (
          <div className="mt-2 text-center">
            <button type="button" onClick={onDiscover} className="text-[13px] font-bold text-accent">
              모집 중인 챌린지 {discoverCount}개 둘러보기 ›
            </button>
          </div>
        )}

        {endedCount > 0 && (
          <p className="mt-2 text-center text-[11.5px] text-muted">지난 챌린지 {endedCount}개 · 아래에서 결과 보기</p>
        )}
      </div>
    </section>
  );
}

function LobbyMe({ userId, nickname, avatarUrl }: { userId: string; nickname: string; avatarUrl: string | null }) {
  const look = useCharacterLook(userId);
  const src = look ? characterSrc(`/characters/char-${look.stage}.png`, look.variant) : null;
  // 그림이 깨지면 동그라미 아바타로 내려간다
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const showImage = src !== null && brokenSrc !== src;
  return (
    <div className="gnd-battle-left flex min-w-0 flex-1 flex-col items-center gap-1" data-testid="lobby-me">
      <span className="relative grid h-28 w-full place-items-end justify-center">
        {showImage ? (
          <Image
            src={src}
            alt=""
            width={112}
            height={112}
            sizes="112px"
            onError={() => setBrokenSrc(src)}
            style={{ width: 112, height: 112 }}
            className="object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)]"
          />
        ) : (
          <UserAvatar
            userId={userId}
            src={avatarUrl}
            label={nickname}
            className="mb-2 grid h-20 w-20 place-items-center overflow-hidden rounded-full border-2 border-line bg-surface-2 text-3xl"
          />
        )}
      </span>
      <span className="w-full truncate text-center text-[13px] font-extrabold">
        {nickname}
        <span className="ml-0.5 text-faint">(나)</span>
      </span>
      <span className="rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-extrabold text-accent-ink">READY</span>
    </div>
  );
}
