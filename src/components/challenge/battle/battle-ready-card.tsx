"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { UserAvatar } from "@/components/user-avatar";
import { useCharacterLook } from "@/lib/character-faces";
import type { GoalDraft } from "@/lib/challenge";
import { buildGoalScorePreview } from "@/lib/domain/challenge-goal-preview";
import {
  BATTLE_MODE_LABEL,
  battleLineupKind,
  freeForAllOrder,
  isFreeForAll,
} from "@/lib/domain/battle-lineup";
import { FreeForAllLineup } from "@/components/challenge/battle/free-for-all-lineup";
import { formatMonthDay, inclusiveDays } from "@/lib/domain/challenge-time";
import { characterSrc } from "@/lib/domain/character-variant";
import type { ChallengeTeam, TeamAssignment } from "@/lib/team-challenge";
import type { ChallengeParticipantProfile } from "@/lib/challenge";
import type { UserGoal } from "@/lib/types";

type Profile = ChallengeParticipantProfile;
import { TEAM_COLOR } from "@/components/challenge/team/team-colors";

/**
 * 챌린지 **대결 대기실** — BATTLE READY (2026-12-05, 사용자 요청 "목표 세팅이 끝난 뒤 화면은 게임처럼").
 * 계획서: `docs/superpowers/plans/2026-12-05-challenge-score-preview-battle-experience.md` §5
 *
 * ⚠️ **표현만 한다.** READY는 "목표를 저장했다"는 뜻뿐이다 — 새 DB 칸·이벤트가 없고, 시작 조건
 *    (목표 확인·팀 배정·시작일)은 아래 `시작 준비`·팀 구성 카드가 그대로 말한다. 시작 버튼을 여기 또 두지 않는다.
 * ⚠️ 가짜 상대를 만들지 않는다. 혼자면 빈 자리 + 초대, 2명이면 1:1 VS,
 *    3명 이상이면 모두가 각자의 전신 캐릭터로 서는 개인 난전(FREE FOR ALL, §12 — `free-for-all-lineup.tsx`).
 * ⚠️ 캐릭터는 GND 자체 진화 캐릭터(무쇠·하루)만 쓴다. 단계를 모르면 기존 동그라미 아바타로 내려간다.
 * ⚠️ 점수는 `buildGoalScorePreview`(= 점수 엔진)에서만 읽는다.
 */

type FighterSide = "left" | "right";

function Fighter({
  profile,
  side,
  ready,
  isMe,
  onProfile,
}: {
  profile: Profile;
  side: FighterSide;
  ready: boolean;
  isMe: boolean;
  onProfile: (p: Profile) => void;
}) {
  const look = useCharacterLook(profile.id);
  return (
    <button
      type="button"
      onClick={() => onProfile(profile)}
      aria-label={`${profile.nickname} 프로필 보기`}
      data-testid={`battle-fighter-${side}`}
      className={`flex min-w-0 flex-1 flex-col items-center gap-1 ${side === "left" ? "gnd-battle-left" : "gnd-battle-right"}`}
    >
      <span className="relative grid h-28 w-full place-items-end justify-center">
        {look ? (
          <Image
            src={characterSrc(`/characters/char-${look.stage}.png`, look.variant)}
            alt=""
            width={112}
            height={112}
            sizes="112px"
            className={`h-28 w-28 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)] ${side === "right" ? "-scale-x-100" : ""}`}
          />
        ) : (
          <UserAvatar
            userId={profile.id}
            src={profile.avatar_url}
            className="mb-2 grid h-20 w-20 place-items-center overflow-hidden rounded-full border-2 border-line bg-surface-2 text-3xl"
          />
        )}
      </span>
      <span className="w-full truncate text-center text-[13px] font-extrabold">
        {profile.nickname}
        {isMe && <span className="ml-0.5 text-faint">(나)</span>}
      </span>
      <span
        className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
          ready ? "bg-accent text-accent-ink" : "border border-line text-muted"
        }`}
      >
        {ready ? "목표 설정 완료" : "목표 설정 중"}
      </span>
    </button>
  );
}

function VsBadge() {
  return (
    <span
      aria-hidden
      className="gnd-battle-vs flex-none self-center font-mono text-[34px] font-black italic leading-none text-accent [text-shadow:0_2px_0_#000,0_0_14px_rgba(200,255,61,0.45)]"
    >
      VS
    </span>
  );
}

function myBaseScore(myGoals: readonly UserGoal[], periodDays: number, scoringVersion: number) {
  if (myGoals.length === 0) return null;
  const goals: GoalDraft[] = myGoals.map((g) => ({
    type: g.goal_type,
    target: Number(g.target_value),
    qualifier: g.qualifier,
  }));
  return buildGoalScorePreview({
    goals,
    weeklyDays: Number(myGoals[0].planned_days),
    periodDays,
    scoringVersion,
  });
}

export function BattleReadyCard({
  startDate,
  endDate,
  scoringVersion,
  members,
  userId,
  goalUserIds,
  myGoals,
  team = null,
  canInvite,
  onInvite,
  onProfile,
  title,
  badges,
}: {
  startDate: string;
  endDate: string;
  scoringVersion: number;
  members: readonly Profile[];
  userId: string;
  /** 목표를 저장한 사람들 */
  goalUserIds: ReadonlySet<string>;
  myGoals: readonly UserGoal[];
  /** 단체전이면 팀·배정. 개인전이면 null */
  team?: { teams: readonly ChallengeTeam[]; assignments: readonly TeamAssignment[] } | null;
  canInvite: boolean;
  onInvite: () => void;
  onProfile: (p: Profile) => void;
  /**
   * 상세 맨 위 히어로로 쓸 때의 챌린지 이름 (사용자 요청 2026-12-07 "준비 화면도 배틀 화면으로").
   * 주면 사진 히어로 대신 이 카드가 머리가 된다 — 이름이 사라지지 않게 여기서 말한다.
   */
  title?: string;
  /** 히어로로 쓸 때 맨 위 칩(준비 중 · 단체전 2:2 등) */
  badges?: ReactNode;
}) {
  const periodDays = inclusiveDays(startDate, endDate);
  // 나 먼저, 나머지는 원래 순서, 같은 사람은 한 번만 (§12.2)
  const lineup = freeForAllOrder(members, userId);
  const me = lineup[0]?.id === userId ? lineup[0] : null;
  const others = lineup.slice(1);
  const score = myBaseScore(myGoals, periodDays, scoringVersion);
  if (!me) return null;
  // 단체전은 인원수로 고르지 않는다 — 팀 배치가 우선이다
  const kind = team ? null : battleLineupKind(lineup.length);
  const ffaKind = isFreeForAll(kind) ? kind : null;

  return (
    <section
      aria-label="대결 준비"
      data-testid="battle-ready-card"
      data-theme="dark"
        className="relative overflow-hidden rounded-card border border-accent/50 bg-[#0d0f0a] px-3.5 pt-3 pb-3.5 shadow-card"
    >
      {/* 사선 배경 — 장식이다 */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-25 [background:repeating-linear-gradient(115deg,transparent_0_14px,rgba(200,255,61,0.08)_14px_16px)]"
      />
      <div className="relative">
        {badges && <div className="mb-2 flex flex-wrap justify-center gap-1.5">{badges}</div>}
        <p className="text-center text-[10.5px] font-extrabold tracking-[0.2em] text-muted">GND CHALLENGE</p>
        <h2 className="text-center font-mono text-[24px] font-black italic tracking-wide text-accent">
          {ffaKind ? BATTLE_MODE_LABEL[ffaKind] : "BATTLE READY"}
        </h2>
        {title && (
          <h1 className="mx-auto mt-0.5 line-clamp-2 max-w-[92%] text-center text-[20px] leading-[1.15] font-black italic tracking-tight text-text">
            {title}
          </h1>
        )}
        {ffaKind && (
          // 모드 이름은 장식이다 — 개인전이라는 사실과 인원을 한국어로 같이 말한다
          <p className="text-center text-[11px] font-extrabold tracking-wide text-text" data-testid="battle-ffa-mode">
            FREE FOR ALL · 개인전 · {lineup.length}명
          </p>
        )}
        <p className="text-center text-[11.5px] text-muted">
          {formatMonthDay(startDate)} ~ {formatMonthDay(endDate)} · {periodDays}일
        </p>

        {team ? (
          <TeamLineup team={team} members={members} goalUserIds={goalUserIds} userId={userId} onProfile={onProfile} />
        ) : ffaKind ? (
          <FreeForAllLineup
            kind={ffaKind}
            lineup={lineup}
            userId={userId}
            goalUserIds={goalUserIds}
            onProfile={onProfile}
          />
        ) : (
          <div className="mt-2 flex items-stretch gap-1" data-testid="battle-lineup">
            <Fighter profile={me} side="left" ready={goalUserIds.has(me.id)} isMe onProfile={onProfile} />
            <VsBadge />
            {others.length === 1 ? (
              <Fighter
                profile={others[0]}
                side="right"
                ready={goalUserIds.has(others[0].id)}
                isMe={false}
                onProfile={onProfile}
              />
            ) : (
              <div className="gnd-battle-right flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5" data-testid="battle-empty-slot">
                <span className="mb-1 grid h-20 w-20 place-items-center rounded-full border-2 border-dashed border-line text-[28px] text-faint">
                  ?
                </span>
                <span className="text-balance break-keep text-center text-[12px] font-bold text-muted">겁 없는 도전자를 기다리는 중</span>
                {canInvite && (
                  <button
                    type="button"
                    onClick={onInvite}
                    className="h-9 rounded-full border border-accent px-3 text-[12px] font-extrabold text-accent"
                  >
                    친구 초대하기
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {score && (
          <p className="mt-3 rounded-card-sm bg-surface/80 px-3 py-2 text-center text-[12px] font-bold" data-testid="battle-my-score">
            내 목표 다 채우면{" "}
            <span className="font-mono text-[16px] font-extrabold text-accent">
              {score.baseTotal.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}점
            </span>
            {score.extraDay ? " + 활동 점수" : ""}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * 단체전 — 레드 팀 vs 블루 팀. 1:1처럼 **각자의 전신 캐릭터**로 선다 (2026-12-05 사용자 요청).
 * 팀마다 한 명이 앞줄 가운데(내 팀이면 나, 아니면 목표를 먼저 정한 사람), 나머지는 뒷줄에 조금 작게 겹쳐 선다.
 * 오른쪽 팀은 1:1의 상대처럼 좌우를 뒤집어 서로 마주 보게 한다. 배정·확인·시작 조건은 아래 팀 구성 카드가 맡는다.
 */
function TeamLineup({
  team,
  members,
  goalUserIds,
  userId,
  onProfile,
}: {
  team: { teams: readonly ChallengeTeam[]; assignments: readonly TeamAssignment[] };
  members: readonly Profile[];
  goalUserIds: ReadonlySet<string>;
  userId: string;
  onProfile: (p: Profile) => void;
}) {
  const sorted = [...team.teams].sort((a, b) => a.slot - b.slot);
  const teamOf = new Map(team.assignments.map((a) => [a.userId, a.teamId]));
  return (
    <div className="mt-2 flex items-stretch gap-1" data-testid="battle-team-lineup">
      {sorted.map((t, i) => {
        const color = TEAM_COLOR[t.slot === 1 ? "red" : "blue"];
        const roster = members.filter((m) => teamOf.get(m.id) === t.id);
        const ready = roster.filter((m) => goalUserIds.has(m.id)).length;
        const mine = roster.some((m) => m.id === userId);
        const allReady = roster.length > 0 && ready === roster.length;
        return (
          <div key={t.id} className="contents">
            {i === 1 && <VsBadge />}
            <div
              className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-card-sm border ${color.border} ${color.weak} px-1.5 pt-1.5 pb-2.5 ${i === 0 ? "gnd-battle-left" : "gnd-battle-right"}`}
              data-testid={`battle-team-${t.slot}`}
            >
              {roster.length === 0 ? (
                <span className="grid h-32 place-items-center text-[11px] text-muted">아직 아무도 없어요</span>
              ) : (
                <Squad
                  roster={roster}
                  userId={userId}
                  goalUserIds={goalUserIds}
                  mirror={i === 1}
                  onProfile={onProfile}
                />
              )}
              <span className={`text-[11px] font-extrabold ${color.text}`}>{color.label} 팀{mine ? " · 내 팀" : ""}</span>
              <span className="w-full truncate text-center text-[13.5px] font-extrabold">{t.name}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                  allReady ? "bg-accent text-accent-ink" : "border border-line text-muted"
                }`}
              >
                목표 설정 {ready}/{roster.length}명
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 뒷줄 전체 폭의 상한 — 팀 상자 안쪽 폭(휴대폰 약 100px)에 맞춘다 */
const BACK_ROW_MAX_PX = 96;

/** 한 팀의 진형 — 앞줄 1명(크게) + 뒷줄 나머지(작게, 겹쳐서). 팀 인원은 2~5명이다 */
function Squad({
  roster,
  userId,
  goalUserIds,
  mirror,
  onProfile,
}: {
  roster: readonly Profile[];
  userId: string;
  goalUserIds: ReadonlySet<string>;
  mirror: boolean;
  onProfile: (p: Profile) => void;
}) {
  const front =
    roster.find((m) => m.id === userId) ?? roster.find((m) => goalUserIds.has(m.id)) ?? roster[0];
  const back = roster.filter((m) => m.id !== front.id);
  /*
    뒷줄은 팀 상자 폭 안에 들어가야 한다 — 휴대폰에서 팀 상자 안쪽은 100px 남짓이다(5:5 화면 확인에서
    뒷줄 4명이 상자 밖으로 삐져나왔다). 사람이 많을수록 작게, 더 겹쳐 세운다. 캐릭터 그림은 세로로 길어서
    겹쳐도 한 명씩 보인다.
  */
  const backPx = back.length >= 4 ? 52 : back.length === 3 ? 56 : 68;
  const backStep = back.length > 1 ? Math.min(backPx - 12, (BACK_ROW_MAX_PX - backPx) / (back.length - 1)) : 0;
  return (
    <div className="relative h-32 w-full" data-testid="battle-squad">
      {back.length > 0 && (
        <div className="absolute inset-x-0 top-0 flex justify-center" data-testid="battle-squad-back">
          {back.map((m, i) => (
            <span key={m.id} className="flex-none" style={{ marginLeft: i === 0 ? 0 : backStep - backPx }}>
              <SquadMember
                profile={m}
                px={backPx}
                mirror={mirror}
                ready={goalUserIds.has(m.id)}
                onProfile={onProfile}
              />
            </span>
          ))}
        </div>
      )}
      <div className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2">
        <SquadMember
          profile={front}
          px={92}
          mirror={mirror}
          ready={goalUserIds.has(front.id)}
          onProfile={onProfile}
          testId="battle-squad-front"
        />
      </div>
    </div>
  );
}

function SquadMember({
  profile,
  px,
  mirror,
  ready,
  onProfile,
  testId,
}: {
  profile: Profile;
  px: number;
  mirror: boolean;
  ready: boolean;
  onProfile: (p: Profile) => void;
  testId?: string;
}) {
  const look = useCharacterLook(profile.id);
  return (
    <button
      type="button"
      onClick={() => onProfile(profile)}
      aria-label={`${profile.nickname} 프로필 보기`}
      data-testid={testId}
      title={profile.nickname}
      className={`grid flex-none place-items-end justify-center ${ready ? "" : "opacity-45 grayscale"}`}
      style={{ width: px, height: px }}
    >
      {look ? (
        <Image
          src={characterSrc(`/characters/char-${look.stage}.png`, look.variant)}
          alt=""
          width={px}
          height={px}
          sizes={`${px}px`}
          // h-full은 grid 안에서 풀리지 않아 원본 비율로 늘어났다(개발 서버 실측 123px) — 크기를 직접 못 박는다
          style={{ width: px, height: px }}
          className={`object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)] ${mirror ? "-scale-x-100" : ""}`}
        />
      ) : (
        // 진화 단계를 모르면 1:1과 같이 동그라미 아바타로 내려간다
        <span className="mb-1 block" style={{ width: Math.round(px * 0.6), height: Math.round(px * 0.6) }}>
          <UserAvatar
            userId={profile.id}
            src={profile.avatar_url}
            label={profile.nickname}
            className="grid h-full w-full place-items-center overflow-hidden rounded-full border-2 border-line bg-surface-2 text-xl"
          />
        </span>
      )}
    </button>
  );
}
