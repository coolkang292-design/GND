"use client";

import { useState } from "react";
import { BattleReadyCard } from "@/components/challenge/battle/battle-ready-card";
import type { ChallengeParticipantProfile } from "@/lib/challenge";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { UserGoal } from "@/lib/types";

/**
 * 예시 데이터 — **실제 사용자가 아니다.** 캐릭터 단계 조회(`get_character_faces`)는 이 화면에서만
 * 가짜 답으로 바꿔 끼운다(운영 DB에 묻지 않는다). 몇 번 물었는지 세어 화면 위에 보여 준다 —
 * 참가자가 늘어도 한 번에 모아 묻는지(사람마다 요청이 생기지 않는지) 확인용.
 */

const NAMES = [
  "나",
  "스칼레또",
  "낭만송곳니",
  "아라짱",
  "운동하는김씨",
  "지훈이",
  "헬린이123",
  "민수",
  "아주아주긴닉네임을가진참가자",
];

const stats = { rpcCalls: 0, idsAsked: 0 };

function stubCharacterFaces(unknownEven: boolean) {
  const client = getSupabaseBrowserClient() as unknown as {
    rpc: (fn: string, args?: Record<string, unknown>) => unknown;
    __qaPatched?: boolean;
  };
  if (client.__qaPatched) return;
  const original = client.rpc.bind(client);
  client.rpc = (fn: string, args?: Record<string, unknown>) => {
    if (fn !== "get_character_faces") return original(fn, args);
    const ids = (args?.p_user_ids ?? []) as string[];
    stats.rpcCalls += 1;
    stats.idsAsked += ids.length;
    const data = ids
      .map((id) => ({ id, i: id === "me" ? 0 : Number(id.slice(1)) }))
      .filter(({ i }) => !(unknownEven && i > 0 && i % 2 === 0))
      .map(({ id, i }) => ({ user_id: id, stage: (i % 7) + 1, variant: ["male", "female", "male_heavy", "female_heavy"][i % 4] }));
    return Promise.resolve({ data, error: null });
  };
  client.__qaPatched = true;
}

function goal(goal_type: UserGoal["goal_type"], target_value: number, qualifier: number | null = null): UserGoal {
  return {
    id: `g-${goal_type}`,
    user_id: "me",
    challenge_id: "qa",
    group_id: "qa",
    goal_type,
    target_value,
    unit: "일",
    planned_days: 3,
    qualifier,
    created_at: "2026-12-05T00:00:00Z",
    updated_at: "2026-12-05T00:00:00Z",
  };
}

export function BattleReadyQA({
  count,
  readyCount,
  team,
  unknownEven,
}: {
  count: number;
  readyCount: number;
  team: boolean;
  unknownEven: boolean;
}) {
  // 자식 캐릭터 조회(effect)보다 먼저 끼운다
  useState(() => {
    stubCharacterFaces(unknownEven);
    return null;
  });
  const [, rerender] = useState(0);
  const [clicked, setClicked] = useState<string | null>(null);

  const members: ChallengeParticipantProfile[] = Array.from({ length: count }, (_, i) => ({
    id: i === 0 ? "me" : `p${i}`,
    nickname: i === 0 ? "헬스장주주" : i < NAMES.length ? NAMES[i] : `참가자${i + 1}`,
    avatar_url: null,
  }));
  // 목표를 저장한 사람: 나 먼저, 그다음 순서대로
  const goalUserIds = new Set(members.slice(0, readyCount).map((m) => m.id));
  const myGoals = [goal("workout_days", 12), goal("weight_days", 12, 1), goal("cardio_time", 360), goal("cardio_days", 12, 1)];

  const half = Math.ceil(count / 2);
  const teamProp = team
    ? {
        teams: [
          { id: "t1", challenge_id: "qa", slot: 1 as const, name: "빨강번개", color: "red" as const, locked_member_count: null },
          { id: "t2", challenge_id: "qa", slot: 2 as const, name: "파랑불꽃", color: "blue" as const, locked_member_count: null },
        ],
        assignments: members.map((m, i) => ({ userId: m.id, teamId: i < half ? "t1" : "t2" })),
      }
    : null;

  return (
    <main className="mx-auto min-h-dvh max-w-[480px] bg-bg px-4 py-4 text-text">
      <p className="mb-2 text-[11px] text-muted" data-testid="qa-stats">
        QA · n={count} · 목표 저장 {readyCount} · 캐릭터 조회 {stats.rpcCalls}번({stats.idsAsked}명)
        {clicked ? ` · 누른 사람: ${clicked}` : ""}
        <button type="button" className="ml-2 underline" onClick={() => rerender((x) => x + 1)}>
          새로 세기
        </button>
      </p>
      <BattleReadyCard
        startDate="2026-12-12"
        endDate="2027-01-08"
        scoringVersion={2}
        members={members}
        userId="me"
        goalUserIds={goalUserIds}
        myGoals={myGoals}
        team={teamProp}
        canInvite
        onInvite={() => setClicked("친구 초대")}
        onProfile={(p) => setClicked(p.nickname)}
      />
      <div className="mt-3 rounded-card border border-line bg-surface p-4 text-[13px] text-muted">
        (아래는 기존 &quot;시작 준비&quot; 카드 자리 — 이 화면에서는 생략)
      </div>
    </main>
  );
}
