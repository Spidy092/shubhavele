// Ordinary operator session changes against a disposable local Workerd/D1.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");
const { chromium } = require("playwright");

const subject = "fixture-team-operator",
  owner = "fixture-verified-studio-owner",
  purchase = "fixture-verified-purchase";
const label = "Fixture Purchased Studio",
  name = "fixture-team-access",
  svc = path.resolve(__dirname, "..");
test(
  "Private QR requests and scoped photo delivery in Chromium",
  {
    timeout: 90000,
  },
  async () => {
    let worker, browser;
    try {
      const build = await require("esbuild").build({
        stdin: {
          contents:
            "import {createPhotoStudioWorker} from './worker.mjs';import {guestPilot} from './guest-pilot.mjs';export default createPhotoStudioWorker({guestPilot});",
          resolveDir: svc,
        },
        bundle: true,
        write: false,
        platform: "browser",
        format: "esm",
        target: "es2022",
      });
      const modules = [
        {
          type: "ESModule",
          path: "pilot.mjs",
          contents: build.outputFiles[0].text,
        },
      ];
      worker = new Miniflare(
        convertV4MiniflareOptions({
          host: "127.0.0.1",
          workers: [
            {
              name,
              compatibilityDate: "2026-12-01",
              modules,
              d1Databases: ["DB"],
              r2Buckets: ["PROOFS"],
              bindings: {
                STUDIO_GUEST_PILOT: "enabled",
                STUDIO_REQUESTS: "enabled",
                STUDIO_BOOKINGS: "enabled",
                STUDIO_OPERATIONS: "enabled",
                AUTH_ORIGIN: "https://team-identity.fixture.invalid",
              },
              outboundService: "offline",
              serviceBindings: {
                IDENTITY(req) {
                  const subject = req.headers.get("cookie")?.split("=")[1];
                  const authorized = subject && subject !== "no-session";
                  return Response.json(
                    authorized
                      ? {
                          user: { id: subject, emailVerified: true },
                          session: {
                            userId: subject,
                            expiresAt: new Date(
                              Date.now() + 3600000,
                            ).toISOString(),
                          },
                        }
                      : null,
                  );
                },
              },
            },
            {
              name: "offline",
              compatibilityDate: "2026-12-01",
              modules: true,
              script:
                'export default {fetch(){return new Response("offline",{status:503})}}',
            },
          ],
        }),
      );
      const db = await worker.getD1Database("DB", name);
      for (const file of [
        "0001_photo_studio.sql",
        "0002_private_review.sql",
        "0003_owner_activation.sql",
        "../proposed/0004_studio_requests.sql",
        "../proposed/0005_booking_history.sql",
        "../proposed/0006_studio_operations.sql",
        "../proposed/0007_guest.sql",
      ]) {
        const sql = await fs.readFile(
          path.join(svc, "migrations", file),
          "utf8",
        );
        const statements = sql
          .replace(/^\s*--.*$/gm, "")
          .split(/;[ \t]*(?:\r?\n|$)/)
          .map((line) => line.trim())
          .filter(Boolean);
        await db.batch(statements.map((sql) => db.prepare(sql)));
      }
      await db.batch([
        db
          .prepare("INSERT INTO photo_team_operators VALUES(?,1)")
          .bind(subject),
        db
          .prepare("INSERT INTO photo_verified_purchases VALUES(?,?,1)")
          .bind(purchase, owner),
      ]);
      const origin = (await worker.ready).origin;
      browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
        args: [
          "--no-sandbox",
          "--disable-dev-shm-usage",
          "--renderer-process-limit=2",
        ],
      });
      const errors = [];
      async function visit(id, link) {
        const ctx = await browser.newContext({
          viewport: { width: 390, height: 844 },
        });
        await ctx.addCookies([{ name: "synthetic", value: id, url: origin }]);
        const p = await ctx.newPage();
        p.setDefaultTimeout(6000);
        p.on("dialog", (d) => d.accept());
        p.on("pageerror", (e) => errors.push(e.message));
        p.on("response", (r) => {
          if (r.status() >= 500) errors.push(r.url());
        });
        await p.goto(link || origin + "/desk/events/");
        return p;
      }
      const bucket = await worker.getR2Bucket("PROOFS", name);
      const ids = [
        "a",
        "b",
        ...Array.from(
          { length: 11 },
          (_, i) => "proof-" + String(i).padStart(2, "0"),
        ),
      ];
      for (const id of ids)
        await bucket.put(
          id,
          require("../../qa/lib.cjs").png(id === "a" ? 1 : 2),
        );
      await db.batch(
        [
          `INSERT INTO photo_studios VALUES('s','Studio','${purchase}','${owner}','team','now')`,
          "UPDATE photo_owner_activations SET generation=1,issued_by='team',issued_at=1,expires_at=86401,used_at=2 WHERE studio_id='s'",
          "INSERT INTO photo_clients VALUES('c','s','Client','now')",
          "INSERT INTO photo_projects VALUES('p','s','c','Project','now')",
          "INSERT INTO photo_galleries VALUES('g','s','p','Gallery','now')",
          `INSERT INTO photo_gallery_revisions VALUES('s','g',1,'${JSON.stringify(ids.map((assetId) => ({ assetId })))}','${owner}','now')`,
          ...ids.map(
            (id) =>
              `INSERT INTO photo_proofs VALUES('s','g','${id}','${id}',100)`,
          ),
        ].map((s) => db.prepare(s)),
      );
      const p = await visit(owner);
      const click = (p, name) =>
        p.getByRole("button", { name, exact: true }).click();
      const refresh = (p) => click(p, "Refresh access");
      const widths = async (p) => {
        for (const width of [320, 360, 390, 768, 1024, 1440]) {
          await p.setViewportSize({ width, height: 844 });
          assert.ok(
            await p.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            String(width),
          );
        }
      };
      async function create() {
        await p.getByLabel(/lifetime/).fill("10");
        await click(p, "Create event");
        await p.waitForFunction(
          () => document.querySelector("img")?.naturalWidth > 0,
        );
        const link = await p
          .locator('a[href*="/photos/#"]')
          .getAttribute("href");
        const pixels = await p.evaluate(() => {
          const img = document.querySelector("img"),
            c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0);
          return {
            w: c.width,
            h: c.height,
            rgba: Array.from(ctx.getImageData(0, 0, c.width, c.height).data),
          };
        });
        assert.equal(
          require("jsqr")(
            new Uint8ClampedArray(pixels.rgba),
            pixels.w,
            pixels.h,
          )?.data,
          link,
        );
        return link;
      }
      const link = await create(),
        code = link.split("#")[1];
      const guest = await visit("guest", link),
        other = await visit("other", link);
      const status = (p, id, path) =>
        p.evaluate(
          async ({ id, path }) =>
            (await fetch(path, { headers: { "x-studio-context": id } })).status,
          { id, path: "/api/events/" + code + "/" + path },
        );
      const anonymous = await visit("no-session", link);
      const signIn = anonymous.getByRole("link", {
        name: "Open shared account sign-in",
      });
      await signIn.waitFor();
      assert.equal(await signIn.getAttribute("href"), "/app/");
      assert.equal(await signIn.getAttribute("target"), "_blank");
      assert.equal(
        await anonymous.getByRole("button", { name: "Request photos" }).count(),
        0,
      );
      const postWithoutNotice = await guest.evaluate(
        async (path) =>
          (
            await fetch(path, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-studio-context": "guest",
              },
              body: "{}",
            })
          ).status,
        "/api/events/" + code + "/request",
      );
      assert.equal(postWithoutNotice, 400);
      const requestPhotos = async (page) => {
        await page
          .getByLabel(/I understand how my manual photo request/)
          .check();
        await click(page, "Request photos");
      };
      assert.equal(
        await guest
          .getByRole("button", { name: "Request photos", exact: true })
          .isDisabled(),
        true,
      );
      await requestPhotos(guest);
      await guest.getByText("Withdraw access").waitFor();
      assert.equal(await status(guest, "guest", "view/a"), 404);
      assert.equal(await status(other, "other", "manage"), 404);
      await refresh(p);
      await p.getByText("Release b").waitFor();
      await widths(p);
      assert.equal((await p.locator('img[alt^="Proof "]').count()) <= 12, true);
      await click(p, "More proofs");
      await p.getByAltText("Proof proof-10").waitFor();
      assert.equal(await p.getByAltText("Proof a").count(), 0);
      await click(p, "First proofs");
      await p.getByRole("button", { name: "Release b", exact: true }).waitFor();
      await click(p, "Release a");
      await p.getByText("Suppress a").waitFor();
      await refresh(guest);
      await guest.getByAltText("Proof a").waitFor();
      await widths(guest);
      assert.equal(await status(guest, "guest", "download/a"), 404);
      assert.equal(await status(other, "other", "view/a"), 404);
      await p.getByLabel("Allow download of b").check();
      await click(p, "Release b");
      await p.getByText("Suppress b").waitFor();
      await guest.reload();
      const dl = guest.waitForEvent("download");
      await click(guest, "Download b");
      assert.deepEqual(
        await fs.readFile(await (await dl).path()),
        require("../../qa/lib.cjs").png(2),
      );
      await click(p, "Disable download b");
      await p.getByText("View only · b", { exact: true }).waitFor();
      assert.equal(await status(guest, "guest", "download/b"), 404);
      assert.equal(await status(guest, "guest", "view/b"), 200);
      await refresh(guest);
      await guest.getByAltText("Proof b").waitFor();
      assert.equal(
        await guest
          .getByRole("button", { name: "Download b", exact: true })
          .count(),
        0,
      );
      const guestGrant = await db
        .prepare(
          "SELECT ticket FROM photo_guest_requests WHERE guest='guest' AND code=?",
        )
        .bind(code)
        .first("ticket");
      await db
        .prepare(
          `INSERT INTO photo_guest_releases(ticket,asset,download)
        SELECT ?,asset,0 FROM photo_event_proofs WHERE code=? AND asset LIKE 'proof-%'`,
        )
        .bind(guestGrant, code)
        .run();
      await refresh(guest);
      await guest
        .getByRole("button", { name: "More released photos", exact: true })
        .waitFor();
      await click(guest, "More released photos");
      await guest.getByAltText("Proof proof-10", { exact: true }).waitFor();
      assert.equal(
        await guest.getByAltText("Proof a", { exact: true }).count(),
        0,
      );
      await click(guest, "First released photos");
      await guest.getByAltText("Proof a", { exact: true }).waitFor();
      // Native R2 loss for one item must not blank the remaining authorized page.
      const missing = await bucket.get("a");
      const recoveryBytes = await missing.arrayBuffer();
      await bucket.delete("a");
      await refresh(guest);
      await guest
        .getByText("Proof unavailable. Refresh access to try again.", {
          exact: true,
        })
        .waitFor();
      await guest.getByAltText("Proof b", { exact: true }).waitFor();
      await bucket.put("a", recoveryBytes);
      await refresh(guest);
      await guest.getByAltText("Proof a", { exact: true }).waitFor();
      await requestPhotos(other);
      await other.getByText("Withdraw access").waitFor();
      const requestTicket = async (id) =>
        db
          .prepare(
            "SELECT ticket FROM photo_guest_requests WHERE guest=? AND code=?",
          )
          .bind(id, code)
          .first("ticket");
      const findRequest = async (id) => {
        await p.getByLabel("Guest request code").fill(await requestTicket(id));
        await click(p, "Find request");
        await p
          .getByRole("heading", {
            name: "Request " + (await requestTicket(id)),
            exact: true,
          })
          .waitFor();
      };
      await findRequest("other");
      await p.getByRole("button", { name: "Release a", exact: true }).waitFor();
      assert.equal(
        await p
          .getByRole("button", { name: "Suppress a", exact: true })
          .count(),
        0,
      );
      await findRequest("guest");
      await click(p, "Suppress a");
      await p.getByText("Suppressed").waitFor();
      assert.equal(await status(guest, "guest", "view/a"), 404);
      await click(guest, "Withdraw access");
      await guest.getByText("Request photos", { exact: true }).waitFor();
      assert.equal(await status(guest, "guest", "download/b"), 404);
      await requestPhotos(guest);
      await guest.getByText("Request photos", { exact: true }).waitFor();
      assert.equal(await status(guest, "guest", "view/b"), 404);
      await click(p, "Close event");
      await p.getByLabel(/lifetime/).waitFor();
      assert.equal(await status(p, owner, "manage"), 404);
      await create();
      await db.prepare("UPDATE photo_events SET until=unixepoch()-1").run();
      await refresh(p);
      await p
        .getByRole("status")
        .filter({ hasText: /unavailable/ })
        .waitFor();
      await p.reload();
      await create();
      await db
        .prepare(
          "INSERT INTO photo_workspace_events(studio_id,revision,paused,actor) VALUES('s',1,1,'team'),('s',2,0,'team')",
        )
        .run();
      assert.equal(
        await db.prepare("SELECT count(*) n FROM photo_open_events").first("n"),
        0,
      );
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await worker?.dispose();
    }
  },
);
