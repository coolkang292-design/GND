/**
 * 준비 중 챌린지의 **배틀 썸네일** (사용자 요청 2026-12-07 "챌린지 준비 화면도 배틀 화면 이미지로").
 *
 * 상세의 BATTLE READY 카드와 같은 말투(어두운 바탕 · 사선 · 형광 VS)를 56px 칸에 줄인 것이다.
 * 단체전은 왼쪽 레드 · 오른쪽 블루로 갈라 팀 대결임을 보여 준다.
 *
 * ⚠️ 사용자 사진이 언제나 이긴다 — 이 그림은 `recruit_image_url`이 없을 때만 쓴다(부르는 쪽이 판단).
 * ⚠️ 장식이다(aria-hidden). 단체전이라는 사실은 옆의 `단체전` 글자 칩이 말한다.
 */
export function BattleThumb({ team, className = "" }: { team: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      data-testid="battle-thumb"
      className={`relative grid h-14 w-14 place-items-center overflow-hidden rounded-[12px] border border-accent/50 bg-[#0d0f0a] ${className}`}
    >
      {team ? (
        <>
          <span className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-[#ff6b6b]/45 to-[#ff6b6b]/5" />
          <span className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[#5aa9ff]/45 to-[#5aa9ff]/5" />
        </>
      ) : null}
      <span className="pointer-events-none absolute inset-0 opacity-40 [background:repeating-linear-gradient(115deg,transparent_0_6px,rgba(200,255,61,0.12)_6px_7px)]" />
      <span className="relative font-mono text-[20px] font-black italic leading-none text-accent [text-shadow:0_2px_0_#000,0_0_10px_rgba(200,255,61,0.5)]">
        VS
      </span>
    </span>
  );
}
