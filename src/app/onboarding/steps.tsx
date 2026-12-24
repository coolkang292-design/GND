"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { CharacterBodyPicker } from "@/components/character-body-picker";
import { CharacterImage } from "@/components/character-image";
import { LimeCta, ProviderButton } from "@/components/brand/entry";
import { GoogleBlockedNote } from "@/components/auth/usable-providers";
import {
  CHARACTER_BASES,
  CHARACTER_NAMES,
  characterBase,
  characterBody,
  characterSrc,
  evolutionAvatarSrc,
  type CharacterVariant,
  toCharacterVariant,
} from "@/lib/character-variant";
import {
  EVOLUTION_STEP_COPY,
  NICKNAME_STEP_COPY,
  ONBOARDING_COPY,
  TOGETHER_STEP_COPY,
} from "@/lib/domain/brand-copy";
import { PROVIDER_META, type OAuthProvider } from "@/lib/identity";
import { SIGNUP_NOTICE_COPY } from "@/lib/domain/privacy-notice";

/**
 * 온보딩 STEP 02~04 화면 (2026-12-01 사용자 시안). 흐름·결정은 `brand-copy.ts`의 5단계 주석.
 *
 * ⚠️ **화면만 그린다.** 저장(`upsertMyProfile`·`updateMyCharacter`)·이동·카카오 연결·퍼널 계측은
 *    전부 `page.tsx`가 한다 — 같은 규칙이 두 곳에 생기면 한쪽만 고쳐진다.
 * ⚠️ 가입 흐름에는 '개노답' 표현을 쓰지 않는다(사용자 결정 2026-12-01). 캐릭터 단계 이름은 그대로다.
 */

/** 위쪽 틀 — GND 로고 + (있으면) 두 칸 진행 막대와 `STEP 01 / 02` */
export function StepFrame({
  progress,
  children,
}: {
  /** 1이나 2. 없으면 진행 막대를 그리지 않는다(초대로 온 사람·STEP 04) */
  progress?: 1 | 2;
  children: React.ReactNode;
}) {
  return (
    <main
      className="relative flex flex-1 flex-col overflow-y-auto bg-bg px-6 text-left"
      style={{
        paddingTop: "max(1.75rem, calc(env(safe-area-inset-top) + 1rem))",
        paddingBottom: "max(1.5rem, calc(env(safe-area-inset-bottom) + 1rem))",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/gnd/brand/logo.png" alt="GND" width={240} height={80} className="h-[34px] w-auto self-start" />
      {progress && (
        <>
          <div aria-hidden className="mt-4 grid grid-cols-2 gap-1.5">
            {[1, 2].map((n) => (
              <span
                key={n}
                className={`block h-[3px] rounded-full ${n <= progress ? "bg-accent" : "bg-line-strong"}`}
              />
            ))}
          </div>
          <p className="mt-4 text-[13px] font-semibold tracking-wide text-muted">
            STEP 0{progress} / 02
          </p>
        </>
      )}
      {children}
    </main>
  );
}

/** 두 줄 제목 — 첫 줄 흰색, 둘째 줄 라임 */
function StepTitle({ lines }: { lines: readonly [string, string] | readonly string[] }) {
  return (
    <h1 className="mt-3 text-[clamp(1.55rem,7.2vw,2rem)] leading-[1.3] font-black italic tracking-[-0.04em]">
      {lines.map((line, i) => (
        <span key={line} className={`block whitespace-nowrap ${i > 0 ? "text-accent" : ""}`}>
          {line}
        </span>
      ))}
    </h1>
  );
}

// ── STEP 02 · 닉네임 ─────────────────────────────────────────

export function NicknameStep({
  value,
  onChange,
  onSubmit,
  busy,
  progress,
  ctaLabel,
  showLinkLater,
  error,
  ageConfirmed,
  onAgeConfirmedChange,
  ageError,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  progress?: 1 | 2;
  ctaLabel: string;
  /** 아직 카카오·구글이 없는 사람에게만 "나중에 연결할 수 있어요" */
  showLinkLater: boolean;
  error: string | null;
  /** [필수] 만 14세 이상 확인 (2026-12-02, 0155) */
  ageConfirmed: boolean;
  onAgeConfirmedChange: (v: boolean) => void;
  /** 체크 없이 「다음」을 눌렀다 — 버튼은 막지 않고 여기서 이유를 말한다(토스 방식) */
  ageError: boolean;
}) {
  const C = NICKNAME_STEP_COPY;
  return (
    <StepFrame progress={progress}>
      <StepTitle lines={C.title} />
      <p className="mt-3 text-[15px] leading-relaxed text-text/85">{C.sub}</p>

      {/* ⚠️ 라벨을 placeholder로만 두지 마라. 입력을 시작하면 placeholder가 사라져서
          **무엇을 넣는 칸인지 알 수 없게 된다.** 시안이 라벨을 칸 안에 넣은 이유다. */}
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="mt-6 rounded-2xl border border-line-strong bg-surface/90 px-4 pt-3 pb-1 focus-within:border-accent">
          <label htmlFor="onboarding-nickname" className="text-[12px] font-extrabold text-accent">
            닉네임
          </label>
          <input
            id="onboarding-nickname"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="예: 스칼레또"
            maxLength={20}
            autoComplete="nickname"
            className="mt-1 w-full bg-transparent pb-2.5 text-[16px] outline-none placeholder:text-faint"
          />
        </div>
        <p className="mt-3 flex items-center gap-2 text-[13px] text-muted">
          <Icon name="shield" size={17} className="text-accent" />
          {C.note}
        </p>

        {/* 2026-12-02 — 가입에서 받는 확인은 이것 하나다. 닉네임·운동 기록은 서비스 이행에 필요한
            정보라 "동의" 체크를 따로 만들지 않는다(개정 개인정보보호법 제15조1항4호). 만 14세 미만은
            보호자 동의 절차가 없어서 받을 수 없다(제22조의2). 기록은 `user_consents`(0155). */}
        <label className="mt-6 flex items-center gap-2.5 text-[14px] font-bold text-text">
          <input
            type="checkbox"
            checked={ageConfirmed}
            onChange={(e) => onAgeConfirmedChange(e.target.checked)}
            aria-describedby={ageError ? "onboarding-age-error" : undefined}
            className="h-5 w-5 flex-none accent-accent"
          />
          {SIGNUP_NOTICE_COPY.ageLabel}
        </label>
        {ageError && (
          <p id="onboarding-age-error" role="alert" className="mt-1.5 text-[13px] font-semibold text-danger">
            {SIGNUP_NOTICE_COPY.ageMissing}
            <span className="mt-0.5 block font-normal text-muted">{SIGNUP_NOTICE_COPY.under14}</span>
          </p>
        )}
        <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
          {SIGNUP_NOTICE_COPY.notice}{" "}
          {/* 새 창 — 같은 창으로 가면 입력하던 닉네임·체크가 사라진다 */}
          <a
            href="/privacy"
            target="_blank"
            rel="noopener"
            className="font-bold text-text underline underline-offset-2"
          >
            {SIGNUP_NOTICE_COPY.policyLink}
          </a>
        </p>

        {error && <p className="mt-3 text-sm font-semibold text-danger">{error}</p>}

        <div className="mt-auto pt-10">
          <LimeCta type="submit" busy={busy}>
            {busy ? "처리 중…" : ctaLabel}
          </LimeCta>
        </div>
      </form>
      {showLinkLater && <p className="mt-3 text-center text-[12.5px] text-muted">{C.linkLater}</p>}
      {/* 세션이 끊겨 여기 떨어진 기존 사용자의 탈출구 — 숨기지 마라(page.tsx 주석) */}
      <Link
        href="/login"
        aria-label={`${ONBOARDING_COPY.haveAccount} ${ONBOARDING_COPY.login}`}
        className="mx-auto mt-2 py-1 text-[13px] text-muted"
      >
        {ONBOARDING_COPY.haveAccount}{" "}
        <span className="font-extrabold text-text underline underline-offset-4">{ONBOARDING_COPY.login}</span>
      </Link>
    </StepFrame>
  );
}

// ── STEP 03 · 누구와 함께 ─────────────────────────────────────

export type TogetherChoice = "invite" | "join" | "solo";

export function TogetherStep({
  onPick,
  needLink,
  providers,
  linking,
  onLink,
  googleBlocked,
  error,
}: {
  onPick: (choice: TogetherChoice) => void;
  /** 「친구 초대하기」를 눌렀는데 카카오·구글이 없다 → 연결 안내를 펼친다 (0094) */
  needLink: boolean;
  providers: OAuthProvider[];
  linking: OAuthProvider | null;
  onLink: (p: OAuthProvider) => void;
  googleBlocked: boolean;
  error: string | null;
}) {
  const C = TOGETHER_STEP_COPY;
  return (
    <StepFrame progress={2}>
      <StepTitle lines={C.title} />
      <div className="mt-6 flex flex-col gap-3">
        <ChoiceCard icon="users" {...C.invite} highlight onClick={() => onPick("invite")} />
        {needLink && (
          <div className="rounded-2xl border border-accent/40 bg-accent-weak/40 p-4">
            <p className="text-[13.5px] leading-relaxed text-text/90">{C.needLink}</p>
            <div className="mt-3 flex flex-col gap-2.5">
              {providers.map((p) => (
                <ProviderButton
                  key={p}
                  provider={p}
                  onClick={() => onLink(p)}
                  disabled={linking !== null}
                  label={linking === p ? "이동 중…" : `${PROVIDER_META[p].short}${C.linkSuffix}`}
                />
              ))}
              {googleBlocked && <GoogleBlockedNote className="mt-1" />}
            </div>
          </div>
        )}
        <ChoiceCard icon="trophy" {...C.join} onClick={() => onPick("join")} />
        <ChoiceCard icon="person" {...C.solo} onClick={() => onPick("solo")} />
      </div>
      {error && <p className="mt-3 text-sm font-semibold text-danger">{error}</p>}
      <p className="mt-auto pt-8 text-center text-[13px] text-muted">{C.footer}</p>
    </StepFrame>
  );
}

function ChoiceCard({
  icon,
  title,
  sub,
  highlight,
  onClick,
}: {
  icon: IconName;
  title: string;
  sub: string;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3.5 rounded-2xl border bg-surface px-4 py-4 text-left transition-transform active:scale-[0.99] ${
        highlight ? "border-accent/70" : "border-line-strong"
      }`}
    >
      <Icon name={icon} size={22} strokeWidth={2} className="text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-extrabold text-text">{title}</span>
        <span className="mt-0.5 block text-[13px] text-muted">{sub}</span>
      </span>
      <Icon name="chevron" size={18} className="text-muted" />
    </button>
  );
}

// ── STEP 04 · 캐릭터 진화 ─────────────────────────────────────

/**
 * 진화 그림에 쓰는 세 단계 — 1·4·7단계(레벨 1·16·31). 레벨은 `progression.ts`의
 * "5레벨마다 한 단계" 규칙에서 나온다(단계 N의 첫 레벨 = 5N−4).
 */
const EVOLUTION_SHOWCASE = [1, 4, 7] as const;

export function EvolutionStep({
  variant,
  onVariantChange,
  onConfirm,
  onLater,
  busy,
  error,
}: {
  variant: CharacterVariant;
  onVariantChange: (v: CharacterVariant) => void;
  /** 고른 캐릭터를 저장하고 다음으로 */
  onConfirm: () => void;
  /** 저장하지 않고 다음으로 */
  onLater: () => void;
  busy: boolean;
  error: string | null;
}) {
  const C = EVOLUTION_STEP_COPY;
  const [choosing, setChoosing] = useState(false);
  return (
    <StepFrame>
      <p className="mt-5 text-[12.5px] font-semibold tracking-[0.12em] text-accent">{C.kicker}</p>
      <StepTitle lines={C.title} />

      {choosing ? (
        <>
          <div role="radiogroup" aria-label="캐릭터 고르기" className="mt-6 grid grid-cols-2 gap-3">
            {CHARACTER_BASES.map((v) => {
              const selected = v === characterBase(variant);
              // 두 칸 모두 지금 고른 체형으로 그린다 — 체형을 바꾸면 그림이 바로 바뀐다
              const look = toCharacterVariant(v, characterBody(variant));
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onVariantChange(look)}
                  className={`flex flex-col items-center rounded-2xl border px-3 pb-3 pt-2 transition-colors ${
                    selected ? "border-accent bg-surface" : "border-line-strong bg-surface/70 opacity-80"
                  }`}
                >
                  <CharacterImage
                    src={characterSrc("/characters/char-1.png", look)}
                    alt={`${CHARACTER_NAMES[v]} 캐릭터`}
                    width={90}
                    height={120}
                    sizes="90px"
                    className="rounded-card-sm object-cover"
                  />
                  <span className={`mt-2 text-[14px] font-extrabold ${selected ? "text-accent" : "text-text"}`}>
                    {CHARACTER_NAMES[v]}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-5 mb-2 text-[13px] font-bold text-muted">{C.body}</p>
          <CharacterBodyPicker variant={variant} onChange={onVariantChange} />
        </>
      ) : (
        <div aria-hidden className="mt-8 flex items-end justify-between gap-1">
          {EVOLUTION_SHOWCASE.map((stage, i) => {
            const src = evolutionAvatarSrc(stage, variant);
            const last = i === EVOLUTION_SHOWCASE.length - 1;
            return (
              <div key={stage} className="flex items-end gap-1">
                <div className="flex flex-col items-center">
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={src}
                      alt=""
                      width={120}
                      height={120}
                      className={`rounded-full border-2 object-cover ${
                        last ? "h-[92px] w-[92px] border-accent" : "h-[72px] w-[72px] border-line-strong"
                      }`}
                    />
                  )}
                  <span className={`mt-2 text-[12px] font-bold tracking-wide ${last ? "text-accent" : "text-muted"}`}>
                    LEVEL {stage * 5 - 4}
                  </span>
                </div>
                {!last && <Icon name="arrow" size={18} strokeWidth={2.2} className="mb-10 text-accent" />}
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-6 text-[15px] leading-relaxed text-text/85">{C.sub}</p>
      {error && <p className="mt-3 text-sm font-semibold text-danger">{error}</p>}

      <div className="mt-auto pt-8">
        {choosing ? (
          <LimeCta onClick={onConfirm} busy={busy}>
            {busy ? "저장 중…" : C.confirm}
          </LimeCta>
        ) : (
          <LimeCta onClick={() => setChoosing(true)} arrow={false}>
            {C.choose}
          </LimeCta>
        )}
      </div>
      <button
        type="button"
        onClick={onLater}
        disabled={busy}
        className="mx-auto mt-3 py-1 text-[14px] font-bold text-muted disabled:opacity-60"
      >
        {C.later}
      </button>
      <p className="mt-1 text-center text-[12px] text-faint">{C.laterNote}</p>
    </StepFrame>
  );
}
