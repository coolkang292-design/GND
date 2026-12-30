"use client";

import { PrivacyHint } from "@/components/privacy/privacy-hint";
import { PRIVACY_HINTS } from "@/lib/domain/privacy-notice";
import { useEffect, useRef, useState } from "react";
import {
  BottomSheet,
  PrimaryButton,
  SheetHeader,
} from "@/components/challenge/bottom-sheet";
import { BattleThumb } from "@/components/challenge/battle/battle-thumb";
import { Icon, type IconName } from "@/components/ui/icon";
import { uploadRecruitPhoto } from "@/lib/avatar";
import { recordFunnelEvent } from "@/lib/analytics-events";
import {
  createChallengeRoom,
  createTogetherChallengeRoom,
  inviteToChallenge,
  setChallengeDiscoverable,
  setChallengeLiveRanking,
  setChallengeRecruitImage,
} from "@/lib/challenge";
import { errorMessage, inviteError } from "@/lib/challenge-errors";
import { canCreateTeamChallenge, createTeamChallengeRoom } from "@/lib/team-challenge";
import {
  isLocalOnlyUrl,
  shareChallengeInvite,
  type ShareResult,
} from "@/lib/challenge-share";
import {
  DEFAULT_START_OFFSET,
  DEFAULT_WEEKS,
  START_OFFSET_CHOICES,
  WEEK_CHOICES,
  challengePeriodFor,
  earliestStartDate,
  inviteShareMessage,
  startOffsetLabel,
} from "@/lib/domain/challenge-invite";
import { TOGETHER_ART } from "@/lib/domain/challenge-art";
import { formatMonthDay, inclusiveDays } from "@/lib/domain/challenge-time";
import type { Challenge } from "@/lib/types";

/** 이름 칸 상한. DB는 40자(`challenges_name_check`)지만 카드 한 줄에 맞게 시안대로 20자 */
export const NAME_MAX = 20;

/** 크루 바로 초대 대상 (빈 대결 대기실에서 고른 사람) */
export type ChallengeInvitee = { id: string; nickname: string };

/** `스칼레또, 아라짱, 민수 외 2명` — 완료·안내 문구용 */
export function inviteeNames(list: readonly { nickname: string }[], max = 3): string {
  const head = list.slice(0, max).map((p) => p.nickname).join(", ");
  return list.length > max ? `${head} 외 ${list.length - max}명` : head;
}

const NO_INVITEES: readonly ChallengeInvitee[] = [];

export type Audience = "public" | "friends" | "solo";

const AUDIENCES: readonly {
  key: Audience;
  /** SVG 아이콘 (2026-10-05 — 금색 비트맵 → 단색 윤곽선, 선택 시 라임) */
  icon: IconName;
  title: string;
  sub: string;
}[] = [
  { key: "public", icon: "users", title: "누구나 참여", sub: "개노답 챌린지에서 참가자를 모집해요" },
  { key: "friends", icon: "handshake", title: "아는 사람끼리", sub: "링크를 공유해서 친구를 초대해요" },
  { key: "solo", icon: "person", title: "나 혼자 먼저", sub: "나중에 사람을 초대할 수 있어요" },
];

type RecruitState = "open" | "blocked" | "failed" | "none";

/** 개인전 / 단체전 (0156). 단체전은 베타 스위치가 켜진 사람에게만 보인다 */
export type CompetitionMode = "individual" | "team";

/** MVP는 3:3만 연다. 서버는 2~5를 받지만 화면에서 고르게 하지 않는다(설계 §4-4) */
export const TEAM_SIZE = 3;

const MODES: readonly { key: CompetitionMode; icon: IconName; title: string; sub: string }[] = [
  { key: "individual", icon: "person", title: "개인전", sub: "각자 목표로 겨뤄 개인 순위를 매겨요" },
  {
    key: "team",
    icon: "users",
    title: `단체전 ${TEAM_SIZE}:${TEAM_SIZE}`,
    sub: `레드 팀과 블루 팀으로 나눠 팀 점수로 겨뤄요 · ${TEAM_SIZE * 2}명이 모여야 시작`,
  },
];

/**
 * 챌린지 방식 (0166, 사용자 요청 2026-12-23). 이름은 부르는 말이고, **무슨 방인지는 설명 줄이 말한다**.
 * 만든 뒤에는 바꿀 수 없다.
 */
export type GoalStyle = "compete" | "together";
const STYLES: readonly { key: GoalStyle; title: string; sub: string }[] = [
  { key: "compete", title: "한판 붙자", sub: "경쟁 · 각자 목표로 겨뤄 순위를 매겨요" },
  { key: "together", title: "한번 뭉치자", sub: "함께 모으기 · 걷고 달린 거리를 다 같이 모아요" },
];
const GOAL_KM_MAX = 100_000;

const TITLE_ID = "create-challenge-title";

/**
 * 새 챌린지 만들기 (2026-09-18 개편).
 *
 * 묻는 것은 **이름 · 기간 · 방식(0166) · 누구와**다. 함께 모으는 방이면 모을 거리를 **정할 수도** 있다(0168). 목표는 여기서 묻지 않는다 —
 * 챌린지 생성과 개인 목표는 따로다. 완료 화면에서 "내 목표 정하기"로 이어진다.
 *
 * "누구와"는 새 상태를 만들지 않고 **기존 기능에 옮겨 담는다**:
 *   · 누구나 참여   → `discoverable = true` (피드·둘러보기에 모집 카드, 0085)
 *   · 아는 사람끼리 → 비공개 + 완료 화면의 대표 버튼이 **초대 링크 공유**
 *   · 나 혼자 먼저  → 비공개, 바로 끝
 *
 * ⚠️⚠️ **오늘 시작은 만들 수 없다.** 시작일 = 오늘 + 모집 기간(최소 1일,
 *    `challengePeriodFor`). 오늘 시작하는 방은 탭을 한 번 더 여는 것만으로
 *    `autostart_due_challenges`가 시작시켜 초대가 닫힌다(2026-08-17 실측).
 *
 * ⚠️ 방은 반드시 `create_challenge_room`으로 만든다 — 직접 INSERT하면 host 참가
 *    행이 안 생겨 내가 만든 방이 내 목록에 안 뜬다(0044).
 *
 * ⚠️ 공개 모집 켜기가 실패해도 **방을 되돌리지 않는다.** 방장당 공개 모집은
 *    1건이라(`challenges_one_open_recruit_per_host`, 0089) 이미 열어 둔 모집이 있으면
 *    막힌다. 방은 비공개로 남기고 이유를 말한다 — 관리(⋯)에서 다시 켤 수 있다.
 */
export function CreateChallengeFlow({
  userId,
  todayKey,
  onClose,
  onCreated,
  onSetGoal,
  initialAudience = "public",
  invitees = NO_INVITEES,
}: {
  userId: string;
  todayKey: string;
  /**
   * "누구와"의 처음 선택 (2026-12-06). 빈 대결 대기실의 "친구 불러오기"는 `friends`로 연다 —
   * 그래야 완료 화면의 대표 버튼이 친구 초대(링크 공유)가 된다. 다른 곳은 기본값(누구나 참여) 그대로.
   */
  initialAudience?: Audience;
  /**
   * 방을 만든 **직후** 앱 안에서 초대할 크루 (2026-12-06, 빈 대결 대기실 P1). 사람마다
   * `invite_to_challenge`를 불러 상대에게 초대 알림이 간다. 사용자가 대기실에서 직접 고른 사람뿐이다 —
   * 자동으로 채우지 않는다. 일부가 실패해도 방은 되돌리지 않고, 보낸 사람·못 보낸 사람을 그대로 말한다.
   */
  invitees?: readonly ChallengeInvitee[];
  /** 만들기 전에 닫았다 (또는 완료 화면에서 ✕) — 만든 방이 있으면 그 id */
  onClose: (createdId: string | null) => void;
  /** 방이 만들어졌다 — 목록을 다시 읽을 때 쓴다 */
  onCreated: (challenge: Challenge) => void;
  /** 완료 화면의 "내 목표 정하기" */
  onSetGoal: (challengeId: string) => void;
}) {
  const [name, setName] = useState("");
  const [weeks, setWeeks] = useState<number>(DEFAULT_WEEKS);
  const [startOffset, setStartOffset] = useState<number>(DEFAULT_START_OFFSET);
  const [showStart, setShowStart] = useState(false);
  const [customDates, setCustomDates] = useState<{ start: string; end: string } | null>(null);
  const [audienceChoice, setAudience] = useState<Audience>(initialAudience);
  /*
    단체전 (Issue #35). ⚠️ 선택지는 서버가 "만들 수 있다"고 답한 사람에게만 보인다
    (`can_create_team_challenge`). 숨기는 것은 안내일 뿐 — 만드는 RPC가 다시 막는다.
  */
  const [teamAllowed, setTeamAllowed] = useState(false);
  const [mode, setMode] = useState<CompetitionMode>("individual");
  const [style, setStyle] = useState<GoalStyle>("compete");
  const isTogether = style === "together";
  /** 모을 거리를 정하는가 (0168) — 기본은 안 정한다. 그러면 모은 거리만 보인다 */
  const [goalOn, setGoalOn] = useState(false);
  /** 함께 모을 거리(km) — 글자로 둔다. 지우는 중에 0이 되지 않게 */
  const [goalKm, setGoalKm] = useState("100");
  // 단체전은 팀끼리 겨루는 방이라 공동 목표와 함께 쓸 수 없다 (서버 제약 0166)
  const isTeam = teamAllowed && mode === "team" && !isTogether;
  /*
    ⚠️ 단체전은 **공개 모집이 없다**(서버 트리거 `team_not_discoverable`). 모르는 사람이
       7번째로 들어오려다 막히는 흐름을 안 만들려고다. 그래서 단체전이면 `누구나 참여`를
       숨기고, 골라 둔 값이 public이면 `아는 사람끼리`로 읽는다(상태는 그대로 둬서 개인전으로
       돌아가면 원래 선택이 살아난다).
  */
  const audience: Audience = isTeam && audienceChoice === "public" ? "friends" : audienceChoice;
  /** 실시간 랭킹 공개 (0115) — 기본 꺼짐 */
  const [liveRanking, setLiveRanking] = useState(false);
  /*
    챌린지 사진 (2026-09-18 사용자 지시 — "챌린지 만들 때도 사진을 추가하게 해야지").

    시안은 목록 카드·상세가 **전부 사진**인데, 그 사진을 넣을 자리가 `⋯ 관리`
    안에만 있었다. 만들고 나서 따로 들어가야 하니 실제로는 아무도 안 넣는다.

    ⚠️ **고르는 즉시 올린다.** 방이 아직 없어서 DB에는 못 적지만, 업로드는
       방과 무관하다(`avatars` 버킷 · 경로 첫 칸이 uid). 올라간 실제 URL만
       미리보기로 그린다 — `URL.createObjectURL`로 앞당기면 업로드가 실패했는데
       성공한 것처럼 보인다(`invite-sheet.tsx`와 같은 규약).
    ⚠️ 방을 만든 **뒤에** `setChallengeRecruitImage`로 적는다. 그 호출이 실패해도
       방은 이미 만들어졌다 — 되돌리지 말고 이유만 말한다(모집 켜기와 같은 규칙).
  */
  const [image, setImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const imageFileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    challenge: Challenge;
    audience: Audience;
    recruit: RecruitState;
    team: boolean;
    /** 사진을 골랐는데 못 적었다 — 완료 화면에서 말한다 */
    imageFailed: boolean;
    /** 크루 바로 초대 결과 (`invitees`가 없으면 둘 다 빈 배열) */
    invited: ChallengeInvitee[];
    inviteFailed: { nickname: string; reason: string }[];
  } | null>(null);
  const [share, setShare] = useState<ShareResult | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  // 퍼널 (0109) — 만들기 화면을 열었다. 만들었는지는 challenges가 안다.
  useEffect(() => {
    void recordFunnelEvent("challenge_create_started", userId);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    void canCreateTeamChallenge().then((ok) => {
      if (!cancelled) setTeamAllowed(ok);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const minStart = earliestStartDate(todayKey);
  const period = customDates
    ? { startDate: customDates.start, endDate: customDates.end }
    : challengePeriodFor(todayKey, startOffset, weeks);
  const periodDays = inclusiveDays(period.startDate, period.endDate);

  async function pickImage(file: File | undefined) {
    if (!file || imageBusy) return;
    setImageBusy(true);
    setNotice(null);
    try {
      setImage(await uploadRecruitPhoto(userId, file));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "사진을 올리지 못했어요");
    } finally {
      setImageBusy(false);
      // 같은 파일을 다시 고를 수 있게 비운다 — 안 비우면 onChange가 안 뜬다
      if (imageFileRef.current) imageFileRef.current.value = "";
    }
  }

  async function create() {
    if (busy) return;
    setNotice(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setNotice("챌린지 이름을 입력하세요");
      return;
    }
    if (trimmed.length > NAME_MAX) {
      setNotice(`이름은 ${NAME_MAX}자까지예요`);
      return;
    }
    if (!period.startDate || !period.endDate || period.startDate > period.endDate) {
      setNotice("기간을 확인하세요 (시작일 ≤ 종료일)");
      return;
    }
    // ⚠️ `min` 속성만으로는 못 막는다 — 날짜 칸은 손으로 칠 수 있다. 이유를 같이 쓴다.
    if (period.startDate < minStart) {
      setNotice(
        `시작일은 ${formatMonthDay(minStart)}부터예요 — 시작하면 초대가 닫혀서, 사람을 모을 하루가 필요해요`,
      );
      return;
    }

    const km = Number(goalKm);
    if (isTogether && goalOn && !(Number.isInteger(km) && km >= 1 && km <= GOAL_KM_MAX)) {
      setNotice("함께 모을 거리를 1~100,000km 사이 숫자로 적어 주세요");
      return;
    }

    setBusy(true);
    try {
      const ch = isTogether
        ? await createTogetherChallengeRoom({
            name: trimmed,
            startDate: period.startDate,
            endDate: period.endDate,
            goalKm: goalOn ? km : null,
          })
        : isTeam
        ? await createTeamChallengeRoom({
            name: trimmed,
            startDate: period.startDate,
            endDate: period.endDate,
            teamSize: TEAM_SIZE,
          })
        : await createChallengeRoom({
            name: trimmed,
            startDate: period.startDate,
            endDate: period.endDate,
          });
      /*
        방이 생긴 뒤에야 적을 수 있다. 실패해도 **방은 되돌리지 않는다** —
        공개 모집 켜기와 같은 규칙이다(§3).

        ⚠️ 여기서 `setNotice`를 쓰면 안 된다. 곧바로 완료 화면으로 넘어가고
           그 화면은 `notice`를 그리지 않아서 **아무 말도 안 한 것이 된다**
           (2026-09-18 테스트에서 잡았다). 완료 화면이 읽는 상태로 넘긴다.
      */
      let imageFailed = false;
      if (image) {
        try {
          await setChallengeRecruitImage(ch.id, image);
          ch.recruit_image_url = image;
        } catch {
          imageFailed = true;
        }
      }
      let recruit: RecruitState = "none";
      if (audience === "public" && !isTeam) {
        try {
          await setChallengeDiscoverable(ch.id, true);
          recruit = "open";
        } catch (e) {
          recruit =
            e instanceof Error && e.message === "recruit_already_open"
              ? "blocked"
              : "failed";
        }
      }
      // 실시간 랭킹 공개 (0115) — 방을 만든 뒤에 적는다. 실패해도 방은 되돌리지 않는다
      // (위 공개 모집과 같은 규칙). 실패하면 비공개(기본값)로 남고 방장이 ⋯에서 다시 켤 수 있다.
      let liveSaved = false;
      if (liveRanking && !isTogether) {
        try {
          await setChallengeLiveRanking(ch.id, true);
          liveSaved = true;
        } catch {
          liveSaved = false;
        }
      }
      // 크루 바로 초대 — 방이 생긴 뒤에야 할 수 있다. 한 명씩 보낸다(서버가 방 행을 잠그므로
      // 한꺼번에 보내도 빨라지지 않는다). 실패해도 **방은 되돌리지 않는다** — 위와 같은 규칙.
      const invited: ChallengeInvitee[] = [];
      const inviteFailed: { nickname: string; reason: string }[] = [];
      for (const p of invitees) {
        try {
          await inviteToChallenge(ch.id, p.id);
          invited.push(p);
        } catch (e) {
          inviteFailed.push({ nickname: p.nickname, reason: inviteError(e) });
        }
      }
      setCreated({
        challenge: { ...ch, discoverable: recruit === "open", live_ranking: liveSaved },
        audience,
        recruit,
        team: isTeam,
        imageFailed,
        invited,
        inviteFailed,
      });
      onCreated(ch);
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function doShare() {
    if (!created || shareBusy) return;
    setShareBusy(true);
    try {
      const r = await shareChallengeInvite({
        challengeId: created.challenge.id,
        challengeName: created.challenge.name,
        inviteCode: created.challenge.invite_code ?? null,
        userId,
      });
      setShare(r);
    } finally {
      setShareBusy(false);
    }
  }

  /* ── 완료 화면 ─────────────────────────────────────────────── */
  if (created) {
    const ch = created.challenge;
    // 단체전은 6명을 모아야 시작한다 — 대표 버튼이 언제나 초대 링크다
    // 함께 모으는 방은 목표 단계가 없다 — 할 일은 초대뿐이다 (0169)
    const together = ch.goal_style === "together";
    const friendsFirst = created.audience === "friends" || created.team || together;
    const days = inclusiveDays(todayKey, ch.start_date) - 1;
    const shareButtonLabel = shareBusy ? "링크 준비 중…" : "친구 초대하기";

    return (
      <BottomSheet
        titleId={TITLE_ID}
        onClose={() => onClose(ch.id)}
        header={
          <SheetHeader titleId={TITLE_ID} title="챌린지 만들기" onClose={() => onClose(ch.id)} />
        }
        footer={
          <>
            <PrimaryButton
              onClick={friendsFirst ? () => void doShare() : () => onSetGoal(ch.id)}
              disabled={friendsFirst && shareBusy}
            >
              {friendsFirst ? shareButtonLabel : "내 목표 정하기"}
            </PrimaryButton>
            {!together && (
              <button
                type="button"
                onClick={friendsFirst ? () => onSetGoal(ch.id) : () => void doShare()}
                disabled={!friendsFirst && shareBusy}
                className="mt-2 h-10 w-full text-[13.5px] font-bold text-accent disabled:opacity-50"
              >
                {friendsFirst ? "내 목표 정하기 ›" : `${shareButtonLabel} ›`}
              </button>
            )}
          </>
        }
      >
        <div className="flex flex-col items-center pt-2 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full border-2 border-accent text-2xl font-extrabold text-accent">
            ✓
          </span>
          <p className="mt-3 text-[20px] font-extrabold">챌린지가 만들어졌어요</p>
          <p className="mt-2 text-[16px] font-extrabold">{ch.name}</p>
          <p className="mt-0.5 font-mono text-[13px] text-muted">
            {formatMonthDay(ch.start_date)} ~ {formatMonthDay(ch.end_date)}
          </p>
          {created.team && (
            <p className="mt-2 rounded-full border border-accent/50 px-3 py-1 text-[12px] font-extrabold text-accent">
              단체전 {TEAM_SIZE}:{TEAM_SIZE} · 레드 vs 블루
            </p>
          )}
          {ch.goal_style === "together" && (
            <p className="mt-2 rounded-full border border-accent/50 px-3 py-1 text-[12px] font-extrabold text-accent">
              한번 뭉치자 ·{" "}
              {ch.community_goal_km == null
                ? "목표 거리 없이 모으기"
                : `다 같이 ${Number(ch.community_goal_km).toLocaleString("ko-KR")}km`}
            </p>
          )}
          <p className="mt-2 rounded-full bg-surface-2 px-3 py-1 text-[12px] font-bold text-muted">
            {days > 0 ? `모집 기간 ${days}일 · ` : ""}
            {created.team
              ? `${formatMonthDay(ch.start_date)}에 조건이 맞으면 시작해요`
              : `${formatMonthDay(ch.start_date)}에 자동으로 시작해요`}
          </p>
        </div>

        {created.invited.length > 0 && (
          <p
            className="mt-4 rounded-card-sm border border-good/40 bg-good-weak px-3 py-2 text-center text-[12.5px] font-bold text-good"
            data-testid="create-invited"
          >
            ✓ {created.invited.length}명에게 초대를 보냈어요 · {inviteeNames(created.invited)}
            <span className="mt-0.5 block text-[11.5px] font-medium">수락하면 내 챌린지에 함께 보여요</span>
          </p>
        )}
        {created.inviteFailed.length > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2 text-[12.5px] font-bold text-warn"
            data-testid="create-invite-failed"
          >
            {created.inviteFailed.length}명에게는 초대를 보내지 못했어요
            <ul className="mt-1 text-[11.5px] font-medium">
              {created.inviteFailed.map((f) => (
                <li key={f.nickname}>
                  {f.nickname} — {f.reason}
                </li>
              ))}
            </ul>
            <span className="mt-1 block text-[11.5px] font-medium text-muted">
              아래 친구 초대하기(링크)나 상세 화면의 관리(⋯)에서 다시 부를 수 있어요.
            </span>
          </div>
        )}
        {created.recruit === "open" && (
          <p className="mt-4 rounded-card-sm border border-good/40 bg-good-weak px-3 py-2 text-center text-[12.5px] font-bold text-good">
            ✓ 모집 시작됨 · 피드와 둘러보기에 올라갔어요
          </p>
        )}
        {created.recruit === "blocked" && (
          <p role="alert" className="mt-4 rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2 text-[12.5px] font-bold text-warn">
            이미 공개 모집 중인 챌린지가 있어서 이 챌린지는 비공개로 만들었어요.
            상세 화면의 관리(⋯)에서 바꿀 수 있어요.
          </p>
        )}
        {created.imageFailed && (
          <p role="alert" className="mt-4 rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2 text-[12.5px] font-bold text-warn">
            사진은 저장하지 못했어요. 상세 화면의 관리(⋯)에서 다시 넣을 수 있어요.
          </p>
        )}
        {created.recruit === "failed" && (
          <p role="alert" className="mt-4 rounded-card-sm border border-warn/40 bg-surface-2 px-3 py-2 text-[12.5px] font-bold text-warn">
            공개 모집을 켜지 못했어요. 상세 화면의 관리(⋯)에서 다시 켤 수 있어요.
          </p>
        )}

        {created.team ? (
          /* ⚠️ 개인전 문구("목표를 정한 사람과 함께 시작")를 쓰면 거짓말이다 — 단체전은
                autostart가 사람을 빼지 않고, 조건이 안 맞으면 시작하지 않는다(0157). */
          <p className="mt-4 text-center text-[12px] text-muted">
            {TEAM_SIZE * 2}명이 모이고 두 팀을 {TEAM_SIZE}명씩 나눈 뒤, 모두 목표를 정하고 확인하면
            시작해요. 시작일에 조건이 안 맞으면 시작하지 않고 방장에게 알려 드려요.
          </p>
        ) : (
          <p className="mt-4 text-center text-[12px] text-muted">
            {together
              ? "따로 준비할 것은 없어요. 시작한 뒤에도 끝나는 날까지 들어올 수 있어요."
              : "시작일까지 목표를 정한 사람과 함께 시작해요. 목표를 정하면 시작일을 알림으로 알려드려요."}
          </p>
        )}

        {share && (
          <div className="mt-3 rounded-card-sm bg-surface-2 px-3 py-2">
            <p className="text-[12px] font-bold text-accent">
              {share.url ? inviteShareMessage(share.outcome) : "링크를 만들지 못했어요 — 잠시 뒤 다시 눌러 주세요"}
            </p>
            {share.url && share.outcome === "manual" && (
              <p className="mt-1 break-all text-[11px] text-muted">{share.url}</p>
            )}
            {share.url && isLocalOnlyUrl(share.url) && (
              <p className="mt-1 text-[11px] font-bold text-warn">
                ⚠️ 개발 서버 주소예요. 다른 기기(폰)에서는 안 열려요.
              </p>
            )}
          </div>
        )}
      </BottomSheet>
    );
  }

  /* ── 입력 화면 ─────────────────────────────────────────────── */
  return (
    <BottomSheet
      titleId={TITLE_ID}
      onClose={() => onClose(null)}
      header={
        <SheetHeader titleId={TITLE_ID} title="새 챌린지 만들기" onClose={() => onClose(null)} />
      }
      footer={
        <>
          {notice && (
            <p role="alert" className="mb-2 text-center text-[12.5px] font-bold text-warn">
              {notice}
            </p>
          )}
          {invitees.length > 0 && (
            // 버튼을 누르면 상대에게 알림이 간다 — 누르기 **전에** 누구에게 가는지 말한다
            <p className="mb-2 text-center text-[12px] font-bold text-text" data-testid="create-invitees-hint">
              만들면 {inviteeNames(invitees)}님에게 초대 알림을 보내요
            </p>
          )}
          <PrimaryButton onClick={() => void create()} disabled={busy}>
            {busy ? (invitees.length > 0 ? "만들고 초대하는 중…" : "만드는 중…") : "챌린지 만들기"}
          </PrimaryButton>
        </>
      }
    >
      {/*
        챌린지 사진 — 시안의 목록 카드·상세가 전부 사진이라 **여기서** 받는다.
        비율은 둘러보기 카드(세로로 긴 썸네일)가 아니라 **상세 히어로(16:9)**에 맞춘다.
        카드는 이 사진을 잘라 쓰고, 상세는 통째로 쓴다.
      */}
      <button
        type="button"
        onClick={() => imageFileRef.current?.click()}
        disabled={imageBusy}
        className="relative block aspect-[16/9] w-full overflow-hidden rounded-card border border-line bg-surface-2 disabled:opacity-60"
      >
        {image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted">
            <Icon name="camera" size={26} className="text-accent" />
            <span className="text-[12.5px] font-bold">챌린지 사진 넣기</span>
            <span className="text-[11px] text-faint">목록과 상세에 이 사진이 보여요 · 선택</span>
          </span>
        )}
        {image && (
          <span className="absolute right-2 bottom-2 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white">
            {imageBusy ? "올리는 중…" : "사진 바꾸기"}
          </span>
        )}
        {imageBusy && !image && (
          <span className="absolute inset-0 grid place-items-center bg-black/50 text-[12.5px] font-bold text-white">
            올리는 중…
          </span>
        )}
      </button>
      {image && (
        <button
          type="button"
          onClick={() => setImage(null)}
          disabled={imageBusy}
          className="mt-1 text-[11.5px] font-bold text-faint underline disabled:opacity-50"
        >
          사진 빼기
        </button>
      )}
      <input
        ref={imageFileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => void pickImage(e.target.files?.[0])}
      />

      <label htmlFor="challenge-name" className="mt-4 block text-[13px] font-bold text-muted">
        챌린지 이름
      </label>
      <input
        id="challenge-name"
        autoFocus
        value={name}
        maxLength={NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        placeholder="예: 30일 아침 운동"
        className="mt-1.5 h-12 w-full rounded-card-sm border border-line bg-surface-2 px-3.5 text-[15px] font-bold outline-none focus:border-accent"
      />
      {/* 시안 ③ — 왼쪽 안내 · 오른쪽 글자 수. 이름만 보고는 어떤 챌린지인지 모른다 */}
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="text-[11px] text-faint">어떤 챌린지인가요?</span>
        <span className="font-mono text-[11px] text-faint">
          {name.length}/{NAME_MAX}
        </span>
      </div>

      <p className="mt-2 text-[13px] font-bold text-muted">챌린지 기간</p>
      <div className="mt-1.5 flex gap-2" role="radiogroup" aria-label="챌린지 기간">
        {WEEK_CHOICES.map((w) => {
          const on = !customDates && weeks === w;
          return (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setCustomDates(null);
                setWeeks(w);
              }}
              className={`h-12 flex-1 rounded-full border text-[15px] font-extrabold ${
                on ? "border-accent bg-accent/15 text-accent" : "border-line bg-surface-2"
              }`}
            >
              {w}주
            </button>
          );
        })}
      </div>

      <div className="mt-2 rounded-card-sm bg-surface-2 px-3 py-2 text-[12.5px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold">
            {formatMonthDay(period.startDate)} ~ {formatMonthDay(period.endDate)}
            <span className="ml-1 font-normal text-muted">({periodDays}일)</span>
          </span>
          <button
            type="button"
            onClick={() => setShowStart((v) => !v)}
            aria-expanded={showStart}
            className="flex-none text-[12px] font-bold text-accent"
          >
            시작일 바꾸기
          </button>
        </div>
        <p className="mt-0.5 text-[11.5px] text-muted">
          {isTogether ? "시작한 뒤에도 끝나는 날까지 링크로 들어올 수 있어요" : "시작 전까지 사람을 모으고 각자 목표를 정해요"}
        </p>
        {showStart && (
          <div className="mt-2 border-t border-line pt-2">
            <div className="flex gap-1.5" role="radiogroup" aria-label="시작 시점">
              {START_OFFSET_CHOICES.map((d) => {
                const on = !customDates && startOffset === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setCustomDates(null);
                      setStartOffset(d);
                    }}
                    className={`h-9 flex-1 rounded-full border text-[12.5px] font-bold ${
                      on ? "border-accent bg-accent/15 text-accent" : "border-line bg-surface"
                    }`}
                  >
                    {startOffsetLabel(d)} 시작
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                setCustomDates((c) =>
                  c ? null : { start: period.startDate, end: period.endDate },
                )
              }
              className="mt-2 text-[12px] font-bold text-muted underline underline-offset-2"
            >
              {customDates ? "직접 설정 닫기" : "직접 날짜 설정"}
            </button>
            {customDates && (
              <div className="mt-2 flex gap-2">
                <label className="flex-1 text-[11px] font-bold text-muted">
                  시작일
                  {/* ⚠️ `min`은 시작일에만 건다. 종료일에 걸면 "시작일보다 뒤"라는
                      진짜 규칙과 겹쳐 엉뚱한 날짜를 못 고르게 된다. */}
                  <input
                    type="date"
                    aria-label="시작일"
                    min={minStart}
                    value={customDates.start}
                    onChange={(e) => setCustomDates({ ...customDates, start: e.target.value })}
                    className="mt-1 h-10 w-full rounded-card-sm border border-line bg-surface px-2 text-[13px]"
                  />
                </label>
                <label className="flex-1 text-[11px] font-bold text-muted">
                  종료일
                  <input
                    type="date"
                    aria-label="종료일"
                    value={customDates.end}
                    onChange={(e) => setCustomDates({ ...customDates, end: e.target.value })}
                    className="mt-1 h-10 w-full rounded-card-sm border border-line bg-surface px-2 text-[13px]"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mt-4 text-[13px] font-bold text-muted">어떤 챌린지로 할까요?</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="어떤 챌린지로 할까요">
        {STYLES.map((s) => {
          const on = style === s.key;
          return (
            <button
              key={s.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setStyle(s.key)}
              className={`flex flex-col items-start gap-1.5 rounded-card border px-3 py-3 text-left ${
                on ? "border-accent bg-accent-weak" : "border-line bg-surface-2"
              }`}
            >
              {s.key === "compete" ? (
                <BattleThumb team={false} className="!h-[84px] !w-full" />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={TOGETHER_ART}
                  alt=""
                  className="h-[84px] w-full rounded-[12px] border border-accent/50 object-cover object-[70%_12%]"
                />
              )}
              <span className="text-[16px] font-black italic">{s.title}</span>
              <span className="text-[11.5px] leading-snug break-keep text-muted">{s.sub}</span>
            </button>
          );
        })}
      </div>
      {isTogether && !goalOn && (
        <div className="mt-2 rounded-card-sm bg-surface-2 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setGoalOn(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-card-sm border border-accent/60 text-[14px] font-extrabold text-accent"
          >
            <Icon name="target" size={16} />
            모을 거리 설정하기
          </button>
          <p className="mt-1.5 text-[11.5px] break-keep text-muted">
            안 정해도 돼요. 그러면 다 같이 모은 거리만 보여요. 만든 뒤에는 바꿀 수 없어요.
          </p>
        </div>
      )}
      {isTogether && goalOn && (
        <div className="mt-2 rounded-card-sm bg-surface-2 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="challenge-goal-km" className="text-[12.5px] font-bold">
              다 같이 모을 거리
            </label>
            <button
              type="button"
              onClick={() => setGoalOn(false)}
              className="tap-44 min-h-9 px-1 text-[12px] font-bold text-muted underline underline-offset-2"
            >
              거리 안 정하기
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              id="challenge-goal-km"
              inputMode="numeric"
              value={goalKm}
              onChange={(e) => setGoalKm(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              className="h-11 w-28 rounded-card-sm border border-line bg-surface px-3 text-right text-[16px] font-extrabold tabular-nums outline-none focus:border-accent"
            />
            <span className="text-[14px] font-bold">km</span>
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted">
            5명이 20km씩이면 100km예요. 싸이클은 거리에 넣지 않아요. 만든 뒤에는 바꿀 수 없어요.
          </p>
        </div>
      )}

      {teamAllowed && !isTogether && (
        <>
          <p className="mt-4 flex items-center gap-1.5 text-[13px] font-bold text-muted">
            어떻게 겨룰까요?
            <span className="rounded-full bg-accent/15 px-1.5 py-px text-[10.5px] font-extrabold text-accent">
              베타
            </span>
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="어떻게 겨룰까요">
            {MODES.map((m) => {
              const on = mode === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setMode(m.key)}
                  className={`flex flex-col items-start gap-1 rounded-card border px-3 py-3 text-left ${
                    on ? "border-accent/70 bg-surface-2" : "border-line bg-surface-2"
                  }`}
                >
                  <Icon name={m.icon} size={22} className={on ? "text-accent" : "text-muted"} />
                  <span className="text-[14.5px] font-extrabold">{m.title}</span>
                  <span className="text-[11.5px] leading-snug text-muted">{m.sub}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <p className="mt-4 text-[13px] font-bold text-muted">누구를 위한 챌린지인가요?</p>
      <div
        className="mt-1.5 flex flex-col gap-2"
        role="radiogroup"
        aria-label="누구를 위한 챌린지인가요"
      >
        {AUDIENCES.filter((a) => !(isTeam && a.key === "public")).map((a) => {
          const on = audience === a.key;
          return (
            <button
              key={a.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setAudience(a.key)}
              className={`flex items-center gap-3 rounded-card border px-3.5 py-3 text-left ${
                on ? "border-accent/70 bg-surface-2" : "border-line bg-surface-2"
              }`}
            >
              <Icon name={a.icon} size={24} className={on ? "text-accent" : "text-muted"} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-extrabold">{a.title}</span>
                <span className="block text-[12px] text-muted">{a.sub}</span>
              </span>
              <span
                className={`grid h-6 w-6 flex-none place-items-center rounded-full border text-[13px] font-extrabold ${
                  on ? "border-accent bg-accent text-accent-ink" : "border-line"
                }`}
                aria-hidden
              >
                {on && <Icon name="check" size={14} strokeWidth={2.6} />}
              </span>
            </button>
          );
        })}
      </div>
      {/* 2026-12-02 — 공개 모집은 크루 밖 둘러보기에 노출된다(0085). 고를 때 말한다 */}
      {isTeam && (
        <p className="mt-2 text-[11.5px] text-muted">
          단체전은 공개 모집 없이 초대 링크로만 모여요 — 정원이 {TEAM_SIZE * 2}명이라서예요.
        </p>
      )}
      {audience === "public" && (
        <PrivacyHint className="mt-2">{PRIVACY_HINTS.publicRecruit}</PrivacyHint>
      )}

      {/* 실시간 랭킹 공개 (0115, 2026-10-05 사용자 지시) — 기본은 꺼짐(옛 규칙: 진행 중엔
          내 진행률만, 종료일에 한꺼번에 공개). 켜면 진행 중에도 종합점수 TOP 3가 보인다. */}
      {!isTogether && (
      <button
        type="button"
        role="switch"
        aria-checked={liveRanking}
        onClick={() => setLiveRanking((v) => !v)}
        className={`mt-4 flex w-full items-center gap-3 rounded-card border px-3.5 py-3 text-left ${
          liveRanking ? "border-accent/60 bg-surface-2" : "border-line bg-surface-2"
        }`}
      >
        <Icon name="ranking" size={24} className={liveRanking ? "text-accent" : "text-muted"} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-extrabold">실시간 랭킹 공개</span>
          <span className="block text-[12px] text-muted">
            {liveRanking
              ? "진행 중에도 종합점수 TOP 3와 내 순위가 보여요"
              : "끄면 진행 중엔 내 진행률만, 순위는 종료일에 공개돼요"}
          </span>
        </span>
        <span
          aria-hidden
          className={`relative h-6 w-11 flex-none rounded-full transition-colors ${
            liveRanking ? "bg-accent-fill" : "bg-surface-3"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              liveRanking ? "translate-x-[22px]" : "translate-x-0.5"
            }`}
          />
        </span>
      </button>
      )}

      <p className="mt-3 flex items-center gap-1.5 rounded-card-sm border border-line bg-surface-2/60 px-3 py-2 text-[12px] font-bold">
        <Icon name="camera" size={15} className="text-accent" />이 챌린지는 사진 인증한 운동만 집계돼요
      </p>
    </BottomSheet>
  );
}
