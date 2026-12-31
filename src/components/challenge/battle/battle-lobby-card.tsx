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
 * ⚠️ 이 카드는 DB에 쓰지 않는다. 버튼은 기존 만들기 흐름(`CreateChallengeFlow`)과 둘러보기 탭을 여는 것뿐이다.
 * P1(2026-12-06): 크루 얼굴을 눌러 **부를 사람을 고른다.** 고른 사람은 `onInvite`로 넘어가고, 방을 만든
 *   직후 만들기 흐름이 초대 알림을 보낸다. 자동으로 고르지 않는다 — 사람이 직접 누른 사람에게만 간다.
 */

export type LobbyCrewMember = { id: string; nickname: string; avatar_url: string | null };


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
  /** 친구 불러오기 — 크루 줄에서 고른 사람(없으면 빈 배열) */
  onInvite: (picked: LobbyCrewMember[]) => void;
  onDiscover: () => void;
}) {
  const crewList = crew ?? [];
  const [pickedIds, setPickedIds] = useState<ReadonlySet<string>>(() => new Set());
  // 크루 목록이 바뀌어 사라진 사람은 고른 목록에서도 빠진다(크루 순서대로 넘긴다)
  const picked = crewList.filter((c) => pickedIds.has(c.id));
  const toggle = (id: string) =>
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section
      aria-label="다음 대결 준비"
      data-testid="battle-lobby-card"
      data-theme="dark"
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
        <p className="text-center text-[11.5px] text-muted">다음 상대, 누구로 할까요?</p>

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

        {crewList.length > 0 && (
          <div className="mt-3 rounded-card-sm bg-surface/60 px-3 pt-2 pb-1.5" data-testid="lobby-crew">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-extrabold text-text">내 크루 {crewList.length}명</span>
              <span className="truncate text-[11px] text-muted" aria-live="polite">
                {picked.length > 0 ? `${picked.length}명 골랐어요` : "눌러서 같이 할 사람 고르기"}
              </span>
            </div>
            {/* w-0 + min-w-full: 크루가 많아도 넘치는 건 이 줄뿐이다(카드 폭을 늘리지 않는다) */}
            <div
              role="group"
              aria-label="같이 할 크루 고르기"
              className="mt-1.5 flex w-0 min-w-full gap-1 overflow-x-auto overscroll-x-contain pb-1"
            >
              {crewList.map((c) => {
                const on = pickedIds.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${c.nickname} ${on ? "고름" : "고르기"}`}
                    onClick={() => toggle(c.id)}
                    data-testid="lobby-crew-face"
                    className="flex w-[52px] flex-none flex-col items-center gap-0.5"
                  >
                    <span
                      className={`relative block h-10 w-10 rounded-full border-2 ${on ? "border-accent" : "border-transparent"}`}
                    >
                      <UserAvatar
                        userId={c.id}
                        src={c.avatar_url}
                        label={c.nickname}
                        className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-surface-2 text-[15px]"
                      />
                      {on && (
                        <span
                          aria-hidden
                          className="absolute -right-1 -bottom-1 grid h-4 w-4 place-items-center rounded-full bg-accent text-[10px] font-black text-accent-ink"
                        >
                          ✓
                        </span>
                      )}
                    </span>
                    <span className={`w-full truncate text-center text-[10.5px] ${on ? "font-extrabold text-accent" : "text-muted"}`}>
                      {c.nickname}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => onInvite(picked)}
          className="mt-3 flex h-12 w-full items-center justify-center rounded-card bg-accent text-[15px] font-extrabold text-accent-ink"
        >
          {picked.length > 0 ? `친구 불러오기 (${picked.length}명)` : "친구 불러오기"}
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
