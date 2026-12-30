// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocalExercise } from "@/lib/workout";
import { ExerciseReorderSheet } from "./exercise-reorder-sheet";

afterEach(cleanup);

const ex = (name: string, marks: string): LocalExercise => ({
  key: name,
  name,
  bodyPart: "가슴",
  exerciseType: "weight",
  measure: null,
  isCustom: false,
  sets: [...marks].map((mark, i) => ({
    key: `${name}${i}`,
    weightKg: 20,
    reps: 10,
    distanceKm: 0,
    durationMin: 0,
    done: mark === "x",
    effortFeedback: null,
  })),
});

function setup() {
  const handlers = { onMove: vi.fn(), onRemove: vi.fn(), onClose: vi.fn() };
  render(
    <ExerciseReorderSheet
      exercises={[ex("벤치", "xx"), ex("스쿼트", "xoo"), ex("런지", "oo")]}
      currentKey="스쿼트"
      nextKey="런지"
      {...handlers}
    />,
  );
  return handlers;
}

describe("ExerciseReorderSheet", () => {
  it("끝낸 것·지금·다음을 말해 준다", () => {
    setup();
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("끝냄");
    expect(rows[1]).toContain("지금 · 1/3세트");
    expect(rows[2]).toContain("다음 · 2세트");
  });

  it("화살표로 한 칸씩 옮기고, 끝 줄에서는 잠긴다", () => {
    const { onMove } = setup();
    fireEvent.click(screen.getByRole("button", { name: "런지 위로" }));
    expect(onMove).toHaveBeenCalledWith(2, 1);
    fireEvent.click(screen.getByRole("button", { name: "벤치 아래로" }));
    expect(onMove).toHaveBeenLastCalledWith(0, 1);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "벤치 위로" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "런지 아래로" }).disabled).toBe(true);
  });

  it("끄는 동안에는 옮기지 않고 손을 뗄 때 한 번만 옮긴다", () => {
    const { onMove } = setup();
    const handle = screen.getByRole("button", { name: "벤치 순서 이동" });
    fireEvent.pointerDown(handle, { clientY: 100 });
    fireEvent.pointerMove(handle, { clientY: 160 });
    fireEvent.pointerMove(handle, { clientY: 225 });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { clientY: 225 });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith(0, 2);
  });

  it("끌기가 끊기면 순서를 그대로 둔다", () => {
    const { onMove } = setup();
    const handle = screen.getByRole("button", { name: "벤치 순서 이동" });
    fireEvent.pointerDown(handle, { clientY: 100 });
    fireEvent.pointerMove(handle, { clientY: 225 });
    fireEvent.pointerCancel(handle);
    fireEvent.pointerUp(handle, { clientY: 225 });
    expect(onMove).not.toHaveBeenCalled();
  });
});
