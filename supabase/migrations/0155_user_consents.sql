-- 0155: 가입 동의 기록 (2026-12-02, 온보딩 STEP 02)
--
-- 무엇: 만 14세 이상 확인과 개인정보 처리방침 안내 확인을 **언제, 어느 버전에** 했는지.
-- 왜 테이블인가: profiles에 칸을 두면 덮어써져 이력이 사라진다. 처리방침이 바뀌면 같은
--   사람이 새 버전을 다시 확인하므로 **추가만** 되는 기록이어야 한다.
-- ⚠️ 비파괴: 새 테이블·인덱스·정책만. 기존 행을 바꾸지 않는다.
-- 계획: docs/superpowers/plans/2026-12-02-onboarding-privacy-consent.md (Task A1)

create table if not exists public.user_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('age_14_plus', 'privacy_notice')),
  version text not null check (char_length(version) between 1 and 32),
  agreed_at timestamptz not null default now()
);

create index if not exists user_consents_user_kind_idx
  on public.user_consents (user_id, kind, agreed_at desc);

alter table public.user_consents enable row level security;

-- 본인 것만 추가·조회. 수정·삭제 정책은 **일부러 없다**(기록은 고칠 수 없어야 한다).
create policy user_consents_insert_own on public.user_consents
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy user_consents_select_own on public.user_consents
  for select to authenticated
  using (user_id = (select auth.uid()));

grant select, insert on public.user_consents to authenticated;
revoke all on public.user_consents from anon;
