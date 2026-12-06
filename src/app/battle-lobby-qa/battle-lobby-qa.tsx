"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { BattleLobbyCard } from "@/components/challenge/battle/battle-lobby-card";
import { CreateChallengeFlow, type ChallengeInvitee } from "@/components/challenge/create-challenge-flow";
import { MyChallengeList } from "@/components/challenge/my-challenge-list";
import { ChallengeSummaryCard } from "@/components/home/challenge-summary-card";
import type { MyChallenge } from "@/lib/challenge";
import { needsBattleLobby, sectionOf } from "@/lib/domain/my-challenges";
import { getCrewProfiles, getMyProfile } from "@/lib/crew";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * 예시 데이터 — **실제 사용자가 아니다.** 이 화면에서만 Supabase 호출을 가짜로 바꿔 끼운다:
 *   · `get_character_faces` → 예시 진화 단계
 *   · 그 밖의 모든 RPC → 빈 성공 (만들기 창의 단체전 확인 등)
 *   · `analytics_events` 쓰기 → 버린다 (만들기 창을 열 때의 퍼널 기록)
 * 그래서 "친구 불러오기"로 만들기 창을 열어도 운영 DB에 아무것도 쓰지 않는다. 방 만들기 버튼은 누르지 않는다.
 *
 * ⚠️ `live=1`이면 **가짜로 바꾸지 않는다** — 로그인한 계정의 진짜 크루·이름으로 그리고, 만들기를 누르면
 *    **운영 DB에 진짜 방이 생기고 고른 사람에게 진짜 초대 알림이 간다.** 픽스처 A·B끼리 크루 바로 초대(P1)를
 *    양쪽 화면으로 확인할 때만 쓴다. 확인 뒤 방장 취소로 정리한다.
 */

const stats = { faceCalls: 0, otherRpc: [] as string[], droppedInserts: 0 };

function stubSupabase(unknownMe: boolean) {
  const client = getSupabaseBrowserClient() as unknown as {
    rpc: (fn: string, args?: Record<string, unknown>) => unknown;
    from: (table: string) => unknown;
    __qaLobbyPatched?: boolean;
  };
  if (client.__qaLobbyPatched) return;
  const originalFrom = client.from.bind(client);
  client.rpc = (fn: string, args?: Record<string, unknown>) => {
    if (fn === "get_character_faces") {
      stats.faceCalls += 1;
      const ids = (args?.p_user_ids ?? []) as string[];
      const data = ids
        .filter((id) => !(unknownMe && id === "me"))
        .map((id, i) => ({ user_id: id, stage: id === "me" ? 4 : (i % 7) + 1, variant: i % 2 ? "female" : "male" }));
      return Promise.resolve({ data, error: null });
    }
    stats.otherRpc.push(fn);
    return Promise.resolve({ data: null, error: null });
  };
  client.from = (table: string) => {
    if (table === "analytics_events") {
      return {
        insert: () => {
          stats.droppedInserts += 1;
          return Promise.resolve({ data: null, error: null });
        },
      };
    }
    return originalFrom(table);
  };
  client.__qaLobbyPatched = true;
}

const CREW_NAMES = ["스칼레또", "낭만송곳니", "아라짱", "운동하는김씨", "지훈이", "헬린이123", "민수"];

function fakeChallenge(i: number, status: MyChallenge["status"]): MyChallenge {
  return {
    id: `qa-${status}-${i}`,
    group_id: "qa",
    name: status === "ended" ? `지난 챌린지 ${i + 1}` : `진행 중 챌린지 ${i + 1}`,
    start_date: status === "ended" ? "2026-10-01" : "2026-12-01",
    end_date: status === "ended" ? "2026-10-28" : "2026-12-28",
    photo_required: false,
    status,
    created_by: "me",
    created_at: `2026-0${(i % 9) + 1}-01T00:00:00Z`,
    invite_code: null,
    discoverable: false,
    live_ranking: false,
    recruit_note: null,
    recruit_image_url: null,
    myRole: "host",
    myStatus: "joined",
  } as MyChallenge;
}

export function BattleLobbyQA({
  state,
  crewCount,
  discoverCount,
  endedCount,
  unknownMe,
  live,
}: {
  state: "none" | "ended" | "active";
  crewCount: number;
  discoverCount: number;
  endedCount: number;
  unknownMe: boolean;
  live: boolean;
}) {
  // 자식 조회(effect)보다 먼저 끼운다
  useState(() => {
    if (!live) stubSupabase(unknownMe);
    return null;
  });
  const { userId: authUserId } = useAuth();
  const [liveCrew, setLiveCrew] = useState<{ id: string; nickname: string; avatar_url: string | null }[] | null>(null);
  const [liveNick, setLiveNick] = useState<string | null>(null);
  useEffect(() => {
    if (!live || !authUserId) return;
    void getCrewProfiles(authUserId)
      .then((l) => setLiveCrew(l.map((p) => ({ id: p.id, nickname: p.nickname, avatar_url: p.avatar_url }))))
      .catch(() => setLiveCrew([]));
    void getMyProfile(authUserId).then((p) => setLiveNick(p?.nickname ?? null));
  }, [live, authUserId]);
  const [invitees, setInvitees] = useState<ChallengeInvitee[]>([]);
  const [, rerender] = useState(0);
  const [clicked, setClicked] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const challenges: MyChallenge[] =
    state === "ended"
      ? Array.from({ length: endedCount }, (_, i) => fakeChallenge(i, "ended"))
      : state === "active"
        ? [fakeChallenge(0, "active")]
        : [];
  const meId = live ? (authUserId ?? "me") : "me";
  const fakeCrew = Array.from({ length: crewCount }, (_, i) => ({
    id: `c${i}`,
    nickname: CREW_NAMES[i] ?? `크루${i + 1}`,
    avatar_url: null,
  }));
  const crew = live ? liveCrew : fakeCrew;
  // 챌린지 탭(page.tsx)과 같은 판단·조립
  const showLobby = needsBattleLobby(challenges);
  const ended = challenges.filter((c) => sectionOf(c) === "ended").length;

  return (
    <main className="mx-auto min-h-dvh max-w-[480px] bg-bg px-4 py-4 text-text">
      <p className="mb-2 text-[11px] text-muted" data-testid="qa-stats">
        QA{live ? " · ⚠️ LIVE(진짜 DB)" : ""} · state={state} · 크루 {crewCount} · 모집 {discoverCount} · 캐릭터 조회 {stats.faceCalls}번 · 가짜로 막은 RPC{" "}
        {stats.otherRpc.join(",") || "없음"} · 버린 기록 {stats.droppedInserts}
        {clicked ? ` · 누름: ${clicked}` : ""}
        <button type="button" className="ml-2 underline" onClick={() => rerender((x) => x + 1)}>
          새로 세기
        </button>
      </p>
      {/* 홈 화면의 같은 자리(ACTIVE CHALLENGE) — 실제 홈 카드 부품 그대로 (P2) */}
      <div className="mb-4 rounded-card border border-dashed border-line p-2" data-testid="qa-home">
        <p className="mb-1 text-[10.5px] text-faint">홈 화면 자리</p>
        <ChallengeSummaryCard challenges={challenges} timeZone="Asia/Seoul" score={null} userId={meId} />
      </div>
      <p className="mb-1 text-[10.5px] text-faint">챌린지 탭 · 내 챌린지</p>
      <div className="flex flex-col gap-4">
        {showLobby && (
          <BattleLobbyCard
            userId={meId}
            myNickname={live ? (liveNick ?? "나") : "헬스장주주"}
            myAvatarUrl={null}
            crew={crew}
            discoverCount={discoverCount}
            endedCount={ended}
            onInvite={(picked) => {
              setClicked(`친구 불러오기 ${picked.map((p) => p.nickname).join(",") || "(없음)"}`);
              setInvitees(picked.map((p) => ({ id: p.id, nickname: p.nickname })));
              setCreateOpen(true);
            }}
            onDiscover={() => setClicked("둘러보기")}
          />
        )}
        {challenges.length > 0 && (
          <MyChallengeList
            challenges={challenges}
            goalChallengeIds={new Set()}
            todayKey="2026-12-06"
            onOpen={(id) => setClicked(`카드 ${id}`)}
            onSetGoal={(id) => setClicked(`목표 ${id}`)}
          />
        )}
      </div>
      {createOpen && (
        <CreateChallengeFlow
          userId={meId}
          todayKey="2026-12-06"
          initialAudience="friends"
          invitees={invitees}
          onCreated={() => {}}
          onClose={() => setCreateOpen(false)}
          onSetGoal={() => setCreateOpen(false)}
        />
      )}
    </main>
  );
}
