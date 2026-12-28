// Offline QA only. No network collection, identities, free-form event fields or
// persisted activity. Each synthetic task contributes exactly one final outcome.
import { realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { inventory } from "./inventory.mjs";

const lanes = [
  "direct",
  "studio",
  "client-review",
  "custom-inquiry",
  "guest-demo",
];
const outcomes = ["completed", "recovered", "failed", "abandoned"];
function summary(rows) {
  const times = rows.map((r) => r.elapsedMs).sort((a, b) => a - b);
  const percentile = (p) => times[Math.ceil(p * times.length) - 1] ?? null;
  const counts = Object.fromEntries(
    outcomes.map((key) => [key, rows.filter((r) => r.outcome === key).length]),
  );
  return {
    attempts: rows.length,
    ...counts,
    successful: counts.completed + counts.recovered,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
  };
}
export function summarizeRehearsals(rows) {
  if (!Array.isArray(rows)) throw Error("expected synthetic samples");
  for (const row of rows) {
    if (
      !row ||
      Object.getPrototypeOf(row) !== Object.prototype ||
      Reflect.ownKeys(row).length !== 3 ||
      !["lane", "outcome", "elapsedMs"].every((k) =>
        Object.hasOwn(Object.getOwnPropertyDescriptor(row, k) ?? {}, "value"),
      ) ||
      !lanes.includes(row.lane) ||
      !outcomes.includes(row.outcome) ||
      !Number.isSafeInteger(row.elapsedMs) ||
      row.elapsedMs < 0
    )
      throw Error("unexpected sample");
  }
  return Object.fromEntries(
    lanes.map((lane) => [lane, summary(rows.filter((r) => r.lane === lane))]),
  );
}

// Exercise the built shell without script, with local assets and with media
// unavailable. Timing includes Playwright interception, not public network time.
export async function measureDemos({ runs = 3 } = {}) {
  if (!Number.isSafeInteger(runs) || runs < 1)
    throw Error("positive run count required");
  const dist = await realpath(
    fileURLToPath(new URL("../../dist/", import.meta.url)),
  );
  const { chromium } = await import("@playwright/test");
  const { templates, head } = inventory();
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  });
  const report = {
    head,
    runs,
    chromium: browser.version(),
    width: 320,
    script: false,
    results: [],
  };
  try {
    for (const degraded of [false, true]) {
      const ctx = await browser.newContext({
        viewport: { width: 320, height: 740 },
        javaScriptEnabled: false,
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      const origin = "https://demo.invalid";
      await ctx.route("**/*", async (route) => {
        const request = route.request(),
          url = new URL(request.url());
        if (
          url.origin !== origin ||
          request.method() !== "GET" ||
          (degraded &&
            ["image", "media", "font"].includes(request.resourceType()))
        )
          return route.abort();
        try {
          const relative =
            decodeURIComponent(url.pathname) +
            (url.pathname.endsWith("/") ? "index.html" : "");
          const file = await realpath(resolve(dist, "." + relative));
          if (!file.startsWith(dist + sep) || !(await stat(file)).isFile())
            return route.abort();
          return await route.fulfill({ path: file });
        } catch {
          return route.abort();
        }
      });
      const page = await ctx.newPage();
      for (const { id } of templates) {
        const rows = [],
          issues = new Set();
        for (let i = 0; i < runs; i++) {
          const start = performance.now();
          let failure;
          try {
            const response = await page.goto(
              origin + "/invitations/" + id + "/",
              { waitUntil: "load", timeout: 15000 },
            );
            if (!response?.ok()) failure = "document";
            else {
              const section = page
                .locator("#details, #aa-events, #panna-programme, #thv-welcome")
                .first();
              // Some covers expose a native fragment link with scripts off.
              // Exercise the real control. Never force visibility or alter DOM.
              if (!(await section.isVisible())) {
                const open = page.locator('a[data-open][href="#invitation"]');
                if (await open.isVisible()) await open.click({ timeout: 3000 });
              }
              if (
                !(await section.isVisible()) ||
                !(await section.innerText()).trim()
              )
                failure = "details";
              else if (
                await page.evaluate(
                  () =>
                    document.documentElement.scrollWidth >
                    window.innerWidth + 1,
                )
              )
                failure = "overflow";
            }
          } catch {
            failure = "navigation";
          }
          if (failure) issues.add(failure);
          rows.push({
            lane: "guest-demo",
            outcome: failure ? "failed" : "completed",
            elapsedMs: Math.round(performance.now() - start),
          });
        }
        report.results.push({
          id,
          degraded,
          ...summarizeRehearsals(rows)["guest-demo"],
          issues: [...issues],
        });
      }
      await ctx.close();
    }
    return report;
  } finally {
    await browser.close();
  }
}
if (import.meta.main)
  console.log(
    JSON.stringify(
      await measureDemos({ runs: Number(process.argv[2] ?? 3) }),
      null,
      2,
    ),
  );
