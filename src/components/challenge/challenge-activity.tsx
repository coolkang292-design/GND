"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BragPanel } from "@/components/feed/brag-panel";
import { UserAvatar } from "@/components/user-avatar";
import { UiIcon } from "@/components/ui-icon";
import {
  getChallengeActivity,
  type ChallengeActivityItem,
  type PeriodSessionRow,
} from "@/lib/challenge";
import {
  ACTIVITY_PREVIEW_COUNT,
  ACTIVITY_ROW_LIMIT,
  activityLeaders,
  activityRunLines,
  canExpandActivity,
  isActivityTruncated,
  visibleActivity,
  type ActivityLeader,
} from "@/lib/domain/challenge-activity";
import { cheererSentence } from "@/lib/domain/session-comments";
import { isLiveRow } from "@/lib/domain/challenge-live";
import { pollWhileVisible } from "@/lib/hooks/use-challenge-live";
import { sendCheer } from "@/lib/social";

/** 알림에서 왔다. `sessionId`가 있으면 그 운동을 맨 위에 강조한다 (2027-01-01) */
export type ActivityLanding = { sessionId: string | null };

/**
 * 챌린지 활동 — **active 챌린지에서만 열리는 임시 소셜 창** (0095).
 *
 * ⚠️⚠️ **크루 피드(`/feed`)와 다른 것이다.** 같은 챌린지를 한다는 이유로
 *    50명·100명의 운동을 크루 피드에 섞지 않는다. 이 창은 챌린지 화면 안에만
 *    있고, 챌린지가 끝나면 서버가 `challenge_not_found`로 막아 **자동으로 닫힌다.**
 *    (권한을 지우는 것이 아니라 상태 판정으로 사라진다 — 이미 보낸 응원은 남는다)
 *
 * ⚠️ 여기 보이는 운동은 **그 챌린지 기간의, 공개된, 삭제되지 않은** 것뿐이다.
 *    서버가 자른다(`get_challenge_activity`). 클라이언트가 challengeId를 보냈다고
 *    믿고 열어 주는 구조가 아니다.
 *
 * 최근 5개만 보여주고 나머지는 '더 보기'로 펼친다. 활동 TOP 3는 받은 목록으로
 * 센다 — 둘 다 **추가 조회가 없다** (2026-09-18, `lib/domain/challenge-activity.ts`).
 */
export function ChallengeActivity({
  challengeId,
  sessionRows = null,
  landing = null,
}: {
  challengeId: string;
  /** 순위용으로 이미 받은 기간 기록 — 걷기·달리기의 거리·시간·페이스를 여기서 읽는다 */
  sessionRows?: readonly PeriodSessionRow[] | null;
  landing?: ActivityLanding | null;
}) {
  const [items, setItems] = useState<ChallengeActivityItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // ⚠️ 응원 뒤 `load()`는 items만 갈아 끼운다. 펼친 상태는 그대로 둔다 —
  //    펼쳐서 아래쪽 사람을 응원했는데 목록이 접히면 방금 누른 줄이 사라진다.
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    setItems(await getChallengeActivity(challengeId));
  }, [challengeId]);

  /** 이 줄을 몇 시 기준으로 "운동 중"이라 부를지 — 목록을 읽은 시각 (렌더 중 Date.now() 금지) */
  const [readAt, setReadAt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function read() {
      const rows = await getChallengeActivity(challengeId);
      if (cancelled) return;
      setReadAt(Date.now());
      setItems(rows);
    }
    void read();
    // 위쪽 "지금 N명 운동 중" 줄과 어긋나지 않게 같은 주기로 다시 읽는다
    const stop = pollWhileVisible(() => void read());
    return () => {
      cancelled = true;
      stop();
    };
  }, [challengeId]);

  // 알림에서 왔으면 이 카드까지 내려 준다 — 피드 칸은 방 그림·기부 카드 아래라 안 보일 수 있다
  const sectionRef = useRef<HTMLElement>(null);
  const landingKey = landing ? (landing.sessionId ?? "feed") : null;
  const loaded = items !== null;
  useEffect(() => {
    if (landingKey && loaded) sectionRef.current?.scrollIntoView?.({ block: "start" });
  }, [landingKey, loaded]);

  async function cheer(item: ChallengeActivityItem) {
    if (busy) return;
    setBusy(item.session_id);
    setNote(null);
    try {
      await sendCheer(item.session_id, "fire");
      setNote(`${item.nickname ?? "참가자"}님에게 응원을 보냈어요 📣`);
      await load();
    } catch (e) {
      // ⚠️ 실패 사유를 뭉개지 않는다 — 상한·쿨다운은 사용자가 알아야 다시 안 누른다.
      const msg = e instanceof Error ? e.message : "";
      setNote(
        msg.includes("cheer_limit")
          ? "이 운동에는 응원을 다 보냈어요 (3번까지)"
          : msg.includes("cheer_cooldown")
            ? "잠시 뒤에 다시 보낼 수 있어요"
            : msg.includes("not_active")
              ? "지금은 운동 중이 아니에요"
              : "응원을 보내지 못했어요",
      );
    } finally {
      setBusy(null);
    }
  }

  // 아직 안 불러온 동안은 자리만 잡는다. 챌린지 화면의 다른 카드가 밀리지 않게.
  if (items === null) return null;

  const leaders = activityLeaders(items);
  const runLines = activityRunLines(sessionRows);
  const focused = landing?.sessionId
    ? (items.find((it) => it.session_id === landing.sessionId) ?? null)
    : null;
  // 강조한 운동은 접힌 목록 밖에 있을 수 있다. 맨 위로 올리고 아래에서는 뺀다
  const shown = visibleActivity(items, expanded).filter((it) => it !== focused);

  return (
    <section ref={sectionRef} className="rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-extrabold">챌린지 활동</h3>
        <span className="text-xs text-muted">챌린지 기간 · 진행 중에만</span>
      </div>

      {leaders.length > 0 && (
        <ActivityLeaders
          leaders={leaders}
          truncated={isActivityTruncated(items)}
        />
      )}

      {items.length === 0 ? (
        <p className="py-3 text-[13px] text-muted">
          아직 이 챌린지에서 올라온 운동이 없어요. 먼저 시작해 보세요 💪
        </p>
      ) : (
        <ul className="mt-1">
          {(focused ? [focused, ...shown] : shown).map((it) => (
            <li
              key={it.session_id}
              className={`flex flex-wrap items-center gap-x-2.5 gap-y-1.5 ${
                it === focused
                  ? "mb-1 rounded-card-sm border border-accent bg-accent-weak p-2.5"
                  : "border-t border-line/60 py-2 first:border-t-0"
              }`}
            >
              {it === focused && (
                <p className="w-full text-[11.5px] font-extrabold text-accent">알림에서 온 운동</p>
              )}
              <UserAvatar userId={it.user_id}
                src={it.avatar_url}
                className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-surface-2 text-base"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold">
                  {it.nickname ?? "참가자"}
                  {it.is_mine && (
                    <span className="ml-1 text-[11px] font-normal text-muted">
                      나
                    </span>
                  )}
                </p>
                <p className="truncate text-[12px] text-muted">
                  {it.status !== "active"
                    ? "운동 완료"
                    : isLiveRow(it, readAt)
                      ? "운동 중"
                      : "끝내기를 안 누른 운동"}
                  {it.title ? ` · ${it.title}` : ""}
                  {it.has_photo && (
                    <>
                      {" · "}
                      {/* 이모지 📷 → SVG (2026-10-05). 사진 인증이라는 뜻을 낭독에 남긴다 */}
                      <UiIcon name="camera" size={13} alt="사진 인증" className="text-muted" />
                    </>
                  )}
                  {/* 이름을 받았으면 아래 줄이 말한다 */}
                  {it.cheer_count > 0 && !it.cheerer_total ? ` · 응원 ${it.cheer_count}` : ""}
                </p>
                {runLines.get(it.session_id)?.map((line, i) => (
                  <p key={i} className="mt-0.5 text-[12.5px] font-bold break-keep text-accent tabular-nums">
                    {line}
                  </p>
                ))}
              </div>

              {/* ⚠️ 자기 운동에는 응원 버튼을 그리지 않는다 — 서버도 own_session으로
                  막지만, 눌러서 실패하는 버튼을 두지 않는 것이 먼저다.
                  운동 중일 때만 보인다(완료된 운동은 서버가 not_active로 막는다). */}
              {!it.is_mine && it.status === "active" && (
                <button
                  type="button"
                  onClick={() => void cheer(it)}
                  disabled={busy === it.session_id || it.my_cheers >= 3}
                  className="flex-none rounded-full border border-line px-2.5 py-1 text-[12px] font-bold disabled:opacity-45"
                  aria-label={`${it.nickname ?? "참가자"}님 응원하기`}
                >
                  📣 응원
                  {it.my_cheers > 0 ? ` ${it.my_cheers}/3` : ""}
                </button>
              )}
              <CheererLine names={it.cheerers ?? []} total={it.cheerer_total ?? 0} />
              {it.record_note && (
                <div className="w-full">
                  <BragPanel note={it.record_note} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* ⚠️ 누를 게 없는데 버튼만 있는 상태를 만들지 않는다(5개 이하면 아예 없다). */}
      {canExpandActivity(items) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 flex h-9 w-full items-center justify-center text-xs font-bold text-accent"
        >
          {expanded
            ? "접기 ▲"
            : `활동 ${items.length - ACTIVITY_PREVIEW_COUNT}개 더 보기 ▼`}
        </button>
      )}

      {note && <p className="mt-2 text-[12px] text-muted">{note}</p>}

      <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
        여기 보이는 것은 <b>이 챌린지 기간의 운동</b>이고, 챌린지가 끝나면
        닫혀요. 계속 서로의 운동을 보고 싶으면 참가자 이름을 눌러{" "}
        <b>땀짝으로 신청</b>하세요.
      </p>
    </section>
  );
}

/**
 * 누가 응원했나 (2027-01-01 사용자 요청). 땀짝이 아닌 참가자의 이모지 응원은 친구 피드에
 * 안 남아서 여기서만 이름이 보인다. 이름이 셋 이상이면 눌러서 전부 편다.
 */
function CheererLine({ names, total }: { names: string[]; total: number }) {
  const [open, setOpen] = useState(false);
  const text = cheererSentence(names, total, open ? names.length : 2);
  if (!text) return null;
  const style = "w-full text-left text-[12px] break-keep text-muted";
  if (names.length <= 2) return <p className={style}>📣 {text}</p>;
  return (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      className={`${style} min-h-8`}
    >
      📣 {text} <span aria-hidden>{open ? "▲" : "▼"}</span>
    </button>
  );
}

/**
 * 활동 TOP 3 — 챌린지 기간에 공개한 완료 운동이 많은 참가자.
 *
 * ⚠️ **목표 점수 순위가 아니다.** 점수·달성률은 종료일까지 잠겨 있고(공정성
 *    안내 카드), 여기 숫자는 아래 목록에서 그 사람 줄을 세면 나오는 값이다.
 *    그래서 제목을 '순위'가 아니라 '활동'으로 부른다.
 */
function ActivityLeaders({
  leaders,
  truncated,
}: {
  leaders: ActivityLeader[];
  truncated: boolean;
}) {
  return (
    <div className="mb-2 mt-2 rounded-card-sm bg-surface-2 p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h4 className="text-[12.5px] font-extrabold">활동 TOP 3</h4>
        <span className="text-[11px] text-muted">공개한 완료 운동 기준</span>
      </div>
      <ol>
        {leaders.map((l) => {
          const tied = leaders.filter((x) => x.rank === l.rank).length > 1;
          return (
            <li key={l.userId} className="flex items-center gap-2 py-1">
              <span
                className={`flex w-[4.5rem] flex-none items-center gap-0.5 text-[12px] font-extrabold ${
                  l.rank === 1 ? "text-gold" : "text-muted"
                }`}
              >
                {/* 옆에 '1위'가 있으니 alt는 비운다 (UiIcon 규칙) */}
                {/* 1위는 보상 금색(사용자 색상 표: Reward Gold = 1위) */}
                {l.rank === 1 && <UiIcon name="crown" size={14} className="text-gold" />}
                {tied ? `공동 ${l.rank}위` : `${l.rank}위`}
              </span>
              <UserAvatar userId={l.userId}
                src={l.avatarUrl}
                className="grid h-7 w-7 flex-none place-items-center overflow-hidden rounded-full bg-surface text-sm"
              />
              <span className="min-w-0 flex-1 truncate text-[13px] font-bold">
                {l.nickname ?? "참가자"}
                {l.isMine && (
                  <span className="ml-1 text-[11px] font-normal text-muted">
                    나
                  </span>
                )}
              </span>
              <span className="flex-none font-mono text-[13px] font-extrabold">
                {l.count}회
              </span>
            </li>
          );
        })}
      </ol>
      {truncated && (
        <p className="mt-1 text-[11px] text-muted">
          기록이 많아 최근 {ACTIVITY_ROW_LIMIT}개 안에서 셌어요
        </p>
      )}
    </div>
  );
}
