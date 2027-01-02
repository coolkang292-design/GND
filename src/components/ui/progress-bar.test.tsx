// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgressBar } from "./progress-bar";

afterEach(cleanup);
const fill = () => screen.getByRole("progressbar").firstElementChild as HTMLElement;

describe("ProgressBar", () => {
  it("값과 이름을 읽어 주고 그만큼 채운다", () => {
    render(<ProgressBar percent={70} label="목표 진행률" />);
    const bar = screen.getByRole("progressbar", { name: "목표 진행률" });
    expect(bar.getAttribute("aria-valuenow")).toBe("70");
    expect(fill().style.width).toBe("70%");
  });

  it("범위를 벗어나거나 숫자가 아니면 잘라 낸다", () => {
    const { rerender } = render(<ProgressBar percent={150} label="a" />);
    expect(fill().style.width).toBe("100%");
    rerender(<ProgressBar percent={-5} label="a" />);
    expect(fill().style.width).toBe("0%");
    rerender(<ProgressBar percent={NaN} label="a" />);
    expect(fill().style.width).toBe("0%");
  });

  it("아래 한계는 그림만 넓히고 값은 그대로 읽는다", () => {
    render(<ProgressBar percent={1} label="a" minFill={2} />);
    expect(fill().style.width).toBe("2%");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  });
});

/** 화면마다 막대를 다시 만들면 색·두께가 또 갈라진다 (2027-01-02) */
it("다른 화면이 진행 막대를 따로 만들지 않는다", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
      f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith(".tsx") && !f.name.includes(".test.") ? [join(dir, f.name)] : [],
    );
  const all = files("src").filter((f) => !f.includes("/admin/") && !f.endsWith("ui/progress-bar.tsx"));
  expect(all.length).toBeGreaterThan(100);
  const own = all.filter((f) => /role="progressbar"|h-full[^"`]*rounded-full[^"`]*bg-accent/.test(readFileSync(f, "utf8")));
  expect(own).toEqual(OWN_BARS);
});
/** 여러 색 칸이나 표식이 얹힌 특별한 막대 — 늘리기 전에 공용 막대로 되는지 먼저 본다 */
const OWN_BARS: string[] = [
  // 내 몫이 아무리 작아도 동그라미로 보이는 16px 막대
  "src/components/challenge/donation-status-card.tsx",
];
