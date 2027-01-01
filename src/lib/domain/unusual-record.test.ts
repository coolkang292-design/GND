import { describe, expect, it } from "vitest";
import { unusualRecord, type RecordToCheck } from "./unusual-record";

const ask = (r: Partial<RecordToCheck>) =>
  unusualRecord({ name: "러닝", exerciseType: "cardio", measure: null, weightKg: 0, reps: 0, distanceKm: 0, seconds: 0, ...r })?.title ?? null;
const lift = (r: Partial<RecordToCheck>) => ask({ name: "레그프레스", exerciseType: "weight", ...r });

describe("이상한 기록 되묻기", () => {
  it("실제로 저장됐던 잘못된 기록을 잡는다", () => {
    expect(ask({ distanceKm: 20.27, seconds: 1 })).toBe("20.27km를 1초에 뛰는 건 우사인 볼트도 불가능하지 않을까요?");
    expect(ask({ distanceKm: 5, seconds: 4 })).toBe("5km를 4초에 뛰는 건 우사인 볼트도 불가능하지 않을까요?");
    expect(ask({ name: "트레드밀", distanceKm: 2.8, seconds: 81 })).toBe("2.8km를 1분 21초에 뛰는 건 우사인 볼트도 불가능하지 않을까요?");
    expect(ask({ name: "걷기", distanceKm: 4.2, seconds: 248 })).toBe("4.2km를 4분 8초에 걸었다고요? 혹시 날아오셨나요?");
  });

  it("실제로 저장된 멀쩡한 기록에는 묻지 않는다", () => {
    expect(ask({ distanceKm: 13.13, seconds: 4626 })).toBeNull();
    expect(ask({ distanceKm: 8.07, seconds: 2552 })).toBeNull();
    expect(ask({ name: "싸이클", distanceKm: 1.5, seconds: 222 })).toBeNull();
    expect(ask({ name: "평일 걷기·달리기", distanceKm: 3, seconds: 0 })).toBeNull();
    expect(lift({ weightKg: 290, reps: 10 })).toBeNull();
  });

  it("볼트가 실제로 낼 수 있는 속도에는 볼트 얘기를 하지 않는다", () => {
    expect(ask({ distanceKm: 0.1, seconds: 10 })).toBe("0.1km를 10초에 뛰셨다고요? 국가대표도 깜짝 놀라겠는데요?");
    expect(ask({ name: "싸이클", distanceKm: 20, seconds: 60 })).toBe("20km를 1분에요? 자전거에 로켓을 다셨나요?");
  });

  it("경계: 1km 2분 달리기는 괜찮고, 걷기는 4분부터 괜찮다", () => {
    expect(ask({ distanceKm: 1, seconds: 120 })).toBeNull();
    expect(ask({ distanceKm: 1, seconds: 119 })).not.toBeNull();
    expect(ask({ name: "걷기", distanceKm: 1, seconds: 240 })).toBeNull();
    expect(ask({ name: "걷기", distanceKm: 1, seconds: 239 })).not.toBeNull();
  });

  it("너무 먼 거리 · 너무 느린 속도 · 너무 긴 시간", () => {
    expect(ask({ distanceKm: 52, seconds: 18000 })).toBe("52km면 마라톤보다 먼데, 정말 다녀오셨어요?");
    expect(ask({ distanceKm: 0.05, seconds: 1800 })).toBe("0.05km를 30분 동안이요? 거북이랑 산책하셨나요?");
    expect(ask({ name: "줄넘기", seconds: 21600 })).toBe("6시간째 운동이요? 시계 혼자 운동한 거 아닐까요?");
    expect(ask({ name: "줄넘기", seconds: 21599 })).toBeNull();
  });

  it("무게와 횟수에 숫자가 하나 더 들어간 것", () => {
    expect(lift({ weightKg: 600, reps: 10 })).toBe("600kg이요? 북극곰 한 마리를 드신 건가요?");
    expect(lift({ weightKg: 60, reps: 1000 })).toBe("한 세트에 1000회요? 혹시 로봇이세요?");
    expect(ask({ name: "플랭크", exerciseType: "bodyweight", measure: "time", reps: 999, seconds: 60 })).toBeNull();
  });
});
