import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { characterSrc, evolutionAvatarSrc, normalizeCharacterVariant, toCharacterVariant } from "./character-variant";
import { CHARACTER_VARIANTS, characterBase, characterBody, characterVariantFromSrc } from "@/lib/domain/character-variant";
import { defaultCharacterSrc } from "@/components/character-image";

describe("characterSrc", () => {
  it("female이면 female 폴더로 바꾼다", () => {
    expect(characterSrc("/characters/char-3.png", "female")).toBe(
      "/characters/female/char-3.png",
    );
  });
  it("male이면 그대로 둔다", () => {
    expect(characterSrc("/characters/char-3.png", "male")).toBe(
      "/characters/char-3.png",
    );
  });
  it("모르는 경로는 건드리지 않는다", () => {
    expect(characterSrc("/characters/fallback.png", "female")).toBe(
      "/characters/fallback.png",
    );
  });
  it("알 수 없는 값은 male", () => {
    expect(normalizeCharacterVariant(null)).toBe("male");
    expect(normalizeCharacterVariant("x")).toBe("male");
    expect(normalizeCharacterVariant("female")).toBe("female");
  });

  it("단계 범위(1~7) 밖이면 여성 경로로 바꾸지 않는다 — 없는 이미지를 부르지 않는다", () => {
    expect(characterSrc("/characters/char-0.png", "female")).toBe("/characters/char-0.png");
    expect(characterSrc("/characters/char-8.png", "female")).toBe("/characters/char-8.png");
    expect(characterSrc("/characters/char-7.png", "female")).toBe("/characters/female/char-7.png");
  });

  it("로딩 실패 폴백 경로는 기본(남성) 경로다", () => {
    expect(defaultCharacterSrc("/characters/female/char-4.png")).toBe("/characters/char-4.png");
    expect(defaultCharacterSrc("/characters/char-4.png")).toBe("/characters/char-4.png");
  });
});

describe("시작 체형 (0167)", () => {
  it("통통한 몸은 전용 폴더를 쓴다", () => {
    expect(characterSrc("/characters/char-1.png", "male_heavy")).toBe("/characters/heavy/char-1.png");
    expect(characterSrc("/characters/char-1.png", "female_heavy")).toBe("/characters/female-heavy/char-1.png");
    expect(evolutionAvatarSrc(4, "female_heavy")).toBe("/characters/female-heavy/avatar/evolution_avatar_04.webp");
  });

  it("캐릭터와 체형으로 나눴다가 합치면 같은 값이다", () => {
    for (const v of CHARACTER_VARIANTS) {
      expect(toCharacterVariant(characterBase(v), characterBody(v))).toBe(v);
      expect(normalizeCharacterVariant(v)).toBe(v);
    }
  });

  it("얼굴 경로에서 외형을 되찾는다 — 하루(통통)를 하루(마름)로 읽지 않는다", () => {
    for (const v of CHARACTER_VARIANTS) {
      expect(characterVariantFromSrc(evolutionAvatarSrc(3, v))).toBe(v);
    }
    expect(characterVariantFromSrc(null)).toBe("male");
  });

  it("그림을 못 불러오면 기본 캐릭터로 되돌린다", () => {
    expect(defaultCharacterSrc("/characters/heavy/char-2.png")).toBe("/characters/char-2.png");
    expect(defaultCharacterSrc("/characters/female-heavy/char-2.png")).toBe("/characters/char-2.png");
  });

  it("네 외형 모두 7단계의 전신·얼굴 그림 파일이 있다", () => {
    for (const v of CHARACTER_VARIANTS) {
      for (let n = 1; n <= 7; n++) {
        for (const src of [characterSrc(`/characters/char-${n}.png`, v), evolutionAvatarSrc(n, v)!]) {
          expect(existsSync(join(process.cwd(), "public", src)), src).toBe(true);
        }
      }
    }
  });

  it("DB가 받는 값과 앱이 아는 값이 같다", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/0167_character_body_start.sql"), "utf8");
    const allowed = sql.match(/check \(character_variant in \(([^)]*)\)\)/)![1].match(/[a-z_]+/g);
    expect(allowed).toEqual(CHARACTER_VARIANTS);
  });
});
