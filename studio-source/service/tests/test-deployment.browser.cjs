const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomBytes } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { build } = require("esbuild");
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");
const { chromium } = require("playwright");
const { png } = require("../../qa/lib.cjs");

const root = resolve(__dirname, "../../..");
const origin = "https://localhost:8788";
const fixture = {
  APP_ORIGIN: origin,
  APP_ENV: "development",
  AUTH_LOCAL_DEV: "true",
  AUTH_EMAIL_MODE: "capture",
  AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString("hex"),
  BETTER_AUTH_SECRET: randomBytes(36).toString("hex"),
};
async function migrate(db, directory, files) {
  for (const file of files) {
    const sql = await readFile(resolve(root, directory, file), "utf8");
    await db.batch(
      sql
        .replace(/^\s*--.*$/gm, "")
        .split(/;[ \t]*(?:\r?\n|$)/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => db.prepare(x)),
    );
  }
}

test(
  "isolated Studio TEST entry uses actual shared Better Auth for sign-in, verified activation, desk and logout",
  { timeout: 90000 },
  async (t) => {
    const { readAuthEmail } =
      await import("../../../workers/application/auth-email.mjs");
    const pack = async (contents) =>
      (
        await build({
          stdin: { contents, resolveDir: root },
          bundle: true,
          write: false,
          platform: "browser",
          format: "esm",
          conditions: ["workerd", "worker", "module"],
          external: ["node:*", "cloudflare:*"],
        })
      ).outputFiles[0].text;
    const albumAssets = await require("../../review/album-assets.cjs")();
    const [studio, identity] = await Promise.all([
      pack(`import studio from './studio-source/service/test-deploy/entry.mjs';
     export default {fetch(request,env){
       const url=new URL(request.url);
       if(url.pathname.startsWith('/api/auth/')&&url.origin===env.STUDIO_TEST_ORIGIN)return env.IDENTITY.fetch(request);
       return studio.fetch(request,env);
     }}`),
      pack("export {default} from './workers/application/index.mjs';"),
    ]);
    const make = (name, contents) => ({
      name,
      compatibilityDate: "2026-12-10",
      modules: [{ type: "ESModule", path: name + ".mjs", contents }],
      outboundService: "offline",
    });
    const locals = new Miniflare(
      convertV4MiniflareOptions({
        workers: [
          {
            ...make("studio-test", studio),
            d1Databases: { DB: "studio-test-db" },
            r2Buckets: ["PROOFS"],
            bindings: {
              STUDIO_ENV: "isolated-test",
              STUDIO_TEST_ORIGIN: origin,
              AUTH_ORIGIN: origin,
              STUDIO_AUTH_UI: "enabled",
              STUDIO_REQUESTS: "enabled",
              STUDIO_BOOKINGS: "enabled",
              STUDIO_OPERATIONS: "enabled",
            },
            serviceBindings: {
              IDENTITY: "test-identity",
              ALBUM_UI: albumAssets,
            },
          },
          {
            ...make("test-identity", identity),
            compatibilityFlags: ["nodejs_compat"],
            d1Databases: { DB: "shared-identity-test-db" },
            r2Buckets: ["DRAFTS"],
            bindings: fixture,
          },
          {
            name: "offline",
            compatibilityDate: "2026-12-10",
            modules: true,
            script:
              "export default {fetch(){return new Response(null,{status:502})}}",
          },
        ],
      }),
    );
    t.after(() => locals.dispose());
    const authDb = await locals.getD1Database("DB", "test-identity");
    const db = await locals.getD1Database("DB", "studio-test");
    assert.equal(
      (await locals.dispatchFetch(origin + "/desk/health")).status,
      503,
    );
    await migrate(authDb, "workers/application/migrations", [
      "0001_auth.sql",
      "0002_invitations.sql",
      "0003_payments.sql",
      "0004_publication.sql",
    ]);
    await migrate(db, "studio-source/service/migrations", [
      "0001_photo_studio.sql",
      "0002_private_review.sql",
      "0003_owner_activation.sql",
      "../proposed/0004_studio_requests.sql",
      "../proposed/0005_booking_history.sql",
      "../proposed/0006_studio_operations.sql",
    ]);
    assert.equal(
      await db
        .prepare("SELECT name FROM sqlite_schema WHERE name='session'")
        .first(),
      null,
    );
    assert.equal(
      await authDb
        .prepare("SELECT name FROM sqlite_schema WHERE name='photo_studios'")
        .first(),
      null,
    );
    const health = await locals.dispatchFetch(origin + "/desk/health");
    assert.deepEqual(await health.json(), { status: "ready" });
    assert.equal(health.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(
      (await locals.dispatchFetch("https://wrong.invalid/desk/sign-in/"))
        .status,
      404,
    );
    async function call(path, body, cookie) {
      return locals.dispatchFetch(new URL(path, origin), {
        redirect: "manual",
        method: body ? "POST" : "GET",
        headers: {
          ...(body
            ? { Origin: origin, "content-type": "application/json" }
            : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    }
    const password = "Synthetic test " + randomBytes(12).toString("hex");
    async function signup(name, verify = true) {
      const email = name + "@example.invalid";
      const response = await call("/api/auth/sign-up/email", {
        name,
        email,
        password,
        callbackURL: "/app/",
      });
      assert.equal(response.status, 200);
      const { user } = await response.json();
      if (verify) {
        const { results } = await authDb
          .prepare(
            "SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL",
          )
          .all();
        const messages = await Promise.all(
          results.map((row) => readAuthEmail(fixture, row)),
        );
        const message = messages.find((row) => row.email === email);
        assert.ok(message);
        assert.equal(new URL(message.url).origin, origin);
        assert.ok([302, 303].includes((await call(message.url)).status));
      }
      return user;
    }
    const operator = await signup("operator"),
      owner = await signup("owner"),
      personal = await signup("personal");
    const pending = await signup("unverified", false);
    await db
      .prepare("INSERT INTO photo_team_operators VALUES(?,1)")
      .bind(operator.id)
      .run();
    await db
      .prepare("INSERT INTO photo_verified_purchases VALUES(?,?,1)")
      .bind("fixture-order", owner.id)
      .run();
    const login = await call("/api/auth/sign-in/email", {
      email: operator.email,
      password,
      callbackURL: "/app/",
    });
    assert.equal(login.status, 200);
    const operatorCookie = login.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Secure-better-auth.session_token="))
      .split(";")[0];
    const provision = await call(
      "/api/team/studios",
      {
        name: "Verified Studio",
        ownerSubject: owner.id,
        purchaseReference: "fixture-order",
      },
      operatorCookie,
    );
    assert.equal(provision.status, 201);
    const { id } = await provision.json();
    const activation = await call(
      "/api/team/studios/" + id + "/activation",
      { expectedGeneration: 0 },
      operatorCookie,
    );
    assert.equal(activation.status, 201);
    const { activationPath } = await activation.json();
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    t.after(() => browser.close());
    const ctx = await browser.newContext({
      viewport: { width: 320, height: 760 },
    });
    const offOrigin = [];
    await ctx.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== origin) {
        offOrigin.push(url.origin);
        return route.abort();
      }
      const body = req.postDataBuffer();
      const response = await locals.dispatchFetch(url, {
        method: req.method(),
        headers: await req.allHeaders(),
        redirect: "manual",
        ...(body ? { body } : {}),
      });
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      });
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const enterCredentials = async (tab, email) => {
      await tab.getByLabel("Email", { exact: true }).fill(email);
      await tab.getByLabel("Password", { exact: true }).fill(password);
      await tab.getByRole("button", { name: "Sign in", exact: true }).click();
    };
    const signIn = async (email) => {
      await page.goto(origin + "/desk/sign-in/");
      await enterCredentials(page, email);
    };
    await signIn(pending.email);
    await page.getByText(/Sign-in failed/).waitFor();
    await signIn(personal.email);
    await page.getByText(/no active Studio workspace/).waitFor();
    assert.equal(
      await page.getByRole("link", { name: "Open photographer desk" }).count(),
      0,
    );
    assert.equal(
      await page.evaluate(
        async () => (await fetch("/api/team/workspaces")).status,
      ),
      403,
    );
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByLabel("Email", { exact: true }).waitFor();
    await page.goto(origin + activationPath);
    await page.getByRole("button", { name: "Activate my studio" }).click();
    await page
      .getByText(
        /Sign in with your verified studio owner account in another tab/,
      )
      .waitFor();
    assert.equal(new URL(page.url()).hash, "");
    const [signInTab] = await Promise.all([
      ctx.waitForEvent("page"),
      page.getByRole("link", { name: "Sign in in a new tab" }).click(),
    ]);
    signInTab.setDefaultTimeout(8000);
    await enterCredentials(signInTab, owner.email);
    await signInTab.getByText(/no active Studio workspace/).waitFor();
    await signInTab.close();
    await page.getByRole("button", { name: "Activate my studio" }).click();
    await page.getByText(/Your Photo Studio is active/).waitFor();
    const privateProof = png(7);
    const asset = await page.evaluate(
      async ({ id, bytes }) => {
        const base = "/api/studios/" + id;
        const post = async (path, body) => {
          const response = await fetch(path, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          if (!response.ok) throw Error(path + " " + response.status);
          return response.json();
        };
        const client = await post(base + "/clients", {
          name: "Synthetic client",
        });
        const project = await post(base + "/projects", {
          name: "Synthetic event",
          clientId: client.id,
        });
        const gallery = await post(base + "/galleries", {
          name: "Private gallery",
          projectId: project.id,
        });
        const path = base + "/galleries/" + gallery.id;
        await post(path + "/revisions", {
          expectedVersion: 0,
          items: [{ assetId: "sample-proof", fileName: "sample.png" }],
        });
        const imagePath = path + "/proofs/sample-proof";
        const response = await fetch(imagePath, {
          method: "PUT",
          headers: { "content-type": "image/png" },
          body: new Uint8Array(bytes),
        });
        if (!response.ok) throw Error("Failed proof upload " + response.status);
        const echoed = await fetch(imagePath);
        if (!echoed.ok || echoed.headers.get("content-type") !== "image/png")
          throw Error("Private proof unavailable");
        return { imagePath };
      },
      { id, bytes: [...privateProof] },
    );
    const bucket = await locals.getR2Bucket("PROOFS", "studio-test");
    const listed = await bucket.list();
    assert.equal(listed.objects.length, 1);
    const saved = await bucket.get(listed.objects[0].key);
    assert.ok(saved.size > 0);
    assert.equal((await call(asset.imagePath)).status, 401);
    assert.equal((await call("/desk/album/")).status, 401);
    assert.equal(
      await page.evaluate(async () => {
        const asset = await fetch("/desk/album/");
        return (
          asset.ok && asset.headers.get("cache-control") === "private, no-store"
        );
      }),
      true,
    );
    await page.getByRole("link", { name: "Open studio desk" }).click();
    await page.getByText("Private studio connected.").waitFor();
    await page
      .getByRole("link", { name: "Studio dashboard", exact: true })
      .click();
    await page.getByRole("heading", { name: "Studio dashboard" }).waitFor();
    await page.getByText("Verified Studio", { exact: true }).waitFor();
    const modules = page.getByRole("navigation", { name: "Studio modules" });
    await modules
      .getByRole("link", { name: "Gallery delivery and photo selection" })
      .waitFor();
    assert.equal(
      await modules.getByRole("link", { name: /guest photo delivery/ }).count(),
      0,
    );
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByLabel("Email", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(async () => (await fetch("/api/session")).status),
      401,
    );
    await signIn(owner.email);
    await page.getByRole("link", { name: "Open Studio dashboard" }).click();
    await page.getByText("Verified Studio", { exact: true }).waitFor();
    const paused = await call(
      "/api/team/workspaces",
      { studioId: id, revision: 0 },
      operatorCookie,
    );
    assert.equal(paused.status, 200);
    await page.reload();
    await page.getByText(/no active Studio workspace/).waitFor();
    assert.equal(
      await page.evaluate(
        async (path) => (await fetch(path)).status,
        asset.imagePath,
      ),
      404,
    );
    assert.equal(
      await page.evaluate(async () => (await fetch("/desk/album/")).status),
      404,
    );
    const restored = await call(
      "/api/team/workspaces",
      { studioId: id, revision: 1 },
      operatorCookie,
    );
    assert.equal(restored.status, 200);
    await page.reload();
    await page.getByText("Verified Studio", { exact: true }).waitFor();
    await authDb
      .prepare('UPDATE "session" SET "expiresAt"=0 WHERE "userId"=?')
      .bind(owner.id)
      .run();
    await page.reload();
    await page
      .getByRole("link", { name: "Open Studio sign-in", exact: true })
      .waitFor();
    assert.equal(
      await page.getByText("Verified Studio", { exact: true }).count(),
      0,
    );
    assert.deepEqual(offOrigin, []);
  },
);
