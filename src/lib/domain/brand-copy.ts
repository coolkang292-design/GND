/**
 * GND 브랜드 진입 문구 — **사용자가 확정한 정확한 문자열** (2026-10-06).
 *
 * 출처: `어플 UI 이미지/Performance-Social-2026-10-06-Brand-Entry/copy.json`(Codex 제작)과
 * 그 `CLAUDE-적용지침.md`. 사용자가 마지막에 `더 나은 당신을` → `더 나은 나를`로 교정했다.
 *
 * ⚠️ 시안 이미지에서 글자를 베끼지 마라(OCR 금지 — 지침). 이 파일이 유일한 원천이다.
 * ⚠️ 문구를 사진에 굳히지 않는다. 시작 화면·온보딩이 이 문자열을 **실제 글자**로 그린다 —
 *    2026-10-06 이전 시작 화면은 글자가 박힌 통짜 이미지라 교정본을 반영할 수 없었다.
 */
export const BRAND_ENTRY_COPY = {
  wordmarkSub: "PERFORMANCE SOCIAL",
  slogan: ["BETTER", "PEOPLE", "HIGHER", "TOGETHER"],
  /** 마지막 줄만 라임 */
  headline: ["의지가 꺾인 날에도", "계속한 사람이", "결국 이긴다"],
  subcopy: ["혼자서도, 함께여서 더 멀리.", "친구들과의 기록이 더 나은 나를 만든다."],
} as const;

/**
 * 온보딩 첫 화면(제공자 버튼) 문구 — 같은 패키지 `copy.json`의 `onboarding`.
 * 시안 원본: `original-extracts/onboarding-original-approved.png`(지침 "온보딩: 1번 원본").
 * ⚠️ 버튼 글자는 `PROVIDER_META[p].short` + 이 접미사로 만든다 — 제공자 목록은 플래그가 정한다.
 */
export const ONBOARDING_COPY = {
  // ⚠️ 옛 제목·보조 문구(`지금 이 도전이 / 더 나은 나를 만든다`)는 2026-12-01에 지웠다 —
  //    첫 화면이 `LANDING_COPY`(아래) 랜딩으로 바뀌어 쓰는 곳이 없다.
  /** 챌린지 초대로 온 사람만 랜딩에서 카카오·구글을 본다(계정이 먼저다) */
  providerSuffix: "로 시작하기",
  haveAccount: "이미 계정이 있나요?",
  login: "로그인",
} as const;

/**
 * ── 온보딩 5단계 (2026-12-01 사용자 지시 "스텝을 다음 내용으로 재구성") ──────────
 *
 * 스토리: **관심 → 정체성 → 연결 → (경쟁) → 성장**. 앞 화면이 "친구와 경쟁"을 약속했으면
 * 다음 화면도 친구·챌린지를 말해야 한다 — 옛 흐름은 「시작하기」를 누르면 갑자기
 * "개노답 탈출 · 닉네임 · 캐릭터 고르기"(개인 육성 게임)로 바뀌어 다른 서비스처럼 보였다.
 *
 *   STEP 01 랜딩      친구한테 지기는 싫잖아.            (LANDING_COPY)
 *   STEP 02 닉네임    함께 도전할 당신을 소개해주세요.   (NICKNAME_STEP_COPY) — 1/2
 *   STEP 03 연결      누구와 함께 도전할까요?            (TOGETHER_STEP_COPY) — 2/2
 *   STEP 04 성장      운동할수록 또 다른 내가 성장한다.  (EVOLUTION_STEP_COPY) — 건너뛰기 가능
 *   그다음            STEP 03에서 고른 곳(기록·챌린지 둘러보기·챌린지 만들기)
 *
 * ⚠️ 사용자 결정(2026-12-01): ① 닉네임 먼저, 카카오·구글은 **필요할 때**(친구 초대) 연결
 *    ② 「챌린지 참여하기」는 챌린지 탭(공개 모집) ③ 캐릭터는 STEP 03 다음, 건너뛰기 가능
 *    ④ **가입 흐름에서는 '개노답' 표현을 쓰지 않는다** — 캐릭터 단계 이름(개노답→전설)은 그대로.
 */

/** STEP 01 — 처음 온 손님의 랜딩. 사진은 사용자가 고른 `땀과 웃음의 팀워크 순간.png` */
export const LANDING_COPY = {
  kicker: "혼자보다 강한 우리",
  /** 첫 줄만 흰색, 둘째 줄은 라임 */
  headline: ["혼자 하면 포기하지만,", "친구한테 지기는 싫잖아."],
  subcopy: "친구들과 30일 운동 챌린지에 도전하세요.",
  features: [
    { icon: "users", label: "함께 도전" },
    { icon: "trophy", label: "실시간 경쟁" },
    { icon: "growth", label: "나의 성장" },
  ],
  cta: "친구와 챌린지 시작하기",
  /** 오른쪽 위 슬로건을 시안처럼 세 줄로 */
  slogan: ["BETTER PEOPLE", "HIGHER", "TOGETHER"],
  scrollHint: "아래로 더 보기",
} as const;

/** STEP 02 — 소셜 정체성. 닉네임 하나만 받는다(캐릭터는 STEP 04로 옮겼다) */
export const NICKNAME_STEP_COPY = {
  title: ["함께 도전할", "당신을 소개해주세요."],
  sub: "친구들이 당신을 알아볼 수 있는 이름을 정해주세요.",
  note: "닉네임은 언제든 변경할 수 있어요.",
  next: "다음",
  /** 챌린지 초대로 온 사람은 이 버튼 하나로 가입·참가를 끝낸다 */
  joinChallenge: "챌린지 참가하기",
  /** 아직 카카오·구글이 없는 사람에게만 */
  linkLater: "카카오·구글 계정은 나중에 연결할 수 있어요.",
} as const;

/** STEP 03 — 핵심 서비스로 연결 */
export const TOGETHER_STEP_COPY = {
  title: ["누구와 함께", "도전할까요?"],
  invite: { title: "친구 초대하기", sub: "우리만의 챌린지 시작" },
  join: { title: "챌린지 참여하기", sub: "기존 챌린지에 합류" },
  solo: { title: "혼자 먼저 시작하기", sub: "나중에 친구를 초대하세요" },
  footer: "친구가 없어도 시작할 수 있어요.",
  /** 「친구 초대하기」를 골랐는데 카카오·구글이 없을 때 (0094) */
  needLink: "친구를 초대하려면 카카오·구글 연결이 필요해요. 연결해도 지금 정한 닉네임과 기록은 그대로예요.",
  linkSuffix: "로 연결하기",
} as const;

/** STEP 04 — 성장 시스템 소개. 캐릭터 고르기는 선택이다 */
export const EVOLUTION_STEP_COPY = {
  kicker: "YOUR EVOLUTION BEGINS",
  title: ["운동할수록", "또 다른 내가 성장한다."],
  sub: "오늘의 땀이 쌓일수록 당신의 캐릭터도 진화합니다.",
  choose: "나의 캐릭터 선택하기",
  /** 시작 체형 고르기 (2026-12-24) */
  body: "어느 체급으로 등판할까요?",
  confirm: "이 캐릭터로 시작하기",
  later: "나중에 선택하기",
  laterNote: "캐릭터는 내 정보에서 언제든 바꿀 수 있어요.",
} as const;

/**
 * 로그인 화면 문구 — `copy.json`의 `login`. 시안: `original-extracts/login-original-approved.png`
 * ⚠️ 제목·부제는 사용자가 2026-10-06에 새 시안으로 교정했다 — `돌아오셨군요!` → `돌아오셨군요`,
 *    `오늘도, 더 나은…` → `오늘도 더 나은…`(느낌표·쉼표 없음). `copy.json`보다 이쪽이 맞다.
 */
export const LOGIN_COPY = {
  heading: "돌아오셨군요",
  subcopy: "오늘도 더 나은 내가 되는 하루",
  providerSuffix: "로 계속하기",
  divider: "또는 이메일로 로그인",
  emailPlaceholder: "이메일을 입력하세요",
  passwordPlaceholder: "비밀번호를 입력하세요",
  primary: "로그인",
  signupLead: "처음이신가요?",
  signup: "회원가입하기",
} as const;
