# 종료 안 누른 운동 자동으로 닫기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 종료하지 않은 운동을 규칙대로 닫고, 폰에 남은 기록은 본인 확인 뒤 실제 운동한 날과 시간으로 저장한다.

**Architecture:** 폰이 "종류·기준 시각·목표"를 서버에 알리고, 서버가 묻는/닫는 시각을 계산한다. 예약 작업이 5분마다 닫으며 `cancelled` + `auto_closed_at`으로 표시한다. 폰은 이 표시를 보면 기록을 비우지 않고 확인 화면을 열어 전용 함수로 저장한다.

**Tech Stack:** Next.js 16.2.10, React 19.2.4, Supabase(Postgres 17, pg_cron), Vitest, Testing Library

**Spec:** `docs/superpowers/specs/2027-01-02-workout-auto-close-design.md`

## Global Constraints

- 작업은 `.worktrees/auto-close`(브랜치 `feat/workout-auto-close`)에서 한다. 기본 폴더의 브랜치는 바꾸지 않는다.
- 근력: 마지막 동작 + 60분에 닫음, 묻지 않음. 유산소·인터벌: 시작 + 목표 + 30분에 묻고 + 60분에 닫음. 목표 없음: 2시간 / 3시간. "아직 하는 중": 답한 때부터 60분 / 90분.
- 신호가 없는 운동(`auto_close_at is null`)은 서버가 절대 닫지 않는다.
- 시계 값과 목표를 유산소 기록에 미리 채우지 않는다.
- 적용 순서: DB 칸·함수 → 앱 배포 → 운영 버전 확인 → 예약 작업. 예약 작업은 별도 파일이다.
- 운영 DB밖에 없다. 제약 교체, 예약 작업 켜기, 배포는 각각 사용자 승인을 받는다.
- `window.confirm`을 새로 쓰지 않는다. draft 버전은 올리지 않고 선택 칸만 더한다.
- `git add .` 금지. 커밋 끝에는 세션이 지정한 attribution 줄을 붙인다.

## Review Focus

1. 통신이 끊긴 헬스장에서 계속 운동함 → 다시 연결되면 기록을 잃지 않고 묻지 않은 채 이어 간다 (Task 5).
2. 종료 버튼을 누르는 순간 서버가 먼저 닫음 → 오류 대신 저장된다 (Task 5).
3. 자정을 넘기거나 며칠 뒤 확인함 → 운동한 날의 기록·XP·도장이 된다 (Task 2).
4. 저장 중 통신이 끊겨 다시 누름 → 세트·XP가 두 번 들어가지 않는다 (Task 2, 5).
5. 폰을 바꿔 기록이 없는 기기에서 열음 → 빈 확인 화면이 뜨지 않고 새 운동을 시작할 수 있다 (Task 5).

## 파일 구조

| 파일 | 책임 |
|---|---|
| `src/lib/domain/auto-close.ts` (새로) | 규칙과 저장할 시간 계산. 순수 함수 |
| `src/lib/auto-close.ts` (새로) | 서버 함수 호출 |
| `src/hooks/use-auto-close-report.ts` (새로) | 신호를 묶고 다시 보내기 |
| `src/components/record/auto-closed-sheet.tsx` (새로) | 확인 화면 |
| `supabase/migrations/0185_workout_auto_close.sql` (새로) | 칸·함수·알림 유형·챌린지 조건 |
| `supabase/migrations/0186_workout_auto_close_cron.sql` (새로) | 예약 작업만 |
| `scripts/auto-close-check.mjs` (새로) | 서버 규칙 점검 |
| `record/page.tsx`, `run-panel.tsx`, `run-session.ts`, `workout.ts` | 연결 |

파일 번호 0185·0186은 적용 직전에 다른 작업이 먼저 쓰지 않았는지 확인한다.

---

### Task 1: 규칙 계산

**Files:**
- Create: `src/lib/domain/auto-close.ts`
- Test: `src/lib/domain/auto-close.test.ts`

**Interfaces:**
- Produces:

```ts
export type AutoCloseKind = "strength" | "cardio" | "interval" | "extended";
export type AutoCloseBasis = { kind: AutoCloseKind; anchorMs: number; targetSeconds: number | null };
export function autoCloseTimes(b: AutoCloseBasis): { askAtMs: number | null; closeAtMs: number };
export function autoCloseBasis(i: {
  exercises: readonly LocalExercise[];
  startedAtMs: number;
  lastActivityMs: number | null;
  lastRestEndsAtMs: number | null;
  runningCardio: { startedAtMs: number; targetSeconds: number } | null;
  interval: { pending: boolean; startedAtMs: number | null; minutes: number } | null;
  extendedAtMs: number | null;
}): AutoCloseBasis;
export type PendingCardio = { exerciseKey: string; setKey: string; name: string; needsDistance: boolean };
export type AutoClosedRecap = {
  doneSetCount: number; strengthSeconds: number; lastDoneAtMs: number | null;
  pendingCardio: PendingCardio[]; intervalMinutes: number | null;
};
export function autoClosedRecap(draft: WorkoutDraft, intervalPending: boolean): AutoClosedRecap;
export type CardioAnswer = { setKey: string; did: false } | { setKey: string; did: true; seconds: number; km: number };
export function settleAutoClosed(i: {
  draft: WorkoutDraft; recap: AutoClosedRecap; cardio: CardioAnswer[];
  intervalDone: boolean | null; nowMs: number;
}): { ok: true; exercises: LocalExercise[]; endedAtMs: number; durationSeconds: number }
 | { ok: false; reason: "nothing_done" | "too_long" };
```

- [ ] **Step 1: 실패하는 테스트를 쓴다.** `T = Date.parse("2027-01-01T11:00:00Z")`, `m = 60_000`.

```ts
it("근력은 묻지 않고 60분 뒤 닫는다", () =>
  expect(autoCloseTimes({ kind: "strength", anchorMs: T, targetSeconds: null }))
    .toEqual({ askAtMs: null, closeAtMs: T + 60 * m }));
it("목표 30분이면 60분에 묻고 90분에 닫는다", () =>
  expect(autoCloseTimes({ kind: "cardio", anchorMs: T, targetSeconds: 1800 }))
    .toEqual({ askAtMs: T + 60 * m, closeAtMs: T + 90 * m }));
it("목표가 없거나 0이면 2시간·3시간", () => {
  for (const targetSeconds of [null, 0])
    expect(autoCloseTimes({ kind: "cardio", anchorMs: T, targetSeconds }))
      .toEqual({ askAtMs: T + 120 * m, closeAtMs: T + 180 * m });
});
it("인터벌 8분은 38분·68분", () =>
  expect(autoCloseTimes({ kind: "interval", anchorMs: T, targetSeconds: 480 }))
    .toEqual({ askAtMs: T + 38 * m, closeAtMs: T + 68 * m }));
it("아직 하는 중은 60분·90분", () =>
  expect(autoCloseTimes({ kind: "extended", anchorMs: T, targetSeconds: null }))
    .toEqual({ askAtMs: T + 60 * m, closeAtMs: T + 90 * m }));
```

`autoCloseBasis` 테스트와 기대값:

| 이름 | 기대 |
|---|---|
| 휴식이 마지막 동작보다 늦게 끝남 | `strength`, anchor = 휴식 끝 |
| 안 끝낸 유산소의 시계가 돎 | `cardio`, anchor = 시계 시작, 목표 그대로 |
| 안 끝낸 유산소를 아직 시작 안 함 | `cardio`, anchor = 마지막 동작, 목표 `null` |
| 유산소를 끝냄 | `strength` |
| 인터벌 재생 중 / 시작 전 | `interval` 480초 / `cardio` 목표 `null` |
| 답한 시각이 다른 기준보다 늦음 / 이름 | `extended` / 그 뒤 동작이 있으면 원래 종류 |
| `lastActivityMs`가 `null` | anchor = `startedAtMs` |

`autoClosedRecap`·`settleAutoClosed` 테스트와 기대값:

| 이름 | 기대 |
|---|---|
| 12:13 시작, 12:44 마지막 세트, 정지 0, 17:34 확인 | 31분(1860초), 종료 12:44 |
| 위에서 `pausedSeconds` 300 | 1560초 |
| `pausedAtMs`가 아직 열려 있음 | 그 구간은 빼지 않음(마지막 세트 뒤다) |
| `doneAtMs`가 없는 완료 세트 | `lastActivityMs`를 마지막 시각으로 씀 |
| 근력 20분 + 유산소 30분 입력 | 3000초, 종료 = 마지막 세트 + 30분 |
| 유산소만, 30분 입력 | 1800초, 종료 = 시작 + 30분 |
| 유산소 `did: false` | 그 세트는 `done: false` 그대로 |
| 완료 0, 유산소 안 함 | `nothing_done` |
| 종료 시각이 지금보다 늦음, 또는 6시간 이상 | `too_long` |
| 인터벌 8분 `intervalDone: true` | 블록 세트만 `done: true`, +480초 |
| 안 끝낸 근력 세트 | 끝까지 `done: false` |

- [ ] **Step 2:** `pnpm test src/lib/domain/auto-close.test.ts` → FAIL (모듈 없음)
- [ ] **Step 3:** 위 시그니처대로 구현한다. 유산소 판정은 `hasPendingCardio`, 휴식 반영은 `idleClockStartMs`, 거리 여부는 `cardioKindOf(name) === "distance"`, 인터벌 블록은 `normalizeIntervalStartIndex`부터 4종목을 쓴다. 규칙을 다시 적지 않는다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 두 파일을 커밋한다: `feat(record): 자동으로 닫는 규칙과 저장할 시간을 계산한다`

---

### Task 2: 서버 칸과 함수

**Files:**
- Create: `supabase/migrations/0185_workout_auto_close.sql`, `scripts/auto-close-check.mjs`
- Modify: `scripts/regression-baselines.json`, `docs/db-current-schema.sql`(`pnpm db:snapshot`으로만)

**Interfaces:**
- Produces (모두 `security definer`):

```sql
report_workout_activity(p_session_id uuid, p_kind text, p_anchor timestamptz, p_target_seconds int default null) returns void
reopen_auto_closed_workout(p_session_id uuid) returns workout_sessions
complete_auto_closed_workout(p_session_id uuid, p_ended_at timestamptz, p_duration_seconds int) returns jsonb
close_stale_workouts() returns jsonb  -- {"asked": n, "closed": n}
```

`workout_sessions`의 새 칸(모두 nullable `timestamptz`): `last_activity_at`, `auto_close_ask_at`, `auto_close_at`, `auto_close_asked_at`, `auto_closed_at`, `auto_close_confirmed_at`.

- [ ] **Step 1: 점검 스크립트를 먼저 쓴다.** `finish-repro.mjs`의 구조와 `_safe-delete.mjs` 가드를 따른다. 시각은 시험 세션만 service role로 앞당긴다. `close_stale_workouts`는 전체를 훑으므로, 부르기 전에 시험 계정이 아닌 대상이 0건인지 확인하고 아니면 중단한다. 단언:
  - 근력 신호 뒤 `auto_close_at - last_activity_at` = 60분, `auto_close_ask_at`은 null
  - 유산소 목표 1800초 = 60분/90분, 목표 없음 = 120분/180분
  - 남의 세션·완료된 세션에 신호 → 거부
  - 신호 없는 세션은 시작을 10시간 전으로 옮겨도 `active`
  - 물을 시각이 지남 → `workout_check` 알림 정확히 1건, 두 번 돌려도 1건
  - 새 신호로 시각이 바뀌면 다음 질문은 새로 1건
  - 닫을 시각이 지남 → `cancelled`, `auto_closed_at` 있음, 취소 이벤트 1건
  - 다시 열기 → `active`, 취소 이벤트 0건, 시작 알림 수 그대로
  - 다른 `active`가 있으면 다시 열기 → `active_session_exists`
  - 이틀 전 종료 시각으로 저장 → `completed_at`이 그 시각, `duration_minutes` 31, XP `effective_date`가 그날, 도장 날짜가 그날
  - 같은 저장을 두 번 → `idempotentReplay: true`, XP 거래 1건
  - 그날 이미 XP를 받음 → XP 0, 기록은 완료
  - 종료 < 시작, 종료 > 지금, 운동 초 > 구간, 6시간 이상 → `invalid_duration`
  - 완료 세트 0개(인터벌 포함) → `no_completed_sets`
  - 사용자가 직접 취소한 세션 → `not_auto_closed`
  - 끝난 챌린지: 종료 뒤 확인한 기록은 집계에 없고, 종료 전 확인한 기록은 있음
- [ ] **Step 2: 0185를 쓴다.** 한 트랜잭션에 담는다. 결정 사항:
  - **새 칸의 `grant select (...) to authenticated`를 같은 트랜잭션에 넣는다.** 앱이 `select("*")`를 쓰므로 권한이 칸 단위라면 빠지는 순간 운영 앱의 운동 조회가 모두 실패한다. insert·update 권한은 주지 않는다.
  - `p_anchor`는 시작 시각과 `now()` 사이로 자른다. `strength`만 상한이 `now() + 30분`이다.
  - 신호가 오면 `auto_close_asked_at`은 계산된 `auto_close_ask_at`이 바뀔 때만 비운다.
  - 질문 알림 `dedupe_key` = `workout_check:<session_id>:<ask_at epoch>`, `reference_id` = 세션 id, 제목 `아직 운동 중이에요?`, 본문 `종료를 안 눌렀다면 여기서 끝낼 수 있어요`.
  - `close_stale_workouts`는 `for update skip locked`로 잡고 `status = 'active' and auto_close_at <= now()`를 확인한다. 닫을 것은 묻지 않는다.
  - `complete_workout_v2` 본문을 비공개 `_finish_workout(p_session_id uuid, p_completed_at timestamptz, p_duration_minutes int, p_paused_seconds int) returns jsonb`로 옮긴다. 기존 함수는 상태 확인과 시간 계산만 하고 이를 부른다. XP 날짜는 `p_completed_at`의 한국 날짜다.
  - 저장 함수는 자동으로 닫힌 미확인 세션과, 아직 `active`지만 `auto_close_at <= now()`인 세션을 받는다. `auto_close_confirmed_at = now()`를 적고 `convert_session_cheers_to_likes`를 부른다.
  - `get_challenge_period_sessions`에 더한다: `s.auto_close_confirmed_at is null or s.auto_close_confirmed_at < ((c.end_date + 1)::timestamp at time zone 'Asia/Seoul')`.
  - `notifications_type_check`는 운영의 현재 목록을 다시 읽어 `workout_check`만 더한다.
  - 실행 권한: 앞 세 함수는 `authenticated`, `close_stale_workouts`와 `_finish_workout`은 `public, anon, authenticated`에서 회수한다.
- [ ] **Step 3:** `pnpm test src/lib/domain/migration-sql.test.ts` → PASS. 트랜잭션 안에서 실행한 뒤 `rollback`해 문법을 확인한다.
- [ ] **Step 4: 여기서 멈추고 승인을 받는다.** 바뀌는 것과 영향(제약 교체, `complete_workout_v2` 본문 이동)을 쉬운 말로 보여 준다.
- [ ] **Step 5:** 적용한 뒤 칸 6개, 칸 권한, 함수 5개의 권한, 제약 목록을 다시 조회한다. 운영 앱의 `/record`가 열리는지 바로 확인한다.
- [ ] **Step 6:** `node scripts/auto-close-check.mjs` → `0 failed`. 이어서 `pnpm verify:regression --only rls-test` → 기준선 유지. 계정 수가 실행 전과 같은지 센다.
- [ ] **Step 7:** `--record`로 새 기준선을 적고 `pnpm db:snapshot`을 돌린 뒤 네 파일을 커밋한다: `feat(db): 종료 안 누른 운동을 닫고 늦게 저장하는 함수`

---

### Task 3: 폰이 신호를 보낸다

**Files:**
- Create: `src/lib/auto-close.ts`, `src/hooks/use-auto-close-report.ts`
- Modify: `src/lib/types.ts`(`WorkoutSession`에 새 칸), `src/lib/workout.ts`(draft 선택 칸 `intervalStartedAtMs?: number | null`, `autoCloseExtendedAtMs?: number | null`)
- Test: `src/hooks/use-auto-close-report.test.tsx`, `src/lib/workout-draft.test.ts`

**Interfaces:**
- Consumes: Task 1 `AutoCloseBasis`, Task 2 함수
- Produces:

```ts
export function reportWorkoutActivity(sessionId: string, basis: AutoCloseBasis): Promise<void>;
export function reopenAutoClosedWorkout(sessionId: string): Promise<WorkoutSession>;
export function completeAutoClosedWorkout(sessionId: string, endedAtMs: number, durationSeconds: number): Promise<WorkoutXpResult>;
export function isAutoClosed(s: WorkoutSession | null): boolean; // cancelled && auto_closed_at && !auto_close_confirmed_at
export function useAutoCloseReport(i: { sessionId: string | null; basis: AutoCloseBasis | null }): void;
```

- [ ] **Step 1: 실패하는 테스트:**
  - 처음 나타난 기준은 즉시 1번 보낸다
  - 근력 동작이 1분 안에 10번 → 모두 2번(처음 + 마지막 값)
  - 종류나 목표가 바뀌면 1분을 기다리지 않고 보낸다
  - 실패하면 예외를 내지 않고, `online` 또는 화면 복귀 때 **최신 값만** 1번 보낸다
  - `sessionId`가 `null`이면 0번
  - 새 칸이 없는 v7 draft도 그대로 읽힌다
- [ ] **Step 2:** `pnpm test src/hooks/use-auto-close-report.test.tsx` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** 위 명령과 `pnpm test src/lib/workout-draft.test.ts` → PASS
- [ ] **Step 5:** 커밋: `feat(record): 마지막 동작을 서버에 알린다`

---

### Task 4: 확인 화면

**Files:**
- Create: `src/components/record/auto-closed-sheet.tsx`
- Test: `src/components/record/auto-closed-sheet.test.tsx`

**Interfaces:**
- Consumes: Task 1 `AutoClosedRecap`, `CardioAnswer`
- Produces:

```ts
export function AutoClosedSheet(p: {
  recap: AutoClosedRecap; busy: boolean; error: string | null;
  onSave: (a: { cardio: CardioAnswer[]; intervalDone: boolean | null }) => void;
  onEdit: () => void; onDiscard: () => void; onStillGoing: () => void;
}): React.JSX.Element;
export function StillGoingSheet(p: { busy: boolean; onStillGoing: () => void; onFinish: () => void }): React.JSX.Element;
```

문구: 제목 `종료를 안 눌러서 운동을 닫아 뒀어요` / 요약 `완료한 3세트 · 31분` / 버튼 `이대로 저장` `고치기` `기록 안 남기기` `아직 운동 중이에요` / 유산소 `얼마나 뛰었어요?` `안 했어요` / 인터벌 `인터벌 8분, 끝까지 했나요?` `끝까지 했어요` `안 했어요`.
`StillGoingSheet`: 제목 `아직 운동 중이에요?`, 버튼 `아직 하는 중` `운동 끝내기`.

- [ ] **Step 1: 실패하는 테스트:**
  - 유산소가 없으면 `이대로 저장`이 바로 눌린다
  - 유산소 칸은 비어 있고, 적거나 `안 했어요`를 고르기 전에는 저장이 잠긴다
  - 거리로 재지 않는 종목에는 거리 칸이 없다
  - 인터벌은 답하기 전에 저장이 잠긴다
  - `기록 안 남기기`는 두 번째 확인(`정말 지울게요`)에서만 `onDiscard`를 부른다
  - 배경과 Esc로 닫히지 않는다
  - `busy`면 모든 버튼이 잠기고, `error`는 `role="alert"`로 보인다
- [ ] **Step 2:** `pnpm test src/components/record/auto-closed-sheet.test.tsx` → FAIL
- [ ] **Step 3:** 구현한다. 모양은 `idle-pause-modal.tsx`, 거리 읽기는 `parseKm`을 따른다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 커밋: `feat(record): 닫힌 운동을 확인하고 저장하는 화면`

---

### Task 5: 기록 화면 연결

**Files:**
- Modify: `src/app/(tabs)/record/page.tsx`(세션 대사, `useIdleGuard` 옆, `handleFinish`, 인터벌 재생 시작, 렌더)
- Create: `src/lib/domain/auto-close-restore.ts`
- Test: `src/lib/domain/auto-close-restore.test.ts`

**Interfaces:**
- Consumes: Task 1, 3, 4
- Produces:

```ts
export type RestoreAction = "resume" | "to-draft" | "clear" | "confirm" | "reopen";
export function restoreAction(i: {
  session: WorkoutSession | null; hasLocalRecord: boolean; basis: AutoCloseBasis | null; nowMs: number;
}): RestoreAction;
```

- [ ] **Step 1: 실패하는 테스트:**

| 서버 | 폰 | 기대 |
|---|---|---|
| `active` | 닫을 시각 전 | `resume` |
| `active`, 신호 없음(옛 앱에서 시작) | 닫을 시각 지남 | `confirm` |
| 자동으로 닫힘 | 닫을 시각 전(통신 끊김) | `reopen` |
| 자동으로 닫힘 | 닫을 시각 지남 | `confirm` |
| 자동으로 닫힘 | 기록 없음 | `clear` |
| 직접 취소 / 완료 / 없음 | 무엇이든 | `clear` |
| `draft` | 무엇이든 | `to-draft` |

- [ ] **Step 2:** `pnpm test src/lib/domain/auto-close-restore.test.ts` → FAIL
- [ ] **Step 3:** 함수를 구현해 PASS를 확인하고, 세션 대사가 이 결과만 따르게 바꾼다. **서버를 읽지 못하면 아무것도 비우지 않는다**(지금은 오류도 `null`이 되어 비운다). 대사는 처음 열 때와 화면 복귀 때 돈다.
- [ ] **Step 4:** 저장을 연결한다.
  - 순서: `settleAutoClosed` → (`active`면 `reportWorkoutActivity`) → `saveSessionExercises` → `completeAutoClosedWorkout` → draft 비우기 → 도장·사진·완료 화면은 기존 흐름. `saveSessionExercises`가 다시 눌러도 기존 행을 바꿔 넣는지 확인하고, 아니면 그렇게 만든다.
  - `handleFinish`가 `invalid_status:cancelled`를 받고 `isAutoClosed`면 확인 화면을 연다.
  - `reopen`이 `active_session_exists`로 막히면 확인 화면을 연다.
  - `고치기`는 완료 세트 편집만 열고 돌아온다. 세트 완료 시각은 바꾸지 않는다.
  - `기록 안 남기기`: `active`면 `cancelWorkout`, 이미 닫혔으면 폰만 비운다.
  - `아직 운동 중이에요`: 닫혔으면 다시 열고, `autoCloseExtendedAtMs = Date.now()`.
  - 완료할 것도 물을 것도 없으면 토스트 `종료를 안 눌러서 자동으로 닫았어요`.
  - 확인 전에는 `운동 시작`을 누르면 확인 화면이 다시 열린다.
- [ ] **Step 5:** `?check=1`을 기존 `?suggest`와 같은 방식으로 한 번 읽고 주소에서 지운다. 아직 `active`면 `StillGoingSheet`, `운동 끝내기`는 `requestFinish(false)`.
- [ ] **Step 6:** `pnpm test && pnpm typecheck && pnpm lint` → 실패 0
- [ ] **Step 7:** 커밋: `feat(record): 닫힌 운동의 기록을 지우지 않고 확인받는다`

---

### Task 6: 챌린지 화면의 달리기

**Files:**
- Modify: `src/lib/domain/run-log.ts`(`RunState.autoCloseExtendedAtMs?: number | null`), `src/lib/run-session.ts`, `src/components/run/run-panel.tsx`
- Test: `src/lib/run-session.test.ts`

**Interfaces:**
- Consumes: Task 3 함수, Task 1 `autoCloseTimes`
- Produces: `runStatus(run: RunState): Promise<"active" | "auto-closed" | "gone">` (`isRunAlive`를 대신한다. 못 읽으면 `"active"`)

- [ ] **Step 1: 실패하는 테스트:**
  - 자동으로 닫힌 달리기 → `"auto-closed"`, 저장된 `RunState`가 남아 있다
  - 직접 취소한 달리기 → `"gone"`
  - 시작하면 `cardio`, 목표 `null` 신호를 1번 보낸다. `뛰고 왔어요`는 0번
  - 닫힌 달리기에 30분·5km 저장 → `completeAutoClosedWorkout(id, 시작 + 30분, 1800)`, `finishWorkout`은 0번
  - `loadRun`이 `autoCloseExtendedAtMs`를 되살린다
- [ ] **Step 2:** `pnpm test src/lib/run-session.test.ts` → FAIL
- [ ] **Step 3:** 구현한다. 닫힌 달리기는 기존 적기 화면을 **빈 시간**으로 열고 `종료를 안 눌러서 운동을 닫아 뒀어요`를 보여 준다. 사진 처리는 기존 흐름을 쓴다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 커밋: `feat(run): 닫힌 달리기도 직접 적어 저장한다`

---

### Task 7: 질문 알림과 관리자 숫자

**Files:**
- Modify: `src/lib/social.ts`(`NotificationRow.type`), `src/lib/domain/push.ts`, `src/components/notification-item.tsx`, `src/lib/admin/queries.ts`, `src/lib/domain/analytics.ts`
- Test: `src/lib/domain/push.test.ts`, `src/lib/domain/analytics.test.ts`

**Interfaces:**
- Produces: `workout_check` → `/record?check=1`, 아이콘 `⏱️`. `SessionRow.autoClosed?: boolean`

- [ ] **Step 1: 실패하는 테스트:** `workout_check`의 주소는 `/record?check=1`. 미확인 자동 종료 1건 → `abandonedWorkouts` 1, `cancelledWorkouts` 0. 확인해 저장한 것은 완료로만 센다.
- [ ] **Step 2:** `pnpm test src/lib/domain/push.test.ts src/lib/domain/analytics.test.ts` → FAIL
- [ ] **Step 3:** 구현한다. 관리자 조회 두 곳(`queries.ts`의 `workout_sessions` select)에 `auto_closed_at, auto_close_confirmed_at`을 더한다. 달리기 중 알림을 누른 사람은 `/record`에서 챌린지의 달리기 카드로 안내한다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 커밋: `feat(notify): 아직 운동 중인지 묻는 알림`

---

### Task 8: 눈으로 확인하고 순서대로 켠다

**Files:**
- Create: `supabase/migrations/0186_workout_auto_close_cron.sql`
- Modify: `src/lib/domain/release-notes.data.json`, `PROGRESS.md`

- [ ] **Step 1:** `pnpm dev`로 띄우고 계정 A·B를 다른 브라우저에 로그인한다. 시험 계정 세션의 시각만 앞당기고, 대상이 시험 계정뿐인지 확인한 뒤 `close_stale_workouts()`를 손으로 부른다.
- [ ] **Step 2:** 화면에서 확인하고 결과를 적는다.

| 조작 | 보여야 하는 것 |
|---|---|
| A 근력 3세트 뒤 닫힘 | B의 홈 카드·"운동 중" 표시·피드 줄이 모두 사라짐 |
| A가 앱을 다시 엶 | `완료한 3세트 · N분`, N은 마지막 세트까지 |
| `이대로 저장` | 달력의 운동한 날에 1건, B의 피드에 1건 |
| `고치기` → 저장 | 고친 숫자로 저장 |
| `기록 안 남기기` | 기록 0건, 새 운동 시작됨 |
| 유산소만 하다 닫힘 | 시간 칸이 비어 있고 적어야 저장됨 |
| 인터벌 중 닫힘 | 끝까지 했는지 물음 |
| 네트워크를 끊고 운동 → 닫힘 → 연결 | 묻지 않고 이어짐 |
| 질문 알림 | A의 알림함에 1건, 누르면 질문 화면 |
| 평소처럼 종료 | 예전과 같은 완료 화면 |

- [ ] **Step 3:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, 이어서 `pnpm verify:regression` → 실패 0
- [ ] **Step 4:** 브랜치 전체를 새 검토자에게 검토받고, 확인된 문제를 고친 뒤 Step 2·3의 해당 항목을 다시 한다.
- [ ] **Step 5:** 새 소식 항목을 더한다. 발송은 하지 않는다. `main`에 반영한다.
- [ ] **Step 6: 배포 승인을 받는다.** 승인 뒤 푸시 → `CLAUDE.md` 배포 절차 → `/api/version`의 커밋이 `main`과 같은지, 운영 파일에 `종료를 안 눌러서`가 있는지 확인한다.
- [ ] **Step 7: 예약 작업 승인을 받는다.** 먼저 지금 닫힐 대상을 조회해 보여 준다. 0186은 이것만 담는다:

```sql
select cron.schedule('workout-auto-close', '*/5 * * * *', 'select public.close_stale_workouts()');
```

- [ ] **Step 8:** 10분 뒤 `cron.job_run_details`에서 성공 2회와 닫힌 세션을 확인한다. 되돌리기: `select cron.unschedule('workout-auto-close');`
- [ ] **Step 9:** 사용자에게 실제 iPhone에서 질문 알림을 눌러 달라고 부탁한다. 답을 받기 전에는 `[미검증]`으로 적는다. `PROGRESS.md`를 갱신하고 커밋·푸시한다.
