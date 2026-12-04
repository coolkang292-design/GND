# 3:3 단체전 MVP — 작업지시서(Issue #35) 검토와 수정 계획

- 작성: 2026-12-04 · 기준 커밋 `aed1c8a`(origin/main = 운영) · 브랜치 `feat/team-challenge-mvp`
- 원문: https://github.com/coolkang292-design/GND/issues/35
- 이 문서는 **조사·계획만** 담는다. 코드·DB는 아직 하나도 안 바꿨다.

---

## 0. 한 줄 요약 (사용자용)

작업지시서의 방향(개인전 점수를 그대로 쓰고 팀은 평균)은 맞다. 다만 지시서가 **"점수가 서버에 저장돼 있다"는 전제**로
쓰였는데, 실제 GND는 **점수를 어디에도 저장하지 않고 화면을 열 때마다 새로 계산**한다. 이 차이 때문에
지시서의 "결과 확정 테이블", "API 우회 차단", "중도 이탈 처리" 세 덩어리는 그대로 하면 일이 3배가 되거나
개인전까지 건드리게 된다. 아래 §3의 결정 4개를 받으면 바로 시작할 수 있다.

---

## 1. 지시서가 못 찾았던 것 — 실제 위치 (확인함)

| 지시서 항목 | 실제 위치 | 비고 |
|---|---|---|
| V2 점수 엔진 | `src/lib/domain/goal-score-v2.ts` (`rankParticipantsV2`) | 지시서 "TS 엔진 위치 미확인" → 있음 |
| 기본 점수(V1 공식) | `src/lib/domain/goal-score.ts` (`scoreParticipant`) | V2가 그대로 호출 |
| 순위 단일 입구 | `src/lib/domain/challenge-ranking.ts` (`rankForChallenge`) | 모든 화면이 여기를 지난다 |
| 진행 중 순위 조립 | `src/lib/challenge.ts:1513` `getActiveChallengeStanding` | 브라우저·서버 둘 다에서 돈다 |
| 서버에서 순위 계산 | `src/app/api/challenge/rank-check/route.ts` | 관리자 키로 같은 함수 호출 → 등수 알림 |
| 운동 데이터 원천 | DB `get_challenge_period_sessions` | 사진·삭제·기간 필터를 여기서 건다 |
| 개인 순위 스냅샷 | DB `claim_rank_snapshot` → `challenge_rank_snapshots` | **알림 중복 방지용**이지 점수 저장 아님 |
| 시작 | DB `start_challenge`, `autostart_due_challenges` | 자동 시작은 목표 0개인 사람을 `dropped`로 빼고 시작 |
| 종료 | DB `finalize_challenge`, `autofinalize_due_challenges` | **상태만 `ended`로 바꾼다. 결과 저장 없음** |
| 크론 | `vercel.json` → `/api/briefing` 매일 00:00 UTC | 여기서 remind → autostart → autofinalize 호출 |
| 생성 | DB `create_challenge_room(p_name, p_start_date, p_end_date, p_photo_required default true)` | |
| 참가자 상태 | `challenge_participants.status in ('invited','joined','dropped')` | `left`는 setup 단계 탈퇴 RPC 응답값일 뿐 |

### V2 점수 공식 (실측)

```
기본 점수 = (목표별 min(실적/내목표,1)×100 의 평균)×0.8 + 참여율×0.2 + 완료목표수×3 (최대 9)
활동 점수 = 운동한 날 1일 1점 + 운동 1회 1점 + 60분 1점          ← 상한 없음
총점     = 기본 + 활동 (센트=0.01점 정수로 비교)
동점 가산점 = 0~0.009점 (같은 기본점수끼리만)
```

---

## 2. 지시서의 가정 검증 (제1원칙)

**이 기능의 본질:** 친구 6명이 3:3으로 14일 동안 "어느 팀이 더 운동했나"를 **공정하게 비교하고 결과를 함께 보는 것**.
이걸 위해 반드시 필요한 것과, 지시서가 덧붙였지만 근거가 약한 것을 나눴다.

| # | 지시서 가정 | 실제 | 판정 |
|---|---|---|---|
| A1 | V2 엔진 재사용 | 순수 TS 함수라 그대로 재사용 가능. 팀 점수는 그 결과(개인 총점 센트)를 받아 평균만 내면 된다 | **유지** |
| A2 | "팀 집계는 단일 **서버** 경로" | 개인전도 서버 경로가 없다(화면이 계산). SQL로 V2를 다시 짜면 **엔진이 두 개**가 되어 지시서 1번 목적(새 엔진 금지)과 충돌 | **수정** → "단일 **TS 함수**" `rankTeams()` 하나를 브라우저·rank-check 서버가 같이 쓴다 (`rankForChallenge`와 같은 방식) |
| A3 | `challenge_team_results`에 확정 결과 저장·불변 | 개인전도 결과를 저장하지 않는다. 저장하려면 **서버에서 V2를 돌릴 주체**(크론에서 TS 실행)부터 새로 만들어야 함. 6명 베타에 필수 아님 | **보류 권장** (결정 D1) |
| A4 | `live_ranking=false`면 API 우회도 차단 | 개인전도 막혀 있지 않다. 참가자는 `get_challenge_period_sessions`로 **모든 참가자의 운동 기록**을 받고 순위를 직접 계산할 수 있다. 막으려면 이 RPC를 바꿔야 하고 → **개인전·피드·응원까지 영향** | **개인전과 같은 수준으로 MVP** (결정 D2). 우회 차단은 별도 과제 |
| A5 | 중도 이탈자 점수 유지·분모 고정 | 진행 중 탈퇴 기능이 **아예 없다**(`leave_setup_challenge`만 존재). 진행 중 빠지는 경우는 계정 삭제(행이 cascade 삭제)뿐 | **분모 고정만 구현**. 탈퇴 기능은 안 만든다 (결정 D3) |
| A6 | feature flag로 베타에게만 | 저장소에 feature flag 장치가 **없다** | **서버에서 거는 단순 스위치** 필요 (결정 D4). 화면에서만 숨기면 RPC 직접 호출로 뚫린다 |
| A7 | `create_challenge_room`에 mode/size 파라미터 추가 | Postgres는 파라미터를 추가하면 **같은 이름 함수가 2개**가 된다(옛 것 유지). 기본값이 있으면 PostgREST가 "어느 걸 부를지 모름" 에러를 낼 수 있음. 옛 것을 지우는 건 `drop`(승인 필요) | **수정** → 별도 RPC `create_team_challenge_room` 신설. 개인전 경로 0줄 변경 |
| A8 | 점수 비교 가능성 선행 검증 | 개인전이 이미 같은 점수로 서로 줄 세운다 → 비교 가능성은 개인전과 동일 수준. 다만 팀 평균에서는 ① 활동 점수가 상한이 없어 **많이 운동한 1명이 팀을 끌어올린다**(의도에 부합) ② 기본 점수는 **내 목표 대비 %**라 팀원끼리 목표를 낮게 거는 유인이 생긴다 → 기존 상호 목표 승인(`challenge_goal_approvals`)이 상대 팀 승인까지 요구하는지 확인 필요 `[미검증]` | **유지 + 1단계에서 확인** |
| A9 | 시작 전 팀별 정확히 3명·전원 목표·승인 | `start_challenge`는 이미 전원 목표(`kpi_incomplete`)·전원 승인(`consent_incomplete`)을 검사. 팀전은 여기에 "팀별 3명·미배정 0"만 추가 | **유지** |
| A10 | 자동 시작: 미충족 팀전은 시작하지 않고 1회 안내 | 지금 자동 시작은 목표 없는 사람을 빼고 **그냥 시작**한다 → 팀전에서 그러면 3:2가 된다. 팀전은 분기 필요 | **유지** (형제 함수 `start_challenge`·`autostart_due_challenges` 같이 고침) |
| A11 | 시작 후 팀 이동 금지(서버 강제) | 새 테이블이라 RLS로 setup 단계·방장만 허용하면 됨 | **유지** |
| A12 | 점수 위변조 차단 | 점수가 저장되지 않으므로 "점수 칸을 고치는" 공격은 존재하지 않는다. 남는 위험은 가짜 운동 기록(개인전과 동일, 사진 필수 옵션으로 완화) | **신규 작업 없음**. 팀 배정 위변조만 막는다 |

> 참고(개인전에도 있는 기존 사실): 종료 뒤에도 결과는 매번 다시 계산되므로, 참가자가 지난 운동을 지우면
> 확정 순위가 바뀔 수 있다 `[미검증 — 삭제 정책 미확인]`. 단체전만의 문제가 아니라 별도 과제로 뺀다.

---

## 3. 사용자 결정이 필요한 4가지

| | 질문 | 추천 | 추천 이유 |
|---|---|---|---|
| **D1** | 결과를 따로 저장해 "절대 안 바뀌게" 할까? | **MVP는 저장 안 함** (개인전처럼 매번 계산) | 저장하려면 서버에서 점수 엔진을 돌리는 장치를 새로 만들어야 한다. 6명 베타에서 결과가 바뀔 위험은 작다 |
| **D2** | 순위 비공개 방에서 "데이터를 뜯어 보는 우회"까지 막을까? | **개인전과 같은 수준**(화면에서 숨김) | 막으려면 개인전·피드·응원이 쓰는 데이터 통로를 바꿔야 한다. 지금 개인전도 안 막혀 있다 |
| **D3** | 진행 중 "팀 나가기" 기능을 만들까? | **안 만듦**, 분모 3명만 고정 | 지금 개인전에도 진행 중 탈퇴가 없다. 계정 삭제로 빠지면 그 사람은 0점, 팀 평균은 3으로 나눈다 |
| **D4** | 베타 스위치를 어떻게? | **DB 설정 1줄**(단체전 생성 RPC가 확인) | 화면만 숨기면 직접 호출로 만들 수 있다. 끄면 새 팀전 생성만 막히고 진행 중인 팀전은 그대로 |

> **✅ 결정 (2026-12-04, 사용자):** D1~D4 모두 **추천안대로** 확정. 아래 §4가 작업 범위다.

> **✅ 결정 변경 (2026-12-04 저녁, 사용자): 팀 점수 = 팀원 점수의 _합_** (지시서의 "평균"에서 바꿈).
> 사용자 판단: "각 팀원이 자기가 팀에 얼마나 기여했는지 직관적으로 확인할 수 있다."
> 승자는 평균일 때와 **언제나 같다** — 서버가 두 팀이 같은 인원일 때만 시작시키고(team_start_blocker),
> 나간 자리도 고정 인원으로 세므로 같은 수로 나누는 셈이라 순서가 안 바뀐다. 비교도 합으로 한다
> (화면이 합을 보이는데 속으로 평균을 비교하면 인원이 다른 팀이 생기는 날 "총점이 큰데 진 팀"이 나온다).
> 동점 가르기는 그대로 **팀 평균 참여율**(퍼센트는 더하면 뜻이 없어서). DB 변경 없음 — 점수는 TS에서만 계산한다.

---

## 4. 수정된 최소 범위 (D1~D4를 추천대로 고른 경우)

### 4-1. DB (모두 추가만 — 비파괴)
- `challenges.competition_mode text not null default 'individual' check in ('individual','team')`
- `challenges.team_size smallint null` + check(개인전 NULL / 팀전 2~5). 칼럼 쓰기 권한은 열지 않는다(0127과 같은 규약)
- `challenge_teams(id, challenge_id fk cascade, slot smallint check in (1,2), name, color, locked_member_count smallint null, created_at)`, `unique(challenge_id, slot)`, `unique(challenge_id, id)`
- `challenge_participants.team_id uuid null` + 복합 FK `(challenge_id, team_id) → challenge_teams(challenge_id, id)` → 다른 방 팀 ID 주입 원천 차단
- RLS: 팀 읽기 = `shares_challenge_with`, 쓰기는 직접 금지(RPC만)
- 베타 스위치(D4): 설정 테이블 1행 또는 허용 사용자 목록 — 1단계에서 기존 설정 테이블 유무 확인 후 결정
- ❌ 만들지 않음: `challenge_team_rank_snapshots`(D2·알림 범위 밖), `challenge_team_results`(D1)

### 4-2. RPC
- **신규** `create_team_challenge_room(p_name, p_start, p_end, p_photo_required, p_team_size default 3)` — 베타 스위치 확인, 팀 2개 같은 트랜잭션 생성
- **신규** `assign_challenge_team(p_challenge_id, p_user_id, p_team_id|null)` — 방장만·setup만·joined만·정원 검사·`for update`로 직렬화
- **신규** `randomize_challenge_teams(p_challenge_id)` — 방장만, 균등 배정
- **수정** `start_challenge` — 팀전이면 "팀별 정확히 team_size명·미배정 0" 추가 검사 후 `locked_member_count` 기록(원자적)
- **수정** `autostart_due_challenges` — 팀전은 `dropped` 처리 없이 조건 미충족이면 **시작 안 하고 방장에게 1회 알림**(멱등: 이미 알렸는지 표시)
- **확인만** `approve_challenge_goals`·`unapprove_challenge_goals`·`leave_setup_challenge`·초대/참가 RPC 들 — 팀전에서 정원 초과(7번째 참가)를 막아야 하는지 확인. 팀 배정된 사람이 setup 중 나가면 배정도 풀려야 함
- 개인전 RPC 시그니처 변경 **0건**

### 4-3. 점수 (TS, 순수 함수 + 테스트 먼저)
- 신규 `src/lib/domain/team-score.ts` `rankTeams({ ranked: RankedEntry[], teams, members })`
  - ~~팀 점수 = Σ 팀원 센트 ÷ `locked_member_count`~~ → **팀 점수(센트 정수) = Σ 팀원 `totalScore` 센트** (위 결정 변경). `locked_member_count`는 참여율 평균의 분모와 "떠난 자리" 수로만 쓴다
  - 명단에 있는데 순위 결과에 없는 사람 = 0점(계정 삭제 등). 데이터 조회 **실패**는 0점으로 숨기지 않고 에러
  - 동점 → 팀 평균 참여율 → 공동 우승 / MVP = 최고 개인 총점(동률 공동)
  - 지시서 예시 점수(80·70·60 vs 90·60·45)를 첫 테스트로 — 합으로 210 vs 195
- `getActiveChallengeStanding`·결과 화면이 팀전이면 `rankTeams`를 추가로 부른다. 개인 점수 경로는 그대로

### 4-4. 화면
- 만들기: 개인전/단체전 선택(스위치 켜진 사람만 보임), 3:3 표기
- 대기실: 레드/블루 슬롯, 방장 이동·랜덤 배정, 시작 조건 체크 문구
- 진행: 팀 점수판(순위 비공개 방이면 숨김 — 개인전 규칙과 동일), 팀원별 점수, 내 팀 강조
- 결과: 우승팀/공동 우승, 팀 점수, 개인 기여도, MVP

---

## 5. 실행 순서

1. **감사 마무리(읽기만)** — A8 승인 범위, 초대/참가 정원, 세션 삭제 정책, 설정 테이블 유무 확인. 개인전 V2 회귀 기준선 기록(`pnpm verify:regression --tier readonly`)
2. **점수 함수 TDD** — `team-score.ts` + 테스트(DB 무관이라 가장 안전, 먼저)
3. **마이그레이션 0156~** — 추가만. 에이전트가 MCP로 적용·객체 재조회 검증·`pnpm db:snapshot`. `start_challenge`·`autostart` 수정은 `create or replace`(본문 검증 후)
4. **회귀 스크립트** — `team-challenge-check.mjs`(3:2·미배정·목표 누락·비방장 배정·타 방 팀 ID·시작 후 이동 차단·동시 배정), `regression-baselines.json` 등록
5. **화면** — 만들기 → 대기실 → 진행 → 결과
6. **개발 서버 화면 확인** — 사회적 기능이라 **픽스처 A·B 두 계정 필수**. 다만 3:3은 6명이 필요 → 테스트용 계정 4개 추가 생성이 필요(운영 DB에 생김, `_safe-delete` 가드로 정리). 이 단계 전에 사용자 확인
7. lint · typecheck · test · build → 배포 승인 요청

## 6. 위험

- **운영 DB뿐이다**(스테이징 없음). 지시서의 "staging 검증"은 이 저장소에 불가능 → 개발 서버 + 운영 DB + 픽스처로 대체
- 6명짜리 화면 확인은 계정 6개가 필요. 픽스처 A·B 외 4개를 만들고 지우는 절차를 미리 정해야 한다
- `start_challenge`는 지금 **방장이 아니어도 참가자 누구나** 시작할 수 있다. 팀전에서도 유지할지 확인

---

## 7. 1단계 결과 — 감사 마무리 (2026-12-04, 읽기만)

코드·DB는 바꾸지 않았다. 운영 DB는 **집계·구조 조회만** 했다(개인 데이터 열람 없음).

### 7-1. 미검증 항목 확인

| # | 질문 | 확인 결과 | 단체전 작업에 미치는 것 |
|---|---|---|---|
| A8-a | 목표 승인에 상대 팀도 필요한가 | **필요하다.** `start_challenge`는 `approvals >= joined 전원`을 요구하고, 승인은 "방 전체 목표"에 대한 1인 1동의다 → 상대 팀 3명도 내 목표에 동의해야 시작된다 | 목표 낮게 걸기는 상대 팀이 동의를 안 하는 것으로 견제된다. **추가 장치 불필요** |
| A8-b | 동의한 뒤 목표를 바꾸면 동의가 풀리나 | **안 풀린다(구멍).** `saveMyGoals`는 setup에서 내 목표를 지우고 다시 넣는데, 남들의 `challenge_goal_approvals`는 그대로 남는다. 0025 주석은 "수정하면 리셋"을 의도했지만 구현은 본인 철회(`unapprove`)뿐이다. `user_goals` 트리거도 `raise_only_when_active`·`updated_at` 둘뿐(운영 실측) | **전원 동의 후 목표를 낮추고 바로 시작**할 수 있다. 팀전은 이 구멍이 승부에 직결 → 팀전에 한해 "setup 중 목표가 바뀌면 그 방 동의 전부 초기화" 트리거를 넣는다. 개인전에도 같은 구멍이 있다 → 별도 과제로 보고 |
| A10 | 자동 시작이 동의를 보나 | **안 본다.** `autostart_due_challenges`는 목표 없는 사람만 `dropped`로 빼고 동의와 무관하게 시작한다 | 팀전 분기에서는 목표·**동의**·팀별 인원 셋 다 검사 |
| — | 정원(최대 인원) 제한이 있나 | **어디에도 없다.** 참가 경로 4개(`accept_challenge_invite`·`join_challenge_with_code`·`join_discoverable_challenge`·`join_challenge_as_newcomer`→with_code) 모두 상태만 검사 | RPC 4개를 각각 고치지 않고, `challenge_participants`에 **"팀전이면 joined가 team_size×2를 못 넘게"** 트리거 1개로 모든 경로를 막는다(지금 이 테이블에 사용자 트리거 0개 — 운영 실측) |
| — | setup 중 나가면 팀 배정은 | `leave_setup_challenge`가 참가 행을 **삭제**한다 → `team_id`도 같이 사라진다. 방장은 못 나간다(`host_cannot_leave`) | 추가 작업 없음 |
| — | 끝난 챌린지의 운동을 지우면 | **결과가 바뀐다.** `workout_sessions`는 본인이 언제든 지울 수 있고(`sessions_delete_own`), 집계는 `deleted_at is null`만 센다. 종료 후 잠그는 장치 없음 | D1(결과 저장 안 함)에 따라 MVP 범위 밖. 개인전과 같은 기존 사실로 기록 |
| — | 베타 스위치를 둘 설정 테이블이 있나 | 범용 설정 테이블은 없다. 같은 모양의 선례 `stage_evolution_settings(singleton bool pk, enabled default false)`가 있다 | D4는 이 모양을 따라 `team_challenge_settings`(1행, 기본 꺼짐) + 베타 허용 사용자 목록으로 만든다 |
| — | 공개 모집(`discoverable`) | 팀전에 공개 모집을 허용하면 모르는 사람이 7번째로 들어오려다 막히는 흐름이 생긴다 | MVP는 **팀전 공개 모집 금지**(생성 RPC에서 false 고정) — 구현 때 모집 켜는 경로 확인 |
| — | 누가 시작 버튼을 누를 수 있나 | 개인전은 참가자 **누구나**(`is_challenge_participant`) | 팀전도 그대로 둔다(개인전과 같게). 바꾸려면 따로 결정 |

### 7-2. 개인전 기준선 (회귀 비교용)

| 무엇 | 결과 |
|---|---|
| 점수 엔진 단위 테스트 (`goal-score-v2`·`goal-score`·`challenge-ranking`·`rank-change`) | **4파일 101건 통과** |
| `pnpm verify:regression --tier readonly` | **7종 전부 통과** (challenge-aggregation-parity 5/5 · admin-dashboard 20/20 · default-privilege 21/21 · level-history 26/26 · 카운터 없는 3종 종료코드 0) |
| 운영 챌린지 수 (상태·점수버전별) | active v2 **2** · ended v1 **19** / v2 **3** · cancelled v1 **34** / v2 **9** = **67** (지시서 수치와 일치). **setup 0개** → `start_challenge`·`autostart` 수정이 지금 대기 중인 방에 닿지 않는다 |
| 팀 관련 구조 사전 존재 여부 | `competition_mode`·`team_size`·`team_id` 칼럼 0, team 테이블 0 → 깨끗한 상태 |
| 함수 개수 | `create_challenge_room`·`start_challenge`·`autostart_due_challenges` 각 1개(겹이름 없음) |

> 단체전 작업 뒤에도 위 숫자(101건·7종·67개)가 그대로여야 개인전이 안 망가진 것이다.
> 개인 실데이터 순위는 저장소에 남기지 않는다(지시서 §보안). 순위 공식은 단위 테스트가 고정한다.

### 7-3. §4 범위에 더해지는 것
- 트리거 ① 팀전 정원(`challenge_participants`) ② 팀전 목표 변경 시 동의 초기화(`user_goals`)
- `team_challenge_settings` 모양 확정(위 표)
- 팀전 생성 시 `discoverable=false` 고정

---

## 8. 3단계 결과 — 0156·0157 운영 DB 적용 (2026-12-04, 사용자 승인)

적용: 에이전트가 Supabase MCP `execute_sql`로 0156 → 0157 순서, 각 파일을 한 트랜잭션으로 실행
(이 저장소는 `supabase_migrations` 이력을 쓰지 않으므로 `apply_migration` 대신 직접 실행).

### 8-1. 객체 재조회
- `challenges` 67개 전부 `individual` · `challenge_participants.team_id` 붙은 행 0 · 베타 스위치 `false`, 허용 0명
- authenticated: `competition_mode`/`team_size` 쓰기 권한 없음, `challenge_teams` INSERT 없음·SELECT만, 베타 표 접근 없음. anon: 새 표 접근 없음
- 제약 2개(`challenges_team_mode_check`, `challenge_participants_team_fkey`) · 트리거 3개 존재
- 새 RPC 5개는 anon 없음·authenticated만, 내부 함수(`team_start_blocker`·트리거 함수 3개)는 authenticated도 없음
- `create_challenge_room`·`start_challenge`·`autostart_due_challenges` 각 1개(겹이름 없음), 뒤 둘에 `0157` 분기 들어감, 기존 권한 그대로
- `pnpm db:snapshot` 갱신(함수 126 · 정책 96 · 인덱스 126)

### 8-2. 실제 동작 리허설 (픽스처 A·B·C, 블록 끝에서 강제 예외로 **전부 롤백** — 흔적 0 확인)

| # | 시험 | 결과 |
|---|---|---|
| T01–02 | 베타 아닌 B가 단체전 생성 | `team_beta_only` 거부 ✅ |
| T03–05 | 베타 A가 2:2 생성 | team·size 2·V2·공개모집 꺼짐, 팀 2개, 방장 레드 ✅ |
| T06 | 방장이 공개 모집 켜기 | `team_not_discoverable` ✅ |
| T07 | 팀 표 직접 쓰기 | 권한 거부 ✅ |
| T08 | 3명일 때 시작 조건 | `team_roster_incomplete:3/4` ✅ |
| T09 | 3명·목표 없음 시작 | `kpi_incomplete:0/3`(기존 검사 먼저) ✅ |
| T10–11 | 블루 2명 뒤 3번째 배정 | `team_full:2` ✅ |
| T12 | 없는 팀 ID 배정 | `team_not_found` ✅ |
| T13 | 무작위 배정 | 레드 2 · 블루 1 (차이 ≤1) ✅ |
| T14–15 | 팀 이름 변경 / 빈 이름 | `불꽃`(앞뒤 공백 제거) / `invalid_team_name` ✅ |
| T16–17 | 방장 아닌 B가 배정·무작위 | `not_host` ✅ |
| T18 | 내부 함수 직접 호출 | 권한 거부 ✅ |
| T19 | 단체전 → 개인전 전환 | `team_mode_locked` ✅ |
| T20 | 엉뚱한 팀 ID를 직접 넣기 | 복합 FK 위반 ✅ |
| T21 | 전원 동의 3개 → B가 목표 낮춤 | 동의 **0개로 초기화** ✅ |
| T23 | 개인전 방에 팀 붙이기 | `not_team_challenge` ✅ |

`[미검증]` (사람 4~6명이 필요해서 픽스처 3명으로는 못 함 → 4단계 회귀 스크립트에서 익명 계정으로):
① 조건을 다 채운 단체전의 **시작 성공**과 `locked_member_count` 고정 ② 참가 경로로 7번째가 들어올 때 `team_full`
③ 예정일 자동 시작이 막혔을 때 방장 알림 1회

### 8-3. 적용 뒤 개인전 회귀
- `--tier readonly` 7종 전부 통과(default-privilege 21/21 — 새 함수가 anon에 안 열림)
- 시작 경로를 쓰는 accounts 3종: challenge-consent-test 22/22 · challenge-room-check 48/48 · challenge-subset-start-check 8/8
- 실행 뒤 남은 회귀 픽스처 계정 없음(`dev-fixture.mjs status` — 프로필 11개, 스크립트 접두어 계정 0)

---

## 9. 4단계 결과 — 회귀 스크립트 `team-challenge-check` (2026-12-04)

`node scripts/team-challenge-check.mjs` — 정식 계정 7개(A 방장, B~F, G 7번째)를 만들고 끝에 지운다.
베타 스위치는 원래 값을 읽어 두었다가 되돌리고, 허용 목록엔 이 실행의 A만 넣었다 뺀다.
자동 시작은 **이 실행이 만든 방 말고 대기 중인 방이 있으면 멈춘다**(실사용자 방 보호).

첫 실행 **33/33 통과** → `regression-baselines.json`에 `measured 33`, `tier: accounts`, `core: false`로 등록.
실행 뒤 운영 확인: 챌린지 67 · 단체전 0 · 팀 0 · 남은 `tc*` 프로필 0 · 주인 없는 그룹 0 · 스위치 false · 허용 0명.

§8-2의 `[미검증]` 3건이 여기서 확인됐다:
① 3:3·목표·동의를 다 채운 단체전 **시작 성공**, 두 팀 `locked_member_count = 3`
② 초대 코드로 7번째 참가 → `team_full:6`
③ 예정일 자동 시작: 준비된 단체전은 시작(사람 안 뺌, joined 6), 미달 단체전은 setup 유지 +
   방장 알림 1건, 다시 돌려도 1건

> 단언 강도: "일부러 고장내기"는 **운영 DB 함수를 망가뜨려야** 해서 하지 않았다(스테이징 없음).
> 대신 단언마다 구체적인 값(`team_full:6`, `3,3`, `locked = 3`, 알림 `1 → 1`)을 고정했고,
> "0이어야 한다"류는 반대쪽 값과 짝지었다(외부인 0개 ↔ 참가자 2개, 동의 6 → 0).

남은 일: 5단계 화면(만들기 → 대기실 → 진행 → 결과). 개인전 회귀와 함께 배포 전에 이 스크립트를 돌린다.
