import type { GoalType } from "@/lib/domain/goal-score";

export type Challenge = {
  id: string;
  group_id: string;
  name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;
  /**
   * 사진 인증한 운동만 집계 (0014).
   *
   * ⚠️ **"항상 true"가 아니다** (2026-08-31 정정). 옛 주석이 그렇게 적혀 있었고
   *    그 때문에 "구조상 false는 불가능"이라는 잘못된 판단이 한 번 나왔다.
   *    `create_challenge_room`은 `SECURITY DEFINER`라 `challenges_insert_member`
   *    정책의 `photo_required = true`를 지나가고, 시그니처가
   *    `p_photo_required boolean`이라 **false를 저장할 수 있다.**
   *    지금 운영 값이 전부 true인 것은 그렇게 만들어 왔을 뿐이다.
   */
  photo_required: boolean;
  status: "setup" | "active" | "ended" | "cancelled";
  /**
   * 점수·동점 규칙 버전 (0122). 1 = 기존, 2 = 기본 점수 우선 + 동점자 가산점.
   * ⚠️ 옵셔널이다 — 0122 적용 전 응답이나 옛 목에는 없다. 없으면 1로 취급한다
   *    (`isScoringV2`가 2일 때만 v2). 서버가 정하고 클라이언트는 바꿀 수 없다.
   */
  scoring_version?: number;
  /**
   * 개인전/단체전 (0156). ⚠️ 옵셔널이다 — 옛 목·0156 전 응답에는 없다. 없으면 개인전이다.
   * 단체전은 `create_team_challenge_room`으로만 만들어지고, 만든 뒤 바꿀 수 없다(트리거).
   */
  competition_mode?: "individual" | "team";
  /** 단체전 팀당 인원(2~5, MVP는 3). 개인전은 null */
  team_size?: number | null;
  /**
   * 챌린지 방식 (0166). 없으면 경쟁이다. together = 걷기·달리기 거리를 함께 모으는 방.
   * `create_together_challenge_room`으로만 만들어지고, 만든 뒤 바꿀 수 없다(쓰기 권한 없음).
   */
  goal_style?: "compete" | "together";
  /**
   * 기부형 챌린지 (0165). ⚠️ 옵셔널이다 — 옛 목에는 없다. `donation_enabled`가 참일 때만
   * 기부 화면이 나온다. 앱에서는 바꿀 수 없다(쓰기 권한 없음, SQL로만 켠다).
   */
  donation_enabled?: boolean;
  /** 1km당 기부금(원) */
  donation_per_km?: number;
  /** 함께 모을 거리(km) — 기부 상한이 아니다. null = 목표 없이 모은 거리만 보여 준다 (0168) */
  community_goal_km?: number | null;
  /**
   * 거리로 인정하는 가장 느린 페이스(1km당 초, 0172). null = 기준 없음.
   * 있으면 걷기와 더 느린 달리기는 거리에 넣지 않는다(`challenge-pace.ts`). 앱에서 바꿀 수 없다(SQL로만).
   */
  pace_limit_seconds?: number | null;
  /** 실제로 기부하는 사람 이름. null이면 이름 없이 표시 */
  donation_sponsor?: string | null;
  created_by: string;
  created_at: string;
  /**
   * 초대 코드 (0064). `create_challenge_room`이 **방을 만들 때 같이 넣어** 준다 —
   * 방을 만든 직후에는 `issue_challenge_invite_code`를 다시 부를 필요가 없다.
   *
   * ⚠️ `null`일 수 있다. 코드 유니크 충돌이 10번 난 폴백 경로에서 코드 없이 방만
   * 만들기 때문이다(RPC 주석: "방이 안 만들어지면 사용자는 아무것도 못 한다").
   * 그때는 `issue_challenge_invite_code`로 나중에 받는다.
   */
  invite_code: string | null;
  /**
   * 피드에서 참가자를 모집해도 되는가 (0085).
   *
   * ⚠️ "챌린지 내부가 공개"라는 뜻이 **아니다.** 모집 카드에 이름과 시작일만
   *    나가고, 참가는 `join_discoverable_challenge`가 따로 검사한다.
   *
   * ⚠️ 기본값 false다. 모든 챌린지에 `invite_code`가 있으므로 "코드가 있다 =
   *    공개"로 판단했다면 **비공개 챌린지가 전부 노출된다.**
   */
  discoverable: boolean;
  /**
   * 진행 중 실시간 랭킹(TOP 3) 공개 (0115, 2026-10-05 사용자 지시).
   * 기본 false — 진행 중엔 내 진행률만, 종료 후 시상대(옛 규칙 그대로).
   * true면 진행 중에도 **종합점수** 기준 순위를 보여 준다. setup 동안만 방장이 바꾼다
   * (서버 트리거 `guard_challenge_live_ranking`이 시작 후 변경을 막는다).
   */
  live_ranking: boolean;
  /**
   * 모집글 (0087). 피드 모집 카드에 이름 아래로 들어간다.
   *
   * ⚠️ DB CHECK가 150자다. 카드 한 장에 두세 줄로 들어가는 길이 — 길어지면
   *    가로 스크롤 한 줄이라는 전제가 깨진다.
   */
  recruit_note: string | null;
  /** 모집 사진 (0087). `avatars` 버킷 공개 URL */
  recruit_image_url: string | null;
};

export type UserGoal = {
  id: string;
  user_id: string;
  challenge_id: string;
  group_id: string;
  goal_type: GoalType;
  target_value: number;
  unit: string | null;
  planned_days: number;
  qualifier: number | null; // *_days: 하루 최소 종목 수
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  nickname: string;
  avatar_url: string | null; // 이모지 문자 또는 storage 경로
  weekly_goal: number;
  timezone: string;
  created_at: string;
  updated_at: string;
  /**
   * 한 줄 소개 (0085). DB CHECK가 120자.
   *
   * ⚠️ `profiles`의 SELECT 정책은 **넓히지 않았다.** 이 값이 남에게 보이는 길은
   *    `get_crew_member_profile`(본인/크루/같은 챌린지) 하나뿐이다 —
   *    이 테이블엔 `invite_code`와 `acquisition_*`가 같이 산다.
   */
  bio: string | null;
  /** DB CHECK: https:// 로 시작 + 200자. 도메인 검증은 `domain/profile-links.ts` */
  instagram_url: string | null;
  youtube_url: string | null;
  /** 캐릭터 외형 (0121). 기본 male. 이미지 경로만 바꾼다. */
  character_variant?: "male" | "female";
};

export type Group = {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  created_at: string;
};

export type GroupMember = {
  id: string;
  group_id: string;
  user_id: string;
  role: "owner" | "member";
  joined_at: string;
};

export type ExerciseType = "weight" | "bodyweight" | "cardio";

export type BodyPart =
  | "가슴"
  | "등"
  | "하체"
  | "어깨"
  | "팔"
  | "코어"
  | "유산소";

export type CatalogExercise = {
  id: string;
  name: string;
  body_part: BodyPart;
  exercise_type: ExerciseType;
  measure: "reps" | "time" | null; // 맨몸 횟수형/시간형 (그 외 null)
  is_custom: boolean;
  created_by: string | null; // null = 기본 시드
  created_at: string;
};

export type SessionStatus = "draft" | "active" | "completed" | "cancelled";

export type WorkoutSession = {
  id: string;
  user_id: string;
  group_id: string | null;
  workout_type: string | null;
  title: string | null;
  started_at: string | null; // RPC(서버시간)만 기록
  completed_at: string | null;
  duration_minutes: number | null;
  intensity: number | null;
  memo: string | null;
  visibility: "group" | "private";
  status: SessionStatus;
  deleted_at: string | null;
  verification_status: "none" | "photo_uploaded" | "camera_verified";
  verification_source: string | null;
  server_uploaded_at: string | null;
  client_captured_at: string | null;
  timezone: string;
  created_at: string;
  updated_at: string;
  // 0185 종료 안 누른 운동 닫기 — 서버만 쓴다
  auto_close_at?: string | null;
  auto_closed_at?: string | null;
  auto_close_confirmed_at?: string | null;
};

export type WorkoutExercise = {
  id: string;
  session_id: string;
  exercise_name: string;
  exercise_type: ExerciseType;
  measure: "reps" | "time" | null;
  sort_order: number;
  memo: string | null;
  previous_workout_exercise_id: string | null;
  created_at: string;
};

export type WorkoutSet = {
  id: string;
  workout_exercise_id: string;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  duration_seconds: number | null;
  distance_meters: number | null;
  is_completed: boolean;
  completed_at: string | null; // 트리거(서버시간)만 기록
};
