/**
 * Runs inside the measured browser. Output contains only timings, sizes and
 * operation names. Keep the raw Resource Timing entries in that browser.
 */
export function installRecorder() {
  performance.setResourceTimingBufferSize(1000);
  const tasks = [];
  const supportsLongTasks = PerformanceObserver.supportedEntryTypes?.includes("longtask");
  if (supportsLongTasks) {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) tasks.push(entry);
    }).observe({ type: "longtask", buffered: true });
  }
  const starts = new Map();
  const completed = new Map();
  globalThis.gndPerf = {
    start(name, startTime = performance.now()) {
      starts.set(name, startTime);
      completed.delete(name);
    },
    stop(name) {
      const start = starts.get(name);
      if (start === undefined) throw new Error("Missing measurement start");
      const end = performance.now();
      performance.clearMeasures(`gnd:${name}`);
      performance.measure(`gnd:${name}`, { start, end });
      completed.set(name, { start, end });
    },
    sample(name, backend) {
      const { start, end } = completed.get(name);
      const resources = performance.getEntriesByType("resource").filter(
        (entry) => entry.startTime >= start && entry.startTime < end,
      );
      const requests = resources.flatMap((entry) => {
        const { origin, pathname } = new URL(entry.name);
        if (origin !== backend) return [];
        const match = pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/);
        const operation = match
          ? `${match[1] ?? ""}${match[2]}`
          : pathname === "/storage/v1/object/sign/workout-images"
            ? "photo-sign"
            : pathname.startsWith("/storage/v1/object/sign/")
              ? "photo"
              : pathname.startsWith("/auth/v1/")
                ? "auth"
                : "other";
        const available = entry.responseStart > 0 || entry.decodedBodySize > 0;
        return [{
          operation,
          ms: Math.round(entry.duration),
          status: entry.responseStatus || null,
          bytes: available ? entry.encodedBodySize : null,
          transferBytes: available ? entry.transferSize : null,
          start: entry.startTime,
          end: entry.responseEnd,
        }];
      });
      let concurrency = 0;
      for (const request of requests) {
        concurrency = Math.max(concurrency, requests.filter((other) =>
          other.start <= request.start && other.end > request.start
        ).length);
      }
      return {
        durationMs: Math.round(end - start),
        peakConcurrentBackend: concurrency,
        longTasks: supportsLongTasks
          ? tasks.filter((task) => task.startTime < end && task.startTime + task.duration > start).length
          : null,
        requests: requests.map(({ operation, ms, status, bytes, transferBytes }) =>
          ({ operation, ms, status, bytes, transferBytes })),
      };
    },
  };
}
