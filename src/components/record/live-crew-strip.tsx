"use client";

import { useState } from "react";

import { StoryCheerSheet } from "@/components/feed/story-tray";
import { UserAvatar } from "@/components/user-avatar";
import { useActiveCrewSessions } from "@/lib/hooks/use-active-crew-sessions";
import { minutesSince } from "@/lib/time-ago";

/**
 * 운동 중 화면의 **"지금 같이 운동 중"** 줄 (사장님 지시 2026-12-13).
 *
 * *"나와 동시간에 운동하는 크루가 있다면 내 운동세션에서도 해당 크루가 운동
 * 중인게 보여서 서로 자극이 될 수 있게"*
 *
 * ## 새 데이터를 만들지 않는다
 *
 * 피드 트레이·홈 카드가 쓰는 `useActiveCrewSessions`(운동 시작·끝 이벤트, 1분
 * 폴링)를 그대로 쓴다. 이 화면만 기준이 다르면 "피드엔 있는데 여기엔 없다"가
 * 생긴다. 이 화면은 내가 운동 중일 때만 열리므로 여기 보이는 사람 = 지금 나와
 * **같은 시간에** 운동하는 사람이다. 상대 화면에도 같은 줄로 내가 보인다.
 *
 * ## 방해하지 않는다
 *
 * 세트 입력 위에 붙으므로 **작은 한 줄**이다. 응원은 눌렀을 때만 시트로 연다
 * (피드 트레이와 같은 `StoryCheerSheet`). 아무도 없으면 자리도 차지하지 않는다.
 *
 * ## 사실만 말한다
 *
 * `N분째`를 같이 보여준다 — 끝내기를 깜빡한 세션(최대 6시간 남는다,
 * `ACTIVE_MAX_MS`)을 보는 사람이 스스로 걸러 읽을 수 있게. 종목은 "시작할 때
 * 담은 목록"이라 시트에서도 "지금 하는 세트"처럼 쓰지 않는다.
 */
export function LiveCrewStrip() {
  const { sessions, myUserId } = useActiveCrewSessions();
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);
  // 나는 뺀다 — 내가 운동 중인 건 이 화면이 이미 말하고 있다
  const others = sessions.filter((s) => s.userId !== myUserId);
  // 폴링으로 바뀐 값을 쓰려고 id로 다시 찾는다(트레이와 같은 방식). 끝낸 사람이면 시트가 닫힌다
  const open = others.find((s) => s.sessionId === openSessionId) ?? null;

  if (others.length === 0) return null;

  const headline =
    others.length === 1
      ? `${others[0].nickname}님도 지금 운동 중`
      : `크루 ${others.length}명이 지금 같이 운동 중`;

  return (
    <>
      <section
        aria-label="지금 같이 운동 중인 크루"
        className="mb-2 rounded-[18px] border border-accent/40 bg-surface px-3 py-2.5"
      >
        <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-accent">
          <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-accent-fill" />
          {headline}
        </p>
        <ul className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {others.map((s) => {
            const minutes = minutesSince(s.startedAt);
            return (
              <li key={s.sessionId} className="flex-none">
                <button
                  type="button"
                  onClick={() => setOpenSessionId(s.sessionId)}
                  aria-label={`${s.nickname}님 ${minutes}분째 운동 중 — 응원하기`}
                  className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface-2 py-1 pr-3 pl-1"
                >
                  {/* 초록 링 = 진행 중 — 피드 트레이와 같은 신호 */}
                  <span className="rounded-full border-2 border-accent p-[1.5px]">
                    <UserAvatar
                      userId={s.userId}
                      src={s.avatarUrl}
                      className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-surface-3 text-base"
                    />
                  </span>
                  <span className="max-w-[96px] truncate text-[12px] font-bold">{s.nickname}</span>
                  <span className="text-[11px] font-bold text-accent tabular-nums">{minutes}분째</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {open && (
        <StoryCheerSheet session={open} isMine={false} onClose={() => setOpenSessionId(null)} />
      )}
    </>
  );
}
