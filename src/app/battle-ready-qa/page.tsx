import { notFound } from "next/navigation";
import { BattleReadyQA } from "./battle-ready-qa";

/**
 * 개발 전용 — 준비 중 챌린지의 대결 대기실(BATTLE READY / FREE FOR ALL, 계획서 §12) 확인용.
 * 3명 이상 개인전 픽스처가 없고, 운영 DB에 가짜 참가자를 만들지 않으려고 실제 카드 부품을 예시 데이터로 띄운다.
 * 운영 빌드·플래그 없는 개발 서버에서는 404 (`challenge-result-qa`와 같은 잠금).
 *
 *   NEXT_PUBLIC_BATTLE_READY_QA=1 pnpm dev → /battle-ready-qa?n=6&ready=4
 *   (n = 참가자 수 1~40, ready = 목표 저장한 사람 수(기본 n-1), team=1 = 단체전 두 팀으로 나눔,
 *    unknown=1 = 짝수 번째 참가자 진화 단계 모름(아바타로 내려감))
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ n?: string; ready?: string; team?: string; unknown?: string }>;
}) {
  if (process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_BATTLE_READY_QA !== "1") {
    notFound();
  }
  const { n, ready, team, unknown } = await searchParams;
  const count = Math.min(40, Math.max(1, Number(n) || 3));
  const readyCount = Math.min(count, Math.max(0, ready === undefined ? count - 1 : Number(ready) || 0));
  return <BattleReadyQA count={count} readyCount={readyCount} team={team === "1"} unknownEven={unknown === "1"} />;
}
