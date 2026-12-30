import { Icon } from "@/components/ui/icon";
import { MoodText } from "@/components/ui/mood-text";

/**
 * 운동 기록 화면의 첫 장면 (2026-12-30 사용자 지시 — 옛 "오늘도 해냈다" 카드를 대신한다).
 *
 * 방금 올린 **내 땀샷**이 배경이 되고, 쌓인 날이 가장 크게 선다. 사진이 없으면 땀샷 화면과
 * 같은 배경 사진을 쓴다. 두 테마에서 모두 어둡다 — 사진 위의 글자라서다.
 * ⚠️ 모르는 값(`null`)은 칸을 뺀다 — 0을 지어내지 않는다.
 */
export function RecordPoster({
  photoUrl,
  backdrop,
  workoutDays,
  minutes,
  amount,
  xp,
  achievementLine,
  recordNote,
  caption,
  onMood,
}: {
  photoUrl: string | null;
  backdrop: string;
  workoutDays: number | null;
  minutes: number;
  /** 오늘 한 양 하나 — 무게가 없으면 거리, 그것도 없으면 세트 */
  amount: { value: string; label: string } | null;
  xp: number | null;
  achievementLine: string | null;
  recordNote: string | null;
  caption: string | null;
  onMood: () => void;
}) {
  const stats = [
    workoutDays !== null && { value: `${minutes}분`, label: "운동 시간", tone: "" },
    amount && { ...amount, tone: "" },
    xp !== null && { value: `+${xp.toLocaleString("ko-KR")}`, label: "XP", tone: "text-accent" },
  ].filter((stat) => !!stat);
  const [big, unit] = workoutDays !== null ? [workoutDays, "일째"] : [minutes, "분"];

  return (
    <section
      aria-label="오늘 운동 기록"
      data-theme="dark"
      className="relative -mx-4 flex min-h-[540px] flex-col justify-end overflow-hidden rounded-b-[28px] bg-black px-6 pb-6 text-white"
      style={{ marginTop: "calc(-16px - env(safe-area-inset-top))" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={photoUrl ?? backdrop}
        src={photoUrl ?? backdrop}
        alt={photoUrl ? "오늘 찍은 땀샷" : ""}
        className="gnd-photo-prompt-in absolute inset-0 h-full w-full object-cover object-top"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[85%] bg-gradient-to-t from-black via-black/75 via-55% to-transparent"
      />

      <div className="relative">
        <button
          type="button"
          onClick={onMood}
          className="flex min-h-11 max-w-full items-center text-left text-[17px] font-bold break-keep text-white"
        >
          <span>{caption ? <MoodText caption={caption} size={32} /> : "오늘 기분 남기기"}</span>
          <span className="sr-only">{caption ? " — 기분 바꾸기" : ""}</span>
          <Icon name="chevron" size={16} className="ml-1 flex-none text-white/70" />
        </button>
        <h1 className="flex items-baseline font-black tracking-[-0.06em]">
          <span className="sr-only">운동 기록, </span>
          <span className="-ml-1 text-[128px] leading-[0.86]">{big.toLocaleString("ko-KR")}</span>
          <span className="ml-2 text-[36px] tracking-[-0.04em]">{unit}</span>
        </h1>
        {achievementLine && (
          <p aria-label="이번 운동의 성취" className="mt-3 text-[17px] font-bold break-keep">
            {achievementLine}
          </p>
        )}
        {recordNote && (
          /* 기록 갱신은 보상이라 금색이다 */
          <p className="mt-2 flex items-start gap-1.5 text-[15px] font-extrabold break-keep text-gold">
            <Icon name="pr" size={18} className="mt-0.5 flex-none" />
            기록 갱신! 지난번보다 {recordNote}
          </p>
        )}
        {stats.length > 0 && (
          <dl className="mt-5 flex justify-between gap-4 border-t border-white/25 pt-4">
            {stats.map((stat) => (
              <div key={stat.label} className="flex min-w-0 flex-col-reverse">
                <dt className="mt-0.5 text-[13px] font-semibold text-white/80">{stat.label}</dt>
                <dd className={`text-[24px] leading-tight font-black tracking-[-0.03em] tabular-nums ${stat.tone}`}>
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
