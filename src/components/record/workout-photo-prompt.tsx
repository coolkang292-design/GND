"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PrivacyHint } from "@/components/privacy/privacy-hint";
import { Icon } from "@/components/ui/icon";
import type { FinishShot } from "@/hooks/use-finish-camera";
import { useProofUpload, type PhotoAttempt } from "@/hooks/use-proof-upload";
import { PRIVACY_HINTS } from "@/lib/domain/privacy-notice";
import { useHoldSetupGuide } from "@/lib/guide-hold";

/** 다 올린 사진을 보여 주고 넘어가기까지. 짧게 — 다음에 도장이 기다린다 */
const DONE_HOLD_MS = 900;

/**
 * 운동이 끝나면 결과보다 먼저 나오는 "사진 찍기" 화면 (2026-12-30 사용자 결정).
 *
 * 화면이 곧 카메라다: 아래 가운데 셔터 하나, 찍은 사진이 화면을 가득 채운다.
 * 카메라는 **셔터를 눌러야** 열린다(폰 기본 카메라). 저절로 켜지 않는다.
 * 종료 버튼에서 이미 찍어 왔으면(`shot`) 셔터 없이 그 사진을 바로 올린다.
 *
 * 운동은 **이미 저장된 뒤**다. 올리든 나중에 하든 원래 가던 길(도장 → 결과)로 이어진다.
 *
 * ⚠️ `document.body`에 직접 그린다. 스크롤 영역 안에 두면 아이폰에서 시트가 잘린다(10/5).
 * ⚠️ 올리는 중에도 "나중에"를 막지 않는다 — 인터넷이 느리면 여기 갇힌다. 업로드는 뒤에서
 *    계속되고, 닫은 뒤에 끝나거나 실패해도 `onUploaded`·`onFailed`가 불린다.
 */
export function WorkoutPhotoPrompt({
  userId,
  sessionId,
  durationMinutes,
  required,
  shot = null,
  onToast,
  onUploaded,
  onFailed,
  onClose,
}: {
  userId: string;
  sessionId: string;
  durationMinutes: number;
  /** 사진이 있어야 더해지는 챌린지가 있다 */
  required: boolean;
  /** 종료 버튼이 연 카메라로 찍은 사진. 이 화면이 뜬 뒤에 올 수도 있다 */
  shot?: FinishShot | null;
  onToast?: (message: string) => void;
  onUploaded: () => void;
  /** 못 올린 사진 — 결과 화면이 이어받아 다시 올릴 수 있게 넘긴다 */
  onFailed: (attempt: PhotoAttempt) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const albumInput = useRef<HTMLInputElement>(null);
  const { state, previewUrl, onPick, start, retry, reset } = useProofUpload({
    userId,
    sessionId,
    onToast: (message) => {
      setNote(message); // 이 화면이 앱의 안내 말을 가린다 — 여기에도 보여 준다
      onToast?.(message);
    },
    onUploaded,
    onFailed,
  });
  useHoldSetupGuide(true);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  const taken = useRef<FinishShot | null>(null); // 같은 사진을 두 번 올리지 않는다
  useEffect(() => {
    if (!shot || taken.current === shot) return;
    taken.current = shot;
    void startRef.current(shot.file, "camera", shot.at);
  }, [shot]);

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (state !== "done") return;
    const timer = setTimeout(() => closeRef.current(), DONE_HOLD_MS);
    return () => clearTimeout(timer);
  }, [state]);

  const title = {
    idle: durationMinutes > 0 ? `${durationMinutes}분, 해냈어요` : "오늘도 해냈어요",
    uploading: "올리는 중…",
    failed: "사진을 올리지 못했어요",
    done: "오늘을 남겼어요",
  }[state];
  const line = {
    idle: required ? "사진을 올려야 챌린지에 더해져요" : "땀 식기 전, 지금이 제일 섹시해요",
    uploading: "잠깐이면 돼요",
    failed: "사진은 그대로 있어요. 다시 눌러 주세요",
    done: "",
  }[state];
  const shutter = {
    idle: { label: "땀샷 찍기", icon: "camera" as const },
    uploading: { label: "올리는 중", icon: "camera" as const },
    failed: { label: "다시 시도", icon: "repeat" as const },
    done: { label: "완료", icon: "check" as const },
  }[state];
  const photo = state === "idle" ? null : previewUrl;
  const locked = state === "uploading" || state === "done";
  const sideButton =
    "flex h-14 min-w-0 items-center justify-center rounded-full text-[15px] font-bold text-white/85 active:text-white disabled:opacity-0 focus-visible:outline-2 focus-visible:outline-accent";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-prompt-title"
      data-theme="dark"
      className="fixed inset-0 z-[60] overflow-hidden bg-bg text-white"
    >
      <div className="relative mx-auto h-full w-full max-w-[480px] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo ?? "/gnd/photos/login-sweat-860.webp"}
          alt={photo ? "방금 고른 사진" : ""}
          className={`absolute inset-0 h-full w-full object-cover ${photo ? "" : "gnd-photo-prompt-in object-top"}`}
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black via-black/75 to-transparent"
        />

        <div
          className="relative flex h-full flex-col justify-end overflow-y-auto px-6"
          style={{
            paddingTop: "calc(env(safe-area-inset-top) + 16px)",
            paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)",
          }}
        >
          <div aria-live="polite">
            <p className="flex items-center gap-1.5 text-[13px] font-bold text-white/80">
              <Icon name="check" size={15} className="text-accent" /> 운동 기록은 저장됐어요
            </p>
            <h1
              id="photo-prompt-title"
              ref={titleRef}
              tabIndex={-1}
              className={`mt-2 leading-[1.08] font-black tracking-[-0.045em] break-keep outline-none ${
                state === "failed" ? "text-[34px]" : "text-[46px]"
              }`}
            >
              {title}
            </h1>
            <p className="mt-2.5 min-h-6 text-[16px] font-semibold break-keep text-white/85">{line}</p>
            {state === "idle" && note && (
              <p role="alert" className="mt-1 text-[13px] font-bold break-keep text-warn">
                {note}
              </p>
            )}
          </div>

          <div className="mt-7 grid grid-cols-[1fr_auto_1fr] items-center">
            <button
              type="button"
              disabled={locked}
              onClick={state === "failed" ? reset : () => albumInput.current?.click()}
              className={`${sideButton} justify-self-start pr-4`}
            >
              {state === "failed" ? "다른 사진" : "앨범"}
            </button>
            <button
              type="button"
              aria-label={shutter.label}
              aria-busy={state === "uploading"}
              disabled={locked}
              onClick={state === "failed" ? retry : () => cameraInput.current?.click()}
              className="group relative grid size-[92px] place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <span
                aria-hidden
                className={`absolute inset-0 rounded-full border-4 ${
                  state === "uploading"
                    ? "animate-spin border-white/25 border-t-accent motion-reduce:animate-none"
                    : state === "done"
                      ? "border-accent"
                      : "border-white"
                }`}
              />
              <span className="grid size-[72px] place-items-center rounded-full bg-accent text-accent-ink transition-transform duration-100 group-active:scale-90">
                <Icon name={shutter.icon} size={30} />
              </span>
            </button>
            <button
              type="button"
              disabled={state === "done"}
              onClick={onClose}
              className={`${sideButton} justify-self-end pl-4`}
            >
              나중에
            </button>
          </div>
          <p aria-hidden className="mt-2.5 text-center text-[14px] font-extrabold">
            {shutter.label}
          </p>
          <PrivacyHint className="mt-3 justify-center">{PRIVACY_HINTS.proofPhoto}</PrivacyHint>
        </div>

        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            setNote(null);
            onPick(e, "camera");
          }}
        />
        {/* ⚠️ 앨범 입력에는 capture를 걸지 않는다 — 걸면 카메라가 열려 앨범을 못 고른다 */}
        <input
          ref={albumInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            setNote(null);
            onPick(e, "album");
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
