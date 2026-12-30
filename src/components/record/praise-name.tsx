/** 칭찬 앞에 부르는 이름. 길면 이름만 줄인다 — `님`까지 잘리면 안 된다 (`HomeGreeting`과 같은 규칙) */
export function PraiseName({ nickname }: { nickname: string | null }) {
  if (!nickname) return null;
  return (
    <span className="mb-0.5 flex text-[16px] font-bold text-accent">
      <span className="min-w-0 truncate">{nickname}</span>
      <span className="flex-none">님,</span>
    </span>
  );
}
