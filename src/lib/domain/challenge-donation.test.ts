import { describe, expect, it } from "vitest";
import type { PeriodSessionRow } from "@/lib/challenge";
import type { UserGoal } from "@/lib/types";
import {
  buildDonationExportRows,
  buildDonationRanking,
  buildDonationSummary,
  donationTerms,
  formatKm,
  formatWon,
  toDonationCsv,
  type DonationParticipant,
} from "./challenge-donation";

const challenge = {
  donation_enabled: true,
  donation_per_km: 100,
  community_goal_km: 2000,
  donation_sponsor: "황용 랩장",
  start_date: "2027-01-01",
  end_date: "2027-01-30",
};
const participants: DonationParticipant[] = [
  { user_id: "host", role: "host", status: "joined" },
  { user_id: "a", role: "member", status: "joined" },
  { user_id: "b", role: "member", status: "joined" },
  { user_id: "out", role: "member", status: "dropped" },
];
const run = (userId: string, iso: string, km: number, name = "러닝"): PeriodSessionRow => ({
  userId,
  completedAt: iso,
  exercises: [
    {
      exerciseType: "cardio",
      exerciseName: name,
      bodyPart: null,
      sets: [
        { weightKg: null, reps: null, distanceMeters: km * 1000, durationSeconds: 1800, isCompleted: true },
      ],
    },
  ],
});
const goal = (user_id: string, target_value: number) =>
  ({ id: `${user_id}-${target_value}`, user_id, goal_type: "workout_days", target_value, qualifier: null, planned_days: 3 }) as unknown as UserGoal;
const summaryOf = (
  rows: PeriodSessionRow[],
  over: Partial<Parameters<typeof buildDonationSummary>[0]> = {},
) =>
  buildDonationSummary({ challenge, rows, participants, myUserId: "a", todayKey: "2027-01-10", ...over })!;

describe("buildDonationSummary", () => {
  it("꺼진 챌린지는 아무것도 계산하지 않는다", () => {
    const off = { ...challenge, donation_enabled: false };
    expect(donationTerms(off)).toBeNull();
    expect(donationTerms({})).toBeNull();
    expect(
      buildDonationSummary({ challenge: off, rows: [run("a", "2027-01-05T03:00:00Z", 5)], participants, myUserId: "a", todayKey: "2027-01-10" }),
    ).toBeNull();
  });

  it("방장까지 참가자 모두의 거리를 더한다 — 나간 사람만 뺀다", () => {
    const s = summaryOf([
      run("a", "2027-01-05T03:00:00Z", 7.5),
      run("b", "2027-01-06T03:00:00Z", 2.5),
      run("host", "2027-01-06T03:00:00Z", 20),
      run("out", "2027-01-06T03:00:00Z", 100),
    ]);
    expect(s.totalKm).toBe(30);
    expect(s.estimatedWon).toBe(3000);
    expect(s.participantCount).toBe(3);
    expect(s.myKm).toBe(7.5);
    expect(s.mySharePct).toBe(25);
  });

  it("페이스 기준(0172) — 느린 달리기와 걷기는 거리·달린 날·순위·정산표에서 모두 빠진다", () => {
    const limited = { ...challenge, pace_limit_seconds: 600 };
    const rows = [
      run("a", "2027-01-05T03:00:00Z", 5), // 30분 5km = 6'00"
      run("a", "2027-01-06T03:00:00Z", 2), // 30분 2km = 15'00"
      run("a", "2027-01-07T03:00:00Z", 4, "걷기"), // 빠르게 적어도 걷기는 걷기다
      run("b", "2027-01-05T03:00:00Z", 3), // 딱 10'00"
    ];
    const s = summaryOf(rows, { challenge: limited });
    expect(s.totalKm).toBe(8);
    expect(s.myKm).toBe(5);
    expect(s.myRunDays).toBe(1);
    expect([...s.myDailyKm.keys()]).toEqual(["2027-01-05"]);
    const ranking = buildDonationRanking({ challenge: limited, rows, participants, myUserId: "a" })!;
    expect(ranking.entries.map((e) => [e.userId, e.km, e.runDays])).toEqual([["a", 5, 1], ["b", 3, 1]]);
    const table = buildDonationExportRows({ challenge: limited, rows, participants, profiles: [], goals: [] });
    expect(table.map((r) => [r.userId, r.totalKm, r.runDays, r.proofDays])).toEqual([["a", 5, 1, 3], ["b", 3, 1, 1], ["host", 0, 0, 0]]);
    // 기준 없는 방은 그대로 다 센다
    expect(summaryOf(rows).totalKm).toBe(14);
  });

  it("걷기·트레드밀은 세고 싸이클·로잉은 안 센다", () => {
    const at = "2027-01-05T03:00:00Z";
    const s = summaryOf([run("a", at, 3, "걷기"), run("a", at, 4, "트레드밀"), run("a", at, 20, "싸이클"), run("a", at, 5, "로잉")]);
    expect(s.totalKm).toBe(7);
  });

  it("날짜는 서울 기준이다 — 첫날 0시부터 마지막 날 밤까지", () => {
    const s = summaryOf(
      [
        run("a", "2026-12-31T14:59:00Z", 50), // 12/31 23:59 KST
        run("a", "2026-12-31T15:00:00Z", 1), // 1/1 00:00 KST
        run("a", "2027-01-30T14:59:00Z", 2), // 1/30 23:59 KST
        run("a", "2027-01-30T15:00:00Z", 50), // 1/31 00:00 KST
      ],
      { todayKey: "2027-01-30" },
    );
    expect(s.totalKm).toBe(3);
    expect(s.todayKm).toBe(2);
  });

  it("오늘이 기간 밖이면 오늘 거리는 0이다", () => {
    const rows = [run("a", "2027-01-31T03:00:00Z", 5), run("a", "2027-01-05T03:00:00Z", 4)];
    const s = summaryOf(rows, { todayKey: "2027-01-31" });
    expect(s.todayKm).toBe(0);
    expect(s.totalKm).toBe(4);
  });

  it("화면에 보이는 km와 금액이 맞아떨어진다", () => {
    const s = summaryOf([run("a", "2027-01-05T03:00:00Z", 1234.56)]);
    expect(formatKm(s.totalKm)).toBe("1,234.6");
    expect(formatWon(s.estimatedWon ?? 0)).toBe("123,460원");
  });

  it("0.1km를 여러 번 더해도 소수 오차가 없다", () => {
    const s = summaryOf(Array.from({ length: 30 }, () => run("a", "2027-01-05T03:00:00Z", 0.1)));
    expect(s.totalKm).toBe(3);
    expect(s.estimatedWon).toBe(300);
  });

  it("달성률은 다 채우기 전에 100%라고 하지 않고, 넘으면 넘은 대로 말한다", () => {
    expect(summaryOf([run("a", "2027-01-05T03:00:00Z", 1999.9)]).goalRatePct).toBe(99);
    expect(summaryOf([run("a", "2027-01-05T03:00:00Z", 2000)]).goalRatePct).toBe(100);
    expect(summaryOf([run("a", "2027-01-05T03:00:00Z", 2500)]).goalRatePct).toBe(125);
  });

  it("기록도 사람도 없으면 NaN이 아니라 0이다", () => {
    expect(summaryOf([], { participants: [] })).toEqual({
      totalKm: 0, todayKm: 0, estimatedWon: 0, participantCount: 0,
      goalKm: 2000, goalRatePct: 0, myKm: null, myRunDays: null, myDailyKm: new Map(), totalDays: 30, mySharePct: 0,
    });
    expect(summaryOf([]).myKm).toBe(0);
  });

  it("달린 날 — 같은 날 두 번은 하루, 0km와 기간 밖·싸이클은 안 센다", () => {
    const rows = [
      run("a", "2027-01-01T03:00:00Z", 3),
      run("a", "2027-01-01T10:00:00Z", 2),
      run("a", "2027-01-05T03:00:00Z", 4, "걷기"),
      run("a", "2027-01-06T03:00:00Z", 0),
      run("a", "2027-01-07T03:00:00Z", 9, "싸이클"),
      run("a", "2026-12-31T03:00:00Z", 9),
      run("b", "2027-01-08T03:00:00Z", 8),
    ];
    const s = summaryOf(rows);
    expect(s.myRunDays).toBe(2);
    expect([...s.myDailyKm]).toEqual([["2027-01-01", 5], ["2027-01-05", 4]]);
    expect(s.totalDays).toBe(30);
    const ranking = buildDonationRanking({ challenge, rows, participants, myUserId: "a" })!;
    expect(ranking.entries.map((e) => [e.userId, e.runDays])).toEqual([["a", 2], ["b", 1]]);
  });

  it("방장도 내 기여가 보이고, 나간 사람은 없다", () => {
    const rows = [run("host", "2027-01-05T03:00:00Z", 5), run("out", "2027-01-05T03:00:00Z", 5)];
    expect(summaryOf(rows, { myUserId: "host" })).toMatchObject({ myKm: 5, myRunDays: 1, totalKm: 5 });
    expect(summaryOf(rows, { myUserId: "out" }).myKm).toBeNull();
  });
});

describe("기부 기여 순위", () => {
  const people: DonationParticipant[] = [
    { user_id: "host", role: "host", status: "joined" },
    ...["a", "b", "c", "d", "e"].map((user_id) => ({ user_id, role: "member" as const, status: "joined" })),
  ];
  const at = "2027-01-05T03:00:00Z";
  const rows = [run("host", at, 90), run("a", at, 5), run("b", at, 20), run("c", at, 5), run("d", at, 2.5)];
  const rank = (myUserId: string, r = rows) =>
    buildDonationRanking({ challenge, rows: r, participants: people, myUserId })!;

  it("많이 보탠 순서 · 같은 거리는 같은 순위 · 방장도 들어가고 0km는 인원만", () => {
    const r = rank("d");
    expect(r.entries.map((e) => [e.userId, e.rank])).toEqual([["host", 1], ["b", 2], ["a", 3], ["c", 3], ["d", 5]]);
    expect(r.entries.map((e) => e.won)).toEqual([9000, 2000, 500, 500, 250]);
    expect(r.idleCount).toBe(1);
  });

  it("거리·금액·비율을 더하면 카드의 합계가 된다", () => {
    const { entries } = rank("a");
    const s = summaryOf(rows, { participants: people });
    expect(s.totalKm).toBe(122.5);
    expect(entries.reduce((n, e) => n + e.km, 0)).toBeCloseTo(s.totalKm);
    expect(entries.reduce((n, e) => n + (e.won ?? 0), 0)).toBe(s.estimatedWon);
    expect(entries.reduce((n, e) => n + e.sharePct, 0)).toBeCloseTo(100);
  });

  it("바로 위 사람까지 남은 거리 — 동점인 사람은 위가 아니다", () => {
    expect(rank("d").gapKm).toBe(2.5);
    expect(rank("a").gapKm).toBe(15);
    expect(rank("b").gapKm).toBe(70);
    expect(rank("e")).toMatchObject({ mineKm: 0, gapKm: null });
    expect(rank("host")).toMatchObject({ mineKm: 90, gapKm: null }); // 1위
  });

  it("기록이 없으면 빈 순위, 꺼진 방이면 null", () => {
    expect(rank("a", [])).toEqual({ entries: [], idleCount: 6, mineKm: 0, gapKm: null });
    expect(buildDonationRanking({ challenge: { ...challenge, donation_enabled: false }, rows, participants: people, myUserId: "a" })).toBeNull();
  });
});

describe("공동 목표 방 (0166) — 기부 없이 함께 모은다", () => {
  const together = { goal_style: "together" as const, community_goal_km: 50, start_date: "2027-01-01", end_date: "2027-01-30" };
  const rows = [run("host", "2027-01-05T03:00:00Z", 30), run("a", "2027-01-05T03:00:00Z", 10), run("a", "2027-01-06T03:00:00Z", 99, "싸이클")];

  it("금액은 없고, 방장도 함께 달리는 사람이라 센다", () => {
    expect(donationTerms(together)).toEqual({ perKm: null, goalKm: 50, sponsor: null, paceLimit: null });
    expect(summaryOf(rows, { challenge: together })).toMatchObject({ totalKm: 40, estimatedWon: null, participantCount: 3, goalRatePct: 80, myKm: 10 });
    const r = buildDonationRanking({ challenge: together, rows, participants, myUserId: "a" })!;
    expect(r.entries.map((e) => [e.userId, e.rank, e.km, e.won])).toEqual([["host", 1, 30, null], ["a", 2, 10, null]]);
    expect(r.gapKm).toBe(20);
  });

  it("목표를 안 정했으면(0168) 목표를 지어내지 않는다 — 거리 합계는 그대로다", () => {
    const free = { ...together, community_goal_km: null };
    expect(donationTerms(free)).toEqual({ perKm: null, goalKm: null, sponsor: null, paceLimit: null });
    expect(summaryOf(rows, { challenge: free })).toMatchObject({ totalKm: 40, goalKm: null, goalRatePct: null, myKm: 10 });
  });

  it("경쟁 방은 아무것도 계산하지 않고, 기부를 켜도 같은 거리에 금액만 붙는다", () => {
    expect(donationTerms({ ...together, goal_style: "compete" })).toBeNull();
    const s = summaryOf(rows, { challenge: { ...together, donation_enabled: true, donation_per_km: 100 } });
    expect(s).toMatchObject({ totalKm: 40, estimatedWon: 4000, participantCount: 3 });
  });
});

describe("방장 정산표", () => {
  const profiles = [
    { id: "a", nickname: "나비" },
    { id: "b", nickname: "가람" },
    { id: "host", nickname: "방장" },
  ];
  const rows = [
    run("a", "2027-01-05T03:00:00Z", 5.24),
    run("a", "2027-01-06T03:00:00Z", 5),
    run("b", "2027-01-05T03:00:00Z", 30),
    run("b", "2027-01-05T10:00:00Z", 22),
  ];
  const build = (goals: UserGoal[] = [goal("a", 2), goal("b", 1), goal("b", 9)], r = rows) =>
    buildDonationExportRows({ challenge, participants, profiles, goals, rows: r });

  it("거리 많은 순으로 방장까지 참가자가 모두 나온다", () => {
    expect(build().map((r) => r.nickname)).toEqual(["가람", "나비", "방장"]);
    expect(build([], []).map((r) => r.nickname)).toEqual(["가람", "나비", "방장"]); // 동률이면 가나다순
  });

  it("목표를 전부 채워야 달성이다", () => {
    const [b, a] = build();
    expect(a).toMatchObject({ goalCount: 1, achievedGoalCount: 1, goalAchieved: "달성", proofDays: 2, achievementPct: 100 });
    expect(b).toMatchObject({ goalCount: 2, achievedGoalCount: 1, goalAchieved: "미달성", proofDays: 1 });
    expect(build([])[0]).toMatchObject({ goalAchieved: "목표 없음", achievementPct: 0 });
  });

  it("하루 합계가 50km 이상이면 확인 필요 — 여러 번 나눠 적어도 잡는다", () => {
    const [b, a] = build();
    expect(b).toMatchObject({ maxDayKm: 52, needsCheck: true });
    expect(a).toMatchObject({ maxDayKm: 5.2, needsCheck: false });
  });

  it("표를 더한 값이 카드의 합계와 같다", () => {
    const many = Array.from({ length: 7 }, (_, i) => run(i % 2 ? "a" : "b", `2027-01-1${i}T03:00:00Z`, 1.26 + i));
    const sum = build([], many).reduce((n, r) => n + Math.round(r.totalKm * 10), 0) / 10;
    expect(sum).toBeGreaterThan(20);
    expect(summaryOf(many).totalKm).toBe(sum);
  });

  it("CSV — 따옴표·쉼표를 감싸고 수식을 막고 합계를 붙인다", () => {
    const [base] = build();
    const csv = toDonationCsv(
      [
        { ...base, nickname: '달리는 "곰", 1호' },
        { ...base, nickname: "=HYPERLINK(1)" },
        { ...base, nickname: "@me", needsCheck: false },
      ],
      { totalKm: 62.2, estimatedWon: 6220 },
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("닉네임,걷기·달리기 거리(km),달린 날,인증 일수,목표 수,달성 목표 수,달성률(%),목표 달성 여부,하루 최대(km),확인 필요");
    expect(lines[1].startsWith('"달리는 ""곰"", 1호",52,1,1,2,1,')).toBe(true);
    expect(lines[1].endsWith("미달성,52,확인 필요")).toBe(true);
    expect(lines[2].startsWith("'=HYPERLINK(1),")).toBe(true);
    expect(lines[3].startsWith("'@me,")).toBe(true);
    expect(lines[3].endsWith(",52,")).toBe(true);
    expect(lines.slice(-2)).toEqual(["합계 거리(km),62.2", "예상 기부금(원),6220"]);
  });
});
