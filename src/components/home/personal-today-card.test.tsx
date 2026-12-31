// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PersonalTodayCard,
  PersonalTodayCardSkeleton,
} from "./personal-today-card";
import { AT_RISK_MESSAGES, dailyMessage } from "@/lib/domain/streak-messages";
import { MAX_DAILY_WORKOUT_XP_NOW } from "@/lib/domain/xp";
import type { ProgressSummary } from "@/lib/progression";

afterEach(cleanup);

/**
 * 기준 시각 — **2026-08-21(금) 12:00 KST**. 주 한가운데라 하루씩 거슬러도 같은
 * 주(월~일) 안에 머문다(`weekly-stats.test.tsx`가 월요일에 깨진 사고 참조).
 *
 * ⚠️ 카드는 `now`를 **prop으로 받는다** — 여기서 `vi.useFakeTimers()`가 필요 없다.
 * 홈이 한 번 만든 시각을 내려보내야 헤더·내 카드·크루 행이 같은 "오늘"을 쓴다.
 */
const NOW = new Date("2026-08-21T03:00:00Z");
/** 2026-08-20(목) 12:00 KST — 어제 하루 운동 */
const YESTERDAY = new Date("2026-08-20T03:00:00Z");
/** 2026-08-21(금) 10:00 KST — 오늘 이미 운동한 상태 */
const TODAY = new Date("2026-08-21T01:00:00Z");
/** 2026-08-10(월) — 3일 유예(`STREAK_EXPIRY_DAYS`)를 넘겨 **이미 소멸**한 기록 */
const LONG_AGO = new Date("2026-08-10T03:00:00Z");

/** 640 XP = Lv.4(개노답). 다음 레벨까지 남은 XP가 0이 아니라 진행바가 보인다. */
const SUMMARY: ProgressSummary = {
  totalXp: 640,
  currentLevel: 4,
  currentStage: 0,
  stageName: "개노답",
  characterPath: "/characters/char-04.png",
  characterVariant: "male",
  nextLevelRequiredXp: 800,
  xpToNextLevel: 160,
  levelProgressPercent: 60,
  streakShieldCount: 0,
  hasReceivedTodayWorkoutXp: false,
};

function renderCard(
  overrides: Partial<Parameters<typeof PersonalTodayCard>[0]> = {},
) {
  const props = {
    profile: { nickname: "dev-테스터A", avatarUrl: null as string | null },
    summary: SUMMARY,
    completedAts: [YESTERDAY],
    weeklyGoal: 5 as number | null,
    status: "idle" as const,
    badgeCount: 9 as number | null,
    // 오늘 숫자 세 칸 — 기본은 "오늘 아직 안 했다"(0이 사실인 상태)
    todayTotals: {
      sessionCount: 0,
      minutes: null,
      setCount: 0,
      weightVolumeKg: 0,
    } as Parameters<typeof PersonalTodayCard>[0]["todayTotals"],
    onOpenProfile: vi.fn(),
    now: NOW,
    ...overrides,
  };
  render(<PersonalTodayCard {...props} />);
  return props;
}

describe("PersonalTodayCard — 승인된 지표만 그린다", () => {
  /** 2026-10-05 Performance Social 홈 시안 — 인사말 · 이번 주 운동 · 오늘 숫자 세 칸 */
  it("인사말·이번 주 목표·연속·배지·오늘 숫자를 그린다", () => {
    renderCard();
    expect(screen.getByText("dev-테스터A").parentElement?.textContent).toMatch(/, dev-테스터A님$/);
    expect(screen.getByText("이번 주 운동")).toBeTruthy();
    expect(screen.getByLabelText("이번 주 1일 완료")).toBeTruthy();
    expect(screen.getByText("주간 목표 5일 · 4일 남음")).toBeTruthy();
    expect(screen.getByRole("group", { name: "연속 1일 스트릭" })).toBeTruthy();
    expect(screen.getByText("배지")).toBeTruthy();
    expect(screen.getByText("9")).toBeTruthy();
    expect(screen.getByText("오늘 운동 시간")).toBeTruthy();
    expect(screen.getByText("오늘 총 세트")).toBeTruthy();
    expect(screen.getByText("오늘 총 볼륨")).toBeTruthy();
  });

  it("같은 날 두 번 운동해도 이번 주 1일이다 — 분자는 고유 운동일", () => {
    const morning = new Date("2026-08-20T00:00:00Z");
    renderCard({ completedAts: [morning, YESTERDAY] });
    expect(screen.getByLabelText("이번 주 1일 완료")).toBeTruthy();
  });

  it("목표를 넘겨도 숫자는 실제값이다", () => {
    const days = [17, 18, 19, 20].map(
      (d) => new Date(`2026-08-${d}T03:00:00Z`),
    );
    renderCard({ completedAts: [...days, TODAY], weeklyGoal: 3, status: "done" });
    expect(screen.getByLabelText("이번 주 5일 완료")).toBeTruthy();
    expect(screen.getByText("주간 목표 3일 · 달성")).toBeTruthy();
  });

  it("세션 조회가 실패하면 0일로 위장하지 않고 다시 시도를 낸다", () => {
    const onRetryWeek = vi.fn();
    renderCard({ completedAts: [], weekLoadError: true, onRetryWeek });
    expect(screen.getByText("이번 주 기록을 불러오지 못했어요")).toBeTruthy();
    expect(screen.queryByLabelText(/이번 주 0/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetryWeek).toHaveBeenCalledTimes(1);
  });

  /**
   * ⚠️ **부정 확인.** `크루 2명 중 1명 완료 · 나는 아직` 한 줄이 2026-08-21에
   * 사용자 지시로 지워졌다 — 완료 인원은 크루 카드 헤더 칩이, 내 상태는 위
   * `운동 전` 알약이 이미 말한다. 되살리면 화면이 같은 말을 두 번 한다.
   */
  it("땀짝 완료 인원을 다시 문장으로 적지 않는다", () => {
    const { container } = render(
      <PersonalTodayCard
        profile={{ nickname: "dev-테스터A", avatarUrl: null }}
        summary={SUMMARY}
        completedAts={[YESTERDAY]}
        weeklyGoal={5}
        status="idle"
        badgeCount={9}
        onOpenProfile={() => {}}
        now={NOW}
      />,
    );
    expect(container.textContent).not.toMatch(/땀짝 \d+명 중/);
    expect(container.textContent).not.toContain("나는 아직");
    expect(container.textContent).not.toContain("땀짝 현황을 불러오는 중");
  });

  /**
   * ⚠️ **부정 확인이 이 카드의 절반이다.**
   *
   * 배지 타일은 2026-08-21 설계 검토에서 한 번 빠졌다가, 같은 날 사용자가 목업을
   * 보고 **되살리라고 지시했다**(보완 기준 1 철회). 되살린 것은 배지 **개수 한 칸**
   * 뿐이다 — 옛 홈 행의 배지 썸네일 줄·누적 운동 횟수·누적 시간·목표 달성률은
   * 그대로 빠져 있어야 한다. 셋 중 하나라도 돌아오면 330px 목표가 깨진다.
   */
  it("배지 개수는 그리되 달성률·누적 수치·썸네일은 그리지 않는다", () => {
    const { container } = render(
      <PersonalTodayCard
        profile={{ nickname: "dev-테스터A", avatarUrl: null }}
        summary={SUMMARY}
        completedAts={[YESTERDAY]}
        weeklyGoal={5}
        status="idle"
        badgeCount={9}
        onOpenProfile={() => {}}
        now={NOW}
      />,
    );
    expect(screen.getByText("배지")).toBeTruthy();
    expect(screen.queryByText("목표 달성률")).toBeNull();
    expect(container.textContent).not.toContain("🏅");
    expect(container.querySelectorAll('img[src*="/badges/"]')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/\d+회/); // 누적 운동 횟수
    expect(container.textContent).not.toMatch(/\d+시간/); // 누적 운동 시간
  });

  /**
   * ⚠️ **`null`과 `0`을 구별한다** — "아직 안 왔다/실패했다"와 "정말 0개"는 다른
   * 화면이다(`FriendRow.badgeCount`가 같은 규약). 조회가 늦다고 `0개`로 속이면
   * 도착하는 순간 숫자가 튀어 배지가 생긴 것처럼 읽힌다.
   */
  it("배지 수를 못 받으면 0으로 속이지 않는다", () => {
    renderCard({ badgeCount: null });
    // 배지 알약 안만 본다 — 오늘 숫자 칸에도 0이 있다(오늘 아직 안 했다)
    const chip = screen.getByText("배지").parentElement!;
    expect(chip.textContent).toBe("배지—");
  });

  it("배지가 정말 0개면 0을 적는다", () => {
    renderCard({ badgeCount: 0 });
    const chip = screen.getByText("배지").parentElement!;
    expect(chip.textContent).toBe("배지0");
  });

  it("레벨 진행을 단계명·레벨·진행바·남은 XP로 적는다", () => {
    const { container } = render(
      <PersonalTodayCard
        profile={{ nickname: "dev-테스터A", avatarUrl: null }}
        summary={SUMMARY}
        completedAts={[YESTERDAY]}
        weeklyGoal={5}
        status="idle"
        badgeCount={9}
        onOpenProfile={() => {}}
        now={NOW}
      />,
    );
    // ⚠️ 단계명이 앞, 레벨이 뒤 — 크루 행과 같은 표기다(2026-08-08 사용자 지시)
    expect(screen.getByText("개노답 Lv.4")).toBeTruthy();
    expect(screen.getByText("다음 레벨까지 160 XP")).toBeTruthy();
    const bar = container.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("60");
  });

  it("최고 레벨이면 남은 XP 대신 그렇게 말한다", () => {
    renderCard({
      summary: {
        ...SUMMARY,
        nextLevelRequiredXp: null,
        xpToNextLevel: 0,
        levelProgressPercent: 100,
      },
    });
    expect(screen.getByText("최고 레벨 달성")).toBeTruthy();
    expect(screen.queryByText(/다음 레벨까지/)).toBeNull();
  });
});

describe("PersonalTodayCard — 상태별 주 행동", () => {
  it("운동 전에는 XP를 약속하는 링크다", () => {
    renderCard();
    const cta = screen.getByRole("link", {
      name: `오늘 운동하고 +${MAX_DAILY_WORKOUT_XP_NOW} XP`,
    });
    expect(cta.getAttribute("href")).toBe("/record");
    expect(screen.getByText("운동 전")).toBeTruthy();
  });

  it("운동 중에는 이어가기 링크다", () => {
    renderCard({ status: "active" });
    const cta = screen.getByRole("link", { name: "운동 이어가기" });
    expect(cta.getAttribute("href")).toBe("/record");
    expect(screen.getByText("운동 중")).toBeTruthy();
  });

  /**
   * ⚠️ **완료 뒤에는 링크가 아니다** (설계 §6.2, 사용자 확정 9번 요구).
   * 오늘 마친 사람에게 다음 운동을 재촉하지 않는다 — 같은 면적을 칭찬에 쓴다.
   * 문구만 바꾸고 `<Link>`로 그리면 이 결정이 화면에서 사라지므로 링크의
   * **부재**를 함께 단언한다.
   */
  it("완료 뒤에는 누를 수 없는 칭찬 배너로 바뀐다", () => {
    renderCard({ status: "done" });
    expect(screen.getByRole("status").textContent).toContain(
      "오늘 운동 완료! 오늘도 해냈어요",
    );
    expect(screen.queryByRole("link", { name: /오늘 운동 완료/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /오늘 운동하고/ })).toBeNull();
    expect(screen.getByText("오늘 완료")).toBeTruthy();
  });

  it("완료 배너에 스트릭·주간 숫자를 다시 적지 않는다 — 위 지표가 이미 말한다", () => {
    renderCard({ status: "done" });
    const banner = screen.getByRole("status");
    expect(banner.textContent).not.toMatch(/\d/);
  });
});

describe("PersonalTodayCard — 주간 목표가 없을 때", () => {
  /**
   * ⚠️ `0%`로 채우지 않는다 (설계 §9). 목표를 안 정했을 뿐인데 실패한 것처럼
   * 읽힌다 — `weekly-stats.tsx`가 2026-08-08에 같은 이유로 분모를 지웠다.
   */
  it("가짜 달성률 대신 목표를 정하러 보낸다", () => {
    const { container } = render(
      <PersonalTodayCard
        profile={{ nickname: "dev-테스터A", avatarUrl: null }}
        summary={SUMMARY}
        completedAts={[YESTERDAY]}
        weeklyGoal={null}
        status="idle"
        badgeCount={9}
        onOpenProfile={() => {}}
        now={NOW}
      />,
    );
    const link = screen.getByRole("link", { name: /운동하러 가기/ });
    expect(link.getAttribute("href")).toBe("/record"); // 사용자 지시 2026-12-30
    expect(link.textContent).toContain("이번 주");
    // 분모 없이 일수만
    expect(screen.getByLabelText("이번 주 1일 완료")).toBeTruthy();
    expect(screen.queryByLabelText(/이번 주 \d+ \//)).toBeNull();
    expect(container.textContent).not.toContain("0%");
    expect(container.textContent).not.toContain("/ 0");
  });

  it("목표가 0이어도 분모로 쓰지 않는다", () => {
    renderCard({ weeklyGoal: 0 });
    expect(screen.getByRole("link", { name: /운동하러 가기/ })).toBeTruthy();
  });
});

describe("PersonalTodayCard — 성장 조회 실패", () => {
  /**
   * 설계 §9 — 성장 요약이 실패해도 **오늘 상태와 주 행동은 유지한다.**
   * 레벨을 못 받았다는 이유로 오늘 운동할 이유와 수단을 같이 지우면 안 된다.
   */
  it("성장 조회가 실패해도 오늘 상태·이번 주·연속·CTA는 남는다", () => {
    renderCard({ summary: null });
    expect(screen.getByText("성장 정보를 불러오지 못했어요")).toBeTruthy();
    expect(screen.getByText("운동 전")).toBeTruthy();
    expect(screen.getByLabelText("이번 주 1일 완료")).toBeTruthy();
    expect(screen.getByRole("group", { name: "연속 1일 스트릭" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /오늘 운동하고/ })).toBeTruthy();
  });
});

describe("PersonalTodayCard — 프로필로 가는 길과 아바타", () => {
  /**
   * ⚠️ **설정 화면(`/profile`)으로 보내지 않는다** (2026-08-21 사용자 지시 —
   * "내 프로필을 클릭하니까 설정 화면으로 랜딩되네, 다른 크루와 동일한 화면으로").
   *
   * 크루 행을 누르면 `MemberProfileSheet`가 열리는데 내 행만 설정으로 가면,
   * **같은 자리에서 같은 모양을 누른 결과가 사람마다 달랐다.** 이제 셋 다 같은
   * 시트를 연다 — `get_crew_member_profile`은 본인도 허용한다.
   *
   * 설정은 하단 탭 `내 정보`가 그대로 맡는다.
   */
  it("프로필 영역은 링크가 아니라 시트를 여는 버튼이다", () => {
    const props = renderCard();
    expect(screen.queryByRole("link", { name: /dev-테스터A/ })).toBeNull();

    const open = screen.getByRole("button", { name: "dev-테스터A 성과 보기" });
    fireEvent.click(open);
    expect(props.onOpenProfile).toHaveBeenCalledTimes(1);
  });

  /**
   * ⚠️ 프로필 버튼과 주 행동은 **형제**여야 한다. 버튼 안에 링크를 넣으면
   * 운동하러 가려다 시트가 함께 열린다(크루 행이 같은 이유로 형제 구조다).
   */
  it("프로필 버튼과 CTA가 서로를 품지 않는다", () => {
    renderCard();
    const open = screen.getByRole("button", { name: "dev-테스터A 성과 보기" });
    const cta = screen.getByRole("link", { name: /오늘 운동하고/ });
    expect(open.contains(cta)).toBe(false);
    expect(cta.contains(open)).toBe(false);
    expect(open.querySelector("a")).toBeNull();
  });

  it("홈 카드 어디에서도 /profile로 보내지 않는다 — 설정은 하단 탭이 맡는다", () => {
    const { container } = render(
      <PersonalTodayCard
        profile={{ nickname: "dev-테스터A", avatarUrl: null }}
        summary={SUMMARY}
        completedAts={[YESTERDAY]}
        weeklyGoal={5}
        status="idle"
        badgeCount={9}
        onOpenProfile={() => {}}
        now={NOW}
      />,
    );
    expect(container.querySelector('a[href="/profile"]')).toBeNull();
  });

  /**
   * ⚠️ 판정은 `isPhotoAvatar` 한 곳이다. `avatarUrl != null`로 가르면 이모지를
   * 쓰는 사람 전원이 캐릭터를 잃는다(`friend-board-card.tsx`가 같은 이유로 이렇게 한다).
   */
  it("사진이 없으면 현재 레벨의 캐릭터를 그린다", () => {
    renderCard();
    const img = screen.getByAltText(/캐릭터$/) as HTMLImageElement;
    expect(img.getAttribute("src")).toContain("char-");
  });

  it("이모지 아바타는 사진으로 취급하지 않는다", () => {
    renderCard({ profile: { nickname: "dev-테스터A", avatarUrl: "🐵" } });
    expect(screen.getByAltText(/캐릭터$/)).toBeTruthy();
  });

  it("사진을 올렸으면 사진을 그린다", () => {
    renderCard({
      profile: {
        nickname: "dev-테스터A",
        avatarUrl: "https://example.supabase.co/avatars/a.jpg",
      },
    });
    const img = screen.getByAltText("dev-테스터A님 프로필 사진");
    expect(img.getAttribute("src")).toContain("a.jpg");
    expect(screen.queryByAltText(/캐릭터$/)).toBeNull();
  });
});

/**
 * 스트릭 **소멸 경고 배너** (2026-08-21 복원).
 *
 * ⚠️ 같은 날 홈 개편에서 `StreakCard`를 홈에서 빼면서 이 배너가 **같이 사라졌다.**
 * 승인 설계 §5는 "데이터는 모두 내 카드에 통합"이라 적었는데 구현은 숫자만 옮겼다.
 * 사용자가 배포된 화면을 보고 지적했고, 되살릴 범위를 **경고 배너 하나**로 확정했다 —
 * 7일 점·헤더 한 줄·옛 카드는 되살리지 않는다
 * (`docs/superpowers/HANDOFF-2026-08-21-home-streak-warning.md`).
 *
 * ⚠️ **문구를 통째로 박지 마라.** `pickByDay`가 `todayKey`로 변형을 고르므로 `now`를
 * 고정하면 결정적이긴 하지만, 문장을 그대로 단언하면 카피를 다듬는 순간 깨진다.
 * 여기서 지키려는 것은 **단계 표식**(`소멸 D-3`)과 **잃을 숫자**가 화면에 나온다는 것뿐이다.
 */
/**
 * 최근 7일 점 (2026-08-21 사용자 지시로 추가).
 *
 * ⚠️ 이 칸은 홈 개편 때 `StreakCard`와 함께 빠졌고, 경고 배너를 되살릴 때도 사용자가
 * **고르지 않아서** 한 번 뺐다. 지표 칸·배너 여백을 줄여 자리가 생긴 뒤 같은 날
 * 사용자가 넣으라고 했다 — 옛 결정을 뒤집은 것이니 인수인계서 §3의 "하지 말 것"에서도
 * 빠졌다.
 *
 * ⚠️ 창(오늘까지 7칸)은 **`weeklyBars`가 정한다.** 기록 화면 오늘 카드가 쓰는 그
 * 함수다 — 여기서 다시 계산하면 같은 주가 두 화면에서 다르게 잘릴 수 있다.
 */
describe("PersonalTodayCard — 스트릭 한 줄", () => {
  /**
   * ⚠️ **점만 있으면 줄의 절반이 빈다** (2026-08-21 사용자 지시 — "요일칸은 빈 공간을
   * 줄이고 스트릭이 몇일째 유지되는지도 표시"). 그래서 이 줄은 점 + 유지 일수를
   * 한 칸에 담는다.
   *
   * ⚠️ 문구는 옛 `StreakCard`의 것을 **그대로** 쓴다(`스트릭 N일 유지 중` /
   * `스트릭 없음`). 같은 사실을 부르는 말을 새로 지으면 화면마다 다른 이름이 된다.
   */
  it("스트릭이 며칠째인지 이번 주 운동 위 배너에 적는다", () => {
    renderCard({ completedAts: [YESTERDAY] });
    expect(screen.getByRole("group", { name: "연속 1일 스트릭" })).toBeTruthy();
    expect(screen.getByText("DAY STREAK")).toBeTruthy();
  });

  it("배너는 이번 주 운동 카드보다 앞에 온다", () => {
    renderCard({ completedAts: [YESTERDAY] });
    const banner = screen.getByRole("group", { name: "연속 1일 스트릭" });
    const goal = screen.getByText("이번 주 운동");
    expect(
      banner.compareDocumentPosition(goal) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  /**
   * ⚠️ **문구를 여기 박지 마라.** `pickByDay`가 `todayKey`로 고르므로 `now`를 고정하면
   * 결정적이지만, 문장을 그대로 쓰면 카피를 다듬는 순간 깨진다. 도메인이 고른 값과
   * 화면이 그린 값이 **같은가**만 본다(경고 배너가 같은 규약).
   */
  it("오늘 마친 사람에게는 반복이 성공을 만든다고 적는다", () => {
    renderCard({ completedAts: [YESTERDAY, TODAY], status: "done" }); // 스트릭 2일
    const line = dailyMessage({
      stage: "today_done",
      streak: 2,
      todayKey: "2026-08-21",
    });
    expect(screen.getByText(line)).toBeTruthy();
  });

  /**
   * ⚠️ **위험할 때는 겁이 아니라 회복을 말한다** (2026-08-21 사용자 지시 — "꺼질 위험에
   * 있거나 꺼진 사람에게는 실패에도 불구하고 극복할 수 있다는 메시지 위주로").
   *
   * 잃을 양과 남은 날은 바로 아래 **경고 배너**가 이미 말한다. 이 줄까지 겁을 주면
   * 같은 자리에서 두 번 몰아붙이게 된다 — 그래서 두 줄은 **다른 갈래**여야 한다.
   */
  it("경고가 뜨는 날에는 회복을 말한다 — 경고와 다른 갈래다", () => {
    renderCard({ completedAts: [YESTERDAY], status: "idle" }); // d3 → 경고
    const line = dailyMessage({
      stage: "d3",
      streak: 1,
      todayKey: "2026-08-21",
    });
    expect(AT_RISK_MESSAGES.map((make) => make(1))).toContain(line);
    expect(screen.getByText(line)).toBeTruthy();
    // 겁주는 쪽은 경고 배너 하나뿐이다
    expect(screen.getByRole("alert").textContent).toContain("소멸 D-3");
    expect(line).not.toContain("소멸");
  });

  it("한 번도 안 한 사람에게는 시작을 권한다", () => {
    renderCard({ completedAts: [] });
    const line = dailyMessage({
      stage: "none",
      streak: 0,
      todayKey: "2026-08-21",
    });
    expect(screen.getByText(line)).toBeTruthy();
    expect(line).not.toContain("0일");
  });

  it("스트릭이 없으면 없다고 적는다", () => {
    renderCard({ completedAts: [] });
    expect(screen.getByRole("group", { name: "스트릭 없음" })).toBeTruthy();
    expect(screen.getByText("오늘 운동으로 스트릭을 시작해요")).toBeTruthy();
    // 0을 크게 자랑하지 않는다
    expect(screen.queryByText(/DAYS? STREAK/)).toBeNull();
  });

});

/**
 * 오늘 숫자 세 칸 (2026-10-05 Performance Social 홈 시안 `42 MIN · 18 SETS · 6,840 KG`).
 * ⚠️ 모르는 값은 `—`, 오늘 안 했으면 0이 사실이므로 0이다. 둘을 섞지 않는다.
 */
describe("PersonalTodayCard — 오늘 숫자 세 칸", () => {
  it("받은 값을 그대로 적는다", () => {
    renderCard({
      todayTotals: { sessionCount: 1, minutes: 42, setCount: 18, weightVolumeKg: 6840 },
    });
    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("오늘 총 세트").closest("a")?.textContent).toContain("18");
    expect(screen.getByText("6,840")).toBeTruthy();
  });

  it("조회 중·실패면 0이 아니라 —다", () => {
    renderCard({ todayTotals: undefined, badgeCount: 3 });
    expect(screen.getAllByText("—")).toHaveLength(3);
    cleanup();
    renderCard({ todayTotals: null, badgeCount: 3 });
    expect(screen.getAllByText("—")).toHaveLength(3);
  });

  it("오늘 운동했지만 시간 기록이 없으면 시간 칸만 —다", () => {
    renderCard({
      todayTotals: { sessionCount: 1, minutes: null, setCount: 4, weightVolumeKg: 200 },
      badgeCount: 3,
    });
    expect(screen.getAllByText("—")).toHaveLength(1);
    expect(screen.getByText("200")).toBeTruthy();
  });

  it("세 칸 모두 기록 탭으로 간다", () => {
    renderCard();
    const tile = screen.getByText("오늘 총 볼륨").closest("a");
    expect(tile?.getAttribute("href")).toBe("/record");
  });
});

describe("PersonalTodayCard — 스트릭 소멸 경고", () => {
  it("스트릭이 끊길 위험이면 소멸 경고를 띄운다", () => {
    renderCard({ completedAts: [YESTERDAY], status: "idle" });
    const warn = screen.getByRole("alert");
    expect(warn.textContent).toContain("소멸 D-3");
    expect(warn.textContent).toContain("1일"); // 잃을 스트릭이 문구에 들어간다
  });

  /**
   * ⚠️ **부정 확인이 핵심이다.** 평소(오늘 완료) 안 보이는 것이 이 배너의 설계다 —
   * 오늘 마친 사람을 재촉하지 않고 같은 면적을 칭찬 배너가 쓴다(설계 §6.2).
   */
  it("오늘 운동을 마쳤으면 경고를 띄우지 않는다", () => {
    renderCard({ completedAts: [TODAY], status: "done" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  /**
   * ⚠️ 기록이 없는 사람은 잃을 것이 없고, 이미 소멸한 사람에게 "N일이 사라진다"는
   * 재촉이 아니라 **면박**이다(`streak-messages.ts`의 `EXPIRED_MESSAGES` 주석).
   * `STAGE_MESSAGES`가 `Partial`이라 `none`·`expired`·`today_done`은 자동으로
   * `undefined`가 된다 — 조건을 손으로 더 붙이지 마라.
   */
  it("기록이 없거나 이미 소멸했으면 경고가 없다", () => {
    renderCard({ completedAts: [] });
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    renderCard({ completedAts: [LONG_AGO] });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  /** ⚠️ 경고는 **알리는 것**이지 누르는 것이 아니다. 누를 것은 바로 위 금색 CTA 하나다 */
  it("경고는 링크도 버튼도 아니다", () => {
    renderCard({ completedAts: [YESTERDAY] });
    const warn = screen.getByRole("alert");
    expect(warn.closest("a")).toBeNull();
    expect(warn.querySelector("button")).toBeNull();
  });

  /**
   * ⚠️ **자리는 `이번 주 · 연속 · 배지` 3칸 바로 아래, 금색 CTA 위다**
   * (2026-08-21 사용자 지시 — "이번주 연속 배지 바로 밑칸에 스트릭 칸으로").
   *
   * 계획서 §4 Task 3은 CTA **아래**로 적었고 한 번 그렇게 만들었다. 사용자가 화면을
   * 보고 뒤집었다 — `연속 11일`을 읽은 **바로 다음**에 "그게 사라진다"가 와야 두 줄이
   * 한 문장으로 읽히고, 그 기세 그대로 아래 버튼을 누르게 된다. CTA 아래에 두면
   * 경고가 버튼 **뒤**라 읽는 순서가 끊긴다.
   *
   * ⚠️ 카드 **밖**(내 카드와 크루 카드 사이)은 여전히 안 된다 — 그 순간 비교 구역이
   * 스크롤 너머로 갈라진다(`home-client.tsx` 주석).
   */
  it("경고는 지표 3칸 아래·주 행동 위에 온다", () => {
    renderCard({ completedAts: [YESTERDAY], status: "idle" });
    const warn = screen.getByRole("alert");
    const badge = screen.getByText("배지"); // 지표 3칸의 마지막 칸
    const cta = screen.getByRole("link", { name: /오늘 운동하고/ });
    expect(
      badge.compareDocumentPosition(warn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      cta.compareDocumentPosition(warn) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });
});

/**
 * 스켈레톤 — 조회가 끝나기 전 **첫 자리를 비우지 않는다**(설계 §9).
 *
 * ⚠️ 주 행동은 스켈레톤에도 있다. 홈의 유일한 운동 버튼이 이 카드로 들어왔으므로
 * 조회가 느리다는 이유로 사라지면 안 된다 — 크루 카드가 2026-08-13에 같은 사고를
 * 겪고 네 갈래 전부에 CTA를 그리게 바뀌었다.
 */
describe("PersonalTodayCardSkeleton — 조회 전에도 운동은 시작할 수 있다", () => {
  it("운동 시작하기 링크가 살아 있다", () => {
    render(<PersonalTodayCardSkeleton />);
    expect(
      screen.getByRole("link", { name: /운동 시작하기/ }).getAttribute("href"),
    ).toBe("/record");
  });

  it("숫자를 지어내지 않는다 — 0일·0%로 채우지 않는다", () => {
    const { container } = render(<PersonalTodayCardSkeleton />);
    expect(container.textContent).not.toContain("0일");
    expect(container.textContent).not.toContain("0%");
  });
});


describe("홈 월~일 날짜 칸", () => {
  it("목표와 무관하게 7칸이며 완료한 날짜만 채우고 오늘을 구분한다", () => {
    renderCard({ weeklyGoal: 3, completedAts: [YESTERDAY, TODAY, TODAY] });
    const week = screen.getByRole("list", { name: "이번 주 날짜별 운동 기록" });
    expect(week.querySelectorAll("li")).toHaveLength(7);
    expect(week.querySelectorAll('[aria-label*="운동 완료"]')).toHaveLength(2);
    expect(screen.getByLabelText("2026-08-20 목요일 · 운동 완료")).toBeTruthy();
    expect(screen.getByLabelText("2026-08-21 금요일 · 운동 완료").getAttribute("aria-current")).toBe("date");
    expect(screen.getByLabelText("2026-08-22 토요일 · 예정")).toBeTruthy();
    expect(screen.getByLabelText("이번 주 2일 완료")).toBeTruthy();
  });

  /**
   * 랜덤 도장 색(#21)은 달력에만 적용되고 홈은 늘 라임이었다(2026-10-25 사용자 신고).
   * 홈도 달력과 같은 `workout_stamp_colors` 값을 그대로 찍는다.
   */
  it("도장은 받은 날짜별 색을 쓰고, 색이 없는 날은 기본 라임이다", () => {
    renderCard({
      completedAts: [YESTERDAY, TODAY],
      stampColors: { "2026-08-20": "orange", "2026-08-21": "gold" },
    });
    const ink = (label: string) =>
      screen.getByLabelText(label).querySelector("svg")?.getAttribute("class") ?? "";
    expect(ink("2026-08-20 목요일 · 운동 완료")).toContain("text-[#E97A25]");
    expect(ink("2026-08-21 금요일 · 운동 완료")).toContain("text-[#C39420]");
    cleanup();
    renderCard({ completedAts: [YESTERDAY] });
    expect(ink("2026-08-20 목요일 · 운동 완료")).toContain("text-accent");
  });

  it("한국 자정·월요일·연도 경계에서 이전 주 기록을 채우지 않는다", () => {
    renderCard({ now: new Date("2027-01-03T15:01:00Z"), weeklyGoal: null,
      completedAts: [new Date("2027-01-03T14:59:00Z"), new Date("2027-01-03T15:00:00Z")] });
    expect(screen.getByLabelText("2027-01-04 월요일 · 운동 완료")).toBeTruthy();
    expect(screen.getByLabelText("2027-01-10 일요일 · 예정")).toBeTruthy();
    expect(screen.getByLabelText("이번 주 1일 완료")).toBeTruthy();
  });
});
