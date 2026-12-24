// Metadata exercise only. Real imports retain the 2,500-proof cap.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { serve } = require("../qa/lib.cjs");
const path = require("node:path");
test(
  "gallery pagination, filters and recovery with synthetic metadata",
  { timeout: 120000 },
  async (t) => {
    const { server, url } = await serve(path.resolve(__dirname, ".."));
    t.after(() => server.close());
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM,
      args: ["--no-sandbox"],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 390, height: 800 },
    });
    await page.goto(url + "/web/");
    await page.addStyleTag({ url: url + "/gallery/gallery.css" });
    for (const n of [100, 1000, 5000, 10000]) {
      const result = await page.evaluate(async (n) => {
        const { mountGallery } = await import("/gallery/index.mjs");
        const root = document.createElement("div");
        document.body.replaceChildren(root);
        const photos = Array.from({ length: n }, (_, i) => ({
          id: "photo-" + i,
          ceremony: "C" + (i % 5),
          name: "ಮದುವೆ " + i + ".png",
          src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
        }));
        const ctx = {
          project: { id: "test" + n },
          listPhotos: async () => photos,
          proofRole: "couple",
          load: (key, initial) =>
            JSON.parse(sessionStorage.getItem(n + key)) || initial,
          save: (key, value) =>
            sessionStorage.setItem(n + key, JSON.stringify(value)),
        };
        const frame = () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
        const start = performance.now();
        let stop = mountGallery(root, ctx);
        await frame();
        const mounted = performance.now();
        const filter = root.querySelector('[aria-label="Filter by ceremony"]');
        filter.value = "C1";
        filter.dispatchEvent(new Event("change"));
        await frame();
        const filtered = performance.now();
        const pick = root.querySelector("[data-pick]");
        const key = pick.dataset.pick;
        pick.click();
        for (
          let i = 0;
          i < 30 && !root.querySelector("[data-pick][aria-pressed=true]");
          i++
        )
          await frame();
        const picked = performance.now();
        root.querySelector(".pg-grid").lastElementChild.scrollIntoView();
        await frame();
        const scrolled = performance.now(),
          images = root.querySelectorAll(".pg-grid img").length;
        stop();
        stop = mountGallery(root, ctx);
        await frame();
        const recovered =
          root.querySelector("[data-pick][aria-pressed=true]")?.dataset.pick ===
          key;
        stop();
        return {
          n,
          images,
          recovered,
          mountMs: mounted - start,
          filterMs: filtered - mounted,
          pickMs: picked - filtered,
          scrollMs: scrolled - picked,
          restoreMs: performance.now() - scrolled,
          heapBytes: performance.memory?.usedJSHeapSize,
        };
      }, n);
      console.log(JSON.stringify(result));
      assert.equal(result.recovered, true);
      assert.equal(result.images, Math.min(24, n / 5));
    }
  },
);
