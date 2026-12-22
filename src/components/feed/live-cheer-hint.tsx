"use client";

import { CheerActions } from "@/components/feed/cheer-actions";
import { UserAvatar } from "@/components/user-avatar";
import type { ActiveCrewSession } from "@/lib/social";
import { minutesSince } from "@/lib/time-ago";

/**
 * 지난 게시물에 ❤️를 눌렀는데 그 사람이 **지금 운동 중**일 때 (2026-12-22 사장님 신고).
 *
 * 운동 중에는 오늘 게시물이 아직 없어서, 응원하려던 하트가 지난 운동에 남고 오늘
 * 운동은 좋아요 0개로 끝난다. 하트의 뜻은 우리가 알 수 없으므로 **자동으로 바꾸지 않고
 * 물어본다** — 응원하면 운동이 끝날 때 오늘 게시물의 좋아요가 된다(0153).
 */
export function LiveCheerHint({
  session,
  onClose,
}: {
  session: ActiveCrewSession;
  onClose: () => void;
}) {
  return (
    <section
      aria-label={`${session.nickname}님 지금 운동 중 — 응원하기`}
      className="mx-3.5 mb-3 rounded-card-sm border border-accent/50 bg-surface-2/60 p-3"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex-none rounded-full border-2 border-accent p-[1.5px]">
          <UserAvatar
            userId={session.userId}
            src={session.avatarUrl}
            className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-surface-3 text-base"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-extrabold">
            {session.nickname}님은 지금 운동 중
          </p>
          <p className="mt-0.5 text-[11.5px] text-muted">
            <span className="font-bold text-accent">{minutesSince(session.startedAt)}분째</span>{" "}
            · 응원하면 오늘 운동에도 ❤️가 남아요
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="응원 안내 닫기"
          className="h-9 w-9 flex-none text-lg text-faint"
        >
          ×
        </button>
      </div>
      <CheerActions sessionId={session.sessionId} nickname={session.nickname} />
    </section>
  );
}
