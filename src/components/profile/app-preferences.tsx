"use client";

import { useState } from "react";
import { ThemePicker } from "@/components/profile/theme-picker";
import { loadPhotoPrompt, savePhotoPrompt } from "@/lib/photo-prompt";

/** 앱 환경설정 — 서버가 아니라 이 기기에만 남는 설정 */
export function AppPreferences({ userId }: { userId: string }) {
  const [photoPrompt, setPhotoPrompt] = useState(() => loadPhotoPrompt(userId));
  const [failed, setFailed] = useState(false);

  function toggle() {
    const next = !photoPrompt;
    const saved = savePhotoPrompt(userId, next);
    setFailed(!saved);
    if (saved) setPhotoPrompt(next);
  }

  return (
    <section aria-label="앱 환경설정" className="rounded-card border border-line bg-surface p-4 shadow-card">
      <p className="text-xs font-bold text-muted">앱 환경설정</p>
      <div className="mt-3">
        <ThemePicker />
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
        <div>
          <p className="text-sm font-bold">운동 끝나면 사진 화면 보기</p>
          <p className="mt-0.5 text-xs break-keep text-muted">
            끄면 바로 결과 화면으로 가요. 이 기기에만 적용돼요.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={photoPrompt}
          aria-label="운동 끝나면 사진 화면 보기"
          onClick={toggle}
          className={`relative h-6 w-11 flex-none rounded-full transition-colors after:absolute after:-inset-2.5 after:content-[''] ${
            photoPrompt ? "bg-accent-fill" : "border border-line bg-surface-2"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
              photoPrompt ? "left-[22px]" : "left-0.5"
            }`}
          />
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-xs font-bold text-warn">
          이 브라우저에서는 설정을 저장할 수 없어요.
        </p>
      )}
    </section>
  );
}
