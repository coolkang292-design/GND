"use client";

import { useEffect, useRef, useState } from "react";
import { clearMyReactions, toggleReaction } from "@/lib/social";
import { Icon } from "@/components/ui/icon";

type Props = {
  /** 대표 세션 — 켤 때 여기에 `like`를 넣는다 */
  sessionId: string;
  /** 이 카드에 묶인 세션 전부 (같은 날 묶음, 2026-11-11). 끌 때 여기서 내 반응을 전부 지운다 */
  sessionIds: string[];
  userId: string;
  /**
   * 좋아요한 **사람** 목록 (아무 종류든 반응한 사람, 중복 없음).
   *
   * ⚠️ 2026-11-29: 하트 숫자 = 이 목록의 길이다. 예전엔 종류별 개수를 더해서(옛 `reaction-fold.ts`, 2026-11-29 삭제)
   *    옛 🔥와 ❤️를 둘 다 누른 한 사람이 2로 셌고, 묶음 카드는 세션별로 또 더해져
   *    **하트 숫자와 아래 "누가 좋아했나" 명단이 달랐다.** 명단과 같은 원천을 쓴다.
   */
  likers: string[];
  /**
   * 목록이 바뀌었다 — 카드(피드 목록)에 되돌려 명단 줄도 같이 바뀌게 한다.
   * 없으면 이 부품이 혼자 들고 있는다.
   */
  onLikersChange?: (next: string[]) => void;
  /**
   * 사진 더블탭용 (Phase D). 값이 **바뀔 때마다** 좋아요를 켠다.
   *
   * ⚠️ 토글이 아니라 **켜기만** 한다. 인스타의 더블탭이 그렇고, 그래야 이미
   *    좋아요한 글을 두 번 탭했을 때 실수로 꺼지지 않는다 — 사진을 크게 보려다
   *    두 번 친 사람이 자기 좋아요를 지우게 된다.
   */
  likeTrigger?: number;
  /** 하트가 **저장된 뒤**에 부른다 — 켰으면 true, 껐으면 false (2026-12-22) */
  onSaved?: (on: boolean) => void;
};

/**
 * 좋아요 — 하트 하나 (2026-08-30 사용자 결정).
 *
 * > "감정을 하트와 코멘트만 남기고 나머지 제거해달라는 의미였음"
 *
 * 전에는 🔥 👏 ❤️ 셋이 각각 테두리 알약이었다. 인스타처럼 **하트 하나 + 댓글**만
 * 남긴다(댓글 아이콘은 `feed-item.tsx`의 액션 줄에 있다).
 *
 * ⚠️⚠️ **`like`만 세지 마라.** DB에는 옛 🔥·👏가 쌓여 있다. `like`만 그리면 남이 눌러 준
 * 🔥이 화면에서 통째로 사라진다. 그래서 **아무 종류든 반응한 사람**을 센다(`likers`).
 *
 * ⚠️ 끌 때는 **이 카드의 내 반응 전부**를 지운다(`clearMyReactions`). `like`만, 또는 대표
 * 세션만 지우면 예전에 🔥를 눌렀거나 둘째 운동에 응원했던 사람이 하트를 꺼도 안 꺼진다.
 *
 * 켤 때는 대표 세션에 `like`로 넣는다 — 앞으로 쌓이는 것은 한 종류다.
 * 운동 중 응원은 운동이 끝날 때 서버가 `like`로 바꿔 준다(0153).
 *
 * ⚠️ 공유(➤)·북마크(🔖)는 넣지 않는다 (사용자 결정). 인증사진이 private 버킷 +
 * 서명 URL이고 RLS가 크루 밖 조회를 막아 **외부 공유가 구조적으로 불가능**하다.
 *
 * 낙관적 토글, 실패 시 롤백 (§9).
 */
export function ReactionBar({
  sessionId,
  sessionIds,
  userId,
  likers,
  onLikersChange,
  likeTrigger,
  onSaved,
}: Props) {
  const [own, setOwn] = useState(likers);
  const current = onLikersChange ? likers : own;
  const setLikers = onLikersChange ?? setOwn;
  const [busy, setBusy] = useState(false);

  const liked = current.includes(userId);
  const total = current.length;

  async function apply(on: boolean) {
    if (busy || on === liked) return;
    const previous = current;
    setLikers(on ? [...current, userId] : current.filter((id) => id !== userId));
    setBusy(true);
    try {
      if (on) await toggleReaction(sessionId, userId, "like", true);
      else await clearMyReactions(sessionIds, userId);
      onSaved?.(on);
    } catch {
      setLikers(previous); // 롤백
    } finally {
      setBusy(false);
    }
  }

  // 마운트 때는 안 쏜다 — 초기값을 기억해 두고 **바뀐 다음부터** 반응한다.
  const seenTrigger = useRef(likeTrigger);
  useEffect(() => {
    if (likeTrigger === undefined) return;
    if (seenTrigger.current === likeTrigger) return;
    seenTrigger.current = likeTrigger;
    void apply(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [likeTrigger]);

  return (
    <button
      type="button"
      onClick={() => void apply(!liked)}
      aria-pressed={liked}
      aria-label={`좋아요 ${total}`}
      /* 아이콘이 작아도 손가락이 닿아야 한다 — 세로 패딩으로 높이를 만든다 */
      className={`tap-44 flex items-center gap-1.5 py-1.5 leading-none ${
        liked ? "text-accent" : "text-muted"
      }`}
    >
      {/* 이모지 ❤️ → SVG 하트 (2026-10-05 기획안 17-A). 누른 상태는 **채움 + 라임**,
          안 누른 상태는 회색 윤곽선이다 — 색 하나가 아니라 모양(채움)으로도 말한다. */}
      <Icon name="heart" size={22} filled={liked} />
      {total > 0 && <span className="text-[13px] font-bold">{total}</span>}
    </button>
  );
}
