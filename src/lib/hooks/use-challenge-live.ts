"use client";

import { useEffect, useState } from "react";
import { getChallengeActivity } from "@/lib/challenge";
import { liveParticipants, type LiveParticipant } from "@/lib/domain/challenge-live";
import { ACTIVE_POLL_MS } from "@/lib/hooks/use-active-crew-sessions";

/** 화면이 보일 때만 `run`을 주기적으로 부른다. 다시 보이면 바로 한 번. 정리 함수를 돌려준다. */
export function pollWhileVisible(run: () => void): () => void {
  const tick = () => {
    if (document.visibilityState === "visible") run();
  };
  const interval = setInterval(tick, ACTIVE_POLL_MS);
  document.addEventListener("visibilitychange", tick);
  return () => {
    clearInterval(interval);
    document.removeEventListener("visibilitychange", tick);
  };
}

/**
 * 진행 중인 챌린지들에서 지금 운동 중인 참가자. 키는 챌린지 id.
 * 부가 정보라 실패하면 빈 줄이다(`getChallengeActivity`가 던지지 않는다).
 */
export function useChallengeLive(
  challengeIds: readonly string[],
): ReadonlyMap<string, LiveParticipant[]> {
  const [live, setLive] = useState<ReadonlyMap<string, LiveParticipant[]>>(new Map());
  // 배열은 렌더마다 새로 생긴다 — 내용으로 비교한다
  const key = challengeIds.join(",");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    async function load() {
      const ids = key.split(",");
      const rows = await Promise.all(ids.map((id) => getChallengeActivity(id)));
      if (cancelled) return;
      const now = Date.now();
      setLive(new Map(ids.map((id, i) => [id, liveParticipants(rows[i], now)])));
    }
    void load();
    const stop = pollWhileVisible(() => void load());
    return () => {
      cancelled = true;
      stop();
    };
  }, [key]);

  return live;
}
