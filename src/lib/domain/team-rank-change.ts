/**
 * 단체전(팀 대결) 순위 변동 알림 — 무엇을 누구에게 보낼지 정하는 순수 함수 (I/O 없음).
 *
 * 왜 따로 있나 (2026-12-09 사용자 결정):
 *   개인전 규칙(`rank-change.ts`)을 단체전에 그대로 쓰면 **같은 팀원이 1위가 될 때 나머지
 *   팀원에게 "📉 밀렸어요"** 가 갔다(12/8 「연습게임 2주 챌린지」 실제 발송분). 단체전의 경쟁 단위는
 *   팀이고, 팀 점수는 팀원 점수의 합이라 팀원의 운동은 언제나 우리 팀에 이득이다.
 *   그래서 단체전은 **팀 순위(팀 점수 순서)가 바뀔 때만**, 그 사람 **팀의 입장**으로 알린다.
 *
 * 규칙
 *  · 팀원끼리 순서만 바뀌면 아무에게도 안 보낸다.
 *  · 팀이 둘이라 바뀌는 경우는 역전 · 동점이 됨 · 동점이 풀림뿐이다. 바뀐 팀 양쪽 전원에게 보낸다.
 *  · 점수는 문구에 넣지 않는다(개인전 11/15 결정과 같게). 역전시킨 사람 이름은 넣는다(12/9 결정).
 *    단 그 사람의 팀이 **좋아진 쪽**일 때만 — 사진 삭제 재계산(0151)으로 점수가 줄어든 경우엔
 *    "○○님 운동으로"가 거짓이 된다.
 *  · 밀린 팀원에게는 "내가 이걸 하면 **우리 팀이** 다시 1위"를 실제 팀 점수 계산으로 시뮬레이션해
 *    정말 되는 것만 말한다(개인 탈환과 같은 후보 `overtakeCandidates`).
 *  · 쿨다운·들은 순위(`told_rank`)·첫 계산은 기준선만 — 개인전과 같은 장치를 그대로 쓴다.
 *
 * ⚠️ 저장 형식: 순위 기억 표(`challenge_rank_snapshots`)의 `rank`에 **그 사람 팀의 순위**를 적는다.
 *    사람마다 한 줄이라 쿨다운·들은 순위·동시 호출 선점(`claim_rank_snapshot`)이 그대로 돈다.
 *    팀전 방의 이 표는 처음부터 팀 순위만 담아야 한다 — 개인 순위가 남아 있으면 첫 계산에서
 *    "개인 3위 → 팀 1위"를 변화로 착각한다(배포 직후 그 방의 행을 비운 이유).
 * ⚠️ 팀 점수를 여기서 다시 계산하지 않는다 — `rankTeams`만 쓴다(화면과 같은 함수).
 */

import type { GoalType, ParticipantInput } from "./goal-score";
import {
  RANK_CHANGE_COOLDOWN_MS,
  describeCandidate,
  overtakeCandidates,
  type GoalDescriptor,
  type RankChangeNotification,
  type RankChangePlan,
  type RankRow,
} from "./rank-change";
import {
  rankTeams,
  type TeamInput,
  type TeamMemberInput,
  type TeamRankInput,
} from "./team-score";

/** 팀 순위 한 줄 — `rankTeams().teams`를 그대로 넣을 수 있다 */
export type TeamRankRow = { teamId: string; name: string; rank: number };

/** "레드" → "레드팀", "불꽃팀" → "불꽃팀" */
export function teamLabel(name: string): string {
  const n = name.trim();
  return n.endsWith("팀") ? n : `${n}팀`;
}

/** 받침 있으면 `이`, 없으면 `가`. 한글이 아니면 `이` */
export function subjectParticle(word: string): "이" | "가" {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return "이";
  return code % 28 === 0 ? "가" : "이";
}

const withSubject = (word: string) => `${word}${subjectParticle(word)}`;

/** 같은 순위 팀이 둘 이상이면 공동 */
function isShared(rank: number, teams: readonly TeamRankRow[]): boolean {
  return teams.filter((t) => t.rank === rank).length > 1;
}

const RISE_TAIL = ["🎉", "🔥", "🙌"];
const DROP_TAIL = ["💪", "🔥", "⚡", "😤"];
const pick = <T>(xs: readonly T[], seed: number): T => xs[Math.abs(Math.trunc(seed)) % xs.length];

/** 단체전 역전 제안 재료 — 없으면 일반 문구로 보낸다 */
export type TeamComebackInput = {
  /** 방 전원(나 포함)의 채점 입력 */
  inputs: Record<string, ParticipantInput>;
  /** 개인 순위 함수 — 화면과 같은 것(`getActiveChallengeStanding().rankWith`, v2 결과) */
  rankWith: (inputs: readonly ParticipantInput[]) => readonly TeamRankInput[];
  /** 팀 점수 계산용 팀 정보(고정 인원 포함) */
  teams: readonly TeamInput[];
  describeGoal: (type: GoalType) => GoalDescriptor;
};

/**
 * "내가 이걸 하면 우리 팀이 `target`위가 된다"를 실제 팀 점수로 시뮬레이션해 한 줄로.
 * `sole`이면 단독일 때만 인정한다(공동은 탈환이 아니다). 안 되면 null.
 */
export function suggestTeamComeback(input: {
  userId: string;
  teamId: string;
  target: number;
  sole: boolean;
  members: readonly TeamMemberInput[];
  comeback: TeamComebackInput;
}): { what: string; goalType: GoalType } | null {
  const { userId, teamId, target, sole, members, comeback } = input;
  const me = comeback.inputs[userId];
  if (!me) return null;
  const all = Object.values(comeback.inputs);

  for (const c of overtakeCandidates(me)) {
    let ranking;
    try {
      ranking = rankTeams({
        ranked: comeback.rankWith(all.map((p) => (p.userId === userId ? c.input : p))),
        teams: comeback.teams,
        members,
      });
    } catch {
      // 팀 점수를 못 내면 제안을 지어내지 않는다 — 일반 문구로 간다
      return null;
    }
    const mine = ranking.teams.find((t) => t.teamId === teamId);
    if (!mine) continue;
    const shared = ranking.teams.filter((t) => t.rank === mine.rank).length > 1;
    if (mine.rank < target || (mine.rank === target && (!sole || !shared))) {
      return { what: describeCandidate(c, comeback.describeGoal(c.x.g.type)), goalType: c.x.g.type };
    }
  }
  return null;
}

export function planTeamRankChange(input: {
  challengeName: string;
  /** 이번 계산의 팀 순위 */
  teams: readonly TeamRankRow[];
  /** 팀에 배정된 joined 참가자 — 알림 대상의 전부다(미배정은 받지 않는다) */
  members: readonly TeamMemberInput[];
  /** 마지막 **계산** 순위 — 사람마다 그 사람 팀의 순위 */
  prev: readonly RankRow[];
  /** userId → 그 사람에게 마지막으로 알려준 (팀) 순위. 없으면 `prev`를 들은 것으로 본다 */
  told?: Record<string, number | null | undefined>;
  lastNotifiedAt: Record<string, string | null | undefined>;
  now: Date;
  /** 이번 계산을 일으킨 운동의 주인 — "○○님 운동으로" */
  triggerUserId?: string | null;
  nicknames?: Record<string, string>;
  comeback?: TeamComebackInput;
  variantSeed?: number;
}): RankChangePlan {
  const { challengeName, teams, members, prev, lastNotifiedAt, now } = input;
  const seed = input.variantSeed ?? 0;
  const teamById = new Map(teams.map((t) => [t.teamId, t]));
  const teamOf = new Map(members.map((m) => [m.userId, m.teamId]));

  const snapshot: RankRow[] = members
    .filter((m) => teamById.has(m.teamId))
    .map((m) => ({ userId: m.userId, rank: teamById.get(m.teamId)!.rank }));

  if (prev.length === 0) {
    return { baseline: true, notifications: [], notifiedUserIds: [], snapshot, told: [] };
  }

  const prevRank = new Map(prev.map((r) => [r.userId, r.rank]));
  const toldRank = (userId: string): number | undefined =>
    input.told?.[userId] ?? prevRank.get(userId);

  /** 지난 계산에서 이 팀의 순위 — 팀원 아무나의 이전 기록 */
  const prevTeamRank = (teamId: string): number | undefined => {
    for (const m of members) {
      if (m.teamId === teamId && prevRank.has(m.userId)) return prevRank.get(m.userId);
    }
    return undefined;
  };
  /** 지난 계산에서 이 팀이 다른 팀과 같은 순위였나 */
  const prevShared = (teamId: string): boolean => {
    const mine = prevTeamRank(teamId);
    if (mine === undefined) return false;
    return teams.some((t) => t.teamId !== teamId && prevTeamRank(t.teamId) === mine);
  };

  const freshChange = snapshot.some((r) => {
    const before = prevRank.get(r.userId);
    return before !== undefined && before !== r.rank;
  });
  const pending = snapshot.some((r) => {
    const heard = toldRank(r.userId);
    return heard !== undefined && heard !== r.rank;
  });
  if (!freshChange && !pending) {
    return { baseline: false, notifications: [], notifiedUserIds: [], snapshot, told: [] };
  }

  // 좋아진 팀 — 순위가 오르거나, 공동에서 단독이 된 팀. **새 변동일 때만** 정한다
  // (쿨다운 뒤 늦게 전하는 소식에 "방금 ○○님 운동으로"를 붙이면 사실이 아니다).
  const improved = freshChange
    ? teams
        .filter((t) => {
          const before = prevTeamRank(t.teamId);
          if (before === undefined) return false;
          return t.rank < before || (t.rank === before && prevShared(t.teamId) && !isShared(t.rank, teams));
        })
        .sort((a, b) => a.rank - b.rank)[0] ?? null
    : null;
  const trigger = input.triggerUserId ?? null;
  const triggerCounts = improved !== null && trigger !== null && teamOf.get(trigger) === improved.teamId;
  /** "○○님 운동으로" — 받는 사람이 본인이면 "내 운동으로" */
  const byWho = (recipient: string): string | null => {
    if (!triggerCounts || trigger === null) return null;
    if (trigger === recipient) return "내 운동으로";
    const nick = input.nicknames?.[trigger];
    return nick ? `${nick}님 운동으로` : null;
  };

  const notifications: RankChangeNotification[] = [];
  for (const r of snapshot) {
    const last = lastNotifiedAt[r.userId];
    if (last && now.getTime() - new Date(last).getTime() < RANK_CHANGE_COOLDOWN_MS) continue;

    const myTeamId = teamOf.get(r.userId)!;
    const myTeam = teamById.get(myTeamId)!;
    const other = teams.find((t) => t.teamId !== myTeamId) ?? null;
    const before = toldRank(r.userId);
    if (before === undefined) continue;
    const nowShared = isShared(r.rank, teams);
    // 공동이었는지는 마지막 계산과 같은 순위를 들었을 때만 안다 — 늦게 전하는 소식은 단독으로 본다
    const beforeShared = before === prevRank.get(r.userId) ? prevShared(myTeamId) : false;
    if (before === r.rank && beforeShared === nowShared) continue; // 우리 팀 입장에선 소식이 없다

    const us = `우리 ${teamLabel(myTeam.name)}`;
    const them = other ? teamLabel(other.name) : "상대 팀";
    const who = byWho(r.userId);
    const head = (icon: string, text: string) => `${icon} ${challengeName} · ${text}`;

    if (r.rank < before) {
      // 올라감: 2위 → 1위(역전) 또는 2위 → 공동 1위(따라잡음)
      notifications.push(
        nowShared
          ? {
              userId: r.userId,
              type: "rank_change",
              title: head("⚖️", `${withSubject(us)} 공동 ${r.rank}위로 따라잡았어요`),
              body: `${before}위 → 공동 ${r.rank}위${who ? ` · ${who} 따라잡았어요` : ""}`,
              meta: null,
            }
          : {
              userId: r.userId,
              type: "rank_change",
              title: head("🔥", `${withSubject(us)} ${r.rank}위로 올라섰어요`),
              body: `${before}위 → ${r.rank}위${who ? ` · ${who} 역전했어요` : ""} ${pick(RISE_TAIL, seed + r.rank)}`,
              meta: null,
            },
      );
    } else if (r.rank === before) {
      if (beforeShared && !nowShared) {
        // 공동 1위 → 단독 1위
        notifications.push({
          userId: r.userId,
          type: "rank_change",
          title: head("🔥", `${withSubject(us)} 단독 ${r.rank}위가 됐어요`),
          body: `공동 ${r.rank}위 → 단독 ${r.rank}위${who ? ` · ${who} 앞서갔어요` : ""} ${pick(RISE_TAIL, seed + r.rank)}`,
          meta: null,
        });
      } else {
        // 단독 1위 → 공동 1위 (상대가 따라잡음)
        const advice = input.comeback
          ? suggestTeamComeback({
              userId: r.userId,
              teamId: myTeamId,
              target: r.rank,
              sole: true,
              members,
              comeback: input.comeback,
            })
          : null;
        notifications.push({
          userId: r.userId,
          type: "rank_change",
          title: head("⚖️", `${withSubject(them)} 따라잡았어요`),
          body: `지금 공동 ${r.rank}위예요 · ${
            advice
              ? `${advice.what} ${withSubject(us)} 다시 단독 ${r.rank}위로 앞서갈 수 있어요`
              : `오늘 운동하면 ${withSubject(us)} 다시 단독 ${r.rank}위로 앞서갈 수 있어요`
          }`,
          meta: null,
        });
      }
    } else {
      // 밀림: 1위 → 2위, 공동 1위 → 2위
      const advice = input.comeback
        ? suggestTeamComeback({
            userId: r.userId,
            teamId: myTeamId,
            target: before,
            sole: true,
            members,
            comeback: input.comeback,
          })
        : null;
      const why =
        improved && other && improved.teamId === other.teamId
          ? `${withSubject(them)} ${who ?? ""}${who ? " " : ""}${beforeShared ? "앞서갔어요" : "역전했어요"}`
          : `지금 ${withSubject(us)} ${r.rank}위예요`;
      notifications.push({
        userId: r.userId,
        type: "rank_drop",
        title: head("📉", `${withSubject(us)} ${r.rank}위로 밀렸어요`),
        body: `${why} · ${
          advice
            ? `${advice.what} ${withSubject(us)} 다시 ${before}위를 탈환할 수 있어요 ${pick(DROP_TAIL, seed + before)}`
            : `팀원들과 오늘 운동하면 다시 ${before}위를 탈환할 수 있어요 ${pick(DROP_TAIL, seed + before)}`
        }`,
        meta: { goal_type: advice?.goalType ?? null },
      });
    }
  }

  const sent = new Set(notifications.map((n) => n.userId));
  return {
    baseline: false,
    notifications,
    notifiedUserIds: notifications.map((n) => n.userId),
    snapshot,
    told: snapshot.filter((r) => sent.has(r.userId)),
  };
}
