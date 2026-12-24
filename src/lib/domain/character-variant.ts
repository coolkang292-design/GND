/**
 * 캐릭터 외형 — 순수 부분. `profiles.character_variant` (기본 'male').
 * 레벨·XP·단계 계산과 무관하다 — 이미지 경로만 바꾼다.
 *
 * 외형 = **캐릭터**(무쇠/하루) × **시작 체형**(마른 몸/통통한 몸). 체형은 2026-12-24 사용자 요청으로
 * 더했다(0167). 칸을 새로 만들지 않고 같은 칸의 값 두 개를 늘렸다 — 남의 얼굴을 주는 RPC
 * (`get_character_faces`)와 화면 12곳이 이 값 하나만 나르고 있어서, 칸이 둘이면 한쪽만 읽는 곳이 생긴다.
 */
export type CharacterVariant = "male" | "female" | "male_heavy" | "female_heavy";

/** 어떤 캐릭터인가 — 무쇠/하루 */
export type CharacterBase = "male" | "female";

/** 어떤 몸에서 시작하나 — 마른 몸(기존 그림)/통통한 몸 */
export type CharacterBody = "slim" | "heavy";

/** DB가 받는 값 전부 (`profiles_character_variant_check`, 0167) */
export const CHARACTER_VARIANTS: CharacterVariant[] = ["male", "female", "male_heavy", "female_heavy"];
export const CHARACTER_BASES: CharacterBase[] = ["male", "female"];
export const CHARACTER_BODIES: CharacterBody[] = ["slim", "heavy"];

/** 선택 화면·프로필에 보이는 캐릭터 이름. 단계 이름(개노답…)과는 별개다. */
export const CHARACTER_NAMES: Record<CharacterBase, string> = {
  male: "무쇠",
  female: "하루",
};

/**
 * 시작 체형 이름 — 권투 체급으로 부른다 (2026-12-24 사용자 요청 "섹시하게").
 * 몸을 평가하는 말(마른·뚱뚱한)을 화면에 쓰지 않는다. 뜻은 그림과 아래 한 줄이 알려 준다.
 */
export const CHARACTER_BODY_NAMES: Record<CharacterBody, string> = {
  slim: "라이트급",
  heavy: "헤비급",
};

/** 체급 아래 한 줄 — 무엇을 하러 가는 몸인지 */
export const CHARACTER_BODY_LINES: Record<CharacterBody, string> = {
  slim: "가볍게 등장, 근육을 채운다",
  heavy: "묵직하게 등장, 근육만 남긴다",
};

/** 외형별 그림 폴더 (`/characters/` 아래). 마른 무쇠는 폴더 없이 바로 있다. */
const VARIANT_DIRS: Record<CharacterVariant, string> = {
  male: "",
  female: "female/",
  male_heavy: "heavy/",
  female_heavy: "female-heavy/",
};

export function characterBase(variant: CharacterVariant): CharacterBase {
  return variant === "female" || variant === "female_heavy" ? "female" : "male";
}

export function characterBody(variant: CharacterVariant): CharacterBody {
  return variant === "male_heavy" || variant === "female_heavy" ? "heavy" : "slim";
}

/** 캐릭터와 체형을 저장할 값 하나로 합친다 */
export function toCharacterVariant(base: CharacterBase, body: CharacterBody): CharacterVariant {
  return body === "heavy" ? `${base}_heavy` : base;
}

/**
 * 프로필 원형 아바타용 **얼굴 이미지** 경로 (단계 1~7). 범위 밖이면 null → 호출부가
 * 기존 아바타로 되돌린다. 경로 규칙은 이 한 곳에서만 만든다.
 *   /characters/{외형 폴더}avatar/evolution_avatar_0N.webp
 */
export function evolutionAvatarSrc(
  stage: number,
  variant: CharacterVariant,
): string | null {
  if (!Number.isInteger(stage) || stage < 1 || stage > 7) return null;
  return `/characters/${VARIANT_DIRS[variant]}avatar/evolution_avatar_0${stage}.webp`;
}

export function normalizeCharacterVariant(v: unknown): CharacterVariant {
  return CHARACTER_VARIANTS.find((known) => known === v) ?? "male";
}

/**
 * `/characters/char-N.png` → 외형 폴더의 같은 그림 (`/characters/female/char-N.png` 등).
 * 마른 무쇠이거나 모르는 경로면 그대로 둔다.
 */
export function characterSrc(path: string, variant: CharacterVariant): string {
  return path.replace(/^\/characters\/(char-[1-7]\.png)$/, `/characters/${VARIANT_DIRS[variant]}$1`);
}

/** 그림 경로 → 외형. 얼굴 경로만 들고 있는 화면(피드 진화 배지)이 전신 그림을 고를 때 쓴다. */
export function characterVariantFromSrc(src: string | null | undefined): CharacterVariant {
  const dir = src?.match(/^\/characters\/(female-heavy|female|heavy)\//)?.[1];
  return CHARACTER_VARIANTS.find((v) => VARIANT_DIRS[v] === `${dir}/`) ?? "male";
}

/** 외형별 그림 경로 → 기본(마른 무쇠) 경로. 그림을 못 불러올 때 되돌릴 곳이다. */
export function defaultCharacterPath(src: string): string {
  return src.replace(/^\/characters\/(?:female-heavy|female|heavy)\//, "/characters/");
}
