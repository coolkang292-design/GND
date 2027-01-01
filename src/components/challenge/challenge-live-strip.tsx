"use client";

import { useMemo, useState } from "react";
import { StoryCheerSheet } from "@/components/feed/story-tray";
import { UserAvatar } from "@/components/user-avatar";
import { useChallengeLive } from "@/lib/hooks/use-challenge-live";
import { minutesSince } from "@/lib/time-ago";

/**
 * 챌린지 방 맨 위 "지금 N명 운동 중" 줄 (사용자 지시 2027-01-01).
 *
 * 땀짝이 아니어도 같은 방 참가자면 보인다. 어느 칸(랭킹·피드…)에 있든 보이게 칸 위에 둔다.
 * 아무도 없으면 자리도 차지하지 않는다. 얼굴을 누르면 피드와 같은 응원 시트가 열린다
 * (`send_cheer`는 0095부터 같은 챌린지 참가자를 허용한다).
 */
export function ChallengeLiveStrip({ challengeId }: { challengeId: string }) {
  const ids = useMemo(() => [challengeId], [challengeId]);
  const people = useChallengeLive(ids).get(challengeId) ?? [];
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);
  // id로 다시 찾는다 — 그 사이 운동을 끝냈으면 시트가 닫힌다
  const open = people.find((p) => p.sessionId === openSessionId) ?? null;

  if (people.length === 0) return null;

  return (
    <>
      <section
        aria-label="지금 운동 중인 참가자"
        className="rounded-[18px] border border-accent/40 bg-surface px-3 py-2.5"
      >
        <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-accent">
          <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-accent-fill" />
          지금 {people.length}명 운동 중
        </p>
        <ul className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {people.map((p) => {
            const minutes = minutesSince(p.startedAt);
            return (
              <li key={p.sessionId} className="flex-none">
                <button
                  type="button"
                  onClick={() => setOpenSessionId(p.sessionId)}
                  aria-label={`${p.nickname}님 ${minutes}분째 운동 중${p.isMine ? " (나)" : " — 응원하기"}`}
                  className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface-2 py-1 pr-3 pl-1"
                >
                  <span className="rounded-full border-2 border-accent p-[1.5px]">
                    <UserAvatar
                      userId={p.userId}
                      src={p.avatarUrl}
                      className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-surface-3 text-base"
                    />
                  </span>
                  <span className="max-w-[96px] truncate text-[12.5px] font-bold">
                    {p.isMine ? "나" : p.nickname}
                  </span>
                  <span className="text-[11.5px] font-bold text-accent tabular-nums">{minutes}분째</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {open && (
        <StoryCheerSheet
          session={{ ...open, exerciseNames: [] }}
          isMine={open.isMine}
          onClose={() => setOpenSessionId(null)}
        />
      )}
    </>
  );
}
