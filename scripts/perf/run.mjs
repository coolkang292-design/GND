import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { backend, sessionId, startFixture } from "./fixture.mjs";
import { installRecorder } from "./measure.mjs";

const app = new URL(process.env.GND_PERF_APP ?? "http://127.0.0.1:3069");
assert.equal(app.protocol, "http:");
assert.equal(app.hostname, "127.0.0.1", "Run against the local app with the synthetic backend");
const sampleCount = Number(process.env.GND_PERF_SAMPLES ?? 20);
assert.ok(Number.isInteger(sampleCount) && sampleCount > 0 && sampleCount <= 50);
const focus = process.env.GND_PERF_FOCUS ?? "all";
assert.ok(["all", "feed-return", "cold"].includes(focus));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.GND_PERF_PLAYWRIGHT ?? "playwright");
const fixture = await startFixture();
let browser;

const samples = [];
const initialPlan = (page) => page.getByRole("button", { name: "퀘스트 시작하기", exact: true });
// Keep this benchmark comparable to the version without previews. An item
// only counts as usable once it has its normal action buttons and stats.
const firstCard = (page) => page.locator("main article:not([data-feed-preview])")
  .filter({ hasText: "연습 기록 1" }).first();
const afterFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const isRepsWrite = (response) => {
  const request = response.request();
  if (new URL(response.url()).pathname !== "/rest/v1/workout_plans" || !["PATCH", "POST"].includes(request.method())) return false;
  return request.postDataJSON()?.exercises?.[0]?.sets?.[0]?.reps === 12;
};

async function measure(page, scenario, entry, workload, action, ready, navigation = false) {
  if (navigation) {
    await action();
    await page.evaluate((name) => globalThis.gndPerf.start(name, 0), scenario);
  } else {
    await page.evaluate((name) => globalThis.gndPerf.start(name), scenario);
    await action();
  }
  await ready();
  return capture(page, scenario, entry, workload);
}

async function trial(workload, count) {
  fixture.reset(count);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Seoul", serviceWorkers: "block" });
  await context.addInitScript(installRecorder);
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const tab = (path) => page.locator(`nav a[href="${path}"]`).click();
  const goto = (path) => page.goto(new URL(path, app).href, { waitUntil: "domcontentloaded" });
  const plan = () => initialPlan(page).waitFor();
  const feed = () => firstCard(page).waitFor();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await measure(page, "record-entry", "cold", workload, () => goto("/record"), plan, true);
    await measure(page, "feed-entry", "first-tab", workload, () => tab("/feed"), feed);
    if (count > 20) {
      await measure(page, "feed-scroll", "warm", workload, () => page.locator("main").evaluate((main) => {
        main.scrollTop = main.scrollHeight;
      }), () => page.getByText("연습 기록 21", { exact: true }).waitFor({ state: "attached" }));
    }
    await measure(page, "record-entry", "warm", workload, () => tab("/record"), plan);
    await initialPlan(page).click();
    const reps = page.locator('input[inputmode="numeric"]').first();
    await reps.waitFor();
    await page.evaluate(() => globalThis.gndPerf.start("record-save"));
    const [saved] = await Promise.all([
      page.waitForResponse(isRepsWrite),
      measure(page, "record-set", "warm", workload, () => reps.fill("12"),
        () => page.getByText(/1세트 · 12회/).first().waitFor()),
    ]);
    assert.equal(await reps.inputValue(), "12");
    assert.ok(saved.ok());
    await page.getByTestId("plan-save-status").getByText("저장 완료", { exact: true }).waitFor();
    await capture(page, "record-save", "warm", workload);
    assert.equal(fixture.lastPlan().exercises[0].sets[0].reps, 12, "The synthetic server must receive the edited reps");

    await page.getByRole("button", { name: "운동 추가", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "운동 검색" }).or(page.getByRole("textbox", { name: "운동 검색" }));
    await search.fill("바벨 스쿼트");
    await page.getByRole("button", { name: /바벨 스쿼트/ }).first().click();
    await measure(page, "record-add", "warm", workload,
      () => page.getByRole("button", { name: "운동 1개 바로 추가" }).click(),
      () => page.getByRole("button", { name: "바벨 스쿼트 삭제" }).waitFor());
    await page.getByTestId("plan-save-status").getByText("저장 완료", { exact: true }).waitFor();
    assert.ok(fixture.lastPlan().exercises.some((exercise) => exercise.name === "바벨 스쿼트"));

    await measure(page, "feed-entry", "warm", workload, () => tab("/feed"), feed);
    await measureFeedReturn(page, workload, count);
    assert.deepEqual(errors, [], "Unexpected browser error");
  } catch (error) {
    if (process.env.GND_PERF_DEBUG === "1") {
      console.error(await page.locator("main").innerText({ timeout: 1000 }).catch(() => "No main element"));
      console.error(errors);
    }
    throw error;
  } finally {
    await context.close();
  }
}

async function measureFeedReturn(page, workload, count) {
  const newTitle = "연습 기록 1 갱신";
  fixture.renameLatest(newTitle);
  const refreshed = await measure(page, "feed-resume-event", "warm", workload, async () => {
    await page.evaluate(() => {
      // The refresh handler reads wall time synchronously. Keep the browser's
      // performance clock intact so it shares its origin with Resource Timing.
      const originalNow = Date.now;
      Date.now = () => originalNow() + 31_000;
      try {
        document.dispatchEvent(new Event("visibilitychange"));
      } finally {
        Date.now = originalNow;
      }
    });
  }, () => page.getByText(newTitle, { exact: true }).waitFor());
  assert.ok(refreshed.requests.length > 0, "Feed refresh must be visible in Resource Timing");
  const deepUrl = new URL(`/feed?session=${sessionId(count)}`, app);
  await measure(page, "feed-deep-link", "warm-reload", workload,
    () => page.goto(deepUrl.href, { waitUntil: "domcontentloaded" }),
    () => page.locator("main article").first().getByText(`연습 기록 ${count}`, { exact: true }).waitFor(), true);
}

async function feedReturnTrial(workload, count) {
  fixture.reset(count);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Seoul", serviceWorkers: "block" });
  await context.addInitScript(installRecorder);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await page.goto(new URL("/feed", app).href, { waitUntil: "domcontentloaded" });
    await firstCard(page).waitFor();
    await measureFeedReturn(page, workload, count);
  } finally {
    await context.close();
  }
}

async function capture(page, scenario, entry, workload) {
  await page.evaluate(afterFrame);
  await page.evaluate((name) => globalThis.gndPerf.stop(name), scenario);
  const result = await page.evaluate(([name, api]) => globalThis.gndPerf.sample(name, api), [scenario, backend]);
  samples.push({ scenario, entry, workload, ...result });
  return result;
}

async function coldTrials(workload, count, includeRecord = false) {
  fixture.reset(count);
  const scenarios = [
    ["feed-entry", "/feed", (page) => firstCard(page)],
    ["feed-deep-link", `/feed?session=${sessionId(count)}`, (page) =>
      page.locator("main article").first().getByText(`연습 기록 ${count}`, { exact: true })],
  ];
  if (includeRecord) scenarios.unshift(["record-entry", "/record", initialPlan]);
  for (const [scenario, path, content] of scenarios) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Seoul", serviceWorkers: "block" });
    await context.addInitScript(installRecorder);
    try {
      const page = await context.newPage();
      await measure(page, scenario, "cold", workload,
        () => page.goto(new URL(path, app).href, { waitUntil: "domcontentloaded" }),
        () => content(page).waitFor({ timeout: 7000 }), true);
    } finally {
      await context.close();
    }
  }
}

function stats(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const at = (percentile) => sorted[Math.ceil(sorted.length * percentile) - 1];
  return { mean: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length), p50: at(0.5), p95: at(0.95) };
}

function summary() {
  const groups = Map.groupBy(samples, (sample) => `${sample.workload}/${sample.scenario}/${sample.entry}`);
  return [...groups].map(([name, group]) => ({
    name,
    samples: group.length,
    durationMs: stats(group.map((row) => row.durationMs)),
    requests: stats(group.map((row) => row.requests.length)),
    bytes: stats(group.map((row) => row.requests.reduce((sum, request) => sum + (request.bytes ?? 0), 0))),
    unknownBytes: group.reduce((sum, row) => sum + row.requests.filter((request) => request.bytes === null).length, 0),
    operations: [...new Set(group.flatMap((row) => row.requests.map((request) => request.operation)))].sort(),
  }));
}

try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--no-proxy-server"],
  });
  for (const [workload, count] of [["small", 8], ["large", 45]]) {
    for (let index = 0; index < sampleCount; index += 1) {
      if (focus === "feed-return") {
        await feedReturnTrial(workload, count);
      } else if (focus === "cold") {
        await coldTrials(workload, count, true);
      } else {
        await trial(workload, count);
        await coldTrials(workload, count);
      }
    }
    console.error(`Measured ${workload}: ${sampleCount} runs per scenario`);
  }
  const output = { browser: browser.version(), fixture: { small: 8, large: 45, delayMs: 35 }, samples, summary: summary() };
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(output, null, 2));
  console.table(output.summary.map(({ name, samples, durationMs, requests, bytes, unknownBytes }) =>
    ({ name, samples, p50Ms: durationMs.p50, p95Ms: durationMs.p95, meanRequests: requests.mean, meanBytes: bytes.mean, unknownBytes })));
} finally {
  await browser?.close();
  await fixture.close();
}
