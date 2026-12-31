"use client";

import { UserAvatar } from "@/components/user-avatar";
import type { CrewMember, CrewRequest } from "@/lib/domain/crew-link";

/** 받은 요청 + 내 크루 — 표시 전용. 조회·상태는 /crew 페이지가 맡는다. */
export function CrewList({
  members,
  requests,
  pendingIds,
  onAccept,
  onReject,
  onRemove,
  onSelect,
}: {
  members: CrewMember[];
  requests: CrewRequest[];
  pendingIds: Set<string>;
  onAccept: (request: CrewRequest) => void;
  onReject: (request: CrewRequest) => void;
  onRemove: (member: CrewMember) => void;
  onSelect: (member: CrewMember) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {requests.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-extrabold text-muted">
            받은 요청 {requests.length}건
          </h2>
          {requests.map((r) => (
            <div
              key={r.requestId}
              className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-3.5 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar
                  userId={r.requesterId}
                  src={r.avatarUrl}
                  className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-line/40 text-lg"
                />
                <span className="truncate text-[14px] font-extrabold">
                  {r.nickname}
                </span>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  disabled={pendingIds.has(r.requestId)}
                  onClick={() => onAccept(r)}
                  className="rounded-full bg-accent px-3 py-1.5 text-[12.5px] font-extrabold text-accent-ink disabled:bg-line disabled:text-muted"
                >
                  수락
                </button>
                <button
                  type="button"
                  disabled={pendingIds.has(r.requestId)}
                  onClick={() => onReject(r)}
                  className="rounded-full border border-line px-3 py-1.5 text-[12.5px] font-bold text-muted"
                >
                  거절
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-extrabold text-muted">
          내 땀짝 {members.length}명
        </h2>
        {members.length === 0 ? (
          <p className="rounded-card border border-dashed border-line px-3.5 py-6 text-center text-[13px] text-muted">
            같이 땀낼 땀짝, 아직 비어 있어요.
            <br />
            닉네임으로 땀짝을 찾아보세요 🔍
          </p>
        ) : (
          members.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-3.5 py-3"
            >
              <button
                type="button"
                onClick={() => onSelect(m)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <UserAvatar userId={m.id}
                  src={m.avatarUrl}
                  className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-line/40 text-lg"
                />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-extrabold">
                    {m.nickname}
                  </span>
                  {/* 서버가 정한 레벨(`currentLevel`)을 쓴다 (2026-11-22). 단계별 경험치 방식에서는
                      진화 전까지 레벨이 단계 마지막에서 멈추므로 total_xp로 다시 계산하면 어긋난다.
                      홈 친구 목록(friend-board)도 같은 값을 쓴다 — 화면마다 같은 사람이 같은 레벨로 보인다. */}
                  <span className="block text-[12px] text-muted">
                    Lv.{m.currentLevel}
                  </span>
                </span>
              </button>
              <button
                type="button"
                disabled={pendingIds.has(m.id)}
                onClick={() => onRemove(m)}
                className="shrink-0 rounded-full border border-line px-2.5 py-1.5 text-[12.5px] font-bold text-muted"
              >
                해제
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
