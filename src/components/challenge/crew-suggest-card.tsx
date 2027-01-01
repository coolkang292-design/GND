"use client";

import { useEffect, useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { getChallengeCrewCandidates, sendCrewRequest, type CrewCandidate } from "@/lib/crew-link";
import { errorMessage } from "@/lib/challenge-errors";

/**
 * 끝난 챌린지에서 함께한 사람에게 땀짝을 신청하는 카드 (사용자 지시 2027-01-01).
 * 챌린지 때 올린 운동은 피드에 남고, 끝난 뒤의 새 운동과 알림은 안 간다 — 계속 보려면 땀짝이 되어야 한다.
 * 이미 모두 땀짝이면 그리지 않는다.
 */
export function CrewSuggestCard({ challengeId }: { challengeId: string }) {
  const [people, setPeople] = useState<CrewCandidate[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getChallengeCrewCandidates(challengeId)
      .then((list) => !cancelled && setPeople(list))
      .catch(() => {}); // 결과 화면은 이 카드 없이도 뜬다
    return () => {
      cancelled = true;
    };
  }, [challengeId]);

  if (people.length === 0) return null;

  async function request(person: CrewCandidate) {
    setBusyId(person.userId);
    setNote(null);
    try {
      const result = await sendCrewRequest(person.userId);
      setPeople((prev) =>
        prev.map((p) => (p.userId === person.userId ? { ...p, state: result === "accepted" ? "crew" : "requested" } : p)),
      );
    } catch (e) {
      setNote(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="함께한 사람과 땀짝 되기" className="rounded-card border border-accent/40 bg-surface p-4 shadow-card">
      <h3 className="text-[15px] font-extrabold">🤝 함께한 사람과 땀짝이 되어 보세요</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed break-keep text-muted">
        챌린지 때 올린 운동은 피드에 그대로 남아요. 이제 새 운동과 알림은 서로에게 안 가요. 땀짝이 되면 계속 볼 수 있어요.
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-line">
        {people.map((p) => (
          <li key={p.userId} className="flex items-center gap-2.5 py-2">
            <UserAvatar
              userId={p.userId}
              src={p.avatarUrl}
              className="flex h-9 w-9 flex-none items-center justify-center overflow-hidden rounded-full bg-surface-3 text-base"
            />
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{p.nickname}</span>
            {p.state === "none" ? (
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void request(p)}
                aria-label={`${p.nickname}님에게 땀짝 신청`}
                className="min-h-10 flex-none rounded-full border border-accent px-3.5 text-[12.5px] font-extrabold text-accent disabled:opacity-50"
              >
                땀짝 신청
              </button>
            ) : (
              <span className="flex-none px-2 text-[12.5px] font-bold text-muted">
                {p.state === "crew" ? "땀짝이 됐어요" : "신청했어요"}
              </span>
            )}
          </li>
        ))}
      </ul>
      {note && <p role="alert" className="mt-1 text-[12px] font-bold text-accent">{note}</p>}
    </section>
  );
}
