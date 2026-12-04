"use client";

import { useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Icon } from "@/components/ui/icon";
import type { ChallengeParticipantProfile } from "@/lib/challenge";
import { teamRoster, teamSetupChecks } from "@/lib/domain/team-setup";
import type { ChallengeTeam, TeamAssignment } from "@/lib/team-challenge";
import { TEAM_COLOR } from "./team-colors";

type Profile = ChallengeParticipantProfile;

/**
 * 단체전 대기실 (Issue #35 §4-4) — 레드/블루 슬롯 · 방장 배정 · 시작 조건.
 *
 * ⚠️ 배정·정원·시작 조건은 **서버가 강제한다**(0157). 이 화면의 버튼 잠금은 안내일 뿐이다.
 * ⚠️ 단체전은 목표 확인(동의)이 **시작 조건**이다 — 개인전처럼 "일찍 시작" 접힘 안에
 *    숨기면 자동 시작이 영영 안 된다(team_start_blocker는 자동 시작에도 동의를 요구한다).
 *    그래서 확인 버튼을 여기 체크리스트 바로 아래에 둔다.
 */
export function TeamWaitingRoom({
  teamSize,
  teams,
  assignments,
  members,
  goalUserIds,
  approvedUserIds,
  userId,
  isHost,
  busy,
  onAssign,
  onRandomize,
  onRename,
  onApprove,
  onProfile,
}: {
  teamSize: number;
  teams: readonly ChallengeTeam[];
  /** joined 참가자 전원의 배정 */
  assignments: readonly TeamAssignment[];
  members: readonly Profile[];
  goalUserIds: ReadonlySet<string>;
  approvedUserIds: ReadonlySet<string>;
  userId: string;
  isHost: boolean;
  busy: boolean;
  onAssign: (userId: string, teamId: string | null) => void;
  onRandomize: () => void;
  onRename: (teamId: string, name: string) => void;
  onApprove: (currentlyApproved: boolean) => void;
  onProfile: (p: Profile) => void;
}) {
  const [renaming, setRenaming] = useState<{ teamId: string; name: string } | null>(null);
  const roster = teamRoster({ teamSize, teams, assignments });
  const setup = teamSetupChecks({
    teamSize,
    teams,
    assignments,
    goalUserIds,
    approvedUserIds,
  });
  const profileOf = (id: string) => members.find((m) => m.id === id);
  const need = teamSize * 2;
  const iApproved = approvedUserIds.has(userId);
  const goalsCheck = setup.checks.find((c) => c.key === "goals");
  const consentCheck = setup.checks.find((c) => c.key === "consent");

  function personRow(id: string, opts: { teamId: string | null }) {
    const p = profileOf(id);
    const nickname = p?.nickname ?? "참가자";
    const otherTeam = roster.teams.find((t) => t.id !== opts.teamId);
    return (
      <li key={id} className="flex items-center gap-2 py-1.5">
        <button
          type="button"
          onClick={() => p && onProfile(p)}
          aria-label={`${nickname} 프로필 보기`}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <UserAvatar
            userId={id}
            src={p?.avatar_url ?? null}
            className="grid h-7 w-7 flex-none place-items-center overflow-hidden rounded-full bg-surface-2 text-sm"
          />
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">
            {nickname}
            {id === userId && <span className="ml-0.5 text-faint">(나)</span>}
          </span>
          <span
            aria-label={goalUserIds.has(id) ? "목표 정함" : "목표 정하는 중"}
            className={`h-2 w-2 flex-none rounded-full ${goalUserIds.has(id) ? "bg-good" : "bg-surface-3"}`}
          />
        </button>
        {isHost && opts.teamId !== null && otherTeam && (
          <button
            type="button"
            onClick={() => onAssign(id, otherTeam.id)}
            disabled={busy || otherTeam.full}
            aria-label={`${nickname}을(를) ${otherTeam.name} 팀으로 옮기기`}
            className={`flex-none rounded-full border px-1.5 py-0.5 text-[10.5px] font-extrabold disabled:opacity-35 ${TEAM_COLOR[otherTeam.slot === 1 ? "red" : "blue"].border} ${TEAM_COLOR[otherTeam.slot === 1 ? "red" : "blue"].text}`}
          >
            ⇄
          </button>
        )}
        {/* 빼기 — 두 팀이 다 찼을 때 맞바꾸려면 한 명을 먼저 빼야 한다 */}
        {isHost && opts.teamId !== null && (
          <button
            type="button"
            onClick={() => onAssign(id, null)}
            disabled={busy}
            aria-label={`${nickname}을(를) 팀에서 빼기`}
            className="flex-none text-muted disabled:opacity-35"
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </li>
    );
  }

  return (
    <section className="rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold">
          팀 구성 · {teamSize}:{teamSize}
        </h2>
        <span className="text-xs text-muted">
          {assignments.length} / {need}명
        </span>
      </div>
      <p className="mt-1 text-[12px] text-muted">
        {isHost
          ? "초대 링크로 들어온 사람은 '아직 팀이 없어요'에 모여요. 팀 버튼으로 넣고, ⇄로 옮겨요."
          : "팀은 방장이 정해요. 팀 점수 = 팀원 점수를 모두 더한 값이에요."}
      </p>

      {/* ── 두 팀 ── 위아래로 쌓는다. 두 칸으로 나누면 폰 폭에서 닉네임이 "헬스…"로 잘렸다(2026-12-04) */}
      <div className="mt-3 flex flex-col gap-2">
        {roster.teams.map((t) => {
          const color = TEAM_COLOR[t.slot === 1 ? "red" : "blue"];
          const editing = renaming?.teamId === t.id;
          return (
            <div
              key={t.id}
              data-testid={`team-card-${t.slot}`}
              className={`rounded-card-sm border ${color.border} ${color.weak} p-2.5`}
            >
              <div className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 flex-none rounded-full ${color.bg}`} aria-hidden />
                {editing ? (
                  <form
                    className="flex min-w-0 flex-1 gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      onRename(t.id, renaming.name);
                      setRenaming(null);
                    }}
                  >
                    <input
                      aria-label="팀 이름"
                      autoFocus
                      maxLength={20}
                      value={renaming.name}
                      onChange={(e) => setRenaming({ teamId: t.id, name: e.target.value })}
                      className="h-7 min-w-0 flex-1 rounded border border-line bg-surface px-1.5 text-[12px] font-bold"
                    />
                    <button type="submit" disabled={busy} className="text-[11px] font-extrabold text-accent">
                      저장
                    </button>
                  </form>
                ) : (
                  <>
                    <span className={`min-w-0 flex-1 truncate text-[13px] font-extrabold ${color.text}`}>
                      {t.name}
                    </span>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => setRenaming({ teamId: t.id, name: t.name })}
                        className="flex-none text-[10.5px] font-bold text-muted underline"
                      >
                        이름
                      </button>
                    )}
                  </>
                )}
              </div>
              <ul className="mt-1.5">
                {t.userIds.map((id) => personRow(id, { teamId: t.id }))}
                {Array.from({ length: t.emptySlots }, (_, i) => (
                  <li
                    key={`empty-${i}`}
                    className="my-1 flex h-7 items-center justify-center rounded border border-dashed border-line text-[11px] text-faint"
                  >
                    빈자리
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-right font-mono text-[10.5px] text-muted">
                {t.userIds.length}/{teamSize}
              </p>
            </div>
          );
        })}
      </div>

      {/* ── 아직 팀이 없는 사람 ── */}
      {roster.unassigned.length > 0 && (
        <div className="mt-3 rounded-card-sm bg-surface-2 px-3 py-2">
          <p className="text-[12px] font-extrabold">아직 팀이 없어요 ({roster.unassigned.length}명)</p>
          <ul className="mt-1">
            {roster.unassigned.map((id) => {
              const nickname = profileOf(id)?.nickname ?? "참가자";
              return (
                <li key={id} className="flex items-center gap-2 py-1">
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">
                    {nickname}
                    {id === userId && <span className="ml-0.5 text-faint">(나)</span>}
                  </span>
                  {isHost &&
                    roster.teams.map((t) => {
                      const color = TEAM_COLOR[t.slot === 1 ? "red" : "blue"];
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onAssign(id, t.id)}
                          disabled={busy || t.full}
                          className={`flex-none rounded-full border px-2 py-0.5 text-[11px] font-extrabold disabled:opacity-35 ${color.border} ${color.text}`}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {isHost && assignments.length > 1 && (
        <button
          type="button"
          onClick={onRandomize}
          disabled={busy}
          className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-card-sm border border-line bg-surface-2 text-[13px] font-bold disabled:opacity-50"
        >
          <Icon name="repeat" size={15} /> 무작위로 나누기
        </button>
      )}

      {/* ── 시작하려면 ── */}
      <div className="mt-3 border-t border-line pt-3">
        <p className="text-[12.5px] font-extrabold">시작하려면</p>
        <ul className="mt-1.5 flex flex-col gap-1" aria-label="시작 조건">
          {setup.checks.map((c) => (
            <li key={c.key} className="flex items-center gap-2 text-[12.5px]">
              <span
                className={`grid h-4.5 w-4.5 flex-none place-items-center rounded-full ${
                  c.ok ? "bg-good text-black" : "border border-line"
                }`}
                aria-hidden
              >
                {c.ok && <Icon name="check" size={11} strokeWidth={3} />}
              </span>
              <span className={`flex-1 ${c.ok ? "text-muted" : "font-bold"}`}>{c.label}</span>
              <span className="font-mono text-[11.5px] text-muted">
                {c.ok ? "완료" : c.detail}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11.5px] text-muted">
          {setup.ready
            ? "준비 끝! 시작일이 되면 자동으로 시작해요."
            : "시작일에 이 조건이 다 채워지지 않으면 시작하지 않고 방장에게 알려 드려요. 누가 목표를 바꾸면 확인을 다시 받아야 해요."}
        </p>

        {goalsCheck?.ok && (
          <button
            type="button"
            onClick={() => onApprove(iApproved)}
            disabled={busy}
            className={`mt-2 h-10 w-full rounded-card-sm border text-[13px] font-bold disabled:opacity-50 ${
              iApproved
                ? "border-line bg-surface-2 text-muted"
                : "border-accent/50 bg-accent/10 text-accent"
            }`}
          >
            {iApproved
              ? `✓ 목표 확인함 (${consentCheck?.detail ?? ""}) · 누르면 취소`
              : `모두의 목표를 확인했어요 (${consentCheck?.detail ?? ""})`}
          </button>
        )}
      </div>
    </section>
  );
}
