import { notFound } from "next/navigation";
import { BattleLobbyQA } from "./battle-lobby-qa";

/**
 * 개발 전용 — 빈 대결 대기실(NEXT BATTLE, 계획서 `2026-12-06-challenge-empty-battle-lobby.md` P0) 확인용.
 * "종료만 있음"·"0개"·"진행 중" 상태를 운영 DB를 바꾸지 않고 띄우려고, 챌린지 탭과 같은 부품을
 * 예시 데이터로 조립한다. 운영 빌드·플래그 없는 개발 서버에서는 404 (`battle-ready-qa`와 같은 잠금).
 *
 *   NEXT_PUBLIC_BATTLE_LOBBY_QA=1 pnpm dev → /battle-lobby-qa?state=ended&crew=7&discover=0
 *   (state = none | ended | active · crew = 크루 수 0~30 · discover = 모집 중 수 ·
 *    ended = 종료 챌린지 수(state=ended일 때, 기본 6) · unknown=1 = 내 진화 단계 모름(아바타로 내려감) ·
 *    live=1 = ⚠️ 가짜로 바꾸지 않고 로그인 계정의 진짜 크루로 — 만들기를 누르면 진짜 방·초대 알림이 생긴다. 픽스처 A·B 확인 전용)
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; crew?: string; discover?: string; ended?: string; unknown?: string; live?: string }>;
}) {
  if (process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_BATTLE_LOBBY_QA !== "1") {
    notFound();
  }
  const { state, crew, discover, ended, unknown, live } = await searchParams;
  const s = state === "none" || state === "active" ? state : "ended";
  return (
    <BattleLobbyQA
      state={s}
      crewCount={Math.min(30, Math.max(0, Number(crew) || 0))}
      discoverCount={Math.max(0, Number(discover) || 0)}
      endedCount={s === "ended" ? Math.min(20, Math.max(1, ended === undefined ? 6 : Number(ended) || 1)) : 0}
      unknownMe={unknown === "1"}
      live={live === "1"}
    />
  );
}
