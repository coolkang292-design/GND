"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { LOGIN_AGAIN_PATH, useAuth } from "@/components/auth-provider";
import type { AuthFailureReason } from "@/lib/auth-failure";

/**
 * 계정을 확인하지 못했을 때의 안내 — **쉬운 말과 할 수 있는 행동**을 같이 준다.
 *
 * 옛 문구는 "익명 인증에 실패했어요 — Failed to fetch. 홈 탭에서 상태를 확인해 주세요"였다.
 * 내부 용어에 영어 오류가 붙고, 홈에 가도 할 수 있는 것이 없었다 (2026-12-23).
 *
 * ⚠️ 정상이거나 확인 중이면 **아무것도 그리지 않는다.** 그래서 화면은 조건 없이 놓아도 된다.
 */
export function authFailureMessage(reason: AuthFailureReason | null): string {
  if (reason === "network")
    return "지금 연결이 불안정해요. 인터넷을 확인하고 다시 시도해 주세요.";
  if (reason === "rate_limited")
    return "지금 접속이 몰려 있어요. 잠시 뒤 다시 시도해 주세요.";
  if (reason === "unknown")
    return "계정을 확인하지 못했어요. 다시 시도해 주세요.";
  return "로그인이 풀렸어요. 다시 로그인해 주세요.";
}

export function RetryButton({ onRetry }: { onRetry: () => void }) {
  // 끊긴 채로 누르면 화면이 그대로라 "안 눌렸나?" 싶다. 눌린 것은 바로 보여준다.
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setBusy(false), 2_000);
    return () => clearTimeout(timer);
  }, [busy]);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        onRetry();
      }}
      className="tap-44 mt-1 rounded-full border border-accent px-6 py-2.5 text-sm font-extrabold text-accent disabled:opacity-60"
    >
      {busy ? "확인하는 중…" : "다시 시도"}
    </button>
  );
}

export function AuthFailureNotice() {
  const { configured, loading, userId, error, retry } = useAuth();
  if (!configured || loading || userId) return null;

  return (
    <section
      role="alert"
      className="flex flex-col items-center gap-2 rounded-card border border-line bg-surface px-4 py-5 text-center"
    >
      <p className="text-sm leading-relaxed font-semibold text-warn">
        {authFailureMessage(error)}
      </p>
      {/* 로그인이 풀린 사람에게 "다시 시도"를 주면 새 빈 계정이 생긴다 — 로그인만 권한다 */}
      {error && <RetryButton onRetry={retry} />}
      {error === null && (
        <Link
          href={LOGIN_AGAIN_PATH}
          className="tap-44 mt-1 rounded-full border border-accent px-6 py-2.5 text-sm font-extrabold text-accent"
        >
          로그인하기
        </Link>
      )}
      {error === "unknown" && (
        <Link href="/login" className="tap-44 inline-flex items-center text-[13px] text-muted underline">
          로그인하기
        </Link>
      )}
    </section>
  );
}
