"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CAPTION_CHIPS,
  CAPTION_MAX_LENGTH,
  isChipSelected,
  isValidCaption,
  normalizeCaption,
} from "@/lib/domain/session-caption";
import type { PraiseNote } from "@/lib/domain/workout-praise";
import { PraiseName } from "@/components/record/praise-name";
import { Icon } from "@/components/ui/icon";
import { MoodIcon, moodParts } from "@/components/ui/mood-text";
import { useProofUpload, type PhotoAttempt } from "@/hooks/use-proof-upload";
import { useHoldSetupGuide } from "@/lib/guide-hold";
import { updateSessionCaption } from "@/lib/workout";

/** 칭찬 화면에서 땀샷을 찍을 수 있을 때 필요한 것 */
export type MoodPhoto = {
  userId: string;
  /** ⚠️ 사진은 **방금 끝낸 운동**에 붙는다 — 한마디가 붙는 `sessionId`(오늘 첫 운동)와 다를 수 있다 */
  sessionId: string;
  /** 사진이 있어야 챌린지에 더해진다 */
  required: boolean;
  onToast?: (message: string) => void;
  onUploaded: () => void;
  onFailed: (attempt: PhotoAttempt) => void;
};

/** 고른 줄이 켜진 것을 보고 넘어갈 만큼 */
const PICKED_HOLD_MS = 550;

/**
 * 땀샷 다음, 기록 앞에 나오는 "오늘 기분" 화면 (2026-12-30 사용자 지시).
 *
 * 저장하는 곳은 피드 한마디(`workout_sessions.title`)와 같다 — 규칙은 `session-caption.ts`.
 * 방금 운동을 끝낸 사람이 낼 수 있는 힘은 **탭 한 번**이다: 누르면 저장하고 저절로 넘어간다.
 * 저장에 실패하면 넘어가지 않고 말한다. 건너뛰기는 언제나 된다.
 *
 * ⚠️ `document.body`에 그린다 — 스크롤 영역 안에 두면 아이폰에서 잘린다(10/5).
 */
export function WorkoutMoodScreen({
  sessionId,
  caption,
  backdrop,
  note,
  praise = null,
  photo = null,
  inFeed = false,
  onSaved,
  onDone,
}: {
  /** 한마디가 붙을 운동 — 오늘 두 번째 운동이면 피드 대표(첫 운동)다 */
  sessionId: string;
  caption: string | null;
  backdrop: string;
  /** 이 말이 어디에 보이는지 */
  note: string | null;
  /** 땀샷 화면에서 칭찬을 못 본 사람에게만 준다 (2026-12-31).
   *  고르는 칸과 같이 두면 눈이 칸으로 가서 안 읽힌다 — **먼저 한 화면으로** 보여 준다 (사용자 지적) */
  praise?: PraiseNote | null;
  /** 칭찬 → 땀샷 → 기분 (사용자 지시 2026-12-31). 사진 자리가 없거나 설정에서 껐으면 null */
  photo?: MoodPhoto | null;
  /** 피드에 보이는 운동인가. "나만 보기" 운동에 피드에 올린다고 말하면 안 된다 */
  inFeed?: boolean;
  onSaved: (next: string) => void;
  onDone: () => void;
}) {
  const current = normalizeCaption(caption);
  const [praising, setPraising] = useState((praise?.praises.length ?? 0) > 0);
  const [picked, setPicked] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  // 올리기를 기다리게 하지 않는다 — 올라가는 동안 기분을 고른다. 이 화면이 닫혀도 계속 올라간다
  const upload = useProofUpload({
    userId: photo?.userId ?? "",
    sessionId: photo?.sessionId ?? "",
    onToast: (message) => photo?.onToast?.(message),
    onUploaded: photo?.onUploaded,
    onFailed: photo?.onFailed,
  });
  const photoLine = {
    idle: null,
    uploading: "땀샷 올리는 중…",
    failed: "땀샷을 못 올렸어요. 다음 화면에서 다시 올릴 수 있어요",
    done: "땀샷을 남겼어요",
  }[upload.state];
  useHoldSetupGuide(true);
  useEffect(() => {
    titleRef.current?.focus();
  }, [praising]);

  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => doneRef.current(), PICKED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  async function pick(next: string) {
    if (picked !== null) return;
    setError(null);
    setPicked(next);
    try {
      if (next !== current) {
        await updateSessionCaption(sessionId, next);
        onSaved(next);
      }
      setSaved(true);
    } catch {
      setPicked(null);
      setError("저장하지 못했어요. 다시 눌러 주세요");
    }
  }

  function submit() {
    const value = normalizeCaption(inputRef.current?.value);
    if (value === null) return setError("한마디를 적어 주세요");
    if (!isValidCaption(value)) return setError(`${CAPTION_MAX_LENGTH}자까지 쓸 수 있어요`);
    void pick(value);
  }

  const shown = picked ?? current;
  const moodLabel = inFeed ? "기분 고르고 피드 달구기" : "오늘 기분만 남기기";
  const [topPraise, ...morePraises] = praise?.praises ?? [];
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mood-title"
      data-theme="dark"
      className="fixed inset-0 z-[60] overflow-hidden bg-black text-white"
    >
      <div className="relative mx-auto h-full w-full max-w-[480px] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={upload.previewUrl ?? backdrop} alt="" className="gnd-hero-fade absolute inset-x-0 top-0 h-[64%] w-full object-cover object-top opacity-45" />
        <div
          className="relative flex h-full flex-col overflow-y-auto px-6"
          style={{
            paddingTop: "calc(env(safe-area-inset-top) + 24px)",
            paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)",
          }}
        >
          {praise && topPraise && praising ? (
            <div className="mt-auto">
              <h1 id="mood-title" ref={titleRef} tabIndex={-1} className="outline-none">
                <PraiseName nickname={praise.nickname} />
                <span className="mt-1 block text-[30px] leading-[1.25] font-black tracking-[-0.035em] text-balance break-keep whitespace-pre-line">
                  {/* "벤치프레스 21kg!"가 두 줄로 갈라지지 않게 느낌표 뒤에서 바꾼다 */}
                  {topPraise.fact.replace("! ", "!\n")}
                </span>
              </h1>
              <p className="mt-3 text-[17px] font-semibold break-keep text-white/85">{topPraise.effort}</p>
              {morePraises.length > 0 && (
                <ul className="mt-6 space-y-2 border-t border-white/20 pt-4 text-[16px] font-bold break-keep">
                  {morePraises.map((more) => (
                    <li key={more.fact}>{more.fact}</li>
                  ))}
                </ul>
              )}
              {photo ? (
                <>
                  {photo.required && (
                    <p className="mt-6 text-[14px] font-bold break-keep text-accent">
                      사진을 올려야 챌린지에 더해져요
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => cameraInput.current?.click()}
                    className={`${photo.required ? "mt-3" : "mt-8"} flex h-14 w-full items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-extrabold text-accent-ink`}
                  >
                    <Icon name="camera" size={20} /> 땀 식기 전에 땀샷 인증
                  </button>
                  <button
                    type="button"
                    onClick={() => setPraising(false)}
                    className="mt-1 min-h-12 w-full text-[15px] font-bold text-white/85"
                  >
                    {moodLabel}
                  </button>
                  <input
                    ref={cameraInput}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="땀샷"
                    className="hidden"
                    onChange={(e) => {
                      if (!e.target.files?.length) return;
                      upload.onPick(e, "camera");
                      setPraising(false);
                    }}
                  />
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setPraising(false)}
                  className="mt-8 h-14 w-full rounded-full bg-accent text-[17px] font-extrabold text-accent-ink"
                >
                  {moodLabel}
                </button>
              )}
            </div>
          ) : (
            <>
          <div className="mt-auto">
            <h1
              id="mood-title"
              ref={titleRef}
              tabIndex={-1}
              className="text-[46px] leading-[1.08] font-black tracking-[-0.045em] break-keep outline-none"
            >
              오늘 땀맛, 어땠어요?
            </h1>
            <p aria-live="polite" className="[&:not(:empty)]:mt-2 text-[14px] font-bold break-keep text-accent">
              {photoLine}
            </p>
            {note && <p className="mt-2 text-[14px] font-semibold break-keep text-white/80">{note}</p>}
          </div>

          <ul className="mt-5 border-t border-white/20">
            {CAPTION_CHIPS.map((chip) => {
              const mood = moodParts(chip)!;
              const on = isChipSelected(shown, chip);
              return (
                <li key={chip} className="border-b border-white/20">
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={picked !== null}
                    onClick={() => void pick(chip)}
                    className={`flex min-h-[58px] w-full items-center justify-between gap-3 text-left text-[23px] font-black tracking-[-0.03em] transition-[color,opacity,padding] duration-200 active:pl-2 motion-reduce:transition-none ${
                      on ? "pl-2 text-accent" : picked !== null ? "opacity-30" : "text-white"
                    }`}
                  >
                    {mood.label}
                    <MoodIcon src={mood.icon} size={46} />
                  </button>
                </li>
              );
            })}
          </ul>

          {writing && (
            <div className="mt-3 flex gap-2">
              <input
                ref={inputRef}
                autoFocus
                defaultValue={current ?? ""}
                maxLength={CAPTION_MAX_LENGTH}
                placeholder="오늘 운동 한마디"
                aria-label="오늘 운동 한마디"
                onKeyDown={(e) => {
                  // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이다
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) submit();
                }}
                className="h-12 min-w-0 flex-1 rounded-[14px] border border-white/30 bg-black/60 px-4 text-[16px] outline-none focus:border-accent"
              />
              <button
                type="button"
                disabled={picked !== null}
                onClick={submit}
                className="h-12 flex-none rounded-[14px] bg-accent px-5 text-[15px] font-extrabold text-accent-ink disabled:opacity-60"
              >
                남기기
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-[14px] font-bold text-warn">
              {error}
            </p>
          )}

          <div className="mt-2 flex justify-between text-[15px] font-bold text-white/85">
            <button
              type="button"
              aria-expanded={writing}
              disabled={picked !== null}
              onClick={() => setWriting((open) => !open)}
              className="min-h-12 pr-4"
            >
              직접 쓰기
            </button>
            <button type="button" onClick={onDone} className="min-h-12 pl-4">
              건너뛰기
            </button>
          </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
