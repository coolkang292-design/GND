"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_WORKOUT_PHOTOS } from "@/lib/domain/workout-photos";
import { compressImage } from "@/lib/image";
import {
  awardWorkoutPhotoXp,
  finalizeWorkoutVerification,
  uploadWorkoutImage,
  type VerificationSource,
} from "@/lib/workout";

/** 올리려던 사진 하나. `stored`는 파일·행 저장까지 끝났다는 뜻(그러면 다시 시도는 인증 확정부터) */
export type PhotoAttempt = {
  blob: Blob;
  source: VerificationSource;
  /** 카메라로 찍은 시각. 앨범은 모르므로 null */
  capturedAt: Date | null;
  stored: boolean;
};

/**
 * 인증사진 한 장 올리기: 압축 → 저장 → 인증 확정 → 사진 XP.
 *
 * 결과 화면(`VerificationPhoto`)과 완료 직후 사진 화면(`WorkoutPhotoPrompt`)이 같이 쓴다.
 * 실패하면 압축본을 붙들고 있다가 같은 사진으로 다시 올린다. 저장은 됐는데 확정만
 * 실패했으면 **확정만** 다시 한다 — 다시 올리면 사진이 두 장이 된다.
 */
export function useProofUpload({
  userId,
  sessionId,
  initialAttempt = null,
  onToast,
  onUploaded,
  onFailed,
}: {
  userId: string;
  sessionId: string;
  initialAttempt?: PhotoAttempt | null;
  onToast: (message: string) => void;
  onUploaded?: () => void;
  /** 못 올렸다 — 화면이 닫힌 뒤에도 불린다 */
  onFailed?: (attempt: PhotoAttempt) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "uploading" | "failed" | "done">(
    initialAttempt ? "failed" : "idle",
  );
  /** 어느 경로로 올렸는지 — 완료 문구를 등급에 맞춘다 */
  const [uploadedSource, setUploadedSource] = useState<VerificationSource | null>(null);
  /** 마지막 시도 — 실패 시 같은 사진으로 다시 한다 */
  const lastAttempt = useRef<PhotoAttempt | null>(initialAttempt);

  // objectURL 정리
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function start(file: File, source: VerificationSource, takenAt = new Date()) {
    // 촬영은 그 순간이 곧 촬영 시각이다. 앨범은 **null로 둔다** —
    // 파일 `lastModified`는 촬영일이 아니라 파일 시각이라 메신저 저장·
    // 다운로드에서 '지금'으로 갱신된다. 틀린 값을 넣느니 없는 편이 낫다
    // (제거 전 코드가 정확히 그 값을 쓰고 있었다).
    const capturedAt = source === "camera" ? takenAt : null;
    setState("uploading");
    let blob: Blob;
    try {
      blob = await compressImage(file);
    } catch (e) {
      setState("idle");
      onToast(`사진 업로드 실패: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
    lastAttempt.current = { blob, source, capturedAt, stored: false };
    await send();
  }

  async function send() {
    const attempt = lastAttempt.current;
    if (!attempt) return;
    const { blob, source } = attempt;
    setState("uploading");
    try {
      if (!attempt.stored) {
        await uploadWorkoutImage({
          userId,
          sessionId,
          blob,
          source,
          clientCapturedAt: attempt.capturedAt,
        });
        attempt.stored = true;
      }
      // ⚠️ 저장과 인증 확정은 **다른 일이다** (0103). `uploadWorkoutImage`는 이제
      //    파일과 행만 만든다 — 확정을 여기서 따로 부르지 않으면 인증 스탬프가
      //    영영 안 찍힌다. 완료 화면이라 바로 확정해도 되고, 운동 중 촬영은
      //    완료 시점에 `record/page.tsx`가 한 번 확정한다.
      await finalizeWorkoutVerification(sessionId);
      setState("done");
      setUploadedSource(source);
      onUploaded?.();
      const label =
        source === "camera" ? "카메라 인증 완료 🔥" : "사진 업로드 완료 ●";
      // 사진 XP는 완료 RPC가 줄 수 없다(사진이 늘 완료 뒤에 올라온다) — 여기서
      // 따로 청구한다. 실패해도 사진은 이미 저장됐으므로 인증은 성공으로 둔다.
      try {
        const xp = await awardWorkoutPhotoXp(sessionId);
        onToast(
          xp.awarded ? `${label} · 인증 사진 +${xp.xpAwarded ?? 10} XP` : label,
        );
      } catch {
        onToast(label);
      }
    } catch (e) {
      // 미리보기와 압축본은 그대로 둔다 — 사진을 잃지 않고 '다시 시도'로 이어 간다
      setState("failed");
      const msg = e instanceof Error ? e.message : String(e);
      // 0103 이후 "이미 등록됨"은 틀린 말이다 — 상한은 1장이 아니라 5장이다.
      if (
        msg.includes("photo_limit_reached") ||
        msg.includes("duplicate") ||
        msg.includes("Duplicate")
      ) {
        onToast(`사진은 운동 하나에 ${MAX_WORKOUT_PHOTOS}장까지예요`);
      } else {
        onToast(`사진 업로드 실패: ${msg}`);
      }
      onFailed?.(attempt);
    }
  }

  /** `<input type="file">`의 onChange에 그대로 건다 */
  function onPick(e: React.ChangeEvent<HTMLInputElement>, source: VerificationSource) {
    const file = e.target.files?.[0];
    e.target.value = ""; // 같은 파일 재선택 허용
    if (file) void start(file, source);
  }

  return {
    state,
    previewUrl,
    uploadedSource,
    onPick,
    /** 이미 손에 든 사진(종료 버튼이 연 카메라)을 올린다 */
    start,
    retry: () => void send(),
    /** 이 사진은 버리고 다시 고른다 */
    reset: () => {
      lastAttempt.current = null;
      setState("idle");
    },
  };
}
