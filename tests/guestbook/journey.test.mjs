import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { fixture, read, migration, seed } from "./harness.mjs";
import { reconcile } from "../../workers/application/guestbook/privacy.mjs";
const owner = "/api/invitations/a/guestbook",
  guest = "/i/card-a/guestbook",
  key = () => crypto.randomUUID();
const toggle = (enabled = true, version = 0) => ({
  enabled,
  version,
  generation: 1,
  key: key(),
});
const fixtureRef = (id, notice) => createHash("sha256").update(JSON.stringify([
  "guestbook-notice-v1", id, 1, "r1", "DEMO-01", notice, 1,
])).digest("hex");
const submit = (body = "ಶುಭಾಶಯಗಳು • बधाई ❤️") => ({
  key: key(),
  version: 1,
  consent: true,
  noticeRef: fixtureRef("card-a", "Test only · I agree to share this fictional message after review."),
  body,
});
const act = (item, state = "approved") => ({
  key: key(),
  version: 1,
  id: item.id,
  expected: item.version,
  state,
});
test("optional SQLite migration reverses cleanly", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    seed.join("\n") +
      migration +
      read(
        "workers/application/optional-migrations/guestbook/rollback.sql.txt",
      ) +
      migration,
  );
  assert.equal(db.prepare("select count(*) n from invitations").get().n, 2);
  db.close();
});
test("closed by default, controlled delivery, validation and replay", async (t) => {
  const { call } = await fixture(t);
  assert.equal((await call(guest)).status, 404);
  for (const cookie of ["b", "studio", "unverified"])
    assert.equal((await call(owner, toggle(), cookie)).status, 403);
  assert.equal(
    (await call("/api/invitations/b/guestbook", toggle())).status,
    403,
  );
  assert.equal((await call(owner, toggle())).status, 200);
  assert.equal((await call(guest, null, "none")).status, 404);
  assert.equal((await call(guest, submit(), "limited")).status, 429);
  assert.equal(
    (
      await call(guest, submit(), undefined, {
        origin: "https://other.invalid",
      })
    ).status,
    403,
  );
  for (const body of [
    submit(""),
    submit("  \n"),
    submit("👋".repeat(181)),
    submit("a".repeat(3000)),
    { ...submit(), photo: "file" },
    { ...submit(), consent: false },
  ])
    assert.equal((await call(guest, body)).status, 400);
  const b = submit("👋".repeat(180));
  for (const res of await Promise.all([call(guest, b), call(guest, b)]))
    assert.equal(res.status, 202);
  assert.equal((await call(guest, { ...b, body: "different" })).status, 409);
  assert.deepEqual((await call(owner)).counts, { pending: 1 });
  assert.deepEqual((await call(guest)).items, []);
  assert.equal((await call(owner, toggle(false, 1))).status, 200);
  assert.equal((await call(guest, b)).status, 404);
});
test("exact transitions, audit, stable public pages and restore barrier", async (t) => {
  const { call, db, archive } = await fixture(t);
  await call(owner, toggle());
  for (let i = 0; i < 5; i++) await call(guest, submit("wish" + i));
  const [first, second] = (await call(owner)).items;
  const approve = act(first);
  assert.equal((await call(owner, approve)).status, 200);
  assert.equal((await call(owner, approve)).status, 200);
  assert.equal((await call(owner, act(first, "rejected"))).status, 409);
  const results = await Promise.all(
    ["approved", "rejected"].map((state) => call(owner, act(second, state))),
  );
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const [third] = (await call(owner)).items;
  assert.equal((await call(owner, act(third, "rejected"))).status, 200);
  for (const item of (await call(owner)).items)
    assert.equal((await call(owner, act(item))).status, 200);
  const page = await call(guest);
  assert.equal(page.items.length, 2);
  assert.deepEqual(page.items[0], { body: "wish0" });
  assert.deepEqual(Object.keys(page).sort(), [
    "consent",
    "items",
    "max",
    "next",
    "noticeRef",
    "status",
    "version",
  ]);
  const approved = owner + "?state=approved";
  const [visible] = (await call(approved)).items;
  assert.equal((await call(owner, act(visible, "removed"))).status, 200);
  const rest = await call(guest + "?after=" + page.next);
  assert.equal(rest.items.at(-1).body, "wish4");
  assert.ok(!rest.items.some((x) => page.items.some((y) => y.body === x.body)));
  const history = (await call(owner + "?state=history")).items;
  assert.ok(history.every((x) => x.body === null));
  assert.equal((await call(owner, act(history[0], "deleted"))).status, 200);
  assert.ok(
    !JSON.stringify(await db.prepare("SELECT * FROM gb_events").all()).includes(
      "wish",
    ),
  );
  const victim = (await call(approved)).items[0];
  assert.equal((await call(guest, undefined, "restore")).status, 503);
  await reconcile(db, [victim.id]);
  await reconcile(db, [victim.id]);
  assert.ok(
    (await call(guest)).items.every(
      (x) => ![victim.body, "wish0", "wish2"].includes(x.body),
    ),
  );
  await reconcile(db, [], Date.now() + 4000000, archive);
  for (const table of ["gb_messages", "gb_events"])
    assert.equal(
      await db.prepare("select count(*) n from " + table).first("n"),
      0,
    );
});
test("ownership revocation, unavailable, republished, expired and withdrawn", async (t) => {
  const { call, db } = await fixture(t);
  await call(owner, toggle());
  await call(guest, submit());
  const action = act((await call(owner)).items[0]);
  const sql = (s) => db.prepare(s).run();
  await sql("UPDATE invitations SET owner_id='user-b' WHERE id='a'");
  assert.equal((await call(owner, action)).status, 403);
  assert.equal((await call(guest)).status, 404);
  await sql("UPDATE invitations SET owner_id='user-a' WHERE id='a'");
  await sql("UPDATE publication_live SET generation=2,revision_id='r2'");
  assert.equal((await call(owner, action)).status, 409);
  assert.equal((await call(guest)).status, 404);
  assert.equal((await call(owner, { ...toggle(), generation: 2 })).status, 200);
  assert.deepEqual((await call(owner)).items, []);
  assert.equal((await call(guest, submit())).status, 409);
  const fresh = await call(guest);
  assert.equal((await call(guest, { ...submit(), version: fresh.version, noticeRef: fresh.noticeRef })).status, 202);
  for (const change of [
    "expires_at=1",
    "kind='tombstone',revision_id=NULL,expires_at=NULL",
  ]) {
    await sql("UPDATE publication_live SET " + change);
    assert.equal((await call(guest)).status, 404);
    assert.equal((await call(guest, submit())).status, 404);
  }
  assert.equal((await call("/i/missing/guestbook")).status, 404);
});
import { copy, messages } from "../../src/lib/guestbook/locales.mjs";
test("D03 defaults to English until complete reviewed resources arrive", () => {
  for (const [i, locale] of ["en", "kn", "hi"].entries()) {
    const text = Object.fromEntries(
      Object.entries(messages).map(([k, v]) => [k, v[i]]),
    );
    assert.equal(copy(locale).lang, "en");
    for (const pack of [
      { reviewRef: " ", text },
      { reviewRef: "fixture", text: { ...text, retry: "" } },
    ])
      assert.equal(copy(locale, { [locale]: pack }).lang, "en");
    assert.equal(
      copy(locale, { [locale]: { reviewRef: "fixture", text } }).lang,
      locale,
    );
    assert.ok(Object.values(text).every(Boolean));
  }
});
import { chromium } from "@playwright/test";
test("mobile keyboard, lost acknowledgement, moderation and revocation in Chromium", async (t) => {
  const { origin, call } = await fixture(t);
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(20000);
  await page
    .context()
    .addCookies([{ url: origin, name: "pass", value: "yes" }]);
  let interrupt = true;
  await page.route("**/*", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === "/host" || path === "/card") {
      const options =
        path === "/host"
          ? {
              view: "owner",
              id: "a",
              account: "user-a",
              invitation: "Asha & Kiran · Demo",
            }
          : { view: "guest", id: "card-a", locale: "kn" };
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#ece5df;font-family:Georgia,serif}main{max-width:43rem;margin:auto;text-align:center;padding-top:1rem}</style><link rel="stylesheet" href="/src/styles/guestbook/panel.css"><main><h1>Asha &amp; Kiran</h1><section></section></main><script type="module">import {mountInvitationGuestbook} from '/src/lib/guestbook/mount.mjs';mountInvitationGuestbook(document.querySelector('section'),{...${JSON.stringify(options)},subscribe:fn=>{window.addEventListener('invalidate',fn);return ()=>window.removeEventListener('invalidate',fn)}})</script></html>`,
      });
    }
    if (
      [
        "/src/styles/guestbook/panel.css",
        "/src/lib/guestbook/panel.mjs",
        "/src/lib/guestbook/mount.mjs",
        "/src/lib/guestbook/locales.mjs",
        "/workers/shared/locales.mjs",
      ].includes(path)
    )
      return route.fulfill({
        contentType: path.endsWith("css") ? "text/css" : "text/javascript",
        body: read(path.slice(1)),
      });
    if (path === guest && req.method() === "POST" && interrupt) {
      interrupt = false;
      const response = await route.fetch();
      assert.equal(response.status(), 202);
      await new Promise((resolve) => setTimeout(resolve, 450));
      return route.abort();
    }
    return route.continue();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const visit = (path) => page.goto(origin + path);
  async function sizes(view) {
    for (const width of [320, 360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      for (const scale of ["200%", "100%"]) {
        await page
          .locator("html")
          .evaluate((el, size) => (el.style.fontSize = size), scale);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
          view + width + scale,
        );
      }
      if (process.env.GB_AUDIT && width === 390) {
        const { writeFileSync } = await import("node:fs");
        const html = await page.evaluate(() => {
          const clone = document.documentElement.cloneNode(true);
          clone.querySelector("script").remove();
          clone.querySelector("link").remove();
          return clone.outerHTML;
        });
        writeFileSync(
          process.env.GB_AUDIT + "/" + view + ".html",
          "<!doctype html>" +
            html.replace(
              "</head>",
              "<style>" +
                read("src/styles/guestbook/panel.css") +
                "</style></head>",
            ),
        );
      }
      if (process.env.GB_CAPTURE)
        await page.screenshot({
          path:
            "docs/agents/agent-1/guestbook-wave5/" +
            view +
            "-" +
            width +
            ".png",
          fullPage: true,
        });
    }
  }
  await visit("/host");
  await button("Enable").click();
  await see("Guestbook is on");
  await visit("/card");
  await see("No messages yet");
  const field = page.getByRole("textbox", { name: "Your message" });
  await page.keyboard.press("Tab");
  assert.ok(await field.evaluate((el) => el === document.activeElement));
  const wish =
    "ಶುಭಾಶಯಗಳು • बधाई हो! Wishing you a lifetime of little adventures.";
  await page.keyboard.type("  ");
  await button("Send wishes").click();
  await see(copy("en").text.invalid);
  await field.fill(wish);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  assert.equal(
    await button("Send wishes").evaluate(
      (el) =>
        el.matches(":focus-visible") &&
        getComputedStyle(el).outlineColor ===
          getComputedStyle(el.closest(".gb")).color,
    ),
    true,
  );
  await page.keyboard.press("Enter");
  await page.getByRole("status").getByText("Saving…").waitFor();
  await button("Retry").click();
  await see("Message received for review.");
  assert.equal(await page.getByText(wish).count(), 0);
  assert.deepEqual((await call(owner)).counts, { pending: 1 });
  await call(guest, submit("ಕ".repeat(179)));
  await visit("/host");
  await see(wish);
  assert.equal(await page.locator("article p").first().textContent(), wish);
  await sizes("owner");
  await button("Approve").first().click();
  await see("Approved · 1");
  await visit("/card");
  await see(wish);
  await sizes("guest");
  assert.equal(
    (
      await call("/api/invitations/b/guestbook", toggle(), "pass=b", {
        "x-invitation-context": "user-b",
      })
    ).status,
    200,
  );
  assert.deepEqual((await call("/i/card-b/guestbook")).items, []);
  await visit("/host");
  await button("Approved · 1").click();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Remove").click();
  await see("Approved · 0");
  await visit("/card");
  await page.reload();
  await see("No messages yet");
  await field.fill("ephemeral draft");
  await page.evaluate(() => window.dispatchEvent(new Event("invalidate")));
  await see("No messages yet");
  assert.equal(await field.inputValue(), "");
  await visit("/host");
  await see("Pending · 1");
  page.once("dialog", (dialog) => dialog.accept());
  await button("Disable").click();
  await see("Guestbook is off");
  assert.equal((await call(guest, submit())).status, 404);
  await page.context().addCookies([{ url: origin, name: "pass", value: "b" }]);
  await page.evaluate(() => window.dispatchEvent(new Event("invalidate")));
  await see("Guestbook unavailable");
  assert.equal(await page.getByRole("article").count(), 0);
  await visit("/host");
  await see("Guestbook unavailable");
  assert.equal(await button("Approve").count(), 0);
  await visit("/card");
  await see("Guestbook unavailable");
  assert.equal(
    await page.getByRole("heading", { name: "Asha & Kiran" }).count(),
    1,
  );
});
import {
  suppressionPage,
  checkpoint,
  checkpointPage,
  configured,
} from "../../workers/application/guestbook/privacy.mjs";
test("replay a newer suppression feed over a pre-removal database snapshot", async (t) => {
  assert.equal(configured({ mode: "local-rehearsal" }), false);
  const source = await fixture(t),
    snapshot = await fixture(t);
  await source.call(owner, toggle());
  await source.call(guest, submit("private after removal"));
  const pending = (await source.call(owner)).items[0];
  await source.call(owner, act(pending));
  for (const table of ["gb_books", "gb_messages"]) {
    const row = await source.db.prepare("SELECT * FROM " + table).first();
    await snapshot.db
      .prepare(
        "INSERT INTO " +
          table +
          " VALUES (" +
          Object.keys(row).map(() => "?") +
          ")",
      )
      .bind(...Object.values(row))
      .run();
  }
  const visible = (await source.call(owner + "?state=approved")).items[0];
  await source.call(owner, act(visible, "removed"));
  const feed = await suppressionPage(source.db, 0, 1);
  assert.deepEqual(feed.ids, [pending.id]);
  assert.equal((await snapshot.call(guest, undefined, "restore")).status, 503);
  await checkpoint(source.archive, feed.ids);
  await checkpoint(source.archive, feed.ids);
  await assert.rejects(reconcile(source.db, [], Date.now() + 4000000));
  assert.deepEqual(await suppressionPage(source.db, 0, 1), feed);
  await reconcile(source.db, [], Date.now() + 4000000, source.archive);
  assert.deepEqual((await suppressionPage(source.db, 0, 1)).ids, []);
  const durable = await checkpointPage(source.archive, 0, 10);
  assert.deepEqual(durable.ids, [pending.id]);
  await reconcile(snapshot.db, durable.ids);
  assert.deepEqual((await snapshot.call(guest)).items, []);
  assert.equal(
    await snapshot.db.prepare("SELECT body FROM gb_messages").first("body"),
    null,
  );
  assert.deepEqual((await suppressionPage(source.db, feed.after, 1)).ids, []);
});
import { resolveControlledInvitationAuthority } from "../../workers/delivery/optional/private-invitation/entry.mjs";
import {
  routeGuestbook,
  deliveryGate,
} from "../../workers/application/guestbook/routes.mjs";
import { createHash } from "node:crypto";
test("#47 dedicated access D1 gates both methods and revokes a real scoped session", async (t) => {
  const { call, db, access } = await fixture(t);
  const id = "controlled_demo_01",
    origin = "https://example.invalid";
  const token = "a".repeat(64),
    cookie = "__Secure-shv-invitation-" + id + "=" + token;
  const schema = read("workers/delivery/optional/private-invitation/0001.sql");
  for (const table of ["access", "sessions"])
    await access
      .prepare(
        schema.match(
          new RegExp("CREATE TABLE controlled_invitation_" + table + " [^;]+;"),
        )[0],
      )
      .run();
  await access
    .prepare(
      "insert into controlled_invitation_access values (?,1,1,'password',null,?,?,60000,'demo')",
    )
    .bind(id, "1".repeat(32), "2".repeat(64))
    .run();
  await access
    .prepare(
      "insert into controlled_invitation_sessions values (?,?,1,1,?,?,null)",
    )
    .bind(
      createHash("sha256").update(token).digest("hex"),
      id,
      Date.now() - 1000,
      Date.now() + 59000,
    )
    .run();
  await db.batch([
    db.prepare("update invitations set public_id=? where id='a'").bind(id),
    db
      .prepare(
        "update publication_live set public_id=? where invitation_id='a'",
      )
      .bind(id),
  ]);
  await call(owner, toggle());
  const env = {
    PRIVATE_INVITATION_ACCESS: "enabled",
    PRIVATE_INVITATION_POLICY_APPROVED: "true",
    PRIVATE_INVITATION_ORIGIN: origin,
    INVITATION_ACCESS_DB: access,
    PUBLISHED_HTML: {
      get() {
        throw Error();
      },
    },
  };
  async function run(auth, post = false, path = "/i/" + id + "/guestbook") {
    const r = new Request(origin + path, {
      method: post ? "POST" : "GET",
      headers: { cookie: auth, origin, "content-type": "application/json" },
      body: post ? JSON.stringify({ ...submit(), noticeRef: fixtureRef(id, "Test") }) : undefined,
    });
    return (
      await routeGuestbook(r, db, "guest", {
        mode: "local-rehearsal",
        origin,
        ref: "DEMO-01",
        max: 180,
        page: 2,
        bytes: 2048,
        ttl: 3600000,
        consent: "Test",
        ready: () => true,
        identity: () => null,
        direct: () => false,
        admit: () => true,
        delivery: deliveryGate(
          id,
          () => ({
            publicId: id,
            kind: "live",
            generation: 1,
            revision: "r1",
            expiresAt: null,
            access: "controlled",
            accessRevision: 1,
          }),
          (req, publicId, generation) =>
            resolveControlledInvitationAuthority(
              req,
              env,
              publicId,
              generation,
            ),
        ),
      })
    )?.status;
  }
  assert.equal(await run(""), 404);
  assert.equal(await run(cookie, false, "/outside"), undefined);
  assert.equal(await run(cookie), 200);
  assert.equal(await run(cookie, true), 202);
  await access
    .prepare("update controlled_invitation_sessions set revoked_ms=?")
    .bind(Date.now())
    .run();
  assert.equal(await run(cookie), 404);
  assert.equal(await run(cookie, true), 404);
});

test("delivery proof rejects missing, expired or mismatched publication and access", async () => {
  const ctx = { generation: 2, revision: "r" };
  const live = {
    kind: "live",
    publicId: "card-a",
    ...ctx,
    expiresAt: null,
    access: "public",
  };
  const check = (changes) =>
    deliveryGate(
      "card-a",
      () => ({ ...live, ...changes }),
      () => ({
        publicId: "card-a",
        mode: "password",
        publicationGeneration: 2,
        accessRevision: 3,
      }),
    )(new Request("https://example.invalid/i/card-a/guestbook"), ctx);
  assert.equal(await check({}), true);
  for (const change of [
    { generation: 1 },
    { publicId: "other" },
    { revision: "old" },
    { expiresAt: 1 },
    { kind: "tombstone" },
    { access: undefined },
    { access: "controlled", accessRevision: 4 },
  ])
    assert.equal(await check(change), false);
});

test("D10 interrupted export resumes without text, replays deletion and expires evidence", async (t) => {
  const { db, call, archive } = await fixture(t);
  await call(owner, toggle());
  for (const text of ["  ಬಧಾಯಿ!  ", " बधाई!\n "]) {
    await call(guest, submit(text));
    const [message] = (await call(owner)).items;
    assert.equal(message.body, text);
    await call(owner, act(message));
    const [visible] = (await call(owner + "?state=approved")).items;
    await call(owner, act(visible, "deleted"));
  }
  const first = await suppressionPage(db, 0, 1);
  assert.deepEqual(await suppressionPage(db, 0, 1), first);
  const next = await suppressionPage(db, first.after, 1);
  assert.ok(next.after > first.after);
  const ids = [...first.ids, ...next.ids];
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(Object.keys(next).sort(), ["after", "ids"]);
  const history = (await call(owner + "?state=history")).items;
  assert.equal(history.length, 2);
  assert.ok(history.every((x) => x.body === null && x.state === "deleted"));
  await reconcile(db, ids);
  assert.deepEqual((await call(guest)).items, []);
  await reconcile(db, [], Date.now() + 4000000, archive);
  assert.deepEqual((await suppressionPage(db, 0, 1)).ids, []);
});

test("bounded suppression pages, immutable history and atomic failure", async (t) => {
  const { call, db, archive } = await fixture(t);
  await call(owner, toggle());
  await call(guest, submit("first"));
  await call(guest, submit("second"));
  const [first, second] = (await call(owner)).items;
  await call(owner, act(first));
  await call(
    owner,
    act((await call(owner + "?state=approved")).items[0], "removed"),
  );
  await call(
    owner,
    act((await call(owner + "?state=history")).items[0], "deleted"),
  );
  const feed = await suppressionPage(db, 0, 1000);
  assert.deepEqual(feed.ids, [first.id]);
  assert.equal(
    feed.after,
    await db.prepare("SELECT max(seq) n FROM gb_events").first("n"),
  );
  await assert.rejects(suppressionPage(db, 0, 1001), RangeError);
  await assert.rejects(db.prepare("UPDATE gb_events SET actor=NULL").run());
  await db
    .prepare(
      "CREATE TRIGGER fail_sweep BEFORE DELETE ON gb_messages BEGIN SELECT RAISE(ABORT,'synthetic interruption'); END;",
    )
    .run();
  const future = Date.now() + 4000000;
  await assert.rejects(
    reconcile(db, [second.id], future, archive),
    /synthetic interruption/,
  );
  assert.equal((await call(owner)).items[0].body, "second");
  assert.deepEqual(await suppressionPage(db, 0, 1000), feed);
  await db.prepare("DROP TRIGGER fail_sweep").run();
  const receipt = await reconcile(db, [second.id], future, archive);
  assert.equal(receipt.expired, 2);
  assert.equal(receipt.remaining, false);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM gb_events").first("n"),
    0,
  );
  assert.equal((await checkpointPage(archive, 0, 10)).ids.length, 2);
});
