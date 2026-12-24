-- 0167: 캐릭터 시작 체형 — 통통한 몸에서 시작하는 무쇠·하루 (2026-12-24 사용자 요청)
--
-- `profiles.character_variant`(0121)가 받을 수 있는 값을 두 개 늘린다.
--   male / female               마른 몸에서 시작 (기존)
--   male_heavy / female_heavy   통통한 몸에서 시작 (새로)
-- 레벨·XP·단계와 무관하다. 앱은 이 값으로 그림 폴더만 고른다.
--
-- 기존 행은 하나도 바꾸지 않는다. 규칙을 **넓히기만** 하므로 지금 값(male/female)은 전부 그대로 맞다.
-- CHECK는 고쳐 쓸 수 없어 같은 트랜잭션에서 떼고 다시 붙인다.
-- `get_character_faces`(0126)는 이 칸을 글자 그대로 내주므로 고칠 것이 없다.
--
-- 순서: **앱 배포보다 먼저** 적용한다(먼저 배포하면 통통한 몸 저장이 거절된다).
-- 이 값을 모르는 옛 앱 화면은 `normalizeCharacterVariant`가 male로 그린다 — 깨지지 않는다.
begin;
alter table public.profiles drop constraint if exists profiles_character_variant_check;
alter table public.profiles add constraint profiles_character_variant_check
  check (character_variant in ('male', 'female', 'male_heavy', 'female_heavy'));
commit;
