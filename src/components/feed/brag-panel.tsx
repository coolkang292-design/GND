import { Icon } from "@/components/ui/icon";
import { runBrags, type RunBrag } from "@/lib/domain/record-beaten";

const ICON: Record<RunBrag["key"], "shoe" | "timer" | "growth"> = {
  distance: "shoe",
  time: "timer",
  pace: "growth",
};

/**
 * 자랑거리 — 지난번보다 나아진 점을 크게 (사용자 요청 2026-12-26).
 *
 * 걷기·달리기는 거리·시간·빠르기를 숫자 칸으로, 나머지 종목은 저장된 문구 그대로 보여 준다.
 * 새 질의가 없다 — 운동을 끝낼 때 서버에 남긴 기록 갱신 문구(`record_note`)를 읽는다.
 */
export function BragPanel({ note }: { note: string }) {
  const brags = runBrags(note);
  return (
    <div data-testid="brag-panel" className="rounded-card-sm bg-accent-weak px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[13px] font-extrabold text-accent">
        <Icon name="pr" size={16} className="flex-none" />
        기록 갱신 <span className="text-text">지난번보다 좋아졌어요</span>
      </p>
      {brags.length > 0 ? (
        <dl className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${brags.length}, minmax(0, 1fr))` }}>
          {brags.map((b) => (
            <div key={b.key} className="flex min-w-0 flex-col items-center rounded-[12px] bg-bg/60 px-1 py-2 text-center">
              <dt className="flex items-center gap-1 text-[12px] font-bold whitespace-nowrap text-muted">
                <Icon name={ICON[b.key]} size={14} className="flex-none text-accent" />
                {b.label}
              </dt>
              <dd
                className={`mt-1.5 flex h-[22px] items-center leading-none font-black tracking-tight whitespace-nowrap text-accent tabular-nums ${
                  brags.length < 3 ? "text-[22px]" : b.value.length > 6 ? "text-[14px]" : "text-[19px]"
                }`}
              >
                {b.value}
              </dd>
              <dd className="mt-1 text-[11px] leading-none font-bold whitespace-nowrap text-muted">{b.unit}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-1 text-[14px] leading-snug font-extrabold break-keep">{note}</p>
      )}
    </div>
  );
}
