// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunState } from "@/lib/domain/run-log";

const api = vi.hoisted(() => ({
  beginRun: vi.fn(), cancelRun: vi.fn(), completeRun: vi.fn(), runStatus: vi.fn(), loadRun: vi.fn(), saveRun: vi.fn(),
}));
vi.mock("@/lib/run-session", () => api);
vi.mock("@/components/record/verification-photo", () => ({ VerificationPhoto: ({ optionalNote, initialAttempt }: { optionalNote?: string; initialAttempt?: unknown }) => <><p>사진 올리는 자리</p><p>{optionalNote}</p>{initialAttempt ? <p>못 올린 사진 있음</p> : null}</> }));
vi.mock("@/components/record/workout-photo-prompt", () => ({ WorkoutPhotoPrompt: ({ required, shot, onUploaded, onFailed, onClose }: { required: boolean; shot?: { file: File } | null; onUploaded: () => void; onFailed: (a: unknown) => void; onClose: () => void }) => <div role="dialog" aria-label="사진 화면">{required ? <p>사진 필수</p> : null}{shot ? <p>찍어 온 사진 {shot.file.name}</p> : null}<button onClick={() => { onUploaded(); onClose(); }}>올림</button><button onClick={() => onFailed({})}>실패</button><button onClick={onClose}>나중에</button></div> }));
const mood = vi.hoisted(() => ({ ask: false, today: vi.fn() }));
vi.mock("@/lib/workout", async (original) => ({ ...(await original<object>()), getTodayCompletedSessions: mood.today }));
// 기분 화면은 아래 한 곳에서만 멈춰 보고, 나머지는 바로 건너뛴다
vi.mock("@/components/record/workout-mood-screen", async () => {
  const { useEffect } = await import("react");
  return {
    WorkoutMoodScreen: ({ sessionId, praise, onDone }: { sessionId: string; praise?: unknown; onDone: () => void }) => {
      useEffect(() => { if (!mood.ask) onDone(); });
      return <div role="dialog" aria-label="기분 화면"><p>기분 대상 {sessionId}</p>{praise ? <p>칭찬 있음</p> : null}<button onClick={onDone}>건너뛰기</button></div>;
    },
  };
});

const closing = vi.hoisted(() => ({ report: vi.fn(), reopen: vi.fn() }));
vi.mock("@/lib/auto-close", () => ({ reportWorkoutActivity: closing.report, reopenAutoClosedWorkout: closing.reopen }));

import { RunPanel } from "./run-panel";

const state = (over: Partial<RunState> = {}): RunState => ({
  sessionId: "s", kind: "run", startedAtMs: Date.now() - 1_830_000, pausedSeconds: 0, pausedAtMs: null, phase: "running", logged: false, ...over,
});
const onSaved = vi.fn();
const show = (over: Partial<Parameters<typeof RunPanel>[0]> = {}) =>
  render(<RunPanel userId="me" photoRequired onSaved={onSaved} {...over} />);
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const ready = () =>
  waitFor(() => expect((screen.getByRole("button", { name: /뛰고 왔어요/ }) as HTMLButtonElement).disabled).toBe(false));

beforeEach(() => {
  vi.clearAllMocks();
  closing.report.mockResolvedValue(undefined);
  closing.reopen.mockResolvedValue({});
  localStorage.setItem("gnd-photo-prompt:me", "off"); // 사진 화면은 아래 따로 본다
  mood.ask = false;
  mood.today.mockResolvedValue([]);
  api.loadRun.mockReturnValue(null);
  api.runStatus.mockResolvedValue("active");
  api.cancelRun.mockResolvedValue(undefined);
  api.beginRun.mockImplementation(async (_u, kind, logged) => state({ kind, logged, startedAtMs: Date.now() }));
  api.completeRun.mockImplementation(async (i) => ({ sessionId: "s", kind: i.kind, km: i.km, seconds: i.seconds, completedAtMs: 1, xp: 110, photoDone: false, photoFailed: false }));
});
afterEach(cleanup);

describe("RunPanel", () => {
  it("뛰고 왔어요 — 거리·시간을 적고, 사진이 없으면 한 번 되묻고 저장한다", async () => {
    show();
    await ready();
    click(/뛰고 왔어요/);
    click(/저장하기/);
    expect(screen.getByRole("alert").textContent).toContain("거리");
    type("거리 km", "5.2");
    type("시간 분", "30");
    click(/저장하기/);
    expect(screen.getByRole("alert").textContent).toContain("5.2km가 챌린지에 더해지지 않아요");
    expect(api.beginRun).not.toHaveBeenCalled();
    click(/사진 없이 저장하기/);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.beginRun).toHaveBeenCalledWith("me", "run", true);
    expect(api.completeRun).toHaveBeenCalledWith(expect.objectContaining({ km: 5.2, seconds: 1800, photo: null }));
    expect(await screen.findByText("사진 올리는 자리")).toBeTruthy(); // 끝난 뒤에도 바로 올릴 수 있다
  });

  it("적는 숫자는 크게, 1km 시간은 분·초로 보인다", async () => {
    show();
    await ready();
    click(/뛰고 왔어요/);
    // globals.css가 입력 칸을 16px !important로 고정한다. `!`가 빠지면 숫자가 다시 작아진다
    for (const label of ["거리 km", "시간 분", "시간 초"]) {
      expect(screen.getByLabelText(label).className).toMatch(/text-\[3\dpx\]!/);
    }
    type("거리 km", "5.2");
    type("시간 분", "31");
    type("시간 초", "13");
    expect(screen.getByTestId("run-pace").textContent).toContain("6분 00초");
    click(/저장하기/);
    click(/사진 없이 저장하기/);
    await screen.findByText("31:13");
    expect(screen.getByText("1km에").parentElement?.textContent).toBe("1km에6분 00초");
  });

  it("52km는 맞는지 되묻는다", async () => {
    show({ photoRequired: false });
    await ready();
    click(/뛰고 왔어요/);
    type("거리 km", "52");
    type("시간 분", "300");
    click(/저장하기/);
    expect(screen.getByText("52km면 마라톤보다 먼데, 정말 다녀오셨어요?")).toBeTruthy();
    expect(api.completeRun).not.toHaveBeenCalled();
    click(/네, 맞아요/);
    await waitFor(() => expect(api.completeRun).toHaveBeenCalled());
  });

  it("5km를 1분에 뛰었다고 적으면 되묻고, 고치면 그대로 저장된다", async () => {
    show({ photoRequired: false });
    await ready();
    click(/뛰고 왔어요/);
    type("거리 km", "5");
    type("시간 분", "1");
    click(/저장하기/);
    expect(screen.getByText("5km를 1분에 뛰는 건 우사인 볼트도 불가능하지 않을까요?")).toBeTruthy();
    click(/고칠게요/);
    expect(api.completeRun).not.toHaveBeenCalled();
    type("시간 분", "31");
    click(/저장하기/);
    await waitFor(() => expect(api.completeRun).toHaveBeenCalled());
  });

  it("시작 → 시계 → 끝을 누르면 잰 시간이 채워져 있다", async () => {
    show();
    await ready();
    click(/걷기/);
    api.beginRun.mockResolvedValue(state({ kind: "walk" }));
    click(/걷기 시작/);
    await screen.findByRole("timer");
    expect(screen.getByRole("timer").textContent).toMatch(/^30:3/);
    click(/걷기 끝/);
    expect((screen.getByLabelText("시간 분") as HTMLInputElement).value).toBe("30");
  });

  it("새로 열어도 달리던 시계가 이어진다", async () => {
    api.loadRun.mockReturnValue(state());
    show();
    expect(await screen.findByText("이어서 보기")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /달리기 시작/ })).toBeNull();
  });

  it("저장하다 멈춘 빈 운동은 지워서 다음 운동을 막지 않는다", async () => {
    const left = state({ logged: true, phase: "form" });
    api.loadRun.mockReturnValue(left);
    show();
    await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith("me", left));
    await ready();
    api.completeRun.mockRejectedValue(new Error("network"));
    click(/뛰고 왔어요/);
    type("거리 km", "5");
    type("시간 분", "30");
    click(/저장하기/);
    click(/사진 없이 저장하기/);
    expect((await screen.findByRole("alert")).textContent).toContain("인터넷 연결");
    expect((screen.getByLabelText("거리 km") as HTMLInputElement).value).toBe("5"); // 적은 값은 그대로
    fireEvent.click(screen.getAllByRole("button", { name: /닫기/ })[0]);
    await waitFor(() => expect(api.cancelRun).toHaveBeenCalledTimes(2));
  });

  it("페이스 기준이 있는 방 — 걷기를 숨기고, 느리면 저장 전에 알리고 사진을 조르지 않는다", async () => {
    show({ paceLimit: 600 });
    await ready();
    expect(screen.queryByRole("button", { name: "걷기" })).toBeNull();
    expect(screen.getByText("1km 10분 이하")).toBeTruthy();
    click(/뛰고 왔어요/);
    expect(screen.queryByRole("button", { name: "걷기" })).toBeNull();
    type("거리 km", "3");
    type("시간 분", "30");
    expect(screen.queryByText(/느려서/)).toBeNull(); // 딱 10분은 인정
    expect(screen.getByText("+3.0km")).toBeTruthy();
    type("시간 분", "36");
    expect(screen.getByText("1km 10분보다 느려서 챌린지 거리에 더해지지 않아요")).toBeTruthy();
    expect(screen.queryByText("+3.0km")).toBeNull();
    click(/저장하기/);
    expect(api.beginRun).not.toHaveBeenCalled();
    click(/그대로 저장/);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await screen.findByText("잘했어요!")).toBeTruthy();
    expect(screen.getByText(/느려서 챌린지 거리에 더해지지 않아요/)).toBeTruthy();
    expect(screen.queryByText(/사진을 올려야/)).toBeNull();
  });

  it("기록 탭에서는 걷기도 적을 수 있고, 챌린지에 안 더해진다고 알린다", async () => {
    show({ paceLimit: 600, variant: "record" });
    await waitFor(() => screen.getByRole("button", { name: /뛰고 왔어요/ }));
    click(/뛰고 왔어요/);
    click(/^걷기$/);
    type("거리 km", "3");
    type("시간 분", "25");
    expect(screen.getByText("걷기는 챌린지 거리에 더해지지 않아요")).toBeTruthy();
  });

  it("기록 탭에서는 뛰고 왔어요 버튼 하나만 있다", async () => {
    show({ variant: "record" });
    await ready();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("곧 시작할 사진 필수 방 (2026-12-27)", () => {
  const upcoming = { startDate: "2027-01-01", paceLimit: 600 };
  const open = async (over: Partial<Parameters<typeof RunPanel>[0]> = {}) => {
    show({ variant: "record", photoRequired: false, upcoming, ...over });
    await ready();
    click(/뛰고 왔어요/);
  };

  it("시작 전에도 사진이 필요해진다고 말하고, 저장은 막지 않는다", async () => {
    await open();
    expect(screen.getByText("1월 1일부터는 사진을 올려야 챌린지에 더해져요")).toBeTruthy();
    expect(screen.queryByText(/안 올려도 돼요/)).toBeNull();
    type("거리 km", "5");
    type("시간 분", "30");
    click(/저장하기/);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await screen.findByText("1월 1일부터는 꼭 올려 주세요")).toBeTruthy();
  });

  it("어차피 안 더해질 걷기·느린 달리기에는 사진을 조르지 않는다", async () => {
    await open();
    type("거리 km", "5");
    type("시간 분", "51");
    expect(screen.getByText("사진 (안 올려도 돼요)")).toBeTruthy();
    type("시간 분", "50");
    expect(screen.getByText(/1월 1일부터는/)).toBeTruthy();
    click(/^걷기$/);
    expect(screen.getByText("사진 (안 올려도 돼요)")).toBeTruthy();
  });

  it("이미 사진 필수 방에서 달리는 중이면 그 방의 말이 먼저다", async () => {
    await open({ photoRequired: true });
    expect(screen.getByText("사진을 올려야 더해져요")).toBeTruthy();
    expect(screen.queryByText(/1월 1일부터는/)).toBeNull();
  });

  it("그런 방이 없으면 예전 그대로다", async () => {
    await open({ upcoming: null });
    expect(screen.getByText("사진 (안 올려도 돼요)")).toBeTruthy();
  });
});

describe("RunPanel — 저장 뒤 사진 찍기 화면", () => {
  const saveRunWithoutPhoto = async () => {
    localStorage.removeItem("gnd-photo-prompt:me");
    show();
    await ready();
    click(/뛰고 왔어요/);
    type("거리 km", "5.2");
    type("시간 분", "30");
    click(/^저장하고 땀샷 인증$/);
    await screen.findByRole("dialog", { name: "사진 화면" });
  };
  const camera = () => document.querySelector("[data-finish-camera]") as HTMLInputElement;
  const shoot = () =>
    fireEvent.change(camera(), { target: { files: [new File(["x"], "run.jpg", { type: "image/jpeg" })] } });
  const fill = async () => {
    localStorage.removeItem("gnd-photo-prompt:me");
    URL.createObjectURL = vi.fn(() => "blob:p");
    URL.revokeObjectURL = vi.fn();
    show();
    await ready();
    click(/뛰고 왔어요/);
    type("거리 km", "5.2");
    type("시간 분", "30");
  };

  it("저장을 누른 그 자리에서 카메라가 열리고, 찍은 사진이 사진 화면으로 간다", async () => {
    await fill();
    const open = vi.spyOn(camera(), "click");
    click(/^저장하고 땀샷 인증$/);
    expect(open).toHaveBeenCalledTimes(1); // 저장을 기다리지 않는다
    shoot();
    expect(await screen.findByText("찍어 온 사진 run.jpg")).toBeTruthy();
  });

  it("카메라를 그냥 닫으면 다시 조르지 않고 결과로 간다", async () => {
    await saveRunWithoutPhoto();
    fireEvent(camera(), new Event("cancel", { bubbles: true }));
    expect(screen.queryByRole("dialog", { name: "사진 화면" })).toBeNull();
    expect(screen.getByText("기록했어요")).toBeTruthy();
  });

  it("저장에 실패해도 찍은 사진은 남고, 다시 저장하면 같이 간다", async () => {
    api.completeRun.mockRejectedValueOnce(new Error("network"));
    await fill();
    click(/^저장하고 땀샷 인증$/);
    shoot();
    expect(await screen.findByAltText("올릴 사진")).toBeTruthy();
    click(/^저장하기$/);
    await waitFor(() => expect(api.completeRun).toHaveBeenCalledTimes(2));
    expect(api.completeRun.mock.calls[1][0].photo.file.name).toBe("run.jpg");
  });

  it("사진 필수 방에서 사진 없이 저장하면 한 번 알리고, 카메라도 사진 화면도 없다", async () => {
    await fill();
    const open = vi.spyOn(camera(), "click");
    click(/^사진 없이 저장하기$/);
    expect(screen.getByText(/챌린지에 더해지지 않아요/)).toBeTruthy();
    expect(api.completeRun).not.toHaveBeenCalled();
    click(/^사진 없이 저장하기$/);
    expect(await screen.findByText("기록했어요")).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "사진 화면" })).toBeNull();
  });

  it("되묻지 않고 저장한 뒤 사진 화면을 먼저 보여 준다. 나중에 하면 결과로 간다", async () => {
    await saveRunWithoutPhoto();
    expect(api.completeRun).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("기록했어요")).toBeNull();
    expect(screen.getByText("사진 필수")).toBeTruthy();
    click(/^나중에$/);
    expect(screen.getByText("기록했어요")).toBeTruthy();
    expect(screen.getByText("사진을 올려야 5.2km가 더해져요")).toBeTruthy();
  });

  it("칭찬은 사진 화면에서 못 본 사람에게만 기분 화면에서 보여 준다", async () => {
    mood.ask = true;
    api.completeRun.mockResolvedValue({ sessionId: "s", kind: "run", km: 5.2, seconds: 1800, completedAtMs: 1, xp: 110, photoDone: false, photoFailed: false, praise: { nickname: "오뎅", praises: [{ fact: "사실", effort: "행동" }] } });
    await saveRunWithoutPhoto();
    click(/^나중에$/);
    expect(screen.getByRole("dialog", { name: "기분 화면" })).toBeTruthy();
    expect(screen.queryByText("칭찬 있음")).toBeNull();
    cleanup();
    await saveRunWithoutPhoto();
    fireEvent(camera(), new Event("cancel", { bubbles: true })); // 찍다 말았다
    expect(screen.getByText("칭찬 있음")).toBeTruthy();
  });

  it("올리면 바로 결과로 가고 더해졌다고 말한다", async () => {
    await saveRunWithoutPhoto();
    click(/^올림$/);
    expect(screen.queryByRole("dialog", { name: "사진 화면" })).toBeNull();
    expect(screen.getByText("5.2km 더했어요!")).toBeTruthy();
  });

  it("사진 다음에 기분을 묻고, 오늘 첫 운동에 붙인다", async () => {
    mood.ask = true;
    mood.today.mockResolvedValue([{ id: "first", title: null }, { id: "s", title: null }]);
    await saveRunWithoutPhoto();
    click(/^나중에$/);
    expect(await screen.findByText("기분 대상 first")).toBeTruthy();
    expect(screen.queryByText("기록했어요")).toBeNull();
    click(/^건너뛰기$/);
    expect(screen.getByText("기록했어요")).toBeTruthy();
  });

  it("못 올리고 나중에를 누르면 그 사진을 결과 화면이 이어받는다", async () => {
    await saveRunWithoutPhoto();
    click(/^실패$/);
    click(/^나중에$/);
    expect(screen.getByText("못 올린 사진 있음")).toBeTruthy();
  });
});

describe("종료를 안 누른 달리기", () => {
  const openClosed = async (over: Partial<RunState> = {}) => {
    api.loadRun.mockReturnValue(state({ startedAtMs: Date.now() - 4 * 3_600_000, ...over }));
    api.runStatus.mockResolvedValue("auto-closed");
    show({ photoRequired: false });
    await screen.findByText("종료를 안 눌러서 운동을 닫아 뒀어요");
  };

  it("시작하면 서버에 알리고, 뛰고 와서 적는 기록은 알리지 않는다", async () => {
    show();
    await ready();
    click(/달리기 시작/);
    await waitFor(() => expect(closing.report).toHaveBeenCalledTimes(1));
    expect(closing.report.mock.calls[0][1]).toMatchObject({ kind: "cardio", targetSeconds: null });
  });
  it("뛰고 왔어요는 알리지 않는다", async () => {
    show({ photoRequired: false });
    await ready();
    click(/뛰고 왔어요/);
    type("거리 km", "5");
    type("시간 분", "30");
    click(/^저장하기$/);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(closing.report).not.toHaveBeenCalled();
  });
  it("닫힌 달리기는 시간 칸이 비어 있고, 적은 값으로 저장한다", async () => {
    await openClosed();
    expect((screen.getByLabelText("시간 분") as HTMLInputElement).value).toBe("");
    type("거리 km", "5");
    type("시간 분", "30");
    click(/^저장하기$/);
    await waitFor(() => expect(api.completeRun).toHaveBeenCalledWith(expect.objectContaining({ closed: true, seconds: 1800 })));
  });
  it("아직 안 끝났다고 하면 다시 열고 시계로 돌아간다", async () => {
    await openClosed();
    click(/아직 안 끝났어요/);
    await waitFor(() => expect(closing.reopen).toHaveBeenCalledWith("s"));
    await waitFor(() => expect(screen.queryByText("종료를 안 눌러서 운동을 닫아 뒀어요")).toBeNull());
    expect(api.saveRun).toHaveBeenLastCalledWith("me", expect.objectContaining({ phase: "running", autoCloseExtendedAtMs: expect.any(Number) }));
  });
  it("기록 안 남기기는 한 번 더 묻고 지운다", async () => {
    await openClosed();
    click(/기록 안 남기기/);
    expect(api.cancelRun).not.toHaveBeenCalled();
    click(/정말 지울게요/);
    await waitFor(() => expect(api.cancelRun).toHaveBeenCalled());
  });
  it("묻는 시각이 지난 시계를 다시 열면 아직 하는 중으로 본다", async () => {
    api.loadRun.mockReturnValue(state({ startedAtMs: Date.now() - 2.2 * 3_600_000 }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: /이어서 보기/ }));
    expect(api.saveRun).toHaveBeenLastCalledWith("me", expect.objectContaining({ autoCloseExtendedAtMs: expect.any(Number) }));
  });
});
