import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  GOAL_TYPE_META,
  getActiveChallengeStanding,
  getChallengeParticipants,
  getChallengePeriodSessions,
} from "@/lib/challenge";
import { buildDonationRanking, isTogetherChallenge } from "@/lib/domain/challenge-donation";
import {
  planContributionRankChange,
  seoulDayStart,
} from "@/lib/domain/contribution-rank-change";
import {
  filterByRanksSetting,
  planRankChange,
  waitsForPhoto,
  type RankRow,
} from "@/lib/domain/rank-change";
import {
  planTeamRankChange,
  type TeamRankRow,
} from "@/lib/domain/team-rank-change";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getChallengeTeamAssignments,
  getChallengeTeams,
  teamRankingFor,
} from "@/lib/team-challenge";
import type { Challenge } from "@/lib/types";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PrevRow = {
  user_id: string;
  rank: number;
  notified_at: string | null;
  /** 0152 — 마지막으로 알려준 순위. 0152 이전 함수 응답엔 키가 없다 */
  told_rank?: number | null;
};

/**
 * 운동 완료 트리거(0139)와 사진 저장·삭제 트리거(0151)가 호출하는 등수 변동 알림 엔드포인트.
 *
 * ⚠️ 사진 필수 방은 사진이 있어야 운동이 점수에 들어간다. 사진은 완료 뒤 십수 초에 오므로
 *    완료 호출만으로는 방금 한 운동이 빠진다(2026-11-26 사고 — 계획서 §10). 두 호출이 겹쳐도
 *    `claim_rank_snapshot`이 원자적이라 바뀐 쪽 한 번만 알림이 나간다.
 *
 * `/api/push/notify`와 같은 신뢰 모델이다 — 인증 헤더 대신 **DB 재조회가 진실**.
 * 위조 호출이 와도 (1) 실제로 완료된 세션만 대상이고 (2) 순위가 실제로 바뀐 경우에만
 * 알림이 만들어지며 (3) 스냅샷 선점(`claim_rank_snapshot`)이 원자적이라 중복이 없다.
 *
 * 순위는 챌린지 화면과 **같은 함수**(`getActiveChallengeStanding`)로 잰다.
 * 단체전 방은 개인 순위 대신 **팀 순위**(`teamRankingFor` — 화면 팀 점수판과 같은 함수)로 재고
 * `planTeamRankChange`로 알린다(2026-12-09). 팀 점수를 못 내면 그 방은 **보내지 않는다** —
 * 개인 순위 알림으로 대신 보내면 팀원끼리 "밀렸어요"가 다시 나간다.
 * 대상은 **진행 중 + 실시간 랭킹을 켠 방**이다 — 꺼진 방은 순위가 진행 중 비공개다.
 * 함께 모으는 방(0166)은 스위치가 없고 기여 순위가 늘 보이므로, 점수가 아니라 **거리 순위**로
 * 따로 알린다(`notifyContributionRank`, 2026-12-25).
 */
export async function POST(req: Request) {
  let sessionId: unknown;
  try {
    ({ session_id: sessionId } = (await req.json()) as { session_id?: unknown });
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  if (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)) {
    return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();

  const { data: session, error: sessionError } = await admin
    .from("workout_sessions")
    .select("user_id, status, deleted_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionError) {
    return NextResponse.json({ error: sessionError.message }, { status: 500 });
  }
  if (!session || session.status !== "completed" || session.deleted_at) {
    return NextResponse.json({ skipped: "not_completed" });
  }

  // 이 사람이 참가 중인 진행 중 + 실시간 랭킹 방
  const { data: memberships, error: memberError } = await admin
    .from("challenge_participants")
    .select("challenge_id")
    .eq("user_id", session.user_id as string)
    .eq("status", "joined");
  if (memberError) {
    return NextResponse.json({ error: memberError.message }, { status: 500 });
  }
  const challengeIds = (memberships ?? []).map((m) => m.challenge_id as string);
  if (challengeIds.length === 0) return NextResponse.json({ rooms: 0, sent: 0 });

  const { data: rooms, error: roomError } = await admin
    .from("challenges")
    .select(
      "id, name, photo_required, competition_mode, start_date, end_date, goal_style, donation_enabled, donation_per_km, community_goal_km, donation_sponsor, pace_limit_seconds",
    )
    .in("id", challengeIds)
    .eq("status", "active")
    .or("live_ranking.eq.true,goal_style.eq.together,donation_enabled.eq.true");
  if (roomError) {
    return NextResponse.json({ error: roomError.message }, { status: 500 });
  }

  // 사진 필수 방이 있으면 이 운동에 사진이 왔는지 본다 (2026-11-26 사고 — 계획서 §10)
  let sessionHasPhoto = false;
  if ((rooms ?? []).some((r) => r.photo_required === true)) {
    const { count, error: photoError } = await admin
      .from("workout_images")
      .select("id", { count: "exact", head: true })
      .eq("session_id", sessionId);
    if (photoError) {
      return NextResponse.json({ error: photoError.message }, { status: 500 });
    }
    sessionHasPhoto = (count ?? 0) > 0;
  }

  let sent = 0;
  let waiting = 0;
  let teamSkipped = 0;
  for (const room of rooms ?? []) {
    const challengeId = room.id as string;
    // ⚠️ 스냅샷을 선점하기 **전에** 거른다 — 선점하면 사진 없는 순위가 "직전 순위"로 굳는다
    if (waitsForPhoto({ photoRequired: room.photo_required as boolean | null, sessionHasPhoto })) {
      waiting += 1;
      continue;
    }
    if (isTogetherChallenge(room as ContributionRoom)) {
      const result = await notifyContributionRank(room as ContributionRoom, admin);
      if ("error" in result) return NextResponse.json(result, { status: 500 });
      sent += result.sent;
      continue;
    }
    const standing = await getActiveChallengeStanding(challengeId, admin);
    if (!standing) continue;

    const joined = new Set(standing.joinedUserIds);

    // 단체전: 사람마다 **그 사람 팀의 순위**를 적는다 (순위 기억 표 한 줄 = 한 사람 그대로)
    let team: {
      teams: TeamRankRow[];
      members: { userId: string; teamId: string }[];
      teamInputs: { id: string; slot: number; name: string; lockedMemberCount: number | null }[];
    } | null = null;
    let next: RankRow[];
    if (room.competition_mode === "team") {
      let teamRows, assignments;
      try {
        [teamRows, assignments] = await Promise.all([
          getChallengeTeams(challengeId, admin),
          getChallengeTeamAssignments(challengeId, admin),
        ]);
      } catch (e) {
        return NextResponse.json(
          { error: e instanceof Error ? e.message : String(e) },
          { status: 500 },
        );
      }
      const result = teamRankingFor({ ranked: standing.list, teams: teamRows, assignments });
      if (!result.ok) {
        // 0점 표·개인 알림으로 대신하지 않는다 — 이 방은 이번엔 건너뛴다 (스냅샷도 그대로)
        teamSkipped += 1;
        continue;
      }
      const teamRank = new Map(result.ranking.teams.map((t) => [t.teamId, t.rank]));
      const members = assignments
        .filter(
          (a): a is { userId: string; teamId: string } =>
            a.teamId !== null && joined.has(a.userId) && teamRank.has(a.teamId),
        )
        .map((a) => ({ userId: a.userId, teamId: a.teamId }));
      team = {
        teams: result.ranking.teams.map((t) => ({ teamId: t.teamId, name: t.name, rank: t.rank })),
        members,
        teamInputs: teamRows.map((t) => ({
          id: t.id,
          slot: t.slot,
          name: t.name,
          lockedMemberCount: t.locked_member_count,
        })),
      };
      next = members.map((m) => ({ userId: m.userId, rank: teamRank.get(m.teamId)! }));
    } else {
      next = standing.list
        .filter((r) => joined.has(r.userId))
        .map((r) => ({ userId: r.userId, rank: r.rank }));
    }
    if (next.length === 0) continue;

    // 새 순위를 저장하고 직전 순위를 받는다 (원자적 — 동시 호출 중복 방지)
    const { data: prevData, error: claimError } = await admin.rpc(
      "claim_rank_snapshot",
      {
        p_challenge_id: challengeId,
        p_next: next.map((r) => ({ user_id: r.userId, rank: r.rank })),
      },
    );
    if (claimError) {
      return NextResponse.json({ error: claimError.message }, { status: 500 });
    }
    const prevRows = (prevData ?? []) as PrevRow[];

    // "○○님이 1위 됐어요"에 쓸 닉네임 — 같은 방 참가자만 조회한다
    const { data: profileRows, error: profileError } = await admin
      .from("profiles")
      .select("id, nickname")
      .in(
        "id",
        next.map((r) => r.userId),
      );
    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 });
    }
    const nicknames: Record<string, string> = {};
    for (const p of profileRows ?? []) {
      if (typeof p.nickname === "string" && p.nickname.trim()) {
        nicknames[p.id as string] = p.nickname.trim();
      }
    }

    const prevSnapshot = prevRows.map((p) => ({ userId: p.user_id, rank: p.rank }));
    const plan = team
      ? planTeamRankChange({
          challengeName: standing.name,
          teams: team.teams,
          members: team.members,
          prev: prevSnapshot,
          told: Object.fromEntries(prevRows.map((p) => [p.user_id, p.told_rank ?? null])),
          lastNotifiedAt: Object.fromEntries(prevRows.map((p) => [p.user_id, p.notified_at])),
          now: new Date(),
          // "○○님 운동으로" — 이번 계산을 일으킨 운동의 주인
          triggerUserId: session.user_id as string,
          nicknames,
          comeback: {
            inputs: standing.inputs,
            rankWith: standing.rankWith,
            teams: team.teamInputs,
            describeGoal: (type) => GOAL_TYPE_META[type],
          },
          variantSeed: Math.floor(Date.now() / 60_000),
        })
      : planRankChange({
      nicknames,
      rankWith: standing.rankWith,
      // 분 단위 시각 — 같은 입력이면 같은 문구(재현 가능), 알림마다 변형이 돈다
      variantSeed: Math.floor(Date.now() / 60_000),
      challengeName: standing.name,
      prev: prevRows.map((p) => ({ userId: p.user_id, rank: p.rank })),
      told: Object.fromEntries(prevRows.map((p) => [p.user_id, p.told_rank ?? null])),
      next,
      lastNotifiedAt: Object.fromEntries(
        prevRows.map((p) => [p.user_id, p.notified_at]),
      ),
      now: new Date(),
      inputs: standing.inputs,
      describeGoal: (type) => GOAL_TYPE_META[type],
    });
    if (plan.notifications.length === 0) continue;

    // 설정의 `순위` 스위치를 끈 사람은 뺀다 (행 없음 = 켜짐)
    const { data: settingRows, error: settingError } = await admin
      .from("notification_settings")
      .select("user_id, ranks")
      .in(
        "user_id",
        plan.notifications.map((n) => n.userId),
      );
    if (settingError) {
      return NextResponse.json({ error: settingError.message }, { status: 500 });
    }
    const toSend = filterByRanksSetting(
      plan.notifications,
      (settingRows ?? []).map((s) => ({
        userId: s.user_id as string,
        ranks: s.ranks as boolean | null,
      })),
    );
    if (toSend.length === 0) continue;

    // 알림 insert → 0016 트리거가 푸시까지 보낸다
    const { error: insertError } = await admin.from("notifications").insert(
      toSend.map((n) => ({
        user_id: n.userId,
        actor_id: null,
        type: n.type,
        reference_id: challengeId,
        title: n.title,
        body: n.body,
        meta: n.meta,
      })),
    );
    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
    sent += toSend.length;

    // 받은 사람만 — 보낸 시각(쿨다운)과 **알려준 순위**(0152)를 남긴다.
    // 쿨다운·설정으로 못 받은 사람의 told_rank는 그대로 둔다 → 다음 계산 때 전해진다.
    const notifiedAt = new Date().toISOString();
    const toldRank = new Map(plan.told.map((r) => [r.userId, r.rank]));
    const updates = await Promise.all(
      toSend.map((n) =>
        admin
          .from("challenge_rank_snapshots")
          .update({ notified_at: notifiedAt, told_rank: toldRank.get(n.userId) ?? null })
          .eq("challenge_id", challengeId)
          .eq("user_id", n.userId),
      ),
    );
    const updateError = updates.find((u) => u.error)?.error;
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
  }

  return NextResponse.json({ rooms: (rooms ?? []).length, sent, waiting, teamSkipped });
}

type ContributionRoom = Pick<
  Challenge,
  | "id" | "name" | "start_date" | "end_date" | "goal_style" | "donation_enabled"
  | "donation_per_km" | "community_goal_km" | "donation_sponsor" | "pace_limit_seconds"
>;

/** 함께 모으는 방 — 화면의 기여 순위(거리)가 바뀐 사람에게만, 하루 한 번까지 알린다 */
async function notifyContributionRank(
  room: ContributionRoom,
  admin: SupabaseClient,
): Promise<{ sent: number } | { error: string }> {
  const [rows, participants] = await Promise.all([
    getChallengePeriodSessions(room.id, admin),
    getChallengeParticipants(room.id, admin),
  ]);
  const next = (
    buildDonationRanking({ challenge: room, rows, participants, myUserId: "" })?.entries ?? []
  ).map((e) => ({ userId: e.userId, rank: e.rank, km: e.km }));
  if (next.length === 0) return { sent: 0 };

  const { data: prevData, error: claimError } = await admin.rpc("claim_rank_snapshot", {
    p_challenge_id: room.id,
    p_next: next.map((r) => ({ user_id: r.userId, rank: r.rank })),
  });
  if (claimError) return { error: claimError.message };
  const prevRows = (prevData ?? []) as PrevRow[];

  const now = new Date();
  const plan = planContributionRankChange({
    challengeName: room.name,
    prev: prevRows.map((p) => ({ userId: p.user_id, rank: p.rank })),
    next,
    told: Object.fromEntries(prevRows.map((p) => [p.user_id, p.told_rank])),
    lastNotifiedAt: Object.fromEntries(prevRows.map((p) => [p.user_id, p.notified_at])),
    now,
  });
  if (plan.notifications.length === 0) return { sent: 0 };

  const { data: settingRows, error: settingError } = await admin
    .from("notification_settings")
    .select("user_id, ranks")
    .in("user_id", plan.notifications.map((n) => n.userId));
  if (settingError) return { error: settingError.message };
  const wanted = filterByRanksSetting(
    plan.notifications,
    (settingRows ?? []).map((s) => ({
      userId: s.user_id as string,
      ranks: s.ranks as boolean | null,
    })),
  );

  // ⚠️ 보내기 **전에** 오늘 몫을 선점한다. 사진을 여러 장 올리면 이 라우트가 동시에 여러 번 불려서,
  //    보낸 뒤에 적으면 같은 사람이 하루에 두 번 받을 수 있다.
  const toldRank = new Map(plan.told.map((r) => [r.userId, r.rank]));
  const claims = await Promise.all(
    wanted.map((n) =>
      admin
        .from("challenge_rank_snapshots")
        .update({ notified_at: now.toISOString(), told_rank: toldRank.get(n.userId) ?? null })
        .eq("challenge_id", room.id)
        .eq("user_id", n.userId)
        .or(`notified_at.is.null,notified_at.lt.${seoulDayStart(now).toISOString()}`)
        .select("user_id"),
    ),
  );
  const claimFailed = claims.find((c) => c.error)?.error;
  if (claimFailed) return { error: claimFailed.message };
  const toSend = wanted.filter((_, i) => (claims[i].data ?? []).length > 0);
  if (toSend.length === 0) return { sent: 0 };

  const { error: insertError } = await admin.from("notifications").insert(
    toSend.map((n) => ({
      user_id: n.userId,
      actor_id: null,
      type: n.type,
      reference_id: room.id,
      title: n.title,
      body: n.body,
      meta: n.meta,
    })),
  );
  if (insertError) return { error: insertError.message };
  return { sent: toSend.length };
}
