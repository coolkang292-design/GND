// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinishCameraInput } from "@/components/record/finish-camera-input";
import { useFinishCamera } from "./use-finish-camera";

let cam: ReturnType<typeof useFinishCamera>;
const onAnswer = vi.fn();
function Host() {
  const c = useFinishCamera(onAnswer);
  return <><FinishCameraInput attach={c.attach} onChange={c.onChange} /><Grab c={c} /></>;
}
function Grab({ c }: { c: ReturnType<typeof useFinishCamera> }) {
  return <button onClick={() => { cam = c; }}>잡기</button>;
}
const input = () => document.querySelector("[data-finish-camera]") as HTMLInputElement;
const file = new File(["x"], "a.jpg", { type: "image/jpeg" });

beforeEach(() => {
  vi.clearAllMocks();
  const { getByText } = render(<Host />);
  fireEvent.click(getByText("잡기"));
});
afterEach(cleanup);

describe("종료 버튼이 여는 카메라", () => {
  it("누른 그 자리에서 바로 카메라 입력을 연다", () => {
    const click = vi.spyOn(input(), "click").mockImplementation(() => {});
    cam.open("a");
    expect(click).toHaveBeenCalledTimes(1);
    expect(input().getAttribute("capture")).toBe("environment");
    expect(cam.answerFor("a")).toBe("waiting");
  });

  it("찍으면 사진을 들고 있고, 다른 운동에는 주지 않는다", () => {
    cam.open("a");
    fireEvent.change(input(), { target: { files: [file] } });
    expect(cam.answerFor("a")).toMatchObject({ file });
    expect(onAnswer).toHaveBeenCalledWith("a", expect.objectContaining({ file }));
    expect(cam.answerFor("b")).toBeNull();
  });

  it("카메라를 그냥 닫으면 안 찍기로 한 것이다", () => {
    cam.open("a");
    fireEvent(input(), new Event("cancel", { bubbles: true }));
    expect(cam.answerFor("a")).toBe("none");
    expect(onAnswer).toHaveBeenCalledWith("a", "none");
  });

  it("사진 없이 끝내기는 카메라를 열지 않는다", () => {
    const click = vi.spyOn(input(), "click");
    cam.skip("a");
    expect(cam.answerFor("a")).toBe("none");
    expect(click).not.toHaveBeenCalled();
  });
});
