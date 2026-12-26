"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { isChallengeManager } from "@/lib/challenge";
import { CREATOR_BASE_PATH } from "@/lib/domain/creator-return";

/**
 * 챌린지 상세 머리의 `운영 관리` — 방장과 함께 운영하는 사람(0170)에게만 보인다.
 *
 * ⚠️ 이건 길 안내일 뿐 잠금이 아니다. 진짜 문은 서버의 `requireHostChallenge`다.
 * ⚠️ 톱니(이름·기간 바꾸기, 취소)는 방장 것이다. 여기에 얹지 않는다.
 */
export function ManageLink({ challengeId, userId, isHost }: { challengeId: string; userId: string; isHost: boolean }) {
  const [managerOf, setManagerOf] = useState<string | null>(null);

  useEffect(() => {
    if (isHost) return;
    let cancelled = false;
    // 못 읽으면 버튼만 안 보인다 — 참가자 화면을 막지 않는다
    isChallengeManager(challengeId, userId)
      .then((yes) => {
        if (!cancelled && yes) setManagerOf(challengeId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [challengeId, userId, isHost]);

  if (!isHost && managerOf !== challengeId) return null;
  return (
    <Link
      href={`${CREATOR_BASE_PATH}/${encodeURIComponent(challengeId)}`}
      className="flex min-h-10 items-center rounded-card-sm border border-accent px-2.5 text-xs font-extrabold text-accent"
    >
      운영 관리
    </Link>
  );
}
