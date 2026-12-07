"use client";

import { useMemo } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Icon } from "@/components/ui/icon";
import { TEAM_COLOR } from "@/components/challenge/team/team-colors";
import { goalLabel, type ChallengeParticipantProfile, type GoalDraft } from "@/lib/challenge";
import { buildGoalScorePreview } from "@/lib/domain/challenge-goal-preview";
import { consentRoomState, reminderAvailability } from "@/lib/domain/challenge-consent";
import { inclusiveDays } from "@/lib/domain/challenge-time";
import type { ChallengeTeam, TeamAssignment } from "@/lib/team-challenge";
import type { UserGoal } from "@/lib/types";

type Profile = ChallengeParticipantProfile;

/**
 * 목표 확인 · 동의 대기실 (Issue #38, 2026-12-07) — 단체전.
 *
 * 동의는 버튼이 아니라 **상대의 목표와 경쟁 조건을 보고 합의하는 일**이다. 그래서 이 카드 하나에
 * 참가자별 실제 목표 · 다 채웠을 때의 기본 점수 · 목표/동의 상태 · 누가 남았는지 · 동의 버튼을 모은다.
 *
 * ⚠️ 상태 판정은 `consentRoomState` 한 곳(서버 규칙과 같은 순서). 버튼이 서버보다 먼저 열리지 않는다.
 * ⚠️ 점수는 `buildGoalScorePreview`(= 점수 엔진)에서만 읽는다. **활동 점수는 운동한 만큼 붙어서
 *    미리 알 수 없다** — 추정해서 더하지 않고 "기본 점수"라고만 쓴다.
 * ⚠️ 색만으로 상태를 말하지 않는다 — 칩마다 글자가 있다.
 * ⚠️ 방장 요청 버튼은 서버가 알려 준 쿨다운(`get_challenge_consent_reminders`)만 따른다.
 *    눌러도 서버가 다시 막는다(6시간/받는 사람/챌린지).
 */
export function ConsentRoomCard({
  members,
  goals,
  approvals,
  userId,
  hostId,
  isHost,
  busy,
  startDate,
  endDate,
  scoringVersion,
  teamSize,
  team,
  rosterReady,
  rosterBlocker,
  reminders,
  now,
  onApprove,
  onRemind,
  onProfile,
  onEditMine,
}: {
  members: readonly Profile[];
  goals: readonly UserGoal[];
  approvals: ReadonlySet<string>;
  userId: string;
  hostId: string;
  isHost: boolean;
  busy: boolean;
  startDate: string;
  endDate: string;
  scoringVersion: number;
  teamSize: number;
  team: { teams: readonly ChallengeTeam[]; assignments: readonly TeamAssignment[] };
  rosterReady: boolean;
  rosterBlocker: string | null;
  /** 미동의자별 다시 보낼 수 있는 시각 (방장만 채워진다) */
  reminders: ReadonlyMap<string, string>;
  now: Date;
  onApprove: (currentlyApproved: boolean) => void;
  /** null = 미동의자 전원 */
  onRemind: (targetUserId: string | null) => void;
  onProfile: (p: Profile) => void;
  /** 내 목표 고치기 — 고치면 서버가 모두의 동의를 지우고 다시 받는다 */
  onEditMine?: () => void;
}) {
  const goalsByUser = useMemo(() => {
    const m = new Map<string, UserGoal[]>();
    for (const g of goals) m.set(g.user_id, [...(m.get(g.user_id) ?? []), g]);
    return m;
  }, [goals]);

  const room = consentRoomState({
    memberIds: members.map((m) => m.id),
    goalUserIds: new Set(goalsByUser.keys()),
    approvedUserIds: approvals,
    userId,
    teamMode: true,
    rosterReady,
    rosterBlocker,
  });

  const periodDays = Math.max(1, inclusiveDays(startDate, endDate));
  const profileOf = (id: string) => members.find((m) => m.id === id);
  const nameOf = (id: string) => profileOf(id)?.nickname ?? "참가자";

  // 팀별로 묶는다. 배정이 없는 사람은 맨 아래 "팀 없음"
  const teamOf = new Map(team.assignments.map((a) => [a.userId, a.teamId]));
  const groups: { key: string; label: string; color: (typeof TEAM_COLOR)["red"] | null; ids: string[] }[] = [
    ...[...team.teams]
      .sort((a, b) => a.slot - b.slot)
      .map((t) => ({
        key: t.id,
        label: t.name,
        color: TEAM_COLOR[t.slot === 1 ? "red" : "blue"],
        ids: members.filter((m) => teamOf.get(m.id) === t.id).map((m) => m.id),
      })),
    {
      key: "none",
      label: "아직 팀이 없어요",
      color: null,
      ids: members.filter((m) => !teamOf.get(m.id)).map((m) => m.id),
    },
  ].filter((g) => g.ids.length > 0);

  const pendingOthers = room.pendingConsentIds.filter((id) => id !== userId);
  const canRemindNow = isHost && room.phase === "consent_open" && pendingOthers.length > 0;
  const anyRemindable = pendingOthers.some((id) => reminderAvailability(reminders.get(id), now).canSend);

  function scoreLine(theirs: readonly UserGoal[]): string | null {
    if (theirs.length === 0) return null;
    const drafts: GoalDraft[] = theirs.map((g) => ({
      type: g.goal_type,
      target: Number(g.target_value),
      qualifier: g.qualifier,
    }));
    const p = buildGoalScorePreview({
      goals: drafts,
      weeklyDays: Number(theirs[0].planned_days),
      periodDays,
      scoringVersion,
    });
    if (!p) return null;
    return p.bonus > 0
      ? `다 채우면 기본 ${p.baseTotal}점 (완료 보너스 +${p.bonus} 포함)`
      : `다 채우면 기본 ${p.baseTotal}점`;
  }

  function personCard(id: string) {
    const p = profileOf(id);
    const theirs = goalsByUser.get(id) ?? [];
    const hasGoal = theirs.length > 0;
    const agreed = approvals.has(id);
    const score = scoreLine(theirs);
    const cool = reminderAvailability(reminders.get(id), now);
    const showRemind = canRemindNow && id !== userId && !agreed;
    const mine = id === userId;
    // ⚠️ 접지 않는다 (사용자 지시 2026-12-07) — 동의 화면은 "각자의 목표를 보고 합의하는 곳"이라
    //    목표가 처음부터 다 보여야 한다. 눌러서 펼치는 구조면 안 보고 동의하게 된다.
    return (
      <li
        key={id}
        className={`rounded-card-sm bg-surface-2 px-3 py-2.5 ${mine ? "ring-1 ring-accent/40" : ""}`}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => p && onProfile(p)}
            aria-label={`${nameOf(id)} 프로필 보기`}
            className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <UserAvatar
              userId={id}
              src={p?.avatar_url ?? null}
              className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-surface text-base"
            />
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">
              {nameOf(id)}
              {mine && <span className="ml-1 text-faint">(나)</span>}
              {id === hostId && <span className="ml-1 text-[11px] text-muted">방장</span>}
            </span>
          </button>
          <span
            className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
              agreed ? "bg-good/15 text-good" : "bg-warn/15 text-warn"
            }`}
          >
            {agreed ? "✓ 동의함" : "○ 동의 대기"}
          </span>
        </div>
        {hasGoal ? (
          <>
            <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-2" aria-label={`${nameOf(id)}의 목표`}>
              {theirs.map((g) => (
                <li key={g.id} className="flex justify-between gap-2 text-[13px]">
                  <span className="min-w-0 truncate">{goalLabel(g.goal_type, g.qualifier)}</span>
                  <span className="flex-none font-mono font-bold">
                    {Number(g.target_value).toLocaleString()}
                    {g.unit ?? ""}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[11.5px] text-muted">
              주 {Number(theirs[0].planned_days)}회 운동 계획
              {score ? ` · ${score}` : ""}
            </p>
          </>
        ) : (
          <p className="mt-2 border-t border-line pt-2 text-[12px] text-muted">아직 목표를 정하지 않았어요</p>
        )}
        {(mine && onEditMine) || showRemind ? (
          <div className="mt-1.5 flex items-center justify-end gap-2">
            {mine && onEditMine && (
              <button
                type="button"
                onClick={onEditMine}
                disabled={busy}
                className="h-11 px-2 text-[12px] font-bold text-accent disabled:opacity-50"
              >
                내 목표 수정
              </button>
            )}
            {showRemind && (
              <>
                {!cool.canSend && <span className="text-[11px] text-muted">{cool.label}</span>}
                <button
                  type="button"
                  onClick={() => onRemind(id)}
                  disabled={busy || !cool.canSend}
                  className="h-11 min-w-[88px] rounded-full border border-accent/50 px-3 text-[12px] font-extrabold text-accent disabled:border-line disabled:text-muted disabled:opacity-60"
                >
                  동의 요청
                </button>
              </>
            )}
          </div>
        ) : null}
      </li>
    );
  }

  const statusLabel =
    room.phase === "all_agreed" ? "모두 동의 완료" : "시작 준비 중";

  return (
    <section
      id="consent-room"
      aria-label="목표 확인 및 동의"
      className="scroll-mt-4 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-extrabold">
          <Icon name="target" size={16} className="text-accent" /> 서로의 목표 확인 · 동의
        </h2>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
            room.phase === "all_agreed" ? "bg-good/15 text-good" : "bg-surface-2 text-muted"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          { k: "참가", v: `${room.joinedCount}/${teamSize * 2}` },
          { k: "목표 설정", v: `${room.goalCount}/${room.joinedCount}` },
          { k: "동의", v: `${room.approvedCount}/${room.joinedCount}` },
        ].map((x) => (
          <div key={x.k} className="rounded-card-sm bg-surface-2 py-2">
            <dt className="text-[11px] text-muted">{x.k}</dt>
            <dd className="font-mono text-[15px] font-extrabold">{x.v}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-2 text-[12.5px] font-bold">{room.nextStep}</p>

      <div className="mt-3 flex flex-col gap-3">
        {groups.map((g) => (
          <div key={g.key}>
            <p className={`mb-1.5 text-[12px] font-extrabold ${g.color ? g.color.text : "text-muted"}`}>
              {g.color && (
                <span aria-hidden className={`mr-1.5 inline-block h-2 w-2 rounded-full ${g.color.bg}`} />
              )}
              {g.label}
              {g.color && g.color.label !== g.label && (
                <span className="ml-1 font-bold text-muted">({g.color.label})</span>
              )}
            </p>
            <ul className="flex flex-col gap-1.5">{g.ids.map(personCard)}</ul>
          </div>
        ))}
      </div>

      {/* 누가 남았나 — 이름으로 말한다 */}
      {room.phase === "goals_pending" && (
        <p className="mt-3 rounded-card-sm bg-surface-2 px-3 py-2 text-[12px]">
          <span className="font-extrabold">목표를 정하는 중: </span>
          {room.pendingGoalIds.map(nameOf).join(", ")}
        </p>
      )}
      {room.phase === "consent_open" && room.pendingConsentIds.length > 0 && (
        <div className="mt-3 rounded-card-sm bg-surface-2 px-3 py-2">
          <p className="text-[12px]">
            <span className="font-extrabold">동의를 기다리는 중: </span>
            {room.pendingConsentIds.map(nameOf).join(", ")}
          </p>
          {canRemindNow && (
            <button
              type="button"
              onClick={() => onRemind(null)}
              disabled={busy || !anyRemindable}
              className="mt-2 h-11 w-full rounded-card-sm border border-accent/50 text-[13px] font-extrabold text-accent disabled:border-line disabled:text-muted disabled:opacity-60"
            >
              {anyRemindable
                ? `미동의자 ${pendingOthers.length}명에게 요청하기`
                : "모두 최근에 요청을 받았어요 — 6시간 뒤 다시 보낼 수 있어요"}
            </button>
          )}
          {!isHost && (
            <p className="mt-1 text-[11px] text-muted">동의 요청은 방장이 보낼 수 있어요</p>
          )}
        </div>
      )}

      {/* 동의 버튼 — 카드가 보이는 동안 화면 아래에 붙는다 */}
      <div className="sticky bottom-2 z-10 mt-3 rounded-card-sm bg-surface pt-1">
        <button
          type="button"
          onClick={() => onApprove(room.iApproved)}
          disabled={busy || !room.canApprove}
          className={`h-12 w-full rounded-card-sm text-[14px] font-extrabold disabled:opacity-50 ${
            room.iApproved
              ? "border border-line bg-surface-2 text-muted"
              : "bg-accent text-black"
          }`}
        >
          {room.iApproved ? "✓ 동의 완료 · 누르면 취소" : "전체 목표 확인 및 동의하기"}
        </button>
        {room.approveBlockedReason && (
          <p className="mt-1 text-center text-[11.5px] text-muted">{room.approveBlockedReason}</p>
        )}
        {room.canApprove && !room.iApproved && (
          <p className="mt-1 text-center text-[11px] text-muted">
            위 목표들을 확인했으면 눌러 주세요. 누가 목표를 바꾸면 다시 확인해요.
          </p>
        )}
      </div>
    </section>
  );
}
