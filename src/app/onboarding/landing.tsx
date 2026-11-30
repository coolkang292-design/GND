"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { LimeCta } from "@/components/brand/entry";
import { LANDING_COPY as COPY } from "@/lib/domain/brand-copy";

/**
 * **STEP 01 — 처음 온 손님이 보는 첫 화면** (2026-12-01 사용자 시안, 온보딩 5단계의 첫 장).
 *
 * 로고 · 땀 흘리며 웃는 세 사람 사진 · 머리말 · 두 줄 제목 · 보조 문구 · 아이콘 셋 ·
 * 연두 「친구와 챌린지 시작하기」 · 로그인. 흐름 전체는 `brand-copy.ts`의 5단계 주석.
 *
 * ⚠️ 연두 버튼은 **STEP 02(닉네임)로 넘어간다**(`onStart`). 카카오·구글은 여기서 묻지 않는다 —
 *    사용자 결정 2026-12-01 "닉네임 먼저, 필요할 때 연결".
 * ⚠️ 단, **챌린지 초대로 온 사람**은 계정이 먼저라(2026-10-11 결정, 여러 주짜리 경쟁) 연두 버튼
 *    대신 카카오·구글 버튼(`choices`)을 바로 본다. 그 버튼과 동작은 `page.tsx`가 넘긴다 —
 *    `linkIdentity`·퍼널 계측·인앱 구글 차단 규칙이 거기 한 곳에만 있어야 해서다.
 * ⚠️ 사진에 글자를 굽지 않는다. 글자는 전부 실제 글자로 올린다.
 */
export function OnboardingLanding({
  onStart,
  choices,
  error,
}: {
  onStart: () => void;
  /** 챌린지 초대일 때만 — 연두 버튼 자리에 들어갈 카카오·구글 묶음 */
  choices?: React.ReactNode;
  error: string | null;
}) {
  return (
    <main className="relative flex flex-1 flex-col overflow-y-auto bg-bg text-left">
      <header
        className="relative z-10 px-6"
        style={{ paddingTop: "max(1.75rem, calc(env(safe-area-inset-top) + 1rem))" }}
      >
        <LandingWordmark />
      </header>

      {/* ⚠️ 사진은 **가로 16:9**인데 폰은 세로다. 남는 높이를 사진으로 다 채우면(object-cover)
             긴 폰에서 가운데 한 사람만 남고 양옆 두 사람이 잘린다 — "함께"가 사라진다.
             그래서 높이를 폭의 80%(최대 22rem)로 묶어 **세 사람 얼굴이 다 들어오게** 한다.
          ⚠️ 첫 판은 화면을 꽉 채우려다 로고 아래·제목 아래에 120~250px 빈 검정이 생겼다
             (2026-12-01 실측 375×812). 지금은 위에서부터 차례로 쌓는다. */}
      <div aria-hidden className="relative mt-1 shrink-0" style={{ height: "clamp(15rem, 80vw, 22rem)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={LANDING_PHOTO}
          alt=""
          width={1200}
          height={675}
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-[center_40%]"
        />
        <span className="absolute inset-x-0 top-0 block h-14 bg-gradient-to-b from-bg to-transparent" />
        <span className="absolute inset-x-0 bottom-0 block h-1/2 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
      </div>

      <div
        className="relative -mt-12 flex flex-1 flex-col px-6"
        style={{ paddingBottom: "max(1.5rem, calc(env(safe-area-inset-bottom) + 1rem))" }}
      >
        <p className="text-[14px] font-semibold text-accent">{COPY.kicker}</p>
        <h1 className="mt-3 text-[clamp(1.6rem,7.6vw,2.15rem)] leading-[1.28] font-black italic tracking-[-0.04em]">
          {COPY.headline.map((line, i) => (
            <span key={line} className={`block whitespace-nowrap ${i > 0 ? "text-accent" : ""}`}>
              {line}
            </span>
          ))}
        </h1>
        <p className="mt-3 text-[16px] leading-[1.6] text-text/85">{COPY.subcopy}</p>

        <ul className="mt-6 grid grid-cols-3 gap-2 text-center">
          {COPY.features.map((f) => (
            <li key={f.label} className="flex flex-col items-center">
              <Icon name={f.icon} size={24} strokeWidth={2} className="text-accent" />
              <span className="mt-1.5 text-[14px] font-bold text-text">{f.label}</span>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-7">
          {choices ?? <LimeCta onClick={onStart}>{COPY.cta}</LimeCta>}
        </div>

        {error && <p className="mt-3 text-sm font-semibold text-danger">{error}</p>}

        {/* ⚠️ 숨기지 마라 — 세션이 끊겨 여기로 떨어진 기존 사용자의 유일한 탈출구다(page.tsx 주석) */}
        <Link
          href="/login"
          aria-label="이미 계정이 있나요? 로그인"
          className="mx-auto mt-4 flex items-center gap-1 py-1 text-[14px] text-muted"
        >
          이미 계정이 있나요?
          <span className="font-extrabold text-text underline underline-offset-4">로그인</span>
        </Link>
      </div>
    </main>
  );
}

/**
 * 시안의 머리말 — 왼쪽 로고 + PERFORMANCE SOCIAL, 오른쪽 라임 슬로건 세 줄(기울이지 않음).
 * ⚠️ 공용 `BrandWordmark`를 바꾸지 않는다 — 시작 그림·로그인 화면은 그대로 두기로 했다.
 */
function LandingWordmark() {
  return (
    <div className="flex items-start justify-between">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/gnd/brand/logo.png" alt="GND" width={240} height={80} className="h-[40px] w-auto" />
        <span className="mt-2 block text-[10.5px] font-semibold tracking-[0.42em] text-text/90">
          PERFORMANCE SOCIAL
        </span>
      </div>
      <div aria-hidden className="text-right">
        {COPY.slogan.map((word) => (
          <span key={word} className="block text-[13px] leading-[1.9] font-medium italic tracking-wide text-accent">
            {word}
          </span>
        ))}
      </div>
    </div>
  );
}

/** 사용자 지정 사진(2026-12-01 `땀과 웃음의 팀워크 순간.png`) — 1672×941을 폭 1200으로 줄였다 */
const LANDING_PHOTO = "/gnd/photos/landing-crew-1200.webp";
