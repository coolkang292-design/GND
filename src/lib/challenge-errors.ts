import {
  PERMANENT_ACCOUNT_REQUIRED,
  permanentAccountMessage,
} from "@/lib/domain/account-gate";

/**
 * 챌린지 RPC 오류 → 사람 말 (2026-09-18에 `challenge/page.tsx`에서 옮겼다).
 *
 * 챌린지 탭이 목록·상세·만들기·목표 설정으로 나뉘면서 여러 컴포넌트가 같은 문구를
 * 써야 해졌다. 화면마다 따로 적으면 같은 오류가 곳마다 다르게 읽힌다.
 *
 * ⛔ 기본 화면에 **KPI·동의** 같은 내부 용어를 다시 쓰지 마라(목표 단순화 규칙).
 *    서버 코드(`kpi_incomplete`·`consent_incomplete`)는 그대로고 문구만 바꿨다.
 */
export function errorMessage(e: unknown): string {
  const msg =
    e instanceof Error
      ? e.message
      : typeof e === "object" &&
          e !== null &&
          "message" in e &&
          typeof e.message === "string"
        ? e.message
        : "알 수 없는 오류";
  // 0094: 익명 계정은 챌린지 방을 만들 수 없다. 다음 할 일까지 한 문장에 담는다.
  if (msg.includes(PERMANENT_ACCOUNT_REQUIRED)) {
    return permanentAccountMessage("challenge");
  }
  // 단체전 (0156·0157). ⚠️ `not_discoverable`보다 **먼저** 본다 — `team_not_discoverable`이
  //    그 문자열을 품고 있어서 순서가 바뀌면 "모집이 끝난 챌린지예요"로 잘못 읽힌다.
  const team = teamErrorMessage(msg);
  if (team) return team;
  if (msg.includes("invalid_goal_km")) return "함께 모을 거리는 1~100,000km 사이로 정해 주세요";
  if (msg.includes("kpi_incomplete")) {
    return `아직 목표를 정하지 않은 참가자가 있어요 (${msg.split(":")[1] ?? ""})`;
  }
  if (msg.includes("consent_incomplete")) {
    return `일찍 시작하려면 모두가 목표를 확인해야 해요 (${msg.split(":")[1] ?? ""})`;
  }
  if (msg.includes("not_ended_yet")) return "아직 종료일이 지나지 않았어요";
  // 0044: create_challenge_room이 challenges.group_id(not null)를 채워야 해서
  // 그룹 없는 사람은 여기서 막힌다. 0062부터 개인 그룹을 만들어 주므로 드물다.
  if (msg.includes("no_group_yet"))
    return "아직 땀짝이 없어요. 내 정보에서 땀짝을 추가해 주세요";
  if (msg.includes("already_joined")) return "이미 참가한 챌린지예요";
  if (msg.includes("invalid_invite_code")) return "링크가 올바르지 않아요";
  if (msg.includes("not_host")) return "방장만 할 수 있어요";
  if (msg.includes("not_invited")) return "초대받지 않은 챌린지예요";
  if (msg.includes("not_discoverable")) return "모집이 끝난 챌린지예요";
  if (msg.includes("invalid_status"))
    return "챌린지 상태가 맞지 않아요. 새로고침해 주세요";
  // 0044가 challenges_one_live 인덱스를 지웠으므로 그 오류는 더 이상 안 나온다.
  // 분기를 남겨두면 다음 사람이 개수 제한이 아직 있다고 오해한다.
  return `오류: ${msg}`;
}

/** 서버 코드 뒤의 `:값`을 꺼낸다 (`team_full:6` → "6") */
function codeValue(msg: string, code: string): string {
  const m = msg.match(new RegExp(`${code}:([0-9/]+)`));
  return m?.[1] ?? "";
}

/** 단체전 RPC·트리거 오류 → 사람 말. 단체전 코드가 아니면 null */
export function teamErrorMessage(msg: string): string | null {
  if (msg.includes("team_beta_only")) return "단체전은 아직 베타 참가자만 만들 수 있어요";
  if (msg.includes("invalid_team_size")) return "팀 인원은 2~5명 사이로 정해 주세요";
  if (msg.includes("team_full")) {
    const n = codeValue(msg, "team_full");
    return n ? `자리가 다 찼어요 (정원 ${n}명). 월요일 벤치만큼 인기네요.` : "자리가 다 찼어요. 월요일 벤치만큼 인기네요.";
  }
  if (msg.includes("team_not_found")) return "팀을 찾을 수 없어요. 새로고침해 주세요";
  if (msg.includes("team_roster_incomplete")) {
    return `아직 인원이 모자라요 (${codeValue(msg, "team_roster_incomplete")}명)`;
  }
  if (msg.includes("team_unassigned")) {
    return `아직 팀이 없는 사람이 ${codeValue(msg, "team_unassigned")}명 있어요`;
  }
  if (msg.includes("team_unbalanced")) return "두 팀 인원을 똑같이 맞춰 주세요";
  if (msg.includes("team_locked")) return "시작한 뒤에는 팀을 바꿀 수 없어요";
  if (msg.includes("invalid_team_name")) return "팀 이름은 1~20자로 적어 주세요";
  if (msg.includes("team_not_discoverable")) return "단체전은 공개 모집을 켤 수 없어요";
  if (msg.includes("team_mode_locked")) return "개인전/단체전은 만든 뒤 바꿀 수 없어요";
  if (msg.includes("not_team_challenge")) return "단체전이 아닌 챌린지예요";
  if (msg.includes("not_joined")) return "참가한 사람만 팀에 넣을 수 있어요";
  return null;
}

/**
 * invite_to_challenge의 오류 코드를 사람 말로. 닉네임 초대 시트와 빈 대결 대기실의 크루 바로 초대
 * (만들기 흐름, 2026-12-06)가 같이 쓴다 — `invite-sheet.tsx`에서 옮겼다.
 */
export function inviteError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes("already_invited")) return "이미 초대했거나 참가 중이에요";
  if (msg.includes("not_host")) return "방장만 초대할 수 있어요";
  if (msg.includes("self_invite")) return "본인은 초대할 수 없어요";
  if (msg.includes("target_not_found")) return "그 닉네임을 찾지 못했어요";
  if (msg.includes("invalid_status")) return "시작한 챌린지에는 초대할 수 없어요";
  return `초대 실패: ${msg}`;
}
