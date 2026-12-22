// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const audio = vi.hoisted(() => ({ status: "ok", listeners: new Set<() => void>(), turnOn: vi.fn() }));
vi.mock("@/lib/rest-countdown-audio", () => ({
  getRestCountdownAudioStatus: () => audio.status,
  subscribeRestCountdownAudioStatus: (l: () => void) => {
    audio.listeners.add(l);
    return () => audio.listeners.delete(l);
  },
  turnOnRestCountdownAudio: audio.turnOn,
}));
import { RestSoundNotice } from "./rest-sound-notice";

afterEach(cleanup);
const become = (status: string) =>
  act(() => {
    audio.status = status;
    audio.listeners.forEach((l) => l());
  });

it("소리가 막혔을 때만 보이고, 누르면 켠다", () => {
  render(<RestSoundNotice />);
  expect(screen.queryByRole("button")).toBeNull();
  become("checking");
  expect(screen.queryByRole("button")).toBeNull();
  become("blocked");
  fireEvent.click(screen.getByRole("button", { name: /눌러서 소리 켜기/ }));
  expect(audio.turnOn).toHaveBeenCalledOnce();
  become("ok");
  expect(screen.queryByRole("button")).toBeNull();
});
