# 알림 이동 · 응원→좋아요 연동 — 검토와 구현 계획

- 작성: 2026-11-29 (Claude, `/first-principles`)
- 입력: 사용자가 붙여 넣은 외부 분석 보고서 「GND 알림·응원 연동 오류 분석 및 개선 계획」
- 기준 코드: `origin/main` `4f29519` (이 작업 복사본 `.worktrees/notif-cheer-like`, 브랜치 `feat/notif-deeplink-cheer-like`)
- 기준 DB: 운영 Supabase `cjdskubyxlnojwzhwbfx`, 2026-11-29 18시대 **읽기 전용** 조회
- 상태 (2026-11-29 갱신): **Phase 2·4 완료 — 운영 DB에 적용됨.** Phase 1·3(앱 코드)은 아직. §6 결정은 아래 §8에 기록

---

## 8. 진행 기록

### 사용자 결정 (2026-11-29)
> "운동 중에 응원한 크루원을 운동이 끝나면 좋아요한 사람으로(그리고 코멘트를 남기면 댓글로 업데이트 되게), 과거 52건도 좋아요로 채워줘"

- 결정 1 = **한다** · 결정 2 = **채운다**
- "코멘트를 남기면 댓글로" — **이미 그렇게 동작한다.** 한마디가 있는 응원(`custom` 17건)은
  `foldSessionThread`가 댓글 줄(📣 표식)로 세운다(0082 이후). 새 코드 없음. 화면 확인은 아래 표

### Phase 2 — `0153_cheer_to_like_on_complete.sql` 적용 (MCP, 2026-11-29)
- 계획서 §4와 달라진 점
  - `is_crew_with` 대신 **두 사람 기준** 판정(`crew_links` + `is_blocked_between`) — 트리거의 `auth.uid()`에 기대지 않는다
  - **종류 상관없이 반응이 이미 있으면 건너뛴다.** 리허설 1에서 55건이 나왔는데 그중 3건은 옛 🔥·👏를 남긴 사람이라
    like를 더하면 하트 숫자가 한 사람을 2로 셌다 → 조건 추가 후 52건
  - 출처 위조 차단: `reactions_guard_source`(BEFORE INSERT)가 정의자 함수가 켠 `gnd.cheer_like` 설정이 없으면 `source='manual'`로 되돌린다
  - 변환 함수 `convert_session_cheers_to_likes`는 anon·authenticated 실행 권한 없음 (새 함수 권한을 좁히는 revoke — RLS 헬퍼 아님)
- 리허설: 운영 스키마 위에서 전체 적용 + 보정 + 위조 시도를 `raise exception`으로 통째 롤백 (2회)
- 적용 후 재조회: `reactions.source` 칸·`reactions_source_check`·트리거 3개(`reactions_guard_source`·`reactions_notify`·`workout_sessions_cheer_likes`)·
  `notify_reaction`의 `source='cheer'` 분기·실행 권한 false/false 확인
- `docs/db-current-schema.sql` 갱신 (함수 114 → 117)

### Phase 4 — 과거 보정 (사용자 지시로 실행)
- 52건 삽입 · 47개 세션 · `reaction_received` 알림 114 → **114**(새 알림 0) · 좋아요 없는 응원 쌍 **0**
- 되돌리기: `2026-11-29-cheer-like-backfill-rollback.sql` (⚠️ `source='cheer'` 전부 삭제가 아니다 — 목록만)

### 검증
- `scripts/cheer-like-check.mjs` **23 passed, 0 failed** (기준선 `measured` 23 등록)
- `cheer-points-check` — 아래 표
- 화면 — 아래 표

| 확인 | 결과 |
|---|---|
| cheer-points-check | **21 passed, 0 failed** (응원 포인트 회귀 없음) |
| 피드 게시물 하트 숫자·한마디 댓글 줄 | 개발 서버 `localhost:3920`, 픽스처 A, `/feed?session=e4e62a21…`(11/15 오뎅끼데스까): 하트 **3** = DB 3행(스칼레또 manual · 오뎅끼데스까 manual · 낭만송곳니 **cheer**), "스칼레또님, 오뎅끼데스까님 외 1명" · 댓글 펼침에 **"낭만송곳니 📣 이제 그만"**(한마디 응원이 댓글 줄로) |
| 새 완료 운동에서 자동 좋아요가 **화면**에 뜨는가 | [미검증] — DB 계층은 `cheer-like-check`가 증명. 픽스처 A·B로 실제 운동을 시작·완료하면 실제 크루(오뎅끼데스까)에게 운동 시작 알림이 가서 생략했다. 화면은 같은 `reactions` 행을 그리므로 위 과거 보정 게시물 확인과 같은 경로다 |

### Phase 1·3 — 앱 코드 (2026-11-29, 커밋 `feat(feed): 알림 이동·하트 숫자`)

| 파일 | 바뀐 것 |
|---|---|
| `src/lib/domain/push.ts` | `workout_started` → `/feed?session=` · `cheer_received` → `/feed?cheer=` (예전엔 둘 다 `/home`) |
| `src/app/(tabs)/feed/page.tsx` | `?cheer=` 해석(응원 행 → 세션) · 끝난 운동=게시물 고정 / 진행 중 크루=응원 시트 / 내 진행 중 운동=`/record` · 새 알림이면 모집 탭→피드 탭 · 대상이 바뀌면 옛 카드 대신 "불러오는 중" · 앱 복귀(30초 간격) 시 첫 페이지 다시 읽어 **같은 카드만 교체** |
| `src/components/feed/story-tray.tsx` | `focusSessionId` — 알림 대상 응원 시트 자동 열기, 닫으면 다시 안 뜸 |
| `src/components/feed/reaction-bar.tsx` | 하트 숫자 = `likers.length`(사람 수) · 켜짐 = 명단에 내가 있나 · 끄면 묶인 세션 전부에서 내 반응 삭제(`clearMyReactions`) · 명단 줄과 같은 목록을 고친다 |
| `src/lib/domain/feed-merge.ts` | 묶음 카드 `myReactions` = 모든 세션의 합집합 |
| `src/lib/domain/reaction-fold.ts`(+test) | 삭제 — 아무도 안 쓰게 됐다(종류별 합산은 하트 숫자 규칙이 아니다) |

- C1(피드 안에서 다른 알림) — **고치지 않았다.** 개발 서버에서 재현해 보니 이미 바뀐다. `useSyncExternalStore`는 다시 그릴 때마다 값을 새로 읽는다
- C3(서비스워커) — 고치지 않았다(이미 처리됨)
- Realtime — 넣지 않았다(앱 복귀 재조회로 대신)

#### 검사
- typecheck ✅ · lint 0 errors(기존 경고 5건, 이번 변경과 무관) · 전체 test **5447 passed**
- 새·고친 테스트: push(응원 `?cheer=`, 운동 시작 `?session=`) · feed-merge(둘째 운동에만 내 좋아요 → 하트 켜짐 — **옛 코드에서 실패 확인**) · feed-item(묶음 카드 끄기 = 세션 전부 삭제 + 명단 줄 감소, 하트 숫자 = 사람 수)

#### 화면 확인 — 개발 서버 `localhost:3920`, 픽스처 A(내장 브라우저) · B(Claude in Chrome)
⚠️ B의 크루에 실사용자(오뎅끼데스까)가 있어서, B의 "운동 중" 세션·운동 시작 이벤트·A용 운동 시작 알림은
**SQL로 알림 없이** 만들었다(`start_workout`을 거치면 실사용자에게 알림이 간다). 완료도 SQL `status='completed'`
(빈 세션이라 앱의 운동 종료가 "저장 중"에서 멈췄다 — 실험 준비 탓). 실사용자 알림 수 639 → **639**.

| # | 확인 | 결과 |
|---|---|---|
| 1 | A: 모집 탭에서 "B 운동 시작" 알림 탭 → 피드 탭으로 전환 + **B 응원 시트 자동 열림** | ✅ |
| 2 | 시트를 닫으면 다시 안 뜬다 | ✅ |
| 3 | B(운동 중): "응원 받음" 알림 탭 → **`/record`(지금 하는 운동)** | ✅ |
| 4 | 응원 2회(🔥 + 한마디) 후 완료 → 좋아요 **1개**(source=cheer), B에게 반응 알림 **0** | ✅ (DB) |
| 5 | A: 끝난 B 게시물 고정 — 하트 **1 켜짐**, "헬스장주주님이 응원했어요", 📣 한마디 댓글 | ✅ |
| 6 | A: 하트 끄기 → 0 + 명단 줄 사라짐 → 새로고침해도 꺼짐 → 다시 켜기 = 반응 알림 **1건**(직접 누름) | ✅ |
| 7 | B(완료 후): 같은 응원 알림 → **내 게시물 고정**(하트 1, 한마디 댓글) | ✅ |
| 8 | B: 피드에 있는 채로 다른 알림(기록 갱신) → 고정 카드가 **그 게시물로 바뀜** | ✅ |
| 9 | A: 앱 복귀 신호 → B 게시물 하트 0 → **1**로 갱신(목록 유지) | ✅ |
| 10 | 같은 날 묶음 카드 하트(화면) | [미검증] — 단위 테스트로만. 마침 그런 데이터가 없었다 |
| 11 | iPhone 홈 화면 앱 잠금화면 푸시 탭 | [미검증] — 사용자 실기기 |

정리: 실험 세션 `cb3deb21…`은 `deleted_at`으로 숨김(A 화면에서 "볼 수 없는 운동" 확인).
남긴 것: A용 "(화면 확인용)" 알림 1건, B가 자기 실험 게시물(B2)에 누른 좋아요 1건, A의 응원 포인트 +10P — 전부 픽스처끼리.

### 남은 일
- 배포(이 커밋)
- `reactions`에 만든 시각 칸이 여전히 없다 — 다음에 좋아요 취소 이력이 필요하면 그때 추가

---

## 0. 한 줄 요약 (사용자용)

보고서의 큰 방향(알림 누르면 그 운동으로 가게, 응원한 사람은 좋아요로도 남게)은 맞다.
다만 **틀린 사실 3개, 이미 고쳐진 것 1개, 보고서가 놓친 함정 4개**가 있어서 계획을 고쳤다.

---

## 1. 보고서 주장 검증표

| # | 보고서 주장 | 판정 | 근거 (직접 확인한 것) |
|---|---|---|---|
| A1 | `cheer_received`·`workout_started`가 주소표에 없어 `/home`으로 간다 | ✅ 맞음 | `src/lib/domain/push.ts` `PUSH_URL_BY_TYPE`에 두 유형 없음 → `DEFAULT_PUSH_URL` |
| A2 | 응원 알림 80건의 `reference_id`는 응원 행 id다 | ✅ 맞음 | 80/80이 `cheers.id`와 일치. 코드 주석(push.ts:36)도 이미 경고 중 |
| A3 | (보고서에 없음) 운동 시작 알림의 `reference_id` | ➕ 확인 | 920/920이 `workout_sessions.id` — **세션 id라 바로 쓸 수 있다** |
| C1 | `useSyncExternalStore`에 구독이 없어 피드 안에서 다른 알림을 누르면 누락될 수 있다 | ⚠️ [추정] | 구독이 비어 있는 건 사실. 하지만 React는 다시 그릴 때마다 값을 새로 읽으므로 `router.push`로 페이지가 다시 그려지면 반영될 **가능성이 높다.** 개발 서버에서 재현 먼저 |
| C2 | 챌린지 모집 탭이 열려 있으면 알림 게시물이 안 보인다 | ✅ 맞음 | `feed/page.tsx`에서 고정 카드가 `tab === "feed"` 안쪽에만 있다. `tab` 상태는 주소가 바뀌어도 그대로 |
| C3 | 서비스워커가 이동 성공 여부를 확인하지 않는다 | ❌ **이미 고쳐짐** | `public/sw.js:51~89`가 `navigate()` 결과를 보고, 실패하면 `postMessage` → `service-worker-register.tsx`가 `router.push`. 보고서가 옛 코드를 봤다 |
| B1 | 응원과 좋아요를 잇는 서버 로직이 없다 | ✅ 맞음 | `send_cheer`는 `cheers`에만 쓴다. `reactions`를 건드리는 함수가 없다 |
| B2 | "응원이 피드에 반영되지 않는다" | ❌ **절반만 맞음** | 응원은 이미 완료 게시물에 **"🔥2 · 운동 중 응원 N"** 줄과 최근 응원으로 보인다(`comment-thread.tsx` `CheerTallyLine`, #28). 빠진 건 **하트 숫자**뿐이다 |
| B3 | 응원자·완료세션 73쌍 중 좋아요 없는 것 55건 | 🔸 근사 | 오늘 다시 세면 73쌍 중 좋아요 있음 21 → **없음 52건.** (보고서는 55) |
| B4 | "11/24 좋아요는 운동 완료 4분 후에 생겼다" | ❌ **확인 불가** | `reactions` 표에 **만든 시각 칸이 없다**(`id, session_id, user_id, reaction_type` 4칸뿐). 언제 눌렀는지·취소했는지 알 방법이 없다 |
| B5 | 좋아요 쓰기 권한은 완료된 세션만 허용 | ✅ 맞음 | `reactions_insert_crew` → `workout_session_crew_visible`이 `status='completed'` **그리고 크루**를 요구 |
| B6 | 같은 날 묶음 카드는 하트 켜짐을 대표 세션만 본다 | ✅ 맞음 | `feed-merge.ts:97` `myReactions: anchor.myReactions`. 숫자는 합산, 누른 사람 목록은 합집합 |
| R1 | 자동 좋아요가 포인트를 중복 지급할 위험 | ❌ **위험 없음** | `reactions`를 읽는 함수는 `get_session_actor_profiles` 하나뿐. 포인트·챌린지·배지와 무관 |
| R2 | 좋아요·응원 Realtime 미등록 | ✅ 맞음 | `supabase_realtime`에는 `notifications`만 있다 |

### 보고서가 놓친 함정 4개

1. **좋아요를 넣으면 알림이 자동으로 나간다.** `reactions`에 `reactions_notify` 트리거(`notify_reaction`)가 붙어 있다. 서버가 좋아요를 대신 만들면 운동을 끝낸 사람에게 "○○님이 내 운동에 반응했어요"가 응원자 수만큼 쏟아진다. 이미 응원 알림을 받은 사람이다.
2. **응원할 수 있는 사람 ≠ 좋아요 할 수 있는 사람.** `send_cheer`는 크루 **또는 같은 챌린지 참가자**(0095)를 허용한다. 좋아요는 **크루만**이다. 챌린지로만 엮인 사람에게 좋아요를 대신 만들어 주면, 본인은 볼 수도 없는 게시물에 좋아요가 박힌다. → **크루인 응원자만** 바꾼다.
3. **운동을 끝내는 길이 둘이다.** `complete_workout`·`complete_workout_v2` 두 함수가 `status='completed'`로 바꾼다(그 밖에 `set_workout_verification`·`mark_record_beaten`도 세션을 고친다). 한 함수에만 넣으면 형제를 놓친다(0045~0047 사고와 같은 꼴). → 함수가 아니라 **세션 상태가 바뀌는 순간(트리거)** 에 건다.
4. **하트 숫자가 이미 "사람 수"가 아니다.** `foldReactions`는 종류별 개수를 더한다 — 옛 🔥와 ❤️를 둘 다 누른 한 사람이 2로 센다. 묶음 카드는 여기에 세션별 합산까지 더해진다. 그래서 "숫자와 누른 사람 목록이 다르다"는 지금도 생길 수 있다.

---

## 2. 제1원칙 분석

### 문제의 본질
**사용자가 한 행동(응원·좋아요·댓글)은 하나의 사실이고, 그 사실을 가리키는 모든 화면(알림·피드 카드·하트·목록)이 같은 답을 내야 한다.**
알림은 "무슨 일이 있었나"를, 카드는 "그 결과가 어떻게 남았나"를 보여 줄 뿐이다.

### 성공 기준
- 알림을 누르면 **그 일이 일어난 곳**이 열린다(지금 상태 기준: 진행 중이면 진행 중 화면, 끝났으면 게시물)
- 하트 옆 숫자 = 하트를 누른 **사람 수** = 누른 사람 목록 길이
- 응원한 크루원은 운동이 끝난 뒤 그 게시물에 "좋아요한 사람"으로 남는다 (§6 결정 1)
- 사람이 지운 좋아요는 다시 살아나지 않는다

### 가정 점검

| 가정 | 따져 보기 | 판정 |
|---|---|---|
| 알림 주소는 알림을 **만들 때** 정해야 한다 | 운동 시작 알림은 10분 뒤 누르면 이미 끝난 운동일 수 있다. 주소는 "무엇"(세션)만 말하고, **어떻게 보일지는 누르는 순간 화면이 정한다** | 수정 |
| 응원 알림 `reference_id`를 세션 id로 바꿔야 한다 | 바꾸면 옛 80건과 새 행의 뜻이 갈린다(push.ts 주석이 경고하는 바로 그 함정). 응원 id는 "어느 응원"까지 정확히 가리키므로 **그대로 두고 읽을 때 세션을 찾는다.** 받는 사람(세션 주인)은 `cheers_select_related`로 그 행을 읽을 수 있다 | 버림 |
| 응원 중에 바로 좋아요를 넣는다 | 권한이 완료 세션만 허용하고, 진행 중 카드엔 하트가 없다 | 버림(보고서와 같음) |
| 응원 함수(`send_cheer`)에서 처리한다 | 응원 시점엔 게시물이 없다. 완료 시점이 맞다 | 버림 |
| Realtime 구독이 필요하다 | 크루가 한 자릿수다. 화면에 돌아올 때 다시 읽으면 충분하고, Realtime은 RLS 판정을 이벤트마다 더 돌린다 | **보류** — 앱 복귀 시 재조회로 시작 |
| 과거 52건을 복구해야 한다 | 좋아요 표에 시각·취소 기록이 없어 **"안 누른 것"과 "눌렀다 지운 것"을 구분할 수 없다** | 사용자 결정 (§6 결정 2) |

### 바닥 사실 (더 쪼갤 수 없는 것)
- 응원 행은 `cheers`(세션 id 포함), 좋아요 행은 `reactions`(세션·사람·종류 유일). 둘은 다른 표다
- 좋아요를 넣으면 `notify_reaction`이 알림을 만든다
- 좋아요를 볼·누를 수 있는 사람 = 완료된 공개 세션의 주인 또는 크루
- 운동 시작 알림 = 세션 id, 응원 알림 = 응원 id, 댓글·좋아요·기록갱신·레벨업 알림 = 세션 id
- 피드 고정 카드는 `?session=`을 읽고, 모집 탭이면 안 그려진다

### 추론 사슬
바닥 사실 → 주소는 "무엇"만(`?session=` / `?cheer=`) → 화면이 지금 상태로 갈래를 정한다 → 좋아요는 완료 순간 서버가 **크루 응원자만** · **알림 없이** · **한 번만** 만든다 → 카드는 숫자를 **사람 수**로 센다

---

## 3. 목표 동작

### 3-1. 알림을 누르면 가는 곳

| 알림 | 받는 사람 | 주소(알림이 정함) | 누르는 순간 화면이 정하는 갈래 |
|---|---|---|---|
| 운동 시작 `workout_started` | 크루원 | `/feed?session=<세션id>` | 아직 운동 중 → 피드 맨 위 **진행 중 줄에서 그 사람 응원 시트를 연다** · 끝났으면 → 그 게시물 고정 · 볼 수 없으면 → "지금은 볼 수 없는 운동이에요" |
| 응원 받음 `cheer_received` | 운동한 본인 | `/feed?cheer=<응원id>` | 응원 행에서 세션을 찾는다 → 아직 운동 중 → **`/record`(지금 하고 있는 운동 화면)로 보낸다** · 끝났으면 → 내 게시물 고정 + 댓글 펼침(응원 줄 보임) |
| 좋아요·댓글·기록갱신·레벨업 | 그대로 | `/feed?session=` (변경 없음) | 고정 카드. 댓글 알림은 지금처럼 댓글 펼침 |
| 챌린지 계열 | 그대로 | `/challenge?open=` (변경 없음) | 변경 없음 |

공통: 피드에 이미 있어도 **주소가 바뀌면 모집 탭 → 피드 탭으로 돌아오고**, 고정 카드는 새 대상을 불러오는 동안 "불러오는 중…"으로 바뀐다(옛 카드가 남지 않게).

### 3-2. 응원 → 좋아요

운동 세션이 `active → completed`로 바뀌는 **순간 한 번**:
- 그 세션에 응원(`cheer_type <> 'comment'`)을 보낸 사람 중
- 지금 **크루인** 사람(`is_crew_with` — 차단도 여기서 걸러진다)마다
- `reactions`에 `like` 1건, 이미 있으면 아무것도 안 함(`on conflict do nothing`, 유일 인덱스 `(session_id, user_id, reaction_type)`)
- 이렇게 만든 좋아요는 **알림을 만들지 않는다**
- 세션 공개 범위가 `group`이 아니면 안 만든다

한 번만 일어나므로 **나중에 사람이 지운 좋아요는 다시 생기지 않는다.**

---

## 4. 구현 단계

### Phase 1 — 알림 이동 (코드만, DB 변경 없음)

1. `src/lib/domain/push.ts`
   - `workout_started`를 `SESSION_DEEP_LINK_TYPES`에 넣고 `PUSH_URL_BY_TYPE.workout_started = "/feed"`
   - `cheer_received`는 **세션 집합에 넣지 않는다.** 새 분기: `referenceId`가 있으면 `/feed?cheer=<id>`, 없으면 `/feed`
   - push.ts의 ⚠️ 주석(“cheer_received를 넣지 마라”)은 **새 규칙으로 고쳐 쓴다** — 지우면 다음 사람이 다시 세션 집합에 넣는다
   - `src/lib/domain/push.test.ts`(있으면 확장, 없으면 신설): 두 유형 · `referenceId` 없음 · 다른 유형 회귀
2. `src/app/(tabs)/feed/page.tsx`
   - `?cheer=` 읽기 추가. `cheers`에서 `session_id`만 1건 조회 → 이후 `?session=`과 같은 흐름. 못 찾으면 "missing"
   - 대상 세션이 **진행 중**인지 판정: 고정 카드 조회가 비었을 때 진행 중 크루 목록(`useActiveCrewSessions`)에 그 세션이 있으면 → `StoryTray`에 `openSessionId`를 넘겨 시트를 연다. 내 세션(응원 알림)이면 `router.replace("/record")`
     - `StoryTray`에 `initialOpenSessionId` 같은 입력을 추가(지금은 내부 상태뿐)
   - 대상이 바뀌면 `setTab("feed")`, `setPinned(null)`
   - C1 재현: 개발 서버에서 피드 상태로 다른 알림을 눌러 보고, **안 바뀔 때만** 구독을 `popstate` + Next 내비게이션으로 바꾼다. 바뀌면 손대지 않는다(현재 설계 주석이 가진 이유를 존중)
3. 서비스워커는 **고치지 않는다**(C3 이미 처리됨). 단, 실기기 확인 항목은 §5에 남긴다

### Phase 2 — 응원 → 좋아요 (DB, 마이그레이션 `0153_cheer_to_like_on_complete.sql`) — §6 결정 1 후

번호는 시작 직전에 `origin/main`과 다른 작업 복사본의 마지막 번호를 다시 확인한다.

1. `alter table reactions add column source text not null default 'manual'` + `check (source in ('manual','cheer'))`
   - nullable 아님이지만 기본값이 있어 기존 행이 자동으로 `manual`이 된다 — 기존 행을 고치는 `update`가 아니다. [확인 필요] 이것이 §DB 마이그레이션 "멈춘다" 표에 걸리는지 실행 전에 다시 판단하고, 애매하면 승인받는다
   - 왜 칸을 늘리나: (a) 알림을 끄는 판정 근거 (b) 나중에 "자동 좋아요가 몇 개인가"를 셀 수 있어야 되돌릴 수 있다
2. `notify_reaction()`: 맨 앞에 `if new.source = 'cheer' then return new; end if;` — `create or replace`, 현행 정의는 스냅샷에서 복사
3. 새 함수 `convert_cheers_to_likes()` (security definer, `search_path=''`) + 트리거 `workout_sessions_cheer_likes`
   `AFTER UPDATE OF status ON workout_sessions FOR EACH ROW WHEN (old.status = 'active' and new.status = 'completed')`
   ```sql
   insert into public.reactions (session_id, user_id, reaction_type, source)
   select distinct new.id, c.sender_id, 'like', 'cheer'
     from public.cheers c
    where c.session_id = new.id
      and c.cheer_type <> 'comment'
      and c.sender_id <> new.user_id
      and new.visibility = 'group'
      and new.deleted_at is null
      and <크루 판정: is_crew_with는 auth.uid() 기준이라 그대로 못 쓴다 — 두 사람 기준 판정 함수가 있는지 확인, 없으면 crew_links + user_blocks로 직접>
   on conflict (session_id, user_id, reaction_type) do nothing;
   ```
   - ⚠️ `is_crew_with(x)`는 **로그인한 사람 기준**이다. 트리거 안의 `auth.uid()`는 운동을 끝낸 본인이므로 `is_crew_with(c.sender_id)`가 "주인과 응원자가 크루인가"와 같다. 단, 크론·관리자 경로로 완료되면 `auth.uid()`가 비어 판정이 전부 false가 된다 → 작성 시 형제 함수 정의를 보고 확정
   - 예외는 삼키고 `raise warning`(send_cheer의 포인트 블록과 같은 원칙: 좋아요가 안 생겨도 운동 완료는 성공해야 한다)
4. `pg_temp` 리허설: 같은 본문을 임시 표에 걸고 ① 응원 1회 ② 3회 ③ 비크루(챌린지만) ④ 이미 좋아요 ⑤ 비공개 세션 ⑥ completed → completed 재갱신 을 돌린다
5. MCP로 적용 → `pg_trigger`·`pg_get_functiondef`·`information_schema.columns`로 재조회 → `pnpm db:snapshot`
6. 새 회귀 스크립트 `scripts/cheer-like-check.mjs` (tier `accounts`): 위 6가지 + "자동 좋아요는 reaction_received 알림 0건" + "지운 뒤 재완료 경로 없음". `regression-baselines.json`에 `--record`

### Phase 3 — 카드 하트 맞추기 (코드만)

1. 숫자 = **사람 수**: `fetchReactions`가 이미 사람별로 모은다(`mine: Map<user, Set>`). 카드 숫자를 `likers.length`로 한다. 묶음 카드도 합집합 길이라 자동으로 맞는다
2. 묶음 카드의 "내가 눌렀나" = 묶인 세션 **어디든** 내가 누른 게 있으면 켜짐 (`feed-merge.ts`)
3. 묶음 카드에서 끌 때 = 묶인 세션 전부에서 내 반응 삭제. 켤 때 = 대표 세션에 `like` (지금 규칙 유지)
   - `ReactionBar`가 `sessionId` 하나가 아니라 "세션별 내 반응"을 받도록 바꾼다
4. `ReactionBar`의 내부 상태가 처음 값에 굳어 있다 → 부모 값이 바뀌면(재조회) 따라가게 한다(`key`에 서버 값 지문을 넣거나 props 변화 시 재설정)
5. 피드 재조회: 앱으로 돌아올 때(`visibilitychange` → visible) 첫 페이지를 다시 읽는다. 스크롤 위치·열린 댓글을 잃지 않게 **항목 교체(merge by sessionId)** 로 한다
6. Realtime은 넣지 않는다 (§2 가정 점검). 5번으로 부족하다는 증거가 생기면 그때

### Phase 4 — 과거 52건 (§6 결정 2 후, 승인 필수)

1. 미리보기 SQL로 52쌍을 닉네임·날짜와 함께 뽑아 사용자에게 보여 준다
2. 승인되면 `source='cheer'`로 insert(알림 안 나감 — Phase 2의 2번이 먼저 적용돼 있어야 한다). 포인트·알림 재발송 없음
3. 되돌리기 SQL을 같이 남긴다: `delete from reactions where source='cheer' and <그날 넣은 쌍>`
4. 순서: **Phase 2 적용 → Phase 4 실행.** 거꾸로 하면 52개 알림이 나간다

### Phase 5 — 확인과 배포

- 개발 서버 + **픽스처 A·B 두 브라우저**(크롬 A / 엣지 B) — 사회적 기능이라 필수
- `pnpm verify:regression` core + `cheer-points-check` + `rls-test` + 새 `cheer-like-check`
- lint · typecheck · test · build → `main` 반영 → 배포 승인 → 푸시 → 배포 → `/api/version` 대조

---

## 5. 완료 판정 체크리스트

| # | 확인 | 누가·어떻게 |
|---|---|---|
| 1 | B 운동 시작 → A가 알림 누름 → 피드에서 **B 응원 시트가 열린다** | A·B 화면 |
| 2 | B 운동 끝난 뒤 A가 같은 알림 누름 → **B 게시물이 고정**된다 | A 화면 |
| 3 | A 응원 → B(운동 중)가 알림 누름 → **B의 운동 화면(`/record`)** | B 화면 |
| 4 | B 완료 후 같은 응원 알림 → **B 게시물 고정 + 응원 줄 보임** | B 화면 |
| 5 | 댓글 알림 → 게시물 고정 + 댓글 펼침 (회귀) | 화면 |
| 6 | 피드의 **모집 탭**에 있을 때 알림 → 피드 탭으로 돌아와 게시물 보임 | 화면 |
| 7 | 피드에 있을 때 다른 게시물 알림 → 고정 카드가 **새 것으로 바뀐다** | 화면 |
| 8 | 응원 1회 후 완료 → 좋아요 1, 하트 숫자 1, 목록에 A | A·B 화면 + DB |
| 9 | 응원 3회 후 완료 → 좋아요 **1** | DB + 화면 |
| 10 | 자동 좋아요 때문에 B에게 "반응했어요" 알림이 **안 온다** | B 알림함 (부정 확인) |
| 11 | A가 하트를 끈 뒤 새로고침 → **꺼진 채** | A 화면 |
| 12 | 같은 날 2번 운동, 두 번째에만 응원 → 묶음 카드 하트 **켜짐**, 숫자 = 목록 수 | A 화면 |
| 13 | 챌린지로만 엮인 사람의 응원 → 좋아요 **안 생김** | 회귀 스크립트 |
| 14 | 응원 포인트·챌린지 점수 변화 없음 | `cheer-points-check`·회귀 |
| 15 | iPhone 홈 화면 앱: 잠금화면 푸시 누름 → 1·3번 목적지 | **사용자 실기기** (에이전트가 못 함) |

---

## 6. 사용자 결정이 필요한 것

**결정 1 — "운동 중 응원한 크루원은 운동이 끝나면 좋아요한 것으로 친다"를 규칙으로 정할까?**
- 지금까지 문서·설계에 이런 규칙은 없었다(저장소 검색 0건). 버그 수정이 아니라 **새 규칙**이다
- 하면: 하트 숫자가 응원한 사람만큼 올라간다. 응원자는 자기가 하트를 누르지 않았는데 켜진 하트를 보게 된다(끌 수 있다)
- 안 하면: 지금처럼 하트와 "운동 중 응원 N" 줄이 따로 보인다. Phase 1·3은 이것과 무관하게 진행 가능
- 추천: **한다.** 응원은 좋아요보다 강한 응원이므로 "응원했는데 하트는 0"이 더 어색하다

**결정 2 — 과거 52건도 좋아요로 채울까?**
- 좋아요 표에 시각·취소 기록이 없어서, 52건 중 **일부러 지운 것이 섞여 있어도 가려낼 수 없다**
- 하면: 과거 게시물 하트가 응원 기준으로 맞춰진다. 지웠던 사람의 좋아요가 되살아날 수 있다
- 안 하면: 오늘 이후 완료된 운동부터 맞는다. 과거 게시물은 지금 그대로
- 추천: **안 한다**(또는 최근 7일 9건만). 되살아난 좋아요는 "내가 지웠는데 왜 있지"라는 더 나쁜 경험이다

---

## 7. 손대지 않는 것

- `public/sw.js` (이미 이동 결과 확인)
- `send_cheer` · 응원 알림의 `reference_id` 뜻
- Realtime 등록
- `cheers` 표 구조
