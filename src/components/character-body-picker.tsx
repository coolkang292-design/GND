"use client";

import {
  CHARACTER_BODIES,
  CHARACTER_BODY_LINES,
  CHARACTER_BODY_NAMES,
  characterBase,
  characterBody,
  toCharacterVariant,
  type CharacterVariant,
} from "@/lib/character-variant";

/**
 * 시작 체형 고르기 — 라이트급(마른 몸)/헤비급(통통한 몸) (2026-12-24 사용자 요청).
 * 온보딩 STEP 04와 프로필 편집이 **같은 것**을 쓴다. 고른 캐릭터(무쇠/하루)는 그대로 두고 체형만 바꾼다.
 */
export function CharacterBodyPicker({
  variant,
  onChange,
  className = "",
}: {
  variant: CharacterVariant;
  onChange: (v: CharacterVariant) => void;
  className?: string;
}) {
  const current = characterBody(variant);
  return (
    <div role="radiogroup" aria-label="체급" className={`grid grid-cols-2 gap-2 ${className}`}>
      {CHARACTER_BODIES.map((body) => {
        const selected = body === current;
        return (
          <button
            key={body}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(toCharacterVariant(characterBase(variant), body))}
            className={`min-h-11 rounded-card-sm border px-3 py-2.5 text-[14px] font-bold ${
              selected ? "border-accent bg-accent-weak text-accent" : "border-line bg-surface-2 text-text"
            }`}
          >
            <span className="block text-[15px] font-extrabold">{CHARACTER_BODY_NAMES[body]}</span>
            <span className="mt-0.5 block break-keep text-[12px] font-medium text-muted">{CHARACTER_BODY_LINES[body]}</span>
          </button>
        );
      })}
    </div>
  );
}
