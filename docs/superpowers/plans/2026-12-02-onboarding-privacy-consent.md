# 가입 동의·개인정보 처리방침 개편 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 가입 흐름에 "만 14세 확인 + 처리방침 안내"를 넣고 그 사실을 DB에 남기며, 정보가 쓰이는 순간마다 한 줄 안내를 붙이고, 개인정보 처리방침을 법정 기재사항 구조로 다시 쓴다.

**Architecture:** 동의는 가입 화면(STEP 02) 한 곳에서만 체크박스로 받고(만 14세, 처리방침 안내 확인), 나머지는 국내 앱들처럼 **기능을 쓰는 순간의 한 줄 안내**로 처리한다. 동의 기록은 새 테이블 `user_consents`(추가만 되는 기록)에 버전과 시각을 남긴다. 처리방침은 구조화된 데이터(`privacy-policy.ts`) + 화면(`/privacy`)으로 나눠, 필수 항목 누락을 테스트가 잡게 한다.

**Tech Stack:** Next.js(App Router) · React · Supabase(Postgres + RLS, MCP로 마이그레이션 적용) · Vitest + Testing Library · playwright-core(네트워크 가로채기 화면 확인)

---

## 0. 왜 이렇게 하는가 — 조사 요약 (2026-12-02)

### 0.1 법·지침 (⚠️ 2차 자료 기반 — §0.4 법률 확인 목록 참고)
| 주제 | 내용 | 이 계획에서 |
|---|---|---|
| 2023 개정 개인정보보호법 제15조1항4호 | 계약(서비스) 이행에 필요한 정보는 **동의 없이** 처리 가능. "필수 동의" 관행 개선(2024.9.15 시행령) | 닉네임·운동 기록에 "동의" 체크를 만들지 않는다. **안내 + 확인**만 |
| 제22조(동의 방법) | 동의 사항을 구분해 명확히 알려야 함 | 선택 정보는 각 기능에서 따로 알린다(Phase B) |
| 제22조의2(아동) | 만 14세 미만은 법정대리인 동의 + 확인 필요 | GND는 법정대리인 절차가 없으므로 **만 14세 이상 확인**을 필수로 받는다 |
| 제30조 + 처리방침 작성지침(2025.4 개정, 2026.3 추가 개정) | 처리 목적·항목·보유기간·파기·제3자 제공·위탁·국외이전·안전성 조치·권리 행사·**보호책임자**·변경 등. 고충 처리 부서 연락처 기재 강화, 간이형(요약) 권장 | Phase C에서 구조 재작성 + 맨 위 "한눈에 보기" |
| 제28조의8(국외 이전) | 계약 이행에 필요한 국외 처리위탁은 처리방침 공개로 갈음 가능, 항목·국가·시기·방법·기간·거부 방법 기재 | Phase C §7 표 |
| 정보통신망법 제22조의2(접근권한) | 필수/선택 권한 구분 고지, 선택 거부해도 서비스 제공 | GND는 웹앱(PWA)이라 브라우저가 권한을 묻는다 → 처리방침 §9에 "카메라·사진·알림" 설명만 |
| 정보통신망법 제50조(광고성 정보) | 광고 푸시는 별도 사전 동의, 제목에 (광고) | 지금 GND는 광고 발송 없음 → 이번엔 만들지 않음(§8 나중 할 일) |

### 0.2 국내 앱 사례
| 앱 | 가입 화면 | 기능별 안내 | 처리방침 구조 |
|---|---|---|---|
| **펄스업** | 체크박스 1개(마케팅 이메일 **선택**)뿐, 약관·방침은 하단 링크 | 체중·건강정보·AI 전송·환불계좌마다 그 자리에서 "무엇을/어디에/언제 지우는지" 체크박스 | — |
| **토스(앱인토스 가이드, 2026.10)** | 앱을 열자마자 로그인 요청 시 완료율 49.6%. 관련 기능을 고를 때 요청하라. 알림 동의는 "무엇을 받게 되는지" 구체적으로. 동의 버튼은 비활성화하지 말고, 누르면 빠진 체크로 안내 | 알림은 받고 싶을 때 묻기 | — |
| **당근** | — | — | 17개 절. 항목을 **①동의 없이 처리(계약이행) ②동의 받아 처리 ③자동 생성·기기 권한**으로 나눔. "쉽게 보는 처리방침" 별도 제공. 14세 미만 "원칙적으로 수집 안 함" 한 줄. 보호책임자 이름·연락처 |
| **챌린저스**(인증샷 챌린지) | — | — | 12개 절. 국외이전을 수탁자·국가·목적·항목·시기와 방법·기간·**거부 방법**으로 기재. 접근권한 필수(사진·카메라: 인증샷)/선택(연락처·위치) 구분. 보호책임자 + 외부 구제기관(분쟁조정위 1833-6972, 침해신고센터 118 등) |

### 0.3 GND 지금 상태 (코드·설정에서 확인)
- 가입 흐름(`src/app/onboarding/`)에 동의·안내 **없음**. 닉네임만 가입이 주 경로라 카카오 동의 화면도 안 거친다.
- `/privacy` 있음(6개 절, 2026-09-03). 빠진 것: **보호책임자·연락처**(`OPERATOR_CONTACT = null`), 국외이전 절, 위탁 표, 안전성 조치, 자동수집장치, 권익침해 구제, 변경 이력, 요약.
- 이용약관 페이지 **없음**.
- 삭제는 **요청 통로**(`src/components/account/data-deletion-request.tsx`)만 있고 즉시 탈퇴는 없음.
- 외부 서비스: Supabase(DB 서울 리전) · Vercel(`vercel.json` `regions: ["icn1"]` 서울) · 카카오·구글 로그인 · 브라우저 푸시 서비스(애플·구글 등). 외부 분석 도구 없음(자체 `analytics_events`).
- 푸시를 끄면 `push_subscriptions` 행을 지운다(`src/lib/push.ts` `disablePush`).

### 0.4 ⚠️ 법률 확인 필요 (에이전트가 판단하지 않는다)
1. Supabase Inc.·Vercel Inc.(미국 법인, 데이터·서버는 서울 리전)가 **국외 이전**에 해당하는지 — Phase C §7은 "해당할 수 있다"고 보고 **투명하게 적는 쪽**으로 쓴다.
2. 만 14세 "확인" 체크만으로 충분한지(별도 연령 인증 필요 여부).
3. 인증사진·운동 기록이 건강 관련 **민감정보**에 해당하는지(해당하면 별도 동의 필요).
4. 업데이트 소식 푸시(`release-notes --send`)가 광고성 정보인지.

### 0.5 운영자가 정해 줘야 하는 값 (Phase C·D를 막는다)
| 값 | 쓰는 곳 | 없으면 |
|---|---|---|
| 운영 주체(개인 이름 또는 상호) | 처리방침 머리말, 이용약관 | Phase C 배포 불가 |
| 개인정보 보호책임자 성명·직책 | 처리방침 §11 | Phase C 배포 불가 |
| 문의 이메일(실제로 받는 주소) | 처리방침 §10·§11 | Phase C 배포 불가 |
| 시행일 | 처리방침·약관 | 배포일로 둔다 |

⛔ **이 값들을 지어내지 마라.** (`src/app/privacy/page.tsx`의 2026-09-03 주석과 같은 규칙)

✅ **2026-12-02 사용자가 정해 줬다** (이 값만 쓴다):
- 운영 주체: **강민규**
- 개인정보 보호책임자: **강민규 / 대표**
- 문의 이메일: **gndchallenge.team@gmail.com**
- 시행일: Phase C 배포일

---

## 1. 범위와 순서

| Phase | 내용 | 운영자 입력 | 배포 단위 |
|---|---|---|---|
| **A** | STEP 02: 만 14세 확인(필수) + 처리방침 안내 + `user_consents` 기록 | 불필요 | A+B 함께 배포 가능 |
| **B** | 순간 안내 5곳(프로필 사진·인증사진·푸시·공개 모집·계정 연결) | 불필요 | A와 함께 |
| **C** | `/privacy` 개편(법정 구조 + 한눈에 보기 + 변경 이력) | **필요(§0.5)** | 단독 |
| **D** | `/terms` 이용약관 신설 + STEP 02 안내에 링크 추가 | **필요 + 법률 검토 권장** | C 이후 |

나중 할 일(이 계획 밖, §8): 즉시 탈퇴 기능, 광고성 수신 동의, 보호자 동의 절차.

## 2. 파일 구조

| 파일 | 책임 | Phase |
|---|---|---|
| Create `supabase/migrations/0155_user_consents.sql` | 동의 기록 테이블 + RLS(본인만 추가·조회, 수정·삭제 없음) | A |
| Create `src/lib/domain/privacy-notice.ts` | 처리방침 버전, 동의 종류, 가입 동의 행 만들기, 순간 안내 문구 — **순수 함수·상수만** | A·B |
| Create `src/lib/domain/privacy-notice.test.ts` | 위 단위 테스트 | A·B |
| Create `src/lib/consents.ts` | `recordSignupConsents(userId)` — Supabase insert | A |
| Modify `src/app/onboarding/steps.tsx` (`NicknameStep`) | 만 14세 체크박스 + 안내 문단 + 처리방침 링크 | A |
| Modify `src/app/onboarding/page.tsx` (`submitProfile`) | 체크 검사 → 동의 기록 → 프로필 저장 순서 | A |
| Modify `src/app/onboarding/page.test.tsx` | 도우미가 체크박스를 누르게 + 새 테스트 | A |
| Create `src/components/privacy/privacy-hint.tsx` | 방패 아이콘 + 한 줄 안내 공용 컴포넌트 | B |
| Modify `src/components/profile/profile-edit-sheet.tsx` | 프로필 사진 안내 | B |
| Modify `src/components/record/verification-photo.tsx` | 인증사진 안내 | B |
| Modify `src/components/push-enable-card.tsx` | 푸시 안내 | B |
| Modify `src/components/challenge/create-challenge-flow.tsx` | "누구나 참여" 공개 안내 | B |
| Modify `src/app/account/page.tsx` | 계정 연결 안내 | B |
| Create `src/lib/domain/privacy-policy.ts` | 처리방침 본문 데이터(절 목록·표·운영자 값) | C |
| Create `src/lib/domain/privacy-policy.test.ts` | 법정 필수 절 누락 검사 | C |
| Modify `src/app/privacy/page.tsx` | 데이터로 화면 그리기 + 한눈에 보기 + 변경 이력 | C |
| Create `src/app/terms/page.tsx` + `src/lib/domain/terms.ts` | 이용약관 | D |
| Modify `src/components/auth-provider.tsx` (`NO_ANON_ROUTES`) | `/terms`에서 익명 계정 안 만들기 | D |
| Modify `src/lib/domain/release-notes.data.json` | 처리방침 변경 안내 | C |

---

## Phase A — STEP 02 만 14세 확인 + 처리방침 안내 + 기록

### Task A1: 동의 기록 테이블

**Files:**
- Create: `supabase/migrations/0155_user_consents.sql`

- [ ] **Step 1: 번호가 비어 있는지 확인**

Run: `git fetch origin && git ls-tree --name-only origin/main supabase/migrations/ | tail -3`
Expected: 마지막이 `0154_stage_titles_v2.sql`. 다른 번호가 생겼으면 0155를 다음 빈 번호로 바꾼다(2026-11-22에 0144가 겹친 전례).

- [ ] **Step 2: 마이그레이션 파일 작성**

```sql
-- 0155: 가입 동의 기록 (2026-12-02, 온보딩 STEP 02)
--
-- 무엇: 만 14세 이상 확인과 개인정보 처리방침 안내 확인을 **언제, 어느 버전에** 했는지.
-- 왜 테이블인가: profiles에 칸을 두면 덮어써져 이력이 사라진다. 처리방침이 바뀌면 같은
--   사람이 새 버전을 다시 확인하므로 **추가만** 되는 기록이어야 한다.
-- ⚠️ 비파괴: 새 테이블·인덱스·정책만. 기존 행을 바꾸지 않는다.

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
```

- [ ] **Step 3: MCP로 적용** (`mcp__…__apply_migration`, name `0155_user_consents`, query = 위 SQL). 비파괴라 승인 없이 적용한다(CLAUDE.md §DB 마이그레이션).

- [ ] **Step 4: 객체로 검증** (`execute_sql`)

```sql
select policyname, cmd from pg_policies where tablename = 'user_consents' order by 1;
select relrowsecurity from pg_class where relname = 'user_consents';
select privilege_type from information_schema.role_table_grants
 where table_name = 'user_consents' and grantee = 'authenticated' order by 1;
```
Expected: 정책 2개(`user_consents_insert_own` INSERT, `user_consents_select_own` SELECT) · `true` · `INSERT`, `SELECT`.

> ✅ 2026-12-02 적용 결과: 정책 2개·RLS on·anon 권한 없음. 단 authenticated에는 Supabase 기본 권한 때문에 `UPDATE`·`DELETE` grant도 붙어 있다 — **정책이 없어서 RLS가 막는다**(0행). `revoke`는 CLAUDE.md상 멈춤 대상이라 하지 않았다. B3 Step 4 리허설을 이 시점에 미리 돌려 확인: 본인 insert 성공 · 본인 조회 1 · 남의 조회 0 · 남의 이름으로 insert `42501` · update 0행 · delete 0행 (DO 블록 끝에서 예외로 전부 되돌림, 이후 0행 확인).

- [ ] **Step 5: 스냅샷 갱신·커밋**

Run: `pnpm db:snapshot`
```bash
git add supabase/migrations/0155_user_consents.sql docs/db-current-schema.sql
git commit -m "feat(db): 가입 동의 기록 테이블 user_consents (0155)"
```

### Task A2: 동의 도메인 모듈

**Files:**
- Create: `src/lib/domain/privacy-notice.ts`
- Test: `src/lib/domain/privacy-notice.test.ts`

- [ ] **Step 1: 실패하는 테스트**

```ts
import { describe, expect, it } from "vitest";
import {
  PRIVACY_POLICY_VERSION,
  SIGNUP_CONSENT_KINDS,
  signupConsentRows,
} from "./privacy-notice";

describe("가입 동의 기록 (0155)", () => {
  it("만 14세 확인과 처리방침 안내 확인, 두 줄을 같은 버전으로 만든다", () => {
    expect(signupConsentRows("u1")).toEqual([
      { user_id: "u1", kind: "age_14_plus", version: PRIVACY_POLICY_VERSION },
      { user_id: "u1", kind: "privacy_notice", version: PRIVACY_POLICY_VERSION },
    ]);
  });

  it("종류는 DB check 제약과 같다 — 갈리면 insert가 통째로 실패한다", () => {
    expect([...SIGNUP_CONSENT_KINDS]).toEqual(["age_14_plus", "privacy_notice"]);
  });

  it("버전은 YYYY-MM-DD 형식이고 DB 길이 제한(32) 안이다", () => {
    expect(PRIVACY_POLICY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run src/lib/domain/privacy-notice` · Expected: FAIL(모듈 없음)

- [ ] **Step 3: 구현**

```ts
/**
 * 개인정보 안내·동의 — **순수 상수와 함수만** (2026-12-02).
 * 화면 문구와 DB 기록 규칙을 한 곳에 둔다. 처리방침 본문은 `privacy-policy.ts`(Phase C).
 *
 * ⚠️ `PRIVACY_POLICY_VERSION`은 `/privacy`의 최종 개정일과 **같아야 한다.**
 *    처리방침을 고치면 둘 다 올린다(Phase C에서 한 값으로 묶는다).
 */
export const PRIVACY_POLICY_VERSION = "2026-09-03";

/** DB `user_consents.kind` check 제약과 같은 순서·값 */
export const SIGNUP_CONSENT_KINDS = ["age_14_plus", "privacy_notice"] as const;
export type SignupConsentKind = (typeof SIGNUP_CONSENT_KINDS)[number];

export type ConsentRow = { user_id: string; kind: SignupConsentKind; version: string };

export function signupConsentRows(userId: string): ConsentRow[] {
  return SIGNUP_CONSENT_KINDS.map((kind) => ({
    user_id: userId,
    kind,
    version: PRIVACY_POLICY_VERSION,
  }));
}

/** STEP 02 문구 */
export const SIGNUP_NOTICE_COPY = {
  ageLabel: "[필수] 만 14세 이상이에요",
  ageMissing: "만 14세 이상인지 확인해 주세요.",
  under14: "만 14세 미만은 아직 보호자 동의 절차가 없어 가입할 수 없어요.",
  notice: "「다음」을 누르면 GND가 서비스를 위해 닉네임과 운동 기록을 저장해요.",
  policyLink: "개인정보 처리방침 보기",
} as const;
```

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run src/lib/domain/privacy-notice` · Expected: 3 passed

- [ ] **Step 5: 커밋**
```bash
git add src/lib/domain/privacy-notice.ts src/lib/domain/privacy-notice.test.ts
git commit -m "feat(privacy): 가입 동의 기록 규칙과 STEP 02 안내 문구"
```

### Task A3: 동의 저장 함수

**Files:**
- Create: `src/lib/consents.ts`

- [ ] **Step 1: 구현** (I/O 한 줄이라 단위 테스트는 A4의 화면 테스트가 목으로 덮는다)

```ts
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { signupConsentRows } from "@/lib/domain/privacy-notice";

/**
 * 가입 동의 두 줄을 남긴다 (0155). **실패하면 던진다** — 기록 없이 가입을 진행하면
 * "언제 동의했는지" 근거가 없는 계정이 생긴다. 부르는 쪽(STEP 02)이 가입을 멈춘다.
 */
export async function recordSignupConsents(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.from("user_consents").insert(signupConsentRows(userId));
  if (error) throw error;
}
```

- [ ] **Step 2: 타입 검사** — Run: `npx tsc --noEmit -p .` · Expected: 출력 없음

- [ ] **Step 3: 커밋**
```bash
git add src/lib/consents.ts
git commit -m "feat(privacy): recordSignupConsents — user_consents에 두 줄 기록"
```

### Task A4: STEP 02 화면과 저장 순서

**Files:**
- Modify: `src/app/onboarding/steps.tsx` (`NicknameStep`)
- Modify: `src/app/onboarding/page.tsx` (`submitProfile`, `NicknameStep` 호출부)
- Test: `src/app/onboarding/page.test.tsx`

- [ ] **Step 1: 테스트 도우미가 체크박스를 누르게 바꾸고, 새 테스트 추가**

`page.test.tsx` 맨 위 `mocks`에 `recordSignupConsents: vi.fn()` 추가, 그리고:
```ts
vi.mock("@/lib/consents", () => ({ recordSignupConsents: mocks.recordSignupConsents }));
```
`beforeEach`(파일 최상단)에 `mocks.recordSignupConsents.mockResolvedValue(undefined);`

`renderToTogether`·`submitNickname`·`finishProfile`·모드 2 저장 테스트에서 「다음」/「챌린지 참가하기」를 누르기 **직전에** 한 줄 추가:
```ts
fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
```

새 describe:
```ts
describe("STEP 02 — 만 14세 확인과 처리방침 안내 (2026-12-02)", () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_OAUTH_PROVIDERS = "kakao,google";
    noIdentities();
    mocks.peekPendingInvite.mockReturnValue(null);
    mocks.peekPendingChallengeInvite.mockReturnValue(null);
    mocks.upsertMyProfile.mockResolvedValue(undefined);
    mocks.recordSignupConsents.mockResolvedValue(undefined);
  });

  it("체크 없이 「다음」을 누르면 저장하지 않고 이유를 말한다 (버튼은 막지 않는다 — 토스 방식)", async () => {
    fireEvent.change(await renderToNickname(), { target: { value: "새사람" } });
    const next = screen.getByRole("button", { name: /^다음/ });
    expect(next.hasAttribute("disabled")).toBe(false);
    fireEvent.click(next);
    expect(await screen.findByText("만 14세 이상인지 확인해 주세요.")).not.toBeNull();
    expect(mocks.recordSignupConsents).not.toHaveBeenCalled();
    expect(mocks.upsertMyProfile).not.toHaveBeenCalled();
  });

  it("체크하면 동의를 먼저 기록하고 그다음 프로필을 만든다", async () => {
    const order: string[] = [];
    mocks.recordSignupConsents.mockImplementation(async () => void order.push("consent"));
    mocks.upsertMyProfile.mockImplementation(async () => void order.push("profile"));
    await renderToTogether("새사람");
    expect(mocks.recordSignupConsents).toHaveBeenCalledWith("fresh-user");
    expect(order).toEqual(["consent", "profile"]);
  });

  it("동의 기록이 실패하면 프로필을 만들지 않는다 — 근거 없는 계정을 만들지 않는다", async () => {
    mocks.recordSignupConsents.mockRejectedValue(new Error("network"));
    fireEvent.change(await renderToNickname(), { target: { value: "새사람" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /만 14세 이상이에요/ }));
    fireEvent.click(screen.getByRole("button", { name: /^다음/ }));
    expect(await screen.findByText(/저장하지 못했어요/)).not.toBeNull();
    expect(mocks.upsertMyProfile).not.toHaveBeenCalled();
  });

  it("처리방침 링크가 새 창으로 열린다 — 입력하던 닉네임이 사라지지 않게", async () => {
    await renderToNickname();
    const link = screen.getByRole("link", { name: "개인정보 처리방침 보기" });
    expect(link.getAttribute("href")).toBe("/privacy");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run src/app/onboarding` · Expected: 새 테스트·도우미 사용 테스트 FAIL(체크박스 없음)

- [ ] **Step 3: `NicknameStep` 수정** (`steps.tsx`) — props에 `ageConfirmed: boolean`, `onAgeConfirmedChange: (v: boolean) => void`, `ageError: boolean` 추가. 닉네임 칸 아래 안내(`C.note` 줄) 다음, `error` 위에:

```tsx
<label className="mt-5 flex items-center gap-2.5 text-[14px] font-bold text-text">
  <input
    type="checkbox"
    checked={ageConfirmed}
    onChange={(e) => onAgeConfirmedChange(e.target.checked)}
    aria-describedby={ageError ? "onboarding-age-error" : undefined}
    className="h-5 w-5 accent-accent"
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
  <a href="/privacy" target="_blank" rel="noopener" className="font-bold text-text underline underline-offset-2">
    {SIGNUP_NOTICE_COPY.policyLink}
  </a>
</p>
```
import 추가: `import { SIGNUP_NOTICE_COPY } from "@/lib/domain/privacy-notice";`
⚠️ 「다음」 버튼은 **비활성화하지 않는다**(토스 사례 — 왜 안 눌리는지 찾느라 헤매게 된다).

- [ ] **Step 4: `page.tsx` 수정** — 상태 두 개:
```ts
/** STEP 02 만 14세 확인 (2026-12-02) — 체크 전에는 동의 기록도 프로필도 만들지 않는다 */
const [ageConfirmed, setAgeConfirmed] = useState(false);
const [ageError, setAgeError] = useState(false);
```
`submitProfile` 맨 앞(닉네임 빈칸 검사 **뒤**, `setBusy(true)` **앞**):
```ts
if (!ageConfirmed) {
  setAgeError(true);
  return;
}
```
`try {` 바로 안, `upsertMyProfile` **앞**:
```ts
try {
  await recordSignupConsents(userId);
} catch {
  setError("저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.");
  return;
}
```
(`finally`가 `setBusy(false)`를 이미 한다.) import: `import { recordSignupConsents } from "@/lib/consents";`
`<NicknameStep … />`에 `ageConfirmed={ageConfirmed}` `onAgeConfirmedChange={(v) => { setAgeConfirmed(v); if (v) setAgeError(false); }}` `ageError={ageError}` 추가.

- [ ] **Step 5: 통과 확인** — Run: `npx vitest run src/app/onboarding` · Expected: 전부 PASS
- [ ] **Step 6: 일부러 고장 내 보기** — `submitProfile`의 `if (!ageConfirmed)` 블록을 지우고 다시 실행 → "체크 없이 「다음」" 테스트가 FAIL해야 한다. 확인 후 되돌린다.
- [ ] **Step 7: 커밋**
```bash
git add src/app/onboarding/steps.tsx src/app/onboarding/page.tsx src/app/onboarding/page.test.tsx
git commit -m "feat(onboarding): STEP 02 만 14세 확인·처리방침 안내 — 동의 기록 후 가입"
```

---

## Phase B — 정보가 쓰이는 순간의 한 줄 안내

원칙(펄스업·토스): 체크박스를 늘리지 않는다. **무엇이 / 누구에게 보이고 / 어떻게 지우는지**를 그 버튼 옆에 한 줄로.

### Task B1: 문구와 공용 컴포넌트

**Files:**
- Modify: `src/lib/domain/privacy-notice.ts`, `src/lib/domain/privacy-notice.test.ts`
- Create: `src/components/privacy/privacy-hint.tsx`

- [ ] **Step 1: 테스트 추가** (`privacy-notice.test.ts`)
```ts
import { PRIVACY_HINTS } from "./privacy-notice";

describe("순간 안내 문구 (Phase B)", () => {
  it("다섯 곳 모두 있고 한 줄(60자) 안이다 — 길면 아무도 안 읽는다", () => {
    expect(Object.keys(PRIVACY_HINTS).sort()).toEqual(
      ["linkAccount", "profilePhoto", "proofPhoto", "publicRecruit", "push"],
    );
    for (const text of Object.values(PRIVACY_HINTS)) expect(text.length).toBeLessThanOrEqual(60);
  });
});
```
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/domain/privacy-notice` · FAIL
- [ ] **Step 3: 문구 추가** (`privacy-notice.ts`)

⚠️ 각 문구는 **코드가 실제로 그렇게 동작하는지 확인한 것만** 쓴다(아래 근거 칸). 다르면 문구를 고친다.
```ts
/**
 * 기능별 한 줄 안내 (2026-12-02). 근거:
 *  profilePhoto  — avatars 버킷이 public(처리방침 §1, `lib/avatar.ts`)
 *  proofPhoto    — 인증사진은 비공개 저장소 + 권한 있는 사람에게 한시 URL(처리방침 §1)
 *  push          — `disablePush`가 push_subscriptions 행을 지운다(`lib/push.ts`)
 *  publicRecruit — discoverable=true면 크루 밖 둘러보기에 노출(0085)
 *  linkAccount   — 카카오·구글 비밀번호는 받지 않는다(처리방침 §1)
 */
export const PRIVACY_HINTS = {
  profilePhoto: "프로필 사진은 크루 밖 사람에게도 보일 수 있어요. 언제든 바꾸거나 뺄 수 있어요.",
  proofPhoto: "인증사진은 비공개로 저장되고, 볼 수 있는 크루·챌린지 사람에게만 보여요.",
  push: "운동·응원·챌린지 소식을 보내려고 이 기기의 알림 주소를 저장해요. 끄면 지워요.",
  publicRecruit: "누구나 참여를 고르면 챌린지 정보와 내 닉네임이 크루 밖 사람에게도 보여요.",
  linkAccount: "연결하면 로그인 확인에 필요한 정보만 받아요. 비밀번호는 받지 않아요.",
} as const;
```
- [ ] **Step 4: 컴포넌트**
```tsx
import { Icon } from "@/components/ui/icon";

/** 기능 옆 한 줄 개인정보 안내 — 방패 아이콘 + 작은 글씨 (2026-12-02, Phase B) */
export function PrivacyHint({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`flex items-start gap-1.5 text-[12px] leading-relaxed text-muted ${className}`}>
      <Icon name="shield" size={14} className="mt-0.5 flex-none text-accent" />
      <span>{children}</span>
    </p>
  );
}
```
- [ ] **Step 5: 통과 확인 후 커밋**
```bash
npx vitest run src/lib/domain/privacy-notice
git add src/lib/domain/privacy-notice.ts src/lib/domain/privacy-notice.test.ts src/components/privacy/privacy-hint.tsx
git commit -m "feat(privacy): 기능별 한 줄 안내 문구와 PrivacyHint"
```

### Task B2: 다섯 곳에 붙이기

**Files:** 각 파일에 `import { PrivacyHint } from "@/components/privacy/privacy-hint";` `import { PRIVACY_HINTS } from "@/lib/domain/privacy-notice";`

- [ ] **Step 1: 프로필 사진** — `src/components/profile/profile-edit-sheet.tsx`, 「사진 올리기」 버튼이 든 `div`(미리보기 오른쪽 세로 묶음) **닫는 태그 바로 뒤**:
```tsx
<PrivacyHint className="mt-2">{PRIVACY_HINTS.profilePhoto}</PrivacyHint>
```
- [ ] **Step 2: 인증사진** — `src/components/record/verification-photo.tsx`, `accept="image/*"` 입력 두 개(298·307줄 근처)를 감싼 버튼 묶음 **바로 아래** 같은 줄 하나.
- [ ] **Step 3: 푸시** — `src/components/push-enable-card.tsx`, 「🔔 잠금화면 알림 켜기」 제목(54줄) 아래 설명 문단 다음:
```tsx
<PrivacyHint className="mt-1.5">{PRIVACY_HINTS.push}</PrivacyHint>
```
- [ ] **Step 4: 공개 모집** — `src/components/challenge/create-challenge-flow.tsx`, 공개 범위 선택지(49줄 `key: "public"`)를 그리는 목록 아래, **"누구나 참여"가 선택됐을 때만**:
```tsx
{visibility === "public" && <PrivacyHint className="mt-2">{PRIVACY_HINTS.publicRecruit}</PrivacyHint>}
```
(⚠️ 선택 상태 변수 이름은 파일에서 확인해 맞춘다 — `grep -n "\"public\"" src/components/challenge/create-challenge-flow.tsx`)
- [ ] **Step 5: 계정 연결** — `src/app/account/page.tsx`, `linkProvider`를 부르는 카카오·구글 버튼 묶음 아래 한 줄.
- [ ] **Step 6: 테스트 한 개** — `src/components/profile/profile-edit-sheet.test.tsx`:
```ts
it("사진 올리기 옆에 공개 범위 안내가 있다 (2026-12-02)", async () => {
  await open();
  expect(screen.getByText(/크루 밖 사람에게도 보일 수 있어요/)).not.toBeNull();
});
```
- [ ] **Step 7: 전체 관련 테스트** — `npx vitest run src/components src/app/account src/app/onboarding` · Expected: 전부 PASS
- [ ] **Step 8: 커밋**
```bash
git add src/components/profile/profile-edit-sheet.tsx src/components/profile/profile-edit-sheet.test.tsx src/components/record/verification-photo.tsx src/components/push-enable-card.tsx src/components/challenge/create-challenge-flow.tsx src/app/account/page.tsx
git commit -m "feat(privacy): 사진·인증사진·알림·공개 모집·계정 연결에 한 줄 안내"
```

### Task B3: Phase A+B 화면 확인 → 배포 (CLAUDE.md §개발 환경 · §배포)

- [ ] **Step 1: 연습용 앱** — 작업 복사본에서 `.env.local`을 복사하지 않는 실행 스크립트로 `next dev`(포트 3932)를 띄운다(메모리 `reference_deploy_without_env_copy`와 같은 방식).
- [ ] **Step 2: 가입 흐름은 DB에 쓰므로 playwright-core 가로채기로 본다**(메모리 `reference_playwright_stub_no_db_writes`). 가로챌 것: `POST /rest/v1/profiles`, `POST /rest/v1/user_consents`. 확인 항목:
  - 체크 없이 「다음」 → 빨간 안내 + 저장 요청 0건
  - 체크 후 「다음」 → `user_consents` 요청 본문에 `age_14_plus`·`privacy_notice` 두 줄, 그다음 `profiles` 요청 → STEP 03
  - 처리방침 링크가 새 탭으로 열리고 원래 탭의 닉네임이 그대로
  - 375×812와 360×640에서 「다음」 버튼이 화면 안에 보이는지
- [ ] **Step 3: B 다섯 곳 캡처** — 프로필 편집·인증사진(기록 화면)·푸시 카드(홈)·챌린지 만들기(누구나 참여 선택)·계정 화면. 가짜 데이터는 `four.mjs`와 같은 방식.
- [ ] **Step 4: 창고 출입 규칙(RLS) 리허설** — 가로채기로는 RLS를 못 본다. `execute_sql`로 **되돌리는 트랜잭션**만 돈다(`rollback`이라 아무것도 남지 않는다). 픽스처 A·B의 id는 `node scripts/dev-fixture.mjs status`에서 읽는다.
```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<픽스처A id>","role":"authenticated"}';
insert into public.user_consents (user_id, kind, version) values ('<픽스처A id>', 'age_14_plus', '2026-09-03');  -- 성공해야 한다
select count(*) from public.user_consents where user_id = '<픽스처B id>';                                      -- 0이어야 한다(남의 것 안 보임)
rollback;
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<픽스처A id>","role":"authenticated"}';
insert into public.user_consents (user_id, kind, version) values ('<픽스처B id>', 'age_14_plus', '2026-09-03');  -- RLS 오류여야 한다
rollback;
```
Expected: 첫 insert 성공 · 남의 행 조회 0 · 두 번째 insert `new row violates row-level security policy`. 끝난 뒤 `select count(*) from public.user_consents`가 리허설 전과 같은지 확인.
- [ ] **Step 5:** `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm verify:regression --tier readonly` — 전부 0 failed
- [ ] **Step 6:** 업데이트 소식 항목 추가(`release-notes.data.json`, 배포 **전**) → 커밋 → 사용자 배포 승인 → main 합치기 → 푸시 → `git archive` 복사본에서 `npx vercel@latest --prod --yes --scope gnd4` → `/api/version` 커밋 대조 + 번들에서 `만 14세 이상이에요` 존재 확인

---

## Phase C — 개인정보 처리방침 개편 (⛔ §0.5 운영자 값이 오기 전에는 배포 금지)

### Task C1: 처리방침을 데이터로 옮기고 필수 절 검사

**Files:**
- Create: `src/lib/domain/privacy-policy.ts`
- Test: `src/lib/domain/privacy-policy.test.ts`

- [ ] **Step 1: 실패하는 테스트**
```ts
import { describe, expect, it } from "vitest";
import { POLICY, REQUIRED_SECTION_IDS, policyReadyToPublish } from "./privacy-policy";
import { PRIVACY_POLICY_VERSION } from "./privacy-notice";

describe("개인정보 처리방침 — 법정 기재사항 (작성지침 2025.4·2026.3)", () => {
  it("필수 절이 빠짐없이, 이 순서로 있다", () => {
    expect(POLICY.sections.map((s) => s.id)).toEqual([...REQUIRED_SECTION_IDS]);
  });

  it("가입 동의 기록 버전과 처리방침 시행일이 같다 — 갈리면 누가 어느 판을 봤는지 모른다", () => {
    expect(POLICY.effectiveDate).toBe(PRIVACY_POLICY_VERSION);
  });

  it("위탁·국외이전 표의 모든 행이 칸을 다 채웠다", () => {
    for (const row of POLICY.processors) {
      expect(row.name && row.task && row.location && row.items && row.retention).toBeTruthy();
    }
  });

  it("보호책임자가 비어 있으면 '게시 불가'다 — 지어낸 값으로 배포하지 않는다", () => {
    expect(policyReadyToPublish({ ...POLICY, officer: null })).toBe(false);
  });
});
```
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/domain/privacy-policy` · FAIL
- [ ] **Step 3: 구현** — 아래 골격을 그대로 쓰고, 각 `body` 문단은 **지금 `src/app/privacy/page.tsx`의 확인된 문장을 옮긴 뒤** 빠진 절만 새로 쓴다.

```ts
import { PRIVACY_POLICY_VERSION } from "./privacy-notice";

export const REQUIRED_SECTION_IDS = [
  "purpose",        // 1 처리 목적
  "items",          // 2 처리 항목 — ①동의 없이(계약이행) ②선택·이용자가 올린 것 ③자동 생성·기기 권한
  "retention",      // 3 보유 기간과 파기
  "children",       // 4 만 14세 미만
  "third-party",    // 5 제3자 제공 (하지 않음 + 법령 예외)
  "processors",     // 6 처리 위탁
  "overseas",       // 7 국외 이전 ⚠️ §0.4-1 법률 확인
  "security",       // 8 안전성 확보조치
  "auto-collect",   // 9 자동 수집 장치(브라우저 저장소)와 기기 권한(카메라·사진·알림)
  "rights",         // 10 이용자 권리와 행사 방법(앱 안 요청 통로, 처리 기한)
  "officer",        // 11 개인정보 보호책임자·담당 연락처
  "remedy",         // 12 권익침해 구제 방법
  "changes",        // 13 변경 이력
] as const;

export type Officer = { name: string; title: string; email: string };
export type Processor = { name: string; task: string; location: string; items: string; retention: string };
export type Section = { id: (typeof REQUIRED_SECTION_IDS)[number]; title: string; body: string[] };

export type Policy = {
  effectiveDate: string;
  operatorName: string | null;   // §0.5 — 운영자 입력 전 null
  officer: Officer | null;       // §0.5 — 운영자 입력 전 null
  processors: Processor[];
  sections: Section[];
  history: { date: string; summary: string }[];
};

export function policyReadyToPublish(p: Policy): boolean {
  return p.operatorName !== null && p.officer !== null;
}

export const POLICY: Policy = {
  effectiveDate: PRIVACY_POLICY_VERSION,
  operatorName: null,
  officer: null,
  processors: [
    { name: "Supabase, Inc.", task: "계정·운동 기록·사진 저장, 로그인 처리", location: "데이터: 대한민국(서울 리전) / 회사: 미국", items: "계정 식별자, 프로필, 운동 기록, 사진, 관계 정보", retention: "탈퇴(삭제 요청 처리) 또는 위탁 계약 종료 시까지" },
    { name: "Vercel Inc.", task: "앱 호스팅·서버 실행", location: "서버: 대한민국(서울 icn1) / 전송 경로(CDN): 전 세계 / 회사: 미국", items: "접속 기록(IP, 브라우저 정보), 요청 내용", retention: "서비스 제공 기간(접속 기록은 Vercel 정책에 따름)" },
    { name: "(주)카카오", task: "카카오 로그인(선택한 경우)", location: "대한민국", items: "카카오 계정 식별값, 이메일(동의한 경우)", retention: "연결 해제 또는 탈퇴 시까지" },
    { name: "Google LLC", task: "구글 로그인(선택한 경우)", location: "미국", items: "구글 계정 식별값, 이메일", retention: "연결 해제 또는 탈퇴 시까지" },
    { name: "브라우저 푸시 서비스(Apple·Google·Mozilla 등)", task: "푸시 알림 전달(켠 경우)", location: "미국 등 각 사업자", items: "푸시 주소, 알림 내용", retention: "알림을 끄면 GND 쪽 주소를 지움" },
  ],
  sections: SECTIONS, // 아래 "절별 내용 사양" 표대로 13개를 쓴 배열(같은 파일 위쪽에 const로 둔다)
  history: [
    { date: "2026-09-03", summary: "처음 게시(시범 운영)" },
  ],
};
```
**절별 내용 사양** — `SECTIONS`의 각 `body`는 이 표의 내용을 **문장으로** 쓴다. "기존" 칸은 지금 `src/app/privacy/page.tsx`에서 그대로 옮길 부분(2026-09-03에 코드·DB로 확인된 문장). 확인 안 된 사실은 쓰지 않는다.

| id | 제목 | 반드시 담을 내용 | 기존 |
|---|---|---|---|
| purpose | 1. 처리 목적 | 회원 식별·운동 기록 저장과 보여주기·크루와 챌린지 운영·알림 발송·부정 이용 방지·오류 신고 처리 | §2 "무엇에 쓰나요" |
| items | 2. 처리하는 항목 | ① **동의 없이 처리(제15조1항4호 계약 이행)**: 계정 식별자, 닉네임, 운동 기록, 크루·챌린지 관계, 레벨·배지 ② **이용자가 고를 때만**: 프로필 사진, 소개·SNS 주소, 인증사진, 카카오·구글 연결 정보, 푸시 주소 ③ **자동 생성**: 유입 경로(utm·직전 사이트 도메인), 오류 신고 맥락, 접속 기록 ④ 만 14세 확인·처리방침 확인 기록(0155) | §1 목록 전체 |
| retention | 3. 보유 기간과 파기 | 계정이 있는 동안 보관 · 삭제 요청 처리 시 계정과 연결 기록·사진 삭제 · 푸시를 끄면 주소 삭제 · 전자 파일은 복구 불가 방법으로 삭제 | §3 |
| children | 4. 만 14세 미만 | 대상으로 하지 않음 · 가입 때 만 14세 이상 확인 · 알게 되면 삭제 | §6 |
| third-party | 5. 제3자 제공 | 제공하지 않음 · 법령에 따른 요청은 예외 | 새로 씀 |
| processors | 6. 처리 위탁 | `POLICY.processors` 표(수탁자·업무·위치·항목·기간) | §4 문장을 표로 |
| overseas | 7. 국외 이전 | 표의 미국 법인 행(Supabase·Vercel·Google·푸시)을 근거(제28조의8제1항3호 계약 이행)·국가·항목·시기와 방법(서비스 이용 시 네트워크 전송)·기간·**거부 방법(삭제 요청 = 탈퇴, 거부 시 서비스 이용 불가)** 으로 적음. ⚠️ §0.4-1 법률 확인 결과에 따라 문장 조정 | 새로 씀 |
| security | 8. 안전성 확보조치 | 창고 출입 규칙(RLS)으로 본인 데이터만 접근 · 전송 구간 암호화(HTTPS) · 인증사진은 비공개 저장소 + 한시 주소 · 관리자 기능 분리 · 비밀번호는 Supabase 인증이 해시로 보관 | 새로 씀(각 항목을 코드로 재확인) |
| auto-collect | 9. 자동 수집 장치와 기기 권한 | 브라우저 저장소(쿠키·localStorage)에 로그인 상태·유입 경로를 저장, 브라우저 설정에서 지울 수 있음(지우면 로그아웃) · 카메라·사진(인증사진·프로필 사진, 선택) · 알림(선택) — 브라우저가 묻고, 거부해도 기록 기능은 쓸 수 있음 | 새로 씀 |
| rights | 10. 권리와 행사 방법 | 열람·정정·삭제·처리정지 요구 가능 · 닉네임·사진·소개는 앱에서 직접 수정 · 나머지는 내 정보 → 계정의 요청 통로 · 접수 후 10일 안에 처리 결과 안내 | §5 |
| officer | 11. 보호책임자 | `POLICY.operatorName` · `POLICY.officer`(성명·직책·이메일). null이면 게시 불가(C3) | `OPERATOR_CONTACT` 자리 |
| remedy | 12. 권익침해 구제 | 개인정보분쟁조정위원회 1833-6972 (kopico.go.kr) · 개인정보침해신고센터 118 (privacy.kisa.or.kr) · 대검찰청 1301 (spo.go.kr) · 경찰청 182 (ecrm.police.go.kr) — 작성 직전 각 누리집에서 번호 재확인 | 새로 씀 |
| changes | 13. 변경 | 시행일 · `POLICY.history` 목록 · 중대한 변경은 앱 안 업데이트 소식으로 미리 알림 | 마지막 문단 |

- [ ] **Step 4: 통과 확인** — 단, 4번째 테스트는 통과하고 **배포 전 검사(C3)** 에서 `policyReadyToPublish(POLICY)`가 `true`여야 배포한다.
- [ ] **Step 5: 커밋** `git commit -m "feat(privacy): 처리방침을 법정 13개 절 데이터로 — 필수 절 검사"`

### Task C2: `/privacy` 화면

**Files:** Modify `src/app/privacy/page.tsx`

- [ ] **Step 1:** 맨 위 "한눈에 보기" 카드(당근 "쉽게 보는" · 작성지침 간이형): 모으는 것 / 쓰는 곳 / 보관 기간 / 남에게 주는지(주지 않음) / 맡기는 곳 수 / 문의처. 그 아래 목차(13개 절 앵커), 본문, 위탁·국외이전 **표**, 변경 이력.
- [ ] **Step 2:** `NO_ANON_ROUTES`·`(tabs)` 밖 위치는 **그대로 둔다**(기존 주석의 이유).
- [ ] **Step 3:** `policyReadyToPublish(POLICY)`가 `false`면 화면 맨 위에 "운영자 정보 준비 중" 띠를 보이게 하고, 이 상태로는 배포하지 않는다(C3).
- [ ] **Step 4:** 화면 테스트 — 13개 절 제목이 모두 보이는지, 표 행 수 = `POLICY.processors.length`.
- [ ] **Step 5: 커밋**

### Task C3: 변경 안내와 배포 관문
- [ ] **Step 1:** `PRIVACY_POLICY_VERSION`을 시행일로 올린다(예 `2026-12-15`) → 모든 테스트 재실행(버전 일치 검사).
- [ ] **Step 2:** 업데이트 소식 항목 "개인정보 처리방침이 바뀌었어요"(바뀐 점 3줄) — 작성지침: 권리에 중대한 변경은 **시행 전 또는 즉시** 공지.
- [ ] **Step 3: 배포 관문** — 운영자 값(§0.5)을 `POLICY.operatorName`·`POLICY.officer`에 넣는 **같은 커밋에서** `privacy-policy.test.ts`에 아래 테스트를 추가한다. 이 테스트가 통과해야 B3 Step 5~6의 배포 절차를 밟는다(값이 없으면 전체 테스트가 빨간색이라 실수로 배포할 수 없다).
```ts
it("게시 준비 완료 — 운영자·보호책임자 값이 실제로 들어 있다", () => {
  expect(policyReadyToPublish(POLICY)).toBe(true);
});
```
- [ ] **Step 4:** 화면 확인(로그인 없이 `/privacy` 열기 → 익명 계정이 생기지 않는지 `auth.users` 수 전후 비교) → 배포 → 운영 `/privacy`에서 보호책임자 이름 확인.

---

## Phase D — 이용약관 (⛔ 운영자 입력 + 법률 검토 후)

### Task D1: `/terms` 골격
- [ ] **Step 1:** `src/lib/domain/terms.ts`에 조항 데이터: 목적 · 정의 · 약관의 효력과 변경 · 가입과 탈퇴(만 14세 이상) · 무료 서비스 내용 · 회원의 의무(사진·닉네임·게시물 규칙, 신고·차단) · 게시물의 권리와 이용 · 서비스 변경·중단 · 책임의 한계 · 분쟁 해결. 운영 주체·시행일은 §0.5 값.
- [ ] **Step 2:** `src/app/terms/page.tsx`(서버 컴포넌트, `(tabs)` 밖) + `auth-provider.tsx`의 `NO_ANON_ROUTES`에 `"/terms"` 추가 — 약관을 **읽었다는 이유로 계정이 생기면 안 된다**(`/privacy`와 같은 이유).
- [ ] **Step 3:** STEP 02 안내 문장에 「이용약관」 링크 추가, 랜딩 하단 로그인 줄 아래 작은 글씨로 「이용약관 · 개인정보 처리방침」.
- [ ] **Step 4:** `SIGNUP_CONSENT_KINDS`에 `terms`를 더하지 **않는다**(약관은 계약 내용이라 확인 문구로 충분) — 법률 검토 결과가 다르면 0156 마이그레이션으로 check 제약을 넓힌다.

---

## 7. 검증 기준 (끝났다고 말하기 전에)

| 무엇 | 증거 |
|---|---|
| 0155 적용 | `pg_policies` 2개 · RLS on · grant 2개 (A1 Step 4) |
| 체크 없이 가입 불가 | 단위 테스트 + 고장 내 보기(A4 Step 6) + playwright 저장 요청 0건 |
| 동의 → 프로필 순서 | 단위 테스트 순서 검사 + playwright 요청 순서 |
| 남의 동의를 못 씀 | `begin … rollback` RLS 리허설 (B3 Step 4) |
| 안내 문구가 사실 | B1 Step 3 근거 칸의 각 파일을 다시 열어 확인 |
| 처리방침 필수 절 | `privacy-policy.test.ts` |
| 운영 반영 | `/api/version` = main 해시 · 번들에 새 문구 · 옛 문구 없음 |

## 8. 이 계획 밖 (별도 계획)
- **즉시 탈퇴 기능** — 지금은 요청 통로뿐. 탈퇴를 가입보다 어렵게 만들지 않는 것이 원칙이라 다음 순위로 권한다.
- **광고성 정보 수신 동의** — 혜택·이벤트 푸시를 시작할 때 별도 선택 동의 + 제목 `(광고)` + 수신 거부 경로.
- **보호자(법정대리인) 동의 절차** — 만 14세 미만을 받기로 할 때만.
- **처리방침 영어판** — 외국인 이용자가 생기면.

## 출처
- 처리방침 작성지침 개정: [뉴시스 2026.4](https://mobile.newsis.com/view/NISX20260424_0003604909) · [byline](https://byline.network/2026/04/24-580/) · [대륜 뉴스레터](https://www.daeryunlaw.com/newsletter/news/151) · [카카오 프라이버시 브런치](https://brunch.co.kr/@kakaoprivacy/92) · [개인정보위](https://pipc.go.kr/np/default/page.do?mCode=H010000000)
- 필수동의 관행 개선(2024.9.15 시행령): [보안뉴스](https://m.boannews.com/html/detail.html?idx=132828) · [법률신문](https://www.lawtimes.co.kr/news/189930)
- 아동(제22조의2): [korea.legal](https://korea.legal/wiki/%ea%b0%9c%ec%9d%b8%ec%a0%95%eb%b3%b4-%eb%b3%b4%ed%98%b8%eb%b2%95-%ec%a0%9c22%ec%a1%b0%ec%9d%982/) · [개인정보 포털](https://www.privacy.go.kr/front/contents/cntntsView.do?contsNo=78)
- 국외 이전(제28조의8): [nepla 일문일답](https://www.nepla.ai/wiki/it-정보-방송통신/개인정보-위치정보-신용정보/-일문일답-해외-클라우드-aws-등-에서-개인정보를-보관-처리할-때-정보주체의-동의를-받아야-하는가-54gnvzpe81pr) · [itwiki 제28조의8](https://itwiki.kr/w/%EA%B0%9C%EC%9D%B8%EC%A0%95%EB%B3%B4_%EB%B3%B4%ED%98%B8%EB%B2%95_%EC%A0%9C28%EC%A1%B0%EC%9D%988)
- 접근권한(정보통신망법 제22조의2): [nepla](https://www.nepla.ai/wiki/it-정보-방송통신/개인정보-위치정보-신용정보/이용자의-개인정보-보호를-위한-앱-접근권한-설정에-관하여-j21nmvgo1n73)
- 광고성 정보(제50조): [korea.legal](https://korea.legal/wiki/%ec%a0%95%eb%b3%b4%ed%86%b5%ec%8b%a0%eb%a7%9d-%ec%9d%b4%ec%9a%a9%ec%b4%89%ec%a7%84-%eb%b0%8f-%ec%a0%95%eb%b3%b4%eb%b3%b4%ed%98%b8-%eb%93%b1%ec%97%90-%ea%b4%80%ed%95%9c-%eb%b2%95-21/)
- 동의 화면 UX: [토스 앱인토스 — 로그인과 알림 동의 시점](https://toss.im/apps-in-toss/blog/mini-app-login-notification-timing) · [요즘IT 동의 화면 분석](https://yozm.wishket.com/magazine/detail/1174)
- 사례 원문: [당근 개인정보 처리방침](https://privacy-policy.daangn.com/) · [챌린저스 개인정보처리방침](https://biz-challengers.com/privacy) · 펄스업 가입 화면(pulseup.co.kr, 2026-12-02 확인)
