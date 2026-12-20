// Standalone offline visual smoke: node tests/customer-renderer-browser.mjs
// Optional CUSTOMER_RENDER_SCREENSHOTS saves reviewer captures to an absolute path.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { INVITATION_TEMPLATES, renderInvitationHtml } from "../workers/shared/invitations.mjs";

const fixtures = new Set(["bengaluru-in-bloom", "classic-ivory", "little-moon", "nam-mane", "woodland-birthday", "midnight-groove"]);
const screenshots = process.env.CUSTOMER_RENDER_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : {}),
});
const widths = [320, 360, 390, 768, 1440];
const requestURLs = [];
let count = 0;
try {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.route("**/*", (route) => {
    requestURLs.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  for (const templateId of Object.keys(INVITATION_TEMPLATES)) {
    const html = renderInvitationHtml({
      templateId,
      title: "An invitation with delightfully long customer names · ಸಂಭ್ರಮ",
      celebrants: "Welcome to our celebration",
      description: "Sample copy authored for this test, not loaded from a gallery demo.",
      eventDate: "2027-10-23",
      eventTime: "17:15",
      venue: "Local community hall",
      address: "Long fixture address to check wrapping",
      sections: [
        { type: "schedule", text: "4:30 · Arrival\n5:15 · Celebration" },
        { type: "text", title: "A personal note", text: "We are looking forward to celebrating with you." },
        { type: "note", enabled: false, text: "Hidden in the editor" },
      ],
    });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 850 });
      await page.setContent(html);
      assert.equal(await page.locator("html").getAttribute("data-template"), templateId);
      assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
      assert.equal(await page.getByRole("listitem").count(), 2);
      assert.equal(await page.getByText("Hidden in the editor").count(), 0);
      assert.ok(await page.getByText("Local community hall").isVisible());
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      assert.equal(overflow, false, templateId + " overflows at " + width);
      if (screenshots && fixtures.has(templateId) && [390, 1440].includes(width)) {
        await page.screenshot({ path: join(screenshots, templateId + "-" + width + ".png"), fullPage: true });
      }
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Skip to invitation");
      count++;
    }
  }
  assert.deepEqual(requestURLs, [], "a blank-media guest document should not make network requests");
  console.log("Rendered " + count + " template / viewport combinations with scripts disabled.");
} finally {
  await browser.close();
}
