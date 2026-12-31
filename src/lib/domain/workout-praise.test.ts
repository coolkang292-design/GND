import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRAISES } from "./workout-recap";
import { describeWorkout, pickGainPraise, pickPraises, type PastExercise, type PraiseExercise, type PraiseSet } from "./workout-praise";

const TZ = "Asia/Seoul";
const NOW = "2026-12-30"; // 수요일
const ms = (day: string) => Date.parse(`${day}T12:00:00+09:00`);
const set = (over: Partial<PraiseSet>): PraiseSet => ({ weightKg: 0, reps: 10, distanceKm: 0, durationSec: 0, ...over });
const ex = (name: string, sets: Partial<PraiseSet>[], over: Partial<PraiseExercise> = {}): PraiseExercise => ({
  name, exerciseType: "weight", measure: null, sets: sets.map(set), ...over,
});
const past = (day: string, row: PraiseExercise, over: Partial<PastExercise> = {}): PastExercise => ({
  ...row, sessionId: day, completedAtMs: ms(day), intervalBlock: false, ...over,
});
/** 늘 따라붙는 "오늘 해낸 양"은 아래에서 따로 본다 */
const TODAY = /^오늘 (든 무게만|[\d.]+km|\d+세트)/;
/** days를 안 주면 어제 한 번 — 날짜 칭찬이 끼지 않는다 */
const facts = (
  exercises: PraiseExercise[],
  history: PastExercise[] = [],
  days: string[] = ["2026-12-29"],
  truncated = false,
) =>
  pickPraises({
    sessionId: "s", completedAtMs: ms(NOW), timeZone: TZ, exercises,
    history: { exercises: history, completedAtMs: days.map(ms), truncated },
  }).map((p) => p.fact).filter((fact) => !TODAY.test(fact));

const squat = (kg: number, reps = 10) => ex("스쿼트", [{ weightKg: kg, reps }]);
const run = (km: number, sec: number) =>
  ex("러닝", [{ reps: 0, distanceKm: km, durationSec: sec }], { exerciseType: "cardio" });

describe("종목 칭찬", () => {
  it("역대 최고는 지난 기록이 둘 이상일 때만 말한다", () => {
    expect(facts([squat(80)], [past("2026-12-01", squat(70)), past("2026-12-10", squat(75))]))
      .toEqual(["와, 스쿼트 80kg! 지금까지 든 것 중에 제일 무거워요"]);
    expect(facts([squat(80)], [past("2026-12-10", squat(75))])).toEqual(["스쿼트, 지난번보다 5kg 더 들었네요!"]);
  });

  it("최고와 같거나 줄었으면 무게를 꺼내지 않고, 늘어난 횟수가 있으면 그걸 말한다", () => {
    const history = [past("2026-12-01", squat(80)), past("2026-12-10", squat(80))];
    expect(facts([squat(80)], history)).toEqual([]);
    expect(facts([squat(60)], history)).toEqual([]);
    expect(facts([squat(60, 15)], history)).toEqual(["스쿼트, 지난번보다 5회 더 했네요!"]);
  });

  it("처음과 비교하고, 다섯 번째는 네 번 해 본 뒤에 말한다", () => {
    const days = ["2026-12-01", "2026-12-05", "2026-12-08", "2026-12-12"];
    const history = days.map((day, i) => past(day, squat([40, 70, 70, 70][i])));
    expect(facts([squat(60)], history)).toEqual(["스쿼트, 처음 40kg에서 60kg까지 왔어요!"]);
    expect(facts([squat(40)], history)).toEqual(["스쿼트, 오늘이 벌써 5번째예요!"]);
  });

  it("처음 한 종목. 인터벌에서 해 본 종목은 처음이 아니고, 그 횟수와 비교하지도 않는다", () => {
    expect(facts([squat(20)])).toEqual(["스쿼트, 오늘 처음 기록했네요!"]);
    expect(facts([squat(20)], [past("2026-12-10", squat(0, 4), { intervalBlock: true })])).toEqual([]);
  });

  it("달리기: 거리, 없으면 빠르기. 느려진 것은 말하지 않는다", () => {
    const history = [past("2026-12-10", run(5, 1800))];
    expect(facts([run(6, 2300)], history)).toEqual(["러닝, 지난번보다 1km 더 갔네요!"]);
    expect(facts([run(5, 1700)], history)).toEqual(["러닝, 지난번보다 1km에 20초 빨라졌네요!"]);
    expect(facts([run(5, 2000)], history)).toEqual([]);
  });

  it("버티기는 시간으로 말한다", () => {
    const plank = (sec: number) => ex("플랭크", [{ reps: 0, durationSec: sec }], { exerciseType: "bodyweight", measure: "time" });
    expect(facts([plank(90)], [past("2026-12-10", plank(60))])).toEqual(["플랭크, 지난번보다 30초 더 했네요!"]);
  });

  it("한 운동에 같은 종목을 두 번 담아도 합쳐서 비교한다", () => {
    expect(facts([squat(60, 5), squat(60, 5)], [past("2026-12-10", squat(60, 10))])).toEqual([]);
  });

  it("옛 기록이 잘렸으면 가장·처음·몇 번째를 말하지 않는다", () => {
    const history = [past("2026-12-01", squat(70)), past("2026-12-10", squat(75))];
    expect(facts([squat(80), ex("런지", [{}])], history, ["2026-12-29"], true)).toEqual(["스쿼트, 지난번보다 5kg 더 들었네요!"]);
  });

  it("긴 이름은 줄인다", () => {
    expect(facts([ex("아주아주아주아주긴이름의운동", [{}])])[0]).toBe("아주아주아주아주긴이름…, 오늘 처음 기록했네요!");
  });
});

const steady = (days: number) => `최근 2주 동안 ${days}일이나 운동했네요!`;
describe("날짜 칭찬", () => {
  it("첫 운동은 그것만 말한다", () => {
    expect(facts([squat(20)], [], [])).toEqual(["첫 운동 기록, 축하해요!"]);
  });

  it("4일부터 돌아온 것이고, 한 달이 넘으면 날수를 세지 않는다", () => {
    expect(facts([], [], ["2026-12-27"])).toEqual([]);
    expect(facts([], [], ["2026-12-26"])).toEqual(["4일 만이네요! 다시 와서 반가워요"]);
    expect(facts([], [], ["2026-11-01"])).toEqual(["오랜만이에요! 다시 와서 반가워요"]);
  });

  it("운동한 날은 하루에 한 번만 센다", () => {
    const four = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-29"];
    expect(facts([], [], [...four, "2026-12-29"])).toEqual([steady(5), "운동한 날이 오늘로 벌써 5일이에요!"]);
    expect(facts([], [], [...four, NOW])).toEqual([steady(5)]);
  });

  it("주는 월요일에 시작하고, 지난주보다 적으면 비교하지 않는다", () => {
    expect(facts([], [], ["2026-12-27", "2026-12-29"])).toEqual(["이번 주 벌써 2일째네요! 지난주보다 하루 더 했어요"]);
    const busy = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29"];
    expect(facts([], [], busy)).toEqual([steady(8)]); // 주간 칭찬과 겹치지 않는다
    expect(facts([], [], ["2026-12-28", "2026-12-29"])).toEqual(["이번 주에 벌써 3일째예요!"]);
  });
});

it("성과는 종목마다 최대 세 개. 쉬었다 온 사람이라도 성과가 먼저다", () => {
  const bench = (kg: number) => ex("벤치프레스", [{ weightKg: kg }]);
  const history = [
    past("2026-12-01", squat(70)), past("2026-12-10", squat(75)), past("2026-12-10", bench(40)),
  ];
  expect(facts([squat(80), bench(45), ex("런지", [{}])], history, ["2026-12-20"])).toEqual([
    "와, 스쿼트 80kg! 지금까지 든 것 중에 제일 무거워요",
    "벤치프레스, 지난번보다 5kg 더 들었네요!",
  ]);
  expect(facts([squat(75), bench(40)], history, ["2026-12-20"])).toEqual(["10일 만이네요! 다시 와서 반가워요"]);
  const many = ["a", "b", "c", "d"].map((name) => ex(name, [{ weightKg: 20 }]));
  const before = many.map((row) => past("2026-12-10", { ...row, sets: [set({ weightKg: 10 })] }));
  const lines = pickPraises({
    sessionId: "s", completedAtMs: ms(NOW), timeZone: TZ, exercises: many,
    history: { exercises: before, completedAtMs: [ms("2026-12-29")], truncated: false },
  });
  expect([lines.length, new Set(lines.map((p) => p.effort)).size]).toEqual([3, 3]);
});

it("성과가 없으면 이어 온 것을 알아주고, 있으면 성과만 말한다", () => {
  const days = ["2026-12-18", "2026-12-21", "2026-12-24", "2026-12-29"];
  const history = [past("2026-12-29", squat(80))];
  expect(facts([squat(80)], history, days)).toEqual(["최근 2주 동안 5일이나 운동했네요!", "운동한 날이 오늘로 벌써 5일이에요!"]);
  expect(facts([squat(85)], history, days)).toEqual(["스쿼트, 지난번보다 5kg 더 들었네요!"]);
});

describe("오늘 해낸 양", () => {
  const today = (exercises: PraiseExercise[], intervalMinutes: number | null = null) =>
    pickPraises({
      sessionId: "s", completedAtMs: ms(NOW), timeZone: TZ, exercises, intervalMinutes, history: null,
    }).map((p) => p.fact);

  it("지난 기록을 못 읽어도 무게 → 거리 → 인터벌 → 세트로 인정한다", () => {
    expect(today([squat(80), run(3, 900)])).toEqual(["오늘 든 무게만 총 800kg이에요!"]);
    expect(today([run(3.2, 900)])).toEqual(["오늘 3.2km 해냈네요!"]);
    expect(today([], 4)).toEqual(["인터벌 4분, 해냈네요!"]);
    expect(today([ex("푸시업", [{}, {}], { exerciseType: "bodyweight" })])).toEqual(["오늘 2세트 해냈네요!"]);
    expect(today([])).toEqual([]);
  });

  it("칭찬할 비교가 없는 날에도 빈손으로 두지 않는다", () => {
    const history = { exercises: [past("2026-12-10", squat(80))], completedAtMs: [ms("2026-12-29")], truncated: false };
    expect(pickPraises({ sessionId: "s", completedAtMs: ms(NOW), timeZone: TZ, exercises: [squat(60)], history }).map((p) => p.fact))
      .toEqual(["오늘 든 무게만 총 600kg이에요!"]);
  });
});

it("친한 사람 말투를 지킨다 — 당신이라 부르지도, 시키지도 않는다", () => {
  const source = readFileSync("src/lib/domain/workout-praise.ts", "utf8");
  const lines = source.slice(source.indexOf("const EFFORTS"), source.indexOf("const sum =")).split("\n").slice(1).join("");
  for (const line of [...PRAISES, lines]) expect(line).not.toMatch(/당신|하세요|해야 (해|돼)|다음엔/);
});

describe("pickGainPraise — 다음 날 퀘스트 알림에 쓰는 성과 칭찬", () => {
  const gain = (exercises: PraiseExercise[], exs: PastExercise[]) =>
    pickGainPraise({ sessionId: "s", exercises, history: { exercises: exs, completedAtMs: exs.map((e) => e.completedAtMs), truncated: false } });

  it("완료 화면이 맨 처음 보여 준 성과와 같은 말이다", () => {
    const cases: [PraiseExercise[], PastExercise[]][] = [
      [[squat(80)], [past("2026-12-01", squat(70)), past("2026-12-10", squat(75))]],
      [[squat(80)], [past("2026-12-10", squat(75))]],
      [[squat(60)], ["2026-12-01", "2026-12-05", "2026-12-08", "2026-12-12"].map((d, i) => past(d, squat([40, 70, 70, 70][i])))],
    ];
    for (const [exercises, exs] of cases) {
      const [first] = pickPraises({
        sessionId: "s", completedAtMs: ms(NOW), timeZone: TZ, exercises,
        history: { exercises: exs, completedAtMs: exs.map((e) => e.completedAtMs), truncated: false },
      });
      const line = gain(exercises, exs)!;
      expect(line).toBe(`${first.fact.replace("와, ", "")} ${first.effort}`);
      // 다음 날 읽어도 맞는 말이어야 한다
      expect(line).not.toMatch(/오늘|이번 주|와,/);
    }
  });

  it("성과가 없으면 null — '처음'·'몇 번째'는 그날에만 맞는 말이라 넘기지 않는다", () => {
    expect(gain([squat(20)], [])).toBeNull();
    expect(gain([squat(60)], [past("2026-12-10", squat(80))])).toBeNull();
  });

  it("성과 문구 어디에도 '오늘'이 없다", () => {
    const source = readFileSync("src/lib/domain/workout-praise.ts", "utf8");
    const gains = source.match(/^ {2}(best|growth|last): \[.*\],$/gm)!;
    expect(gains).toHaveLength(3);
    expect(gains.join()).not.toContain("오늘");
  });
});

it("describeWorkout — 세트를 가장 많이 한 종목을 앞세우고, 안 한 것은 세지 않는다", () => {
  const push = ex("푸시업", [{ reps: 10 }, { reps: 12 }], { exerciseType: "bodyweight", measure: "reps" });
  const plank = ex("플랭크", [{ reps: 0, durationSec: 90 }], { exerciseType: "bodyweight", measure: "time" });
  const none = ex("트레드밀", [{ reps: 0 }], { exerciseType: "cardio" });
  expect(describeWorkout([run(5, 1800), none])).toBe("러닝 5km");
  expect(describeWorkout([squat(80), push, plank])).toBe("푸시업 22회 외 2종목");
  expect(describeWorkout([plank])).toBe("플랭크 1분 30초");
  expect(describeWorkout([], 4)).toBe("전신 인터벌 4분");
  expect(describeWorkout([squat(80)], 8)).toBe("스쿼트 80kg 외 1종목");
  expect(describeWorkout([none])).toBeNull();
  expect(describeWorkout([])).toBeNull();
});
