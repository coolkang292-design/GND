// @vitest-environment jsdom

/**
 * 목표 설정 흐름 (2026-09-18 목표 단순화).
 *
 * 옛 `setup-sheet.test.tsx`(ChallengeSetupSheet)를 대체한다. 옛 시트는 만들기와
 * 목표를 한 화면에서 받았고 `① 달성 · 80%`, `② 참여 · 20%`를 나눠 보여줬다.
 * 새 흐름은 **주 N회 하나**가 기본이고 세부 목표는 선택이다. 옛 테스트 중 여전히
 * 참인 불변식은 여기(목표)와 `create-challenge-flow.test.tsx`(만들기)로 옮겼다:
 *   · '인터벌' 명칭, '타바타' 부재            → 여기
 *   · 'KPI' 부재(제거 검증)                   → 여기 (더 넓게: 80%·20%·동의·종합점수)
 *   · 목표 개수 상한, 지난 목표 불러오기        → 여기 (상한은 세부 2개)
 *   · 경고문은 스크롤 밖·버튼 옆              → 여기와 만들기 둘 다
 *   · 달성·참여 세팅 분리                     → `challenge-simple-goal.test.ts`
 *     (세부 목표의 주간 값은 planned_days를 안 건드린다)
 *   · 시작일 하한·이름칸 포커스               → 만들기
 * 옛 "기간을 바꾸면 총 목표 재계산" 테스트들은 **의미가 없어졌다** — 새 흐름은
 * 기간을 묻지 않고, 저장할 때 주간 값 × 기간으로 한 번 계산한다(`buildGoalDrafts`).
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_DETAIL_GOALS } from "@/lib/domain/challenge-simple-goal";
import type { UserGoal } from "@/lib/types";

const mocks = vi.hoisted(() => ({ recordFunnelEvent: vi.fn() }));
vi.mock("@/lib/analytics-events", () => ({
  recordFunnelEvent: mocks.recordFunnelEvent,
}));

import { GoalSetupFlow } from "./goal-setup-flow";

afterEach(cleanup);
beforeEach(() => mocks.recordFunnelEvent.mockReset());

function goal(over: Partial<UserGoal>): UserGoal {
  return {
    id: `g-${over.goal_type}`,
    user_id: "me",
    challenge_id: "c1",
    group_id: "grp",
    goal_type: "workout_days",
    target_value: 12,
    unit: "일",
    planned_days: 3,
    qualifier: null,
    created_at: "2026-09-18T00:00:00Z",
    updated_at: "2026-09-18T00:00:00Z",
    ...over,
  };
}

function renderFlow(over: Partial<Parameters<typeof GoalSetupFlow>[0]> = {}) {
  const onSubmit = vi.fn();
  render(
    <GoalSetupFlow
      userId="me"
      challengeName="30일 아침 운동"
      startDate="2026-09-21"
      endDate="2026-10-18" // 28일
      todayKey="2026-09-18"
      photoRequired
      myGoals={[]}
      prevGoals={null}
      busy={false}
      onSubmit={onSubmit}
      onClose={vi.fn()}
      {...over}
    />,
  );
  return { onSubmit };
}

const cta = () => screen.getByRole("button", { name: "이 목표로 시작하기" });

describe("기본 목표 — 주 N회만으로 참여", () => {
  it("기간이 14일이면 주 3회 목표 시각화와 저장값 모두 6일이다", () => {
    const { onSubmit } = renderFlow({ endDate: "2026-10-04" });
    expect(screen.getByTestId("planned-total").textContent).toBe("6일");
    fireEvent.click(cta());
    expect(onSubmit).toHaveBeenCalledWith({
      goals: [{ type: "workout_days", target: 6, qualifier: null }],
      plannedDays: 3,
    });
  });

  it("주 3회가 기본으로 골라져 있고, 그대로 저장하면 workout_days 한 줄이다", () => {
    const { onSubmit } = renderFlow();
    expect(screen.getByRole("radio", { name: /주 3회/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(cta());
    expect(onSubmit).toHaveBeenCalledWith({
      goals: [{ type: "workout_days", target: 12, qualifier: null }],
      plannedDays: 3,
    });
  });

  it("주 4회를 고르면 4주 동안 16일이 목표다 — 사용자가 계산하지 않는다", () => {
    const { onSubmit } = renderFlow();
    expect(screen.getByTestId("planned-total").textContent).toBe("12일");
    fireEvent.click(screen.getByRole("radio", { name: /주 4회/ }));
    expect(screen.getByTestId("planned-total").textContent).toBe("16일");
    fireEvent.click(cta());
    expect(onSubmit).toHaveBeenCalledWith({
      goals: [{ type: "workout_days", target: 16, qualifier: null }],
      plannedDays: 4,
    });
  });

  it("직접 설정은 주 1~7회 사이만 된다", () => {
    const { onSubmit } = renderFlow();
    fireEvent.click(screen.getByRole("radio", { name: "직접 설정" }));
    const down = screen.getByRole("button", { name: "주 운동 횟수 줄이기" });
    for (let i = 0; i < 10; i++) fireEvent.click(down);
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[0][0].plannedDays).toBe(1);

    const up = screen.getByRole("button", { name: "주 운동 횟수 늘리기" });
    for (let i = 0; i < 10; i++) fireEvent.click(up);
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[1][0].plannedDays).toBe(7);
  });

  it("시작일을 알려준다 — 목표를 정하면 그날 자동으로 시작한다", () => {
    renderFlow();
    expect(screen.getByText(/9월 21일에 자동으로 시작해요/)).toBeTruthy();
  });

  it("방금 참가했으면 '참여 완료!'로 연다 (시안 ⑤)", () => {
    renderFlow({ justJoined: true });
    expect(screen.getByText("참여 완료!")).toBeTruthy();
    expect(screen.getByText(/좋은 선택이에요/)).toBeTruthy();
  });

  it("색종이는 낭독하지 않는다 — 읽을 것은 '참여 완료!' 한 줄이다", () => {
    renderFlow({ justJoined: true });
    const banner = screen.getByText("참여 완료!").closest("div");
    const confetti = banner?.querySelector('[aria-hidden="true"].pointer-events-none');
    expect(confetti).toBeTruthy();
    // ⚠️ 조각 위치는 고정이다. Math.random으로 뿌리면 리렌더마다 튀고
    //    서버·클라이언트 마크업이 갈려 hydration 경고가 난다.
    expect(confetti?.children.length).toBe(8);
  });

  it("참가하지 않았으면 축하가 없다", () => {
    renderFlow();
    expect(screen.queryByText("참여 완료!")).toBeNull();
  });

  it("목표 화면을 열었다는 퍼널 이벤트를 남긴다 (0109)", () => {
    renderFlow();
    expect(mocks.recordFunnelEvent).toHaveBeenCalledWith("challenge_goal_started", "me");
  });
});

describe("세부 목표 — 완전히 선택이다", () => {
  function addCardioDistance() {
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /유산소/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    // 거리가 첫 지표, 기본 주 10km
    expect(screen.getByRole("radio", { name: "거리" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
  }

  it("주 3회 + 유산소 거리(하루 3km · 주 3회) → 거리 36km + 유산소 주 3회 (D12)", () => {
    // 유산소는 **하루 기준**으로 열리고, "주 몇 회"를 같은 화면에서 받는다.
    // 처음 값은 기본 목표의 주 N회(3) — 하루 3km × 주 3회 × 4주 = 36km.
    // 그 횟수는 `cardio_days` 목표 한 줄로도 저장된다(사용자 결정 D12).
    const { onSubmit } = renderFlow();
    addCardioDistance();
    expect(screen.getByText("주 3회 운동")).toBeTruthy();
    // 목록과 '이번 주 합계'에 같은 이름이 한 번씩 보인다 (2026-11-17)
    expect(screen.getAllByText("유산소 거리").length).toBeGreaterThan(0);
    expect(screen.getAllByText("하루 3km · 주 3회").length).toBeGreaterThan(0);
    fireEvent.click(cta());
    expect(onSubmit).toHaveBeenCalledWith({
      goals: [
        { type: "workout_days", target: 12, qualifier: null },
        { type: "cardio_distance", target: 36, qualifier: null },
        { type: "cardio_days", target: 12, qualifier: 1 },
      ],
      plannedDays: 3,
    });
  });

  it("유산소 '주 몇 회'를 올리면 총량도 같이 오른다 (기본 목표는 그대로)", () => {
    const { onSubmit } = renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /유산소/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    fireEvent.click(screen.getByRole("button", { name: "주 횟수 늘리기" }));
    expect(screen.getByText("주 4회")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[0][0].goals).toEqual([
      { type: "workout_days", target: 12, qualifier: null }, // 기본은 주 3회 그대로
      { type: "cardio_distance", target: 48, qualifier: null }, // 하루 3km × 주 4회 × 4주
      { type: "cardio_days", target: 16, qualifier: 1 },
    ]);
  });

  it("⛔ 따로 고르는 '주간 횟수' 지표는 없다 — 사용자가 물렀다", () => {
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /유산소/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.queryByRole("radio", { name: "주간 횟수" })).toBeNull();
    expect(screen.getByRole("radio", { name: "거리" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "시간" })).toBeTruthy();
    // 대신 같은 화면에 "주 몇 회" 칸이 있다
    expect(screen.getByText("주 몇 회 할까요?")).toBeTruthy();
  });

  it("웨이트·맨몸에는 '주 몇 회' 칸이 없다 — 유산소 전용이다", () => {
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /웨이트/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.queryByText("주 몇 회 할까요?")).toBeNull();
  });

  it("유산소는 하루 기준으로 열리고, 주로 바꾸면 숫자도 같이 환산된다", () => {
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /유산소/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect((screen.getByLabelText("하루 목표") as HTMLInputElement).value).toBe("3");
    expect(screen.getByText(/주 3회면 한 주에 약 9km/)).toBeTruthy();
    // ⚠️ 단위만 바꿨는데 목표가 3배로 뛰면 안 된다 — 숫자를 같이 환산한다
    fireEvent.click(screen.getByRole("radio", { name: "주" }));
    expect((screen.getByLabelText("주간 목표") as HTMLInputElement).value).toBe("9");
  });

  it("⚠️ 일수형은 하루 기준을 못 고른다 — '하루에 몇 일'은 말이 안 된다", () => {
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /웨이트/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    fireEvent.click(screen.getByRole("radio", { name: "운동 일수" }));
    expect(screen.queryByRole("radiogroup", { name: "목표 기준 단위" })).toBeNull();
  });

  it("웨이트 총 운동량 — 주 12,000kg를 1회 기준으로도 알려준다", () => {
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /웨이트/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    fireEvent.click(screen.getByRole("radio", { name: "총 운동량" }));
    const field = screen.getByLabelText("주간 목표") as HTMLInputElement;
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "12000" } });
    fireEvent.blur(field);
    expect(screen.getByText(/주 3회 기준 1회 약 4,000kg/)).toBeTruthy();
  });

  it(`세부 목표는 ${MAX_DETAIL_GOALS}개까지 — 다 차면 추가 줄이 사라진다`, () => {
    renderFlow();
    addCardioDistance();
    for (const cat of ["웨이트", "맨몸운동"]) {
      fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
      fireEvent.click(screen.getByRole("radio", { name: new RegExp(cat) }));
      fireEvent.click(screen.getByRole("button", { name: "다음" }));
      fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    }
    expect(screen.queryByRole("button", { name: /세부 목표 추가/ })).toBeNull();
  });

  it("이미 쓴 지표는 다시 고를 수 없다 — 같은 지표 두 줄은 DB가 거부한다", () => {
    renderFlow();
    addCardioDistance();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /유산소/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect((screen.getByRole("radio", { name: "거리" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("radio", { name: "시간" }).getAttribute("aria-checked")).toBe("true");
  });

  it("세부 목표를 빼면 기본 목표만 남는다", () => {
    const { onSubmit } = renderFlow();
    addCardioDistance();
    fireEvent.click(screen.getByRole("button", { name: "유산소 거리 빼기" }));
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[0][0].goals).toEqual([
      { type: "workout_days", target: 12, qualifier: null },
    ]);
  });

  it("인터벌은 '인터벌'이라 부르고 값은 tabata_count다 — '타바타'는 없다", () => {
    const { onSubmit } = renderFlow();
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /인터벌/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getByRole("radio", { name: "인터벌 횟수" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("타바타");
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[0][0].goals[1].type).toBe("tabata_count");
  });
});

describe("편집 — 저장된 목표를 그대로 보여준다", () => {
  it("기본 주 4회 + 웨이트 총 운동량을 확인 화면으로 연다", () => {
    renderFlow({
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 16, planned_days: 4 }),
        goal({ goal_type: "volume", target_value: 48000, unit: "kg", planned_days: 4 }),
      ],
    });
    expect(screen.getByText("주 4회 운동")).toBeTruthy();
    // 목록과 '이번 주 합계'에 같은 이름이 한 번씩 보인다 (2026-11-17)
    expect(screen.getAllByText("웨이트 총 운동량").length).toBeGreaterThan(0);
    expect(screen.getAllByText("주 12,000kg").length).toBeGreaterThan(0);
  });

  it("옛 목표(workout_days 없음)도 버리지 않고 세부 목표로 보여준다", () => {
    const { onSubmit } = renderFlow({
      myGoals: [goal({ goal_type: "weight_days", target_value: 12, planned_days: 5, qualifier: 3 })],
    });
    // 목록과 '이번 주 합계'에 같은 이름이 한 번씩 보인다 (2026-11-17)
    expect(screen.getAllByText("웨이트 운동 일수").length).toBeGreaterThan(0);
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[0][0]).toEqual({
      goals: [
        { type: "workout_days", target: 20, qualifier: null },
        { type: "weight_days", target: 12, qualifier: 3 },
      ],
      plannedDays: 5,
    });
  });

  it(`지난 챌린지 목표를 불러올 수 있다 — 세부는 ${MAX_DETAIL_GOALS}개까지만, 그 사실을 말한다`, () => {
    const { onSubmit } = renderFlow({
      prevGoals: [
        goal({ goal_type: "weight_reps", target_value: 400, unit: "회", planned_days: 4 }),
        goal({ goal_type: "cardio_distance", target_value: 40, unit: "km", planned_days: 4 }),
        goal({ goal_type: "bodyweight_reps", target_value: 400, unit: "회", planned_days: 4 }),
        goal({ goal_type: "tabata_count", target_value: 12, unit: "회", planned_days: 4 }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /지난 챌린지 목표 불러오기/ }));
    // 말없이 버리면 "내 목표가 하나 사라졌다"가 된다
    expect(screen.getByRole("alert").textContent).toContain(`${MAX_DETAIL_GOALS}개만`);
    fireEvent.click(cta());
    expect(onSubmit.mock.calls[0][0].plannedDays).toBe(4);
    // 기본 1 + 세부 3
    expect(onSubmit.mock.calls[0][0].goals).toHaveLength(MAX_DETAIL_GOALS + 1);
  });

  it(`세부가 ${MAX_DETAIL_GOALS}개 이하면 그대로 불러온다 — 잘렸다고 말하지 않는다`, () => {
    renderFlow({
      prevGoals: [
        goal({ goal_type: "weight_reps", target_value: 400, unit: "회", planned_days: 4 }),
        goal({ goal_type: "cardio_distance", target_value: 40, unit: "km", planned_days: 4 }),
        goal({ goal_type: "bodyweight_reps", target_value: 400, unit: "회", planned_days: 4 }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /지난 챌린지 목표 불러오기/ }));
    expect(screen.getByRole("alert").textContent).toBe("지난 챌린지 목표를 불러왔어요");
  });
});

describe("없어진 것들 — 제거는 부정 확인이 증거다", () => {
  const BANNED = ["KPI", "80%", "20%", "종합점수", "동의", "계산식", "총량 직접 입력", "언제든지"];

  function allStepsText(): string {
    const texts: string[] = [];
    texts.push(document.body.textContent ?? "");
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    texts.push(document.body.textContent ?? "");
    fireEvent.click(screen.getByRole("radio", { name: /웨이트/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    texts.push(document.body.textContent ?? "");
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    texts.push(document.body.textContent ?? "");
    return texts.join("\n");
  }

  it("어느 단계에도 계산 용어·내부 용어가 없다", () => {
    renderFlow();
    const text = allStepsText();
    for (const w of BANNED) expect(text).not.toContain(w);
  });

  it("'시작 전까지 바꿀 수 있어요' — 시작하면 올리기만 된다(0090)", () => {
    renderFlow();
    expect(screen.getByText("시작 전까지 바꿀 수 있어요")).toBeTruthy();
  });

  it("사진 필수 챌린지는 사진 인증을 말한다 — 지우면 '3번 했는데 0회'가 된다", () => {
    renderFlow();
    expect(screen.getByText(/사진을 올린 운동만 세요/)).toBeTruthy();
  });

  it("사진 필수가 아니면 그 줄이 없다", () => {
    renderFlow({ photoRequired: false });
    expect(screen.queryByText(/사진을 올린 운동만 세요/)).toBeNull();
  });
});

describe("경고문은 버튼 옆, 스크롤 밖 (2026-08-17 옛 시트에서 옮긴 규칙)", () => {
  function triggerNotice() {
    renderFlow({
      prevGoals: [
        goal({ goal_type: "weight_reps", target_value: 400, unit: "회" }),
        goal({ goal_type: "cardio_distance", target_value: 40, unit: "km" }),
        goal({ goal_type: "bodyweight_reps", target_value: 400, unit: "회" }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /지난 챌린지 목표 불러오기/ }));
    return screen.getByRole("alert");
  }

  it("경고가 스크롤 영역 밖에 있다", () => {
    expect(triggerNotice().closest(".overflow-y-auto")).toBeNull();
  });

  it("경고와 대표 버튼이 같은 부모에 있다", () => {
    const notice = triggerNotice();
    const dialog = screen.getByRole("dialog");
    const button = within(dialog).getByRole("button", { name: "이 목표로 시작하기" });
    expect(notice.parentElement).toBe(button.parentElement);
  });
});

describe("진행 예시 — 시안 ④ (2026-09-18 추가)", () => {
  /** 시안대로 **확인 화면(④)에만** 있다. ①은 주 N회를 고르는 자리다. */
  function openReview(weekly: number) {
    renderFlow({
      myGoals: [
        goal({ goal_type: "workout_days", target_value: weekly * 4, planned_days: weekly }),
        goal({ goal_type: "cardio_distance", target_value: 40, unit: "km", planned_days: weekly }),
      ],
    });
  }

  it("확인 화면에 주 N회가 한 주로 보인다 — 주 3회면 2 / 3 완료", () => {
    openReview(3);
    expect(screen.getByText("진행 예시")).toBeTruthy();
    expect(screen.getByText("2 / 3 완료")).toBeTruthy();
  });

  it("세부 목표를 더해 확인 화면으로 와도 보인다", () => {
    renderFlow();
    expect(screen.queryByText("진행 예시")).toBeNull(); // ①에는 없다 (시안 그대로)
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    fireEvent.click(screen.getByRole("radio", { name: /유산소/ }));
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    expect(screen.getByText("2 / 3 완료")).toBeTruthy();
  });

  it("주 N회가 다르면 같이 달라진다", () => {
    openReview(4);
    expect(screen.getByText("3 / 4 완료")).toBeTruthy();
  });

  it("주 1회는 0 / 1이고 '한 번만 하면' — '더'가 붙으면 거짓말이다", () => {
    openReview(1);
    expect(screen.getByText("0 / 1 완료")).toBeTruthy();
    expect(screen.getByText("한 번만 하면 이번 주 목표 달성!")).toBeTruthy();
  });

  it("그 밖에는 '한 번만 더 하면'", () => {
    openReview(3);
    expect(screen.getByText("한 번만 더 하면 이번 주 목표 달성!")).toBeTruthy();
  });

  it("⚠️ 실적이 아니라 예시다 — 이번 챌린지 기록을 끌어오지 않는다", () => {
    // 여기는 목표를 **세우는** 자리라 이번 챌린지 기록이 아직 없다. 실적을 끌어오면
    // 시트가 저장 전에 네트워크를 한 번 더 때리고, 늦으면 카드가 빈 채로 깜빡인다.
    // 이 단언을 지우려면 그 조회를 어디서 할지부터 정하라.
    openReview(3);
    expect(screen.getByText("진행 예시")).toBeTruthy();
    expect(screen.queryByText(/이번 주 내 기록|내 진행률|지금까지/)).toBeNull();
  });

  it("동그라미는 스크린 리더가 읽지 않는다 — '2 / 3 완료'와 아래 한 줄이면 된다", () => {
    openReview(3);
    const card = screen.getByText("진행 예시").closest("section");
    expect(card?.querySelector("ul")?.getAttribute("aria-hidden")).toBe("true");
    // 요일 7칸이 아니라 내 주 N회만큼이다 (2026-11-17)
    expect(card?.querySelectorAll("li")).toHaveLength(3);
  });

  it("요일이 아니라 1회차·2회차·3회차로 보인다 — 아무 요일에나 해도 되는 목표다", () => {
    openReview(3);
    const card = screen.getByText("진행 예시").closest("section");
    const t = card?.textContent ?? "";
    expect(t).toContain("1회차");
    expect(t).toContain("3회차");
    for (const w of ["월", "화", "수", "목", "금", "토", "일"]) {
      expect(card?.querySelector("ul")?.textContent).not.toContain(w);
    }
  });

  it("내가 정한 세부 목표가 칸에 붙고 이번 주 합계로 보인다 (웨이트 운동일 주 2일)", () => {
    renderFlow({
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12, planned_days: 3 }),
        goal({ goal_type: "weight_days", target_value: 8, planned_days: 3, qualifier: 1 }),
      ],
    });
    const card = screen.getByText("진행 예시").closest("section");
    const slots = Array.from(card?.querySelectorAll("ul li") ?? []).map((li) => li.textContent);
    expect(slots).toHaveLength(3);
    expect(slots[0]).toContain("웨이트");
    expect(slots[1]).not.toContain("웨이트");
    expect(slots[2]).toContain("웨이트");
    const lines = screen.getByTestId("plan-preview-lines").textContent ?? "";
    expect(lines).toContain("이번 주 합계");
    expect(lines).toContain("주 2일");
  });

  it("세부 목표가 없으면 합계 줄이 없다", () => {
    renderFlow({ myGoals: [goal({ goal_type: "workout_days", target_value: 12, planned_days: 3 })] });
    expect(screen.queryByTestId("plan-preview-lines")).toBeNull();
  });
});

/**
 * 방장의 `챌린지 취소하기` (사용자 지시 2026-10-07, 버그 신고 5da574d7).
 * 관리(⚙) 시트 맨 아래에만 있어서 방장이 못 찾았다 — 시작 버튼 아래에 바로 보인다.
 */
describe("방장 챌린지 취소하기", () => {
  it("넘기면 시작 버튼 아래에 보이고, 누르면 부른다", () => {
    const onCancelChallenge = vi.fn();
    renderFlow({ onCancelChallenge });
    const cancel = screen.getByRole("button", { name: "챌린지 취소하기" });
    // 자동 시작 안내 줄 **뒤**에 있다 (사용자가 표시한 자리)
    const line = screen.getByText(/9월 21일에 자동으로 시작해요/);
    expect(line.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(cancel);
    expect(onCancelChallenge).toHaveBeenCalledTimes(1);
  });

  it("방장이 아니면(넘기지 않으면) 없다", () => {
    renderFlow();
    expect(screen.queryByRole("button", { name: "챌린지 취소하기" })).toBeNull();
  });

  it("세부 목표를 고르는 중에는 내지 않는다", () => {
    renderFlow({ onCancelChallenge: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: /세부 목표 추가/ }));
    expect(screen.queryByRole("button", { name: "이 목표로 시작하기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "챌린지 취소하기" })).toBeNull();
  });
});

describe("최종 확인 · 동의 (2026-11-11) — 규칙을 읽고 동의해야 참여가 끝난다", () => {
  const next = () => screen.getByRole("button", { name: "다음 · 점수 규칙 확인" });
  const join = () => screen.getByRole("button", { name: "동의하고 참여하기" });

  it("동의 단계를 켜면 확인 화면의 버튼이 '다음'으로 바뀌고, 눌러도 아직 저장되지 않는다", () => {
    const { onSubmit } = renderFlow({ requireConsent: true });
    fireEvent.click(next());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId("goal-consent-step")).toBeTruthy();
  });

  it("내가 정한 목표·점수 계산·목표 추가·동점·약속을 모두 보여 준다", () => {
    renderFlow({ requireConsent: true });
    fireEvent.click(next());
    const text = screen.getByTestId("goal-consent-step").textContent ?? "";
    expect(text).toContain("내가 정한 목표");
    expect(text).toContain("운동한 날"); // 기본 목표 한 줄
    expect(text).toContain("점수는 이렇게 계산돼요");
    expect(text).toContain("목표를 더 추가하면?");
    expect(text).toContain("점수가 같으면?");
    expect(text).toContain("공동 순위");
    expect(text).toContain("꼭 알아두세요");
  });

  it("동의 체크 전에는 참여 버튼이 잠겨 있고, 체크하면 consented와 함께 저장한다", () => {
    const { onSubmit } = renderFlow({ requireConsent: true });
    fireEvent.click(next());
    expect((join() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(join()); // 잠긴 버튼 — 아무 일도 없어야 한다 (부정 확인)
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect((join() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(join());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ consented: true });
  });

  it("뒤로 가면 목표 확인 화면으로 돌아오고, 다시 들어오면 동의는 풀려 있다", () => {
    renderFlow({ requireConsent: true });
    fireEvent.click(next());
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /뒤로/ }));
    fireEvent.click(next());
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });

  it("랭킹 v2 챌린지는 동점 순서를 '운동한 날 수 → 운동 횟수 → 운동 시간'으로 설명한다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 2 });
    fireEvent.click(next());
    const text = screen.getByTestId("goal-consent-step").textContent ?? "";
    expect(text).toContain("운동한 날 수");
    expect(text).toContain("운동 횟수");
    expect(text).toContain("운동 시간");
    expect(text.indexOf("운동한 날 수")).toBeLessThan(text.indexOf("운동 횟수"));
    expect(text).toContain("점수가 같을 때만");
    expect(text).toContain("3개 이상"); // v2는 목표 3개 이상이 시작 조건이다
  });

  it("기부 챌린지는 목표 1개로 끝까지 참가하고, '3개 이상'이라고 말하지 않는다 (0165)", () => {
    const { onSubmit } = renderFlow({ requireConsent: true, scoringVersion: 2, singleGoalOk: true });
    fireEvent.click(next());
    const text = screen.getByTestId("goal-consent-step").textContent ?? "";
    expect(text).toContain("시작 전까지는 목표를 바꿀 수 있어요");
    expect(text).not.toContain("3개 이상");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(join());
    expect(onSubmit.mock.calls[0][0].goals).toHaveLength(1);
  });

  it("옛 규칙(v1) 챌린지는 옛 동점 순서를 설명한다 — 진행 중인 경기에 새 규칙을 말하면 거짓이다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 1 });
    fireEvent.click(next());
    const text = screen.getByTestId("goal-consent-step").textContent ?? "";
    expect(text).toContain("달성 평균");
    expect(text).not.toContain("3개 이상");
  });

  it("동의 단계를 안 켜면(시작 후 목표 올리기) 예전처럼 바로 저장한다", () => {
    const { onSubmit } = renderFlow();
    fireEvent.click(cta());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].consented).toBeUndefined();
  });
});

describe("랭킹 v2 — 세부 목표 최소 개수", () => {
  it("minDetailGoals=2에서 세부 목표 1개면 시작 버튼이 잠기고 3개 이상 안내가 뜬다", () => {
    const { onSubmit } = renderFlow({
      minDetailGoals: 2,
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_days", target_value: 8, qualifier: 1 }),
      ],
    });
    const start = screen.getByRole("button", { name: /이 목표로 시작하기/ });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText(/3개 이상 설정해 주세요/).length).toBeGreaterThan(0);
    fireEvent.click(start);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("세부 목표 2개면 시작할 수 있다", () => {
    const two = renderFlow({
      minDetailGoals: 2,
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_days", target_value: 8, qualifier: 1 }),
        goal({ goal_type: "bodyweight_days", target_value: 8, qualifier: 1 }),
      ],
    });
    expect((screen.getByRole("button", { name: /이 목표로 시작하기/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /이 목표로 시작하기/ }));
    expect(two.onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("최종 확인 — 내 목표로는 이렇게 올라요 + 최신 규칙 (2026-11-17)", () => {
  const next = () => screen.getByRole("button", { name: "다음 · 점수 규칙 확인" });
  const text = () => screen.getByTestId("goal-consent-step").textContent ?? "";

  it("내 목표로 운동 한 번이 몇 점인지와 하루 평균을 숫자로 보여 준다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 2 });
    fireEvent.click(next());
    expect(text()).toContain("내 목표로는 이렇게 올라요");
    // 기본 목표 하나(운동한 날 12일): 80점 ÷ 12일 = +6.7점 · 하루 평균 100점 ÷ 12일 = +8.3점
    expect(screen.getByTestId("per-goal-points").textContent).toContain("+6.7점");
    expect(screen.getByTestId("per-day-points").textContent).toBe("+8.3점");
  });

  it("v2는 '진행 중에도 기본 점수 + 활동 점수 = 총점으로 순위'를 눈에 보이는 자리에서 말한다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 2 });
    fireEvent.click(next());
    const stages = screen.getByTestId("consent-stages").textContent ?? "";
    expect(stages).toContain("진행 중·최종");
    expect(stages).toContain("활동 점수");
    expect(stages).toContain("총점");
    expect(stages).toContain("109점");
    expect(screen.getByTestId("consent-score-tiles").textContent).toContain("80점");
    expect(screen.getByTestId("consent-score-tiles").textContent).toContain("20점");
    // 2026-12-05: 규칙 타일·순위 안내는 '점수 규칙 자세히 보기' 안에 접혀 있다 — 맨 위 큰 숫자가 먼저다
    const rules = screen.getByTestId("consent-rules-details");
    expect(rules.tagName).toBe("DETAILS");
    expect((rules as HTMLDetailsElement).open).toBe(false);
    expect(rules.contains(screen.getByTestId("consent-stages"))).toBe(true);
    expect(rules.contains(screen.getByTestId("consent-score-tiles"))).toBe(true);
    // 옛 안내는 사라졌다
    expect(stages).not.toContain("최종 발표 때만");
    expect(stages).not.toContain("기본 점수로 순위를 매겨요");
  });

  it("옛 규칙(v1)은 활동 점수를 말하지 않는다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 1 });
    fireEvent.click(next());
    expect(screen.getByTestId("consent-stages").textContent).not.toContain("활동 점수");
    expect(text()).not.toContain("계속 +");
  });

  it("목표 입력 단계에는 이 설명이 없다 — 계산 설명은 마지막 단계에만 (기존 규칙)", () => {
    renderFlow({ requireConsent: true, scoringVersion: 2 });
    const before = document.body.textContent ?? "";
    expect(before).not.toContain("내 목표로는 이렇게 올라요");
    expect(before).not.toContain("활동 점수");
  });
});

/**
 * 2026-12-05 사용자 요청 — "내 목표를 다 채우면 몇 점·보너스 몇 점인지 처음 보는 사람도 바로 알게,
 * 목표를 추가하면 몇 점이 더 되는지 예시를 주고 '목표 추가하러 가기'로 바로 추가하게".
 * 계획서: docs/superpowers/plans/2026-12-05-challenge-score-preview-battle-experience.md
 */
describe("점수 미리보기 + 추천 목표 (2026-12-05)", () => {
  const next = () => screen.getByRole("button", { name: "다음 · 점수 규칙 확인" });
  const addRec = () => screen.getByRole("button", { name: "이 목표 추가하러 가기" });
  const v2Two = [
    goal({ goal_type: "workout_days", target_value: 12 }),
    goal({ goal_type: "weight_days", target_value: 12, qualifier: 1 }),
    goal({ goal_type: "cardio_time", target_value: 360 }),
    goal({ goal_type: "cardio_days", target_value: 12, qualifier: 1 }),
  ];

  it("형 화면(기본 1 + 세부 2 + 자동 1)은 맨 위에 '모두 달성하면 109점'과 80 · 20 · +9를 보여 준다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 2, minDetailGoals: 2, myGoals: v2Two });
    fireEvent.click(next());
    expect(screen.getByTestId("preview-base-total").textContent).toBe("109");
    const parts = screen.getByTestId("preview-parts").textContent ?? "";
    expect(parts).toContain("80");
    expect(parts).toContain("20");
    expect(parts).toContain("+9");
    expect(screen.getByTestId("consent-goal-count").textContent).toContain("기본 1개 + 세부 2개 · 자동 연동 1개");
    // 줄마다 20점 × 4 = 80점
    expect(screen.getAllByTestId("goal-row-points").map((n) => n.textContent)).toEqual([
      "다 채우면 20점",
      "다 채우면 20점",
      "다 채우면 20점",
      "다 채우면 20점",
    ]);
    expect(screen.getByText("자동 연동")).toBeTruthy();
  });

  it("v2는 보너스가 이미 최대라 '목표 추가 +3점'을 보이지 않고, 대신 '하루 더 운동 +2.5점'을 보여 준다", () => {
    renderFlow({ requireConsent: true, scoringVersion: 2, minDetailGoals: 2, myGoals: v2Two });
    fireEvent.click(next());
    expect(screen.getByTestId("consent-bonus-status").textContent).toContain("보너스 최대 +9점");
    expect(screen.queryByTestId("goal-recommendation")).toBeNull(); // 부정 확인 — 거짓 +3점 카드가 없다
    expect(screen.getByTestId("consent-extra-day").textContent).toContain("+2.5점");
    // 더 걸고 못 채우면 내려간다는 위험을 내 숫자로
    expect(screen.getByTestId("consent-miss-example").textContent).toBe("못 채우면 109점 → 93점");
    expect(screen.getByTestId("goal-consent-step").textContent).toContain("+0점");
  });

  it("v2에서 목표가 모자라면 목표 확인 화면에 '1개 더 필요해요' 추천 카드가 뜨고, 점수 차이를 실제로 보여 준다", () => {
    renderFlow({
      requireConsent: true,
      scoringVersion: 2,
      minDetailGoals: 2,
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_reps", target_value: 400 }),
      ],
    });
    const card = screen.getByTestId("goal-recommendation");
    expect(card.textContent).toContain("참여하려면 목표가 1개 더 필요해요");
    expect(card.textContent).toContain("웨이트 운동 일수");
    expect(screen.getByTestId("goal-recommendation-compare").textContent).toBe("다 채우면 106점 → 109점");
    expect(screen.getByTestId("goal-recommendation-delta").textContent).toBe("+3점");
  });

  it("'이 목표 추가하러 가기' → 값이 채워진 설정 화면 → 추가하면 목록에 들어가고 참여 버튼이 풀린다 (그 전엔 저장 안 됨)", () => {
    const { onSubmit } = renderFlow({
      requireConsent: true,
      scoringVersion: 2,
      minDetailGoals: 2,
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_reps", target_value: 400 }),
      ],
    });
    expect((next() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(addRec());
    expect(onSubmit).not.toHaveBeenCalled();
    // 설정 화면 — 웨이트 · 운동 일수가 골라져 있다
    expect(screen.getByRole("radio", { name: "운동 일수" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    expect(screen.getByRole("list", { name: "세부 목표" }).textContent).toContain("웨이트 운동 일수");
    expect((next() as HTMLButtonElement).disabled).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("세부 목표가 0개라 첫 화면(기본 목표)에 머무는 사람도 추천 카드를 본다 — 뒤로 가면 첫 화면으로 돌아온다", () => {
    // 2026-12-05 화면 확인에서 잡음: 목표 확인 화면에만 카드가 있어서, 처음 정하는 사람은 한 번도 못 봤다
    const { onSubmit } = renderFlow({
      requireConsent: true,
      scoringVersion: 2,
      minDetailGoals: 2,
      myGoals: [goal({ goal_type: "workout_days", target_value: 12 })],
    });
    expect(screen.getByText(/주 몇 번 운동할까요/)).toBeTruthy();
    const card = screen.getByTestId("goal-recommendation");
    expect(card.textContent).toContain("참여하려면 목표가 2개 더 필요해요");
    expect(screen.getByTestId("goal-recommendation-compare").textContent).toBe("다 채우면 103점 → 106점");
    expect(screen.getByTestId("goal-recommendation-delta").textContent).toBe("+3점");
    fireEvent.click(addRec());
    expect(screen.getByRole("radio", { name: "운동 일수" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /뒤로/ }));
    expect(screen.getByText(/주 몇 번 운동할까요/)).toBeTruthy();
    expect(screen.queryByRole("list", { name: "세부 목표" })).toBeNull(); // 아무것도 안 들어갔다
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("추천 설정 화면에서 뒤로 가면 아무것도 추가되지 않고 목표 확인 화면으로 돌아온다", () => {
    renderFlow({
      minDetailGoals: 2,
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_reps", target_value: 400 }),
      ],
    });
    fireEvent.click(addRec());
    fireEvent.click(screen.getByRole("button", { name: /뒤로/ }));
    expect(screen.getByText("내 목표 확인")).toBeTruthy();
    expect(screen.getByRole("list", { name: "세부 목표" }).querySelectorAll("li")).toHaveLength(1);
  });

  it("보너스가 덜 찬 옛 규칙(v1) 최종 확인에서 추천을 누르면 동의가 풀리고, 다시 보면 점수가 오른다", () => {
    renderFlow({
      requireConsent: true,
      scoringVersion: 1,
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_reps", target_value: 400 }),
      ],
    });
    // v1 목표 확인 화면에서도 점수가 실제로 오르는 경우엔 권한다
    expect(screen.getByTestId("goal-recommendation").textContent).toContain("목표 하나 더 추가해 볼까요?");
    fireEvent.click(next());
    expect(screen.getByTestId("preview-base-total").textContent).toBe("106");
    expect(screen.queryByTestId("consent-extra-day")).toBeNull(); // v1에는 활동 점수가 없다
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(addRec());
    fireEvent.click(screen.getByRole("button", { name: "목표 추가하기" }));
    fireEvent.click(next());
    expect(screen.getByTestId("preview-base-total").textContent).toBe("109");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });

  it("세부 목표 칸이 다 차면 추천 카드가 없다", () => {
    renderFlow({
      myGoals: [
        goal({ goal_type: "workout_days", target_value: 12 }),
        goal({ goal_type: "weight_days", target_value: 8, qualifier: 1 }),
        goal({ goal_type: "bodyweight_days", target_value: 8, qualifier: 1 }),
        goal({ goal_type: "tabata_count", target_value: 4 }),
      ],
    });
    expect(screen.queryByTestId("goal-recommendation")).toBeNull();
  });
});
