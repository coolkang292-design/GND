// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AutoClosedRecap } from "@/lib/domain/auto-close";
import { newSet, type LocalExercise } from "@/lib/workout";
import { AutoClosedSheet, StillGoingSheet } from "./auto-closed-sheet";

afterEach(cleanup);

const recap = (over: Partial<AutoClosedRecap> = {}): AutoClosedRecap => ({
  doneSetCount: 3, strengthSeconds: 1860, lastDoneAtMs: 1, pendingCardio: [], intervalMinutes: null, ...over,
});
const run = { exerciseKey: "r", setKey: "r-0", name: "러닝", needsDistance: true };
const bike = { exerciseKey: "b", setKey: "b-0", name: "실내자전거", needsDistance: false };
const bench: LocalExercise = {
  key: "bench", name: "벤치프레스", bodyPart: "가슴", exerciseType: "weight", measure: null, isCustom: false,
  sets: [{ ...newSet({ weightKg: 50, reps: 10, done: true }), key: "s0" }, { ...newSet(), key: "s1" }],
};
const show = (over: Partial<Parameters<typeof AutoClosedSheet>[0]> = {}) => {
  const f = { onSave: vi.fn(), onEditSet: vi.fn(), onDiscard: vi.fn(), onStillGoing: vi.fn() };
  render(<AutoClosedSheet recap={recap()} exercises={[bench]} busy={false} error={null} {...f} {...over} />);
  return f;
};
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("닫힌 운동 확인 화면", () => {
  it("완료한 세트와 시간을 보여 주고 바로 저장할 수 있다", () => {
    const f = show();
    expect(screen.getByText("완료한 3세트 · 31분")).toBeTruthy();
    fireEvent.click(button("이대로 저장"));
    expect(f.onSave).toHaveBeenCalledWith({ cardio: [], intervalDone: null });
  });

  it("유산소 칸은 비어 있고, 적기 전에는 저장이 잠긴다", () => {
    const f = show({ recap: recap({ pendingCardio: [run] }) });
    expect((screen.getByLabelText("러닝 시간 분") as HTMLInputElement).value).toBe("");
    expect(button("이대로 저장").disabled).toBe(true);
    type("러닝 시간 분", "30");
    type("러닝 거리 km", "5,2");
    fireEvent.click(button("이대로 저장"));
    expect(f.onSave).toHaveBeenCalledWith({
      cardio: [{ setKey: "r-0", did: true, seconds: 1800, km: 5.2 }], intervalDone: null,
    });
  });
  it("거리를 모르면 비워 둘 수 있다", () => {
    const f = show({ recap: recap({ pendingCardio: [run] }) });
    type("러닝 시간 분", "30");
    fireEvent.click(button("이대로 저장"));
    expect(f.onSave.mock.calls[0][0].cardio[0].km).toBe(0);
  });
  it.each(["0", "360"])("시간이 %s분이면 잠긴다", (minutes) => {
    show({ recap: recap({ pendingCardio: [run] }) });
    type("러닝 시간 분", minutes);
    expect(button("이대로 저장").disabled).toBe(true);
  });
  it("안 했어요를 고르면 저장이 열린다", () => {
    const f = show({ recap: recap({ pendingCardio: [run] }) });
    fireEvent.click(button("러닝 안 했어요"));
    fireEvent.click(button("이대로 저장"));
    expect(f.onSave).toHaveBeenCalledWith({ cardio: [{ setKey: "r-0", did: false }], intervalDone: null });
  });
  it("거리로 재지 않는 종목에는 거리 칸이 없다", () => {
    show({ recap: recap({ pendingCardio: [bike] }) });
    expect(screen.queryByLabelText("실내자전거 거리 km")).toBeNull();
  });
  it("한 것이 하나도 없으면 저장이 잠긴다", () => {
    show({ recap: recap({ doneSetCount: 0, strengthSeconds: 0, lastDoneAtMs: null, pendingCardio: [run] }) });
    fireEvent.click(button("러닝 안 했어요"));
    expect(button("이대로 저장").disabled).toBe(true);
  });

  it("인터벌은 답하기 전에 저장이 잠긴다", () => {
    const f = show({ recap: recap({ intervalMinutes: 8 }) });
    expect(screen.getByText("인터벌 8분, 끝까지 했나요?")).toBeTruthy();
    expect(button("이대로 저장").disabled).toBe(true);
    fireEvent.click(button("끝까지 했어요"));
    fireEvent.click(button("이대로 저장"));
    expect(f.onSave).toHaveBeenCalledWith({ cardio: [], intervalDone: true });
  });

  it("고치기는 완료한 세트만 보여 주고, 고친 값을 넘긴다", () => {
    const f = show();
    fireEvent.click(button("고치기"));
    expect(screen.queryByLabelText("벤치프레스 2세트 횟수")).toBeNull();
    type("벤치프레스 1세트 횟수", "12");
    expect(f.onEditSet).toHaveBeenLastCalledWith("s0", { reps: 12 });
    fireEvent.click(button("벤치프레스 1세트 빼기"));
    expect(f.onEditSet).toHaveBeenLastCalledWith("s0", { done: false });
  });

  it("기록 안 남기기는 한 번 더 묻는다", () => {
    const f = show();
    fireEvent.click(button("기록 안 남기기"));
    expect(f.onDiscard).not.toHaveBeenCalled();
    fireEvent.click(button("정말 지울게요"));
    expect(f.onDiscard).toHaveBeenCalledTimes(1);
  });
  it("아직 운동 중이에요", () => {
    const f = show();
    fireEvent.click(button("아직 운동 중이에요"));
    expect(f.onStillGoing).toHaveBeenCalledTimes(1);
  });
  it("Esc로 닫히지 않는다", () => {
    const f = show();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(Object.values(f).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });
  it("처리 중에는 전부 잠그고, 오류는 알린다", () => {
    show({ busy: true, error: "저장하지 못했어요" });
    expect((screen.getAllByRole("button") as HTMLButtonElement[]).every((b) => b.disabled)).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe("저장하지 못했어요");
  });
});

describe("아직 운동 중이에요?", () => {
  it("두 버튼이 각각 제 일을 한다", () => {
    const f = { onStillGoing: vi.fn(), onFinish: vi.fn() };
    render(<StillGoingSheet busy={false} {...f} />);
    fireEvent.click(button("아직 하는 중"));
    fireEvent.click(button("운동 끝내기"));
    expect([f.onStillGoing, f.onFinish].map((m) => m.mock.calls.length)).toEqual([1, 1]);
  });
});
