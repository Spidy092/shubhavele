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
  "Studio access, assignments, calendar and workspace recovery in Chromium",
  {
    timeout: 90000,
  },
  async () => {
    let worker, browser;
    try {
      const modules = await Promise.all(
        [
          "directory-entry.mjs",
          "worker.mjs",
          "directory-pilot.mjs",
          "costing-pilot.mjs",
          "commercial-review.mjs",
          "review.mjs",
          "images.mjs",
          "recipient.mjs",
          "desk.mjs",
          "owner-activation.mjs",
        ].map(async (p) => ({
          type: "ESModule",
          path: p,
          contents:
            p === "directory-entry.mjs"
              ? "import {createPhotoStudioWorker} from './worker.mjs';import {directoryPilot} from './directory-pilot.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({directoryPilot,costingPilot});"
              : await fs.readFile(path.join(svc, p), "utf8"),
        })),
      );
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
                STUDIO_REQUESTS: "enabled",
                STUDIO_DIRECTORY: "enabled",
                STUDIO_COSTING: "enabled",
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
        "../proposed/0010_directory.sql",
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
      async function visit(id) {
        const ctx = await browser.newContext({
          viewport: { width: 390, height: 844 },
        });
        await ctx.addCookies([{ name: "synthetic", value: id, url: origin }]);
        // Match the real same-origin Pages-owned original brand asset without
        // making any external request from this disposable Worker test.
        await ctx.route("**/brand/brand-symbol.webp",route=>route.fulfill({status:200,contentType:"image/webp",path:path.resolve(svc,"../../public/brand/brand-symbol.webp")}));
        const p = await ctx.newPage();
        p.setDefaultTimeout(6000);
        p.on("dialog", (d) => d.accept());
        p.on("pageerror", (e) => errors.push(e.message));
        p.on("response", (r) => {
          if (r.status() >= 500) errors.push(r.url());
        });
        await p.goto(origin + "/desk/operations/");
        return p;
      }
      const applicant = await visit(owner);
      const click = (p, name) =>
        p.getByRole("button", { name, exact: true }).click();
      const wait = (p, text) =>
        p.getByText(text, { exact: false }).first().waitFor();
      const request = async (p, url) =>
        p.evaluate(async (url) => (await fetch(url)).status, url);
      const noSession = await visit("no-session");
      assert.equal(await request(noSession, "/api/session"), 401);
      const submit = async () => {
        await applicant.getByLabel("Studio name").fill(label);
        await click(applicant, "Request Studio access");
      };
      await applicant.route(
        "**/api/studio-requests",
        async (route) => {
          const response = await route.fetch();
          assert.equal(response.status(), 201);
          await route.abort("failed");
        },
        { times: 1 },
      );
      await submit();
      await wait(applicant, "Request confirmed after connection loss");
      await click(applicant, "Withdraw request");
      await wait(applicant, "Request withdrawn");
      await submit();
      await wait(applicant, "Request received");
      const reviewer = await visit(subject);
      await click(reviewer, "Decline request");
      await wait(reviewer, "Request declined");
      await reviewer.close();
      await applicant.reload();
      await wait(applicant, "Check your business name");
      await applicant.getByText("Application history").click();
      await wait(applicant, "· withdrawn");
      await applicant.getByLabel("Studio name").fill(label);
      await click(applicant, "Request Studio access");
      await wait(applicant, "Request received");
      const op = await visit(subject);
      await op.getByLabel("Verified purchase reference").fill(purchase);
      await click(op, "Approve purchase");
      await click(op, "Issue 24-hour link");
      const link = await op.getByLabel("Private activation link").inputValue();
      const wrong = await visit("wrong-owner");
      await wrong.goto(link);
      await click(wrong, "Activate my studio");
      await wait(wrong, "not available for this account");
      await wrong.close();
      await db
        .prepare(
          "UPDATE photo_owner_activations SET issued_at=unixepoch()-86401,expires_at=unixepoch()-1 WHERE generation=1",
        )
        .run();
      await applicant.goto(link);
      await click(applicant, "Activate my studio");
      await wait(applicant, "not available for this account");
      await op.getByText("Check or replace an activation link").click();
      await op.locator("#name").fill(label);
      await op.locator("#owner").fill(owner);
      await op.locator("#reference").fill(purchase);
      await op.locator("#prepare button").click();
      await wait(op, "previous link has expired");
      await op.locator("#replace").check();
      await click(op, "Replace previous link");
      await op.locator("#link").waitFor();
      const replacement = await op.locator("#link").inputValue();
      assert.notEqual(replacement, link);
      await op.goto(origin + "/desk/operations/");
      await applicant.goto(replacement);
      await applicant.waitForURL(origin + "/activate/");
      await click(applicant, "Activate my studio");
      await wait(applicant, "Studio is active");
      await applicant.goto(origin + "/desk/");
      await applicant.getByText("Studio access & calendar").click();
      await applicant.getByLabel("New client").fill("Family");
      await click(applicant, "Add client");
      await wait(applicant, "Client saved");
      await applicant.getByLabel("New project").fill("Wedding");
      await click(applicant, "Add project");
      await wait(applicant, "Project saved");
      await applicant.getByLabel("Account ID").fill("helper");
      await click(applicant, "Invite to project");
      await wait(applicant, "Invitation available");
      const helper = await visit("helper");
      await click(helper, "Accept project");
      await wait(helper, "Assigned · view only");
      const studio = await applicant.locator("#choose").inputValue();
      assert.equal(
        await request(helper, "/api/studios/" + studio + "/clients"),
        404,
      );
      assert.equal(await request(helper, "/api/team/workspaces"), 403);
      await click(applicant, "Remove access");
      await wait(applicant, "Project access removed");
      await helper.reload();
      await helper.getByLabel("Studio name").waitFor();
      await helper.locator("#office:not([inert])").waitFor();
      assert.equal(await helper.getByText("Assigned · view only").count(), 0);
      const fill = async (name, value) =>
        applicant.locator('#editor [name="' + name + '"]').fill(value);
      async function ceremony(title) {
        await fill("ceremony", title);
        await fill("starts", "2031-02-01T12:00");
        await fill("ends", "2031-02-01T13:00");
        await applicant
          .locator("#editor select[name=state]")
          .selectOption("confirmed");
        await click(applicant, "Save ceremony");
      }
      // The server commits before the browser loses the acknowledgement.
      const loseReply = async () =>
        applicant.route(
          "**/bookings/*",
          async (route) => {
            assert.equal(route.request().method(), "POST");
            const response = await route.fetch();
            assert.ok(response.ok());
            await route.abort("failed");
          },
          { times: 1 },
        );
      await loseReply();
      await ceremony("Wedding morning");
      await wait(applicant, "Confirmed from history after connection loss");
      await wait(applicant, "Ceremony saved");
      await click(applicant, "New ceremony");
      await ceremony("Lunch");
      await wait(applicant, "Staff conflict with Wedding morning");
      await wait(applicant,"Unsaved booking changes.");
      applicant.removeAllListeners("dialog");applicant.once("dialog",dialog=>dialog.dismiss());
      await click(applicant,"New ceremony");await wait(applicant,"Unsaved booking kept.");
      assert.equal(await applicant.locator('#editor input[name=ceremony]').inputValue(),"Lunch");
      applicant.on("dialog",dialog=>dialog.accept());
      await fill("starts", "2031-02-01T13:00");
      await fill("ends", "2031-02-01T14:00");
      await click(applicant, "Save ceremony");
      await wait(applicant, "Ceremony saved");
      await loseReply();
      await fill("ends", "2031-02-01T14:30");
      await click(applicant, "Save ceremony");
      await wait(applicant, "#2 · confirmed");
      await wait(applicant, "Confirmed from history after connection loss");
      await loseReply();
      await fill("reason", "Postponed");
      await click(applicant, "Cancel booking");
      await wait(applicant, "#3 · cancelled");
      await applicant
        .getByLabel("Search ceremonies, projects or clients")
        .fill("Family");
      await click(applicant, "Search bookings");
      await applicant
        .getByRole("button", {
          name: "Lunch · Wedding · cancelled",
          exact: true,
        })
        .waitFor();
      await applicant.getByLabel("Booking status").selectOption("cancelled");
      await applicant
        .getByRole("button", {
          name: "Lunch · Wedding · cancelled",
          exact: true,
        })
        .waitFor();
      assert.equal(
        await applicant
          .getByRole("button", {
            name: "Wedding morning · Wedding · confirmed",
            exact: true,
          })
          .count(),
        0,
      );
      await applicant.getByLabel("Booking status").selectOption("");
      const captureDir=process.env.STUDIO_OFFICE_CAPTURE_DIR||"/tmp";
      await fs.mkdir(captureDir,{recursive:true});
      assert.match(await applicant.locator("#office-open-gallery").getAttribute("href"),/studio=/);
      await applicant.waitForFunction(()=>document.querySelector(".studio-brand img").naturalWidth>0);
      for (const width of [320, 360, 390, 768, 1024, 1440]) {
        await applicant.setViewportSize({ width, height: 850 });
        assert.ok(await applicant.evaluate(()=>document.querySelector(".office-calendar-layout").getBoundingClientRect().top<document.querySelector(".office-context-layout").getBoundingClientRect().top),"Schedule first after selecting a real project");
        assert.ok(await applicant.evaluate(()=>[...document.querySelectorAll(".studio-main button")].filter(el=>!el.closest("[hidden]")).every(el=>{const r=el.getBoundingClientRect();return !r.width||r.height>=44&&r.left>=0&&r.right<=innerWidth+1})),"Office action bounds");
        assert.equal(
          await applicant.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
          "overflow " + width,
        );
        await applicant.evaluate(()=>window.scrollTo(0,0));await applicant.mouse.move(1380,1);
        await applicant.screenshot({path:path.join(captureDir,"studio-office-"+width+".png"),fullPage:true});
        if(width===390)await applicant.screenshot({path:path.join(captureDir,"office-first-390.png")});
      }
      assert.equal(
        await db
          .prepare("SELECT count(*) n FROM photo_booking_history")
          .first("n"),
        4,
      );
      await click(applicant, "New ceremony");
      await fill("ceremony", "Night reception");
      await fill("timeZone", "America/New_York");
      for (const [starts, ends] of [
        ["2031-03-09T02:30", "2031-03-09T04:00"],
        ["2031-11-02T01:30", "2031-11-02T03:00"],
      ]) {
        await fill("starts", starts);
        await fill("ends", ends);
        await click(applicant, "Save ceremony");
        await wait(applicant, "skipped or repeated");
      }
      await fill("starts", "2031-03-08T23:00");
      await fill("ends", "2031-03-09T04:00");
      await click(applicant, "Save ceremony");
      await wait(applicant, "Ceremony saved");
      const overnight = await db
        .prepare(
          "SELECT ends-starts AS duration FROM photo_booking_history WHERE json_extract(details,'$.ceremony')='Night reception'",
        )
        .first();
      assert.equal(overnight.duration, 4 * 3600000);
      const teamPath = "/api/team/studios/" + studio + "/members";
      const grant = async () =>
        op.evaluate(
          async (url) =>
            (
              await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ subject: "employee" }),
              })
            ).status,
          teamPath,
        );
      await op.reload();
      await click(op, "Manage staff");
      await op.getByLabel("Staff account ID").fill("employee");
      await click(op, "Add staff");
      await wait(op, "employee · active");
      assert.equal(await request(helper, teamPath), 403);
      const employee = await visit("employee");
      await wait(employee, "Open Gallery delivery");
      const pauseWrite = applicant.waitForRequest(
        (r) => r.url().endsWith("/clients") && r.method() === "POST",
      );
      let resume;
      const gate = new Promise((r) => (resume = r));
      await applicant.route(
        "**/clients",
        async (route) => {
          await gate;
          await route.continue();
        },
        { times: 1 },
      );
      await applicant.getByLabel("New client").fill("Never inserted");
      await click(applicant, "Add client");
      await pauseWrite;
      await op.reload();
      await click(op, "Suspend workspace");
      await wait(op, "Restore workspace");
      resume();
      await wait(applicant, "Not found");
      assert.equal(
        await request(applicant, "/api/studios/" + studio + "/clients"),
        404,
      );
      await click(op, "Manage staff");
      await wait(op, "employee · suspended");
      await click(op, "Revoke employee");
      await wait(op, "employee · revoked");
      assert.equal(await grant(), 409);
      await db
        .prepare(
          "INSERT INTO photo_workspace_events(studio_id,revision,paused,actor) VALUES(?,2,1,?)",
        )
        .bind(studio, subject)
        .run();
      await op.reload();
      await wait(op, "Restore workspace");
      await click(op, "Restore workspace");
      await wait(op, "Suspend workspace");
      assert.equal(
        await request(applicant, "/api/studios/" + studio + "/clients"),
        200,
      );
      assert.equal(
        await request(employee, "/api/studios/" + studio + "/clients"),
        404,
      );
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) AS n FROM photo_clients WHERE name='Never inserted'",
          )
          .first("n"),
        0,
      );
      // An independent purchased tenant with the same client label.
      const secondOwner = "studio-two-owner";
      await db.batch([
        db
          .prepare(
            "INSERT INTO photo_verified_purchases VALUES('order-two',?,1)",
          )
          .bind(secondOwner),
        db
          .prepare(
            "INSERT INTO photo_studios VALUES('second','Second studio','order-two',?,'team','now')",
          )
          .bind(secondOwner),
        db.prepare(
          "UPDATE photo_owner_activations SET generation=1,issued_by='team',issued_at=1,expires_at=86401,used_at=2 WHERE studio_id='second'",
        ),
      ]);
      const second = await visit(secondOwner);
      await second.getByLabel("New client").fill("Family");
      await click(second, "Add client");
      await wait(second, "Client saved");
      const client = await second.locator("#client").inputValue();
      const rename = (page, sid) =>
        page.evaluate(
          async (url) =>
            (
              await fetch(url, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: "Crossed", previous: "Family" }),
              })
            ).status,
          "/api/studios/" + sid + "/clients/" + client,
        );
      assert.equal(
        await request(second, "/api/studios/" + studio + "/clients"),
        404,
      );
      assert.equal(
        await request(applicant, "/api/studios/second/projects"),
        404,
      );
      assert.equal(await rename(applicant, "second"), 404);
      assert.equal(await rename(applicant, studio), 404);
      await second.getByLabel("Client display name").fill("New household");
      await click(second, "Rename client");
      await wait(second, "Client name updated");
      assert.equal(await rename(second, "second"), 409);
      await second.reload();
      await second
        .locator("#client option:checked")
        .waitFor({ state: "attached" });
      assert.equal(
        await second.locator("#client option:checked").textContent(),
        "New household",
      );
      await applicant.reload();
      await applicant.getByLabel("Client display name").waitFor();
      assert.equal(
        await applicant.getByLabel("Client display name").inputValue(),
        "Family",
      );
      assert.equal(
        await applicant.locator("#project option:checked").textContent(),
        "Wedding",
      );
      // Page a Studio directory, edit from two tabs, and recover an archive.
      const projectId = await applicant.locator("#project").inputValue();
      const clientId = await applicant.locator("#client").inputValue();
      await db.batch(
        Array.from({ length: 24 }, (_, i) =>
          db
            .prepare("INSERT INTO photo_projects VALUES(?,?,?,?,?)")
            .bind("fixture-" + i, studio, clientId, "Ceremony " + i, "now"),
        ),
      );
      await applicant.goto(origin + "/desk/");
      await applicant.getByRole("link", { name: "Studio directory" }).click();
      await click(applicant, "More records");
      await applicant
        .getByRole("button", { name: "Wedding", exact: true })
        .waitFor();
      await applicant.getByLabel("Search names").fill("Wedding");
      await click(applicant, "Search directory");
      await click(applicant, "Wedding");
      const stale = await applicant.context().newPage();
      await stale.goto(origin + "/desk/directory/");
      await stale.getByLabel("Search names").fill("Wedding");
      await click(stale, "Search directory");
      await click(stale, "Wedding");
      await applicant
        .getByLabel("Project stage")
        .selectOption("Awaiting approval");
      await applicant.getByLabel("Deadline").fill("2032-12-10");
      await applicant.getByLabel("Internal notes").fill("Fixture notes");
      await applicant
        .getByLabel("Deliverables, one per line")
        .fill("[x] Proofs\n[ ] Album");
      await click(applicant, "Save record");
      await wait(applicant, "Record saved.");
      await stale.getByLabel("Internal notes").fill("Obsolete draft");
      await click(stale, "Save record");
      await wait(stale, "A newer edit exists.");
      assert.equal(await stale.getByLabel("Internal notes").inputValue(),"Obsolete draft");
      await wait(stale,"Unsaved changes.");
      stale.once("dialog",dialog=>dialog.dismiss());await click(stale,"Reload saved record");
      await wait(stale,"Unsaved edits kept.");assert.equal(await stale.getByLabel("Internal notes").inputValue(),"Obsolete draft");
      stale.once("dialog",dialog=>dialog.accept());await click(stale,"Reload saved record");
      await stale.waitForFunction(()=>Array.from(document.querySelectorAll("textarea")).some(x=>x.value==="Fixture notes"));
      await stale.close();
      // Confirmed PUT followed by a failed list read must preserve acknowledged
      // revision + editor fields, not ask a user to repeat a completed save.
      const revised=await db.prepare("SELECT revision FROM photo_directory_cards WHERE studio_id=? AND kind='project' AND target=?").bind(studio,projectId).first();
      const savedNote="Fixture notes after acknowledged save";
      await applicant.getByLabel("Internal notes").fill(savedNote);
      await applicant.route(url=>url.pathname==="/api/directory/"+studio+"/project"&&url.searchParams.has("q"),route=>route.abort("failed"),{times:1});
      await click(applicant,"Save record");await wait(applicant,"Record saved. Directory refresh failed.");
      assert.equal(await applicant.getByLabel("Internal notes").inputValue(),savedNote);
      const record=await db.prepare("SELECT revision,json_extract(details,'$.notes') note FROM photo_directory_cards WHERE studio_id=? AND kind='project' AND target=?").bind(studio,projectId).first();
      assert.equal(record.revision,revised.revision+1);assert.equal(record.note,savedNote);
      await click(applicant,"Reload saved record");await applicant.waitForFunction(()=>document.querySelector(".directory-editor").textContent.includes("No unsaved changes."));
      assert.equal(await applicant.getByLabel("Internal notes").inputValue(),savedNote);
      await applicant.getByLabel("Internal notes").fill("Fixture notes");await click(applicant,"Save record");await wait(applicant,"Record saved.");
      for (const width of [320, 360, 390, 768, 1024, 1440]) {
        await applicant.setViewportSize({ width, height: 850 });
        assert.ok(
          await applicant.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          String(width),
        );
      }
      assert.equal(await applicant.locator(".directory-record-button[aria-current=true]").textContent(),"Wedding");
      assert.match(await applicant.locator(".directory-record-meta").textContent(),/Awaiting approval/);
      await applicant.waitForFunction(()=>document.querySelector(".studio-brand img").naturalWidth>0);
      for(const width of [320,360,390,768,1440]){
        await applicant.setViewportSize({width,height:850});
        assert.ok(await applicant.evaluate(()=>[...document.querySelectorAll(".directory-editor textarea")].every(el=>el.getBoundingClientRect().width>=el.parentElement.getBoundingClientRect().width-1)),"Natural full-width multiline fields");
        assert.ok(await applicant.evaluate(()=>document.querySelector(".directory-check").getBoundingClientRect().height>=44),"Archive touch target");
        assert.ok(await applicant.evaluate(()=>[...document.querySelectorAll(".studio-main button")].filter(el=>!el.closest("[hidden]")).every(el=>{const r=el.getBoundingClientRect();return !r.width||r.height>=44&&r.left>=0&&r.right<=innerWidth+1})),"Directory action bounds");
        await applicant.evaluate(()=>window.scrollTo(0,0));await applicant.mouse.move(1380,1);
        await applicant.screenshot({path:path.join(captureDir,"studio-directory-"+width+".png"),fullPage:true});
        if(width===390)await applicant.screenshot({path:path.join(captureDir,"directory-first-390.png")});
      }
      await applicant.getByLabel("Archive project").check();
      await click(applicant, "Save record");
      await wait(applicant, "No matching records.");
      await wait(applicant,"Record saved.");await applicant.waitForFunction(()=>!document.querySelector("#directory").inert);
      await applicant.getByLabel("Project status").selectOption("Archived");
      await click(applicant, "Wedding");
      assert.equal(
        await applicant.getByLabel("Internal notes").inputValue(),
        "Fixture notes",
      );
      await applicant.getByLabel("Archive project").uncheck();
      await click(applicant, "Save record");
      await wait(applicant,"Record saved.");await applicant.waitForFunction(()=>!document.querySelector("#directory").inert);
      await applicant.getByLabel("Project status").selectOption("");
      await applicant
        .getByRole("button", { name: "Wedding", exact: true })
        .waitFor();
      const denied = await second.evaluate(
        async ({ studio, projectId }) =>
          (
            await fetch("/api/directory/" + studio + "/project/" + projectId, {
              headers: { "x-studio-context": "studio-two-owner" },
            })
          ).status,
        { studio, projectId },
      );
      assert.equal(denied, 404);
      await applicant.getByLabel("Record type").selectOption("studio");
      await applicant.getByLabel("Business name").fill("Fixture business");
      await click(applicant, "Save record");
      await wait(applicant, "Record saved.");
      await applicant.reload();
      await applicant.getByLabel("Record type").waitFor();
      await applicant.locator("#directory:not([inert])").waitFor();
      await applicant.getByLabel("Record type").selectOption("studio");
      assert.equal(
        await applicant.getByLabel("Business name").inputValue(),
        "Fixture business",
      );
      await applicant.goto(origin + "/desk/");
      await applicant.getByRole("link", { name: "Event costing" }).click();
      await applicant.getByLabel("Currency code").fill("INR");
      await applicant.getByLabel("Rate sheet reference").fill("Fixture terms");
      await applicant.getByLabel("Overage treatment").fill("Hold for review");
      const date = (day) =>
        new Date(Date.now() + day * 86400000).toISOString().slice(0, 16);
      await applicant.getByLabel("Valid from (UTC)").fill(date(-1));
      await applicant.getByLabel("Valid until (UTC)").fill(date(1));
      for (const rate of await applicant
        .locator("#rates input[type=number]")
        .all())
        await rate.fill("0");
      await applicant.getByLabel("Per concurrent gateway slot").fill("1000000");
      await click(applicant, "Add event");
      for (const event of await applicant.locator("#events fieldset").all()) {
        await event.getByLabel("Start (UTC)").fill(date(2));
        await event.getByLabel("End (UTC)").fill(date(3));
        for (const field of await event.locator("input[type=number]").all())
          await field.fill("1");
      }
      await click(applicant, "Calculate estimate");
      await wait(applicant, "Estimated total INR 2.000000");
      await wait(applicant, "2 simultaneous gateway slots");
      for (const width of [320, 360, 390, 768, 1024, 1440]) {
        await applicant.setViewportSize({ width, height: 850 });
        assert.ok(
          await applicant.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          String(width),
        );
      }
      await applicant.getByLabel("Valid from (UTC)").fill(date(-3));
      await applicant.getByLabel("Valid until (UTC)").fill(date(-2));
      await click(applicant, "Calculate estimate");
      await wait(applicant, "Check the dated rate sheet");
      assert.equal(
        await applicant
          .getByRole("heading", { name: /Estimated total/ })
          .count(),
        0,
      );
      assert.equal(
        await helper.evaluate(
          async (studio) =>
            (
              await fetch("/api/costing/" + studio, {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-studio-context": "helper",
                },
                body: "{}",
              })
            ).status,
          studio,
        ),
        404,
      );
      // A genuine server-created Unicode project exercises long-name layout,
      // rather than injecting fictitious DOM-only values.
      const longName="ಕನ್ನಡ ವಿವಾಹ ಆಹ್ವಾನ · International wedding weekend and family celebration programme";
      await applicant.goto(origin+"/desk/operations/");await applicant.getByLabel("New project").fill(longName);
      await click(applicant,"Add project");await wait(applicant,"Project saved.");
      await applicant.goto(origin+"/desk/directory/");await applicant.getByLabel("Search names").fill("ಕನ್ನಡ");
      await click(applicant,"Search directory");const long=applicant.getByRole("button",{name:longName,exact:true});await long.waitFor();
      for(const width of [320,390]){await applicant.setViewportSize({width,height:850});assert.ok(await applicant.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const box=await long.boundingBox();assert.ok(box.width<=width&&box.height>=44);await applicant.evaluate(()=>window.scrollTo(0,0));await applicant.screenshot({path:path.join(captureDir,"directory-long-"+width+".png"),fullPage:true});}
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await worker?.dispose();
    }
  },
);
