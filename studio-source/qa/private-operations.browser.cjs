// Only synthetic, fixed Node bindings on offline pages. No event or transfer API.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { DatabaseSync } = require("node:sqlite");
const {
  mkdtemp,
  mkdir,
  open,
  writeFile,
  readFile,
  readdir,
  rm,
} = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { png } = require("./lib.cjs");
async function launch(t) {
  const br = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  t.after(() => br.close());
  return br;
}
async function screen(br, title, labels, dispatch) {
  const context = await br.newContext({
    offline: true,
    viewport: { width: 320, height: 740 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.exposeFunction("operate", dispatch);
  await page.setContent(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{max-width:36rem;margin:auto;padding:1rem;background:#f5f1e8;color:#244539;font:1rem/1.5 system-ui}button{background:#244539;color:white;padding:12px;margin:.3rem;border-radius:.5rem;font:inherit}output{display:block;margin:1rem 0;background:white;padding:1rem;overflow-wrap:anywhere}</style><main><small>SHUBHAVELE · LOCAL REHEARSAL</small><h1>${title}</h1><output aria-live="polite"></output><div></div></main></html>`,
  );
  await page.evaluate(async (labels) => {
    const output = document.querySelector("output");
    async function act(action) {
      document.querySelector("div").inert = true;
      try {
        output.textContent = await window.operate(action);
      } finally {
        document.querySelector("div").inert = false;
      }
    }
    for (const label of labels) {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = () => act(label);
      document.querySelector("div").append(b);
    }
    await act("Refresh");
  }, labels);
  return page;
}
async function click(page, name, expected) {
  await page.getByRole("button", { name, exact: true }).click();
  await page.locator("div:not([inert])").waitFor();
  assert.match(await page.locator("output").textContent(), expected);
}
async function widths(page) {
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
}
test("offline capture at the paired workstation resumes from SQLite after closing the operator screen", async (t) => {
  const { openLocalCaptureJournal } =
    await import("../capture/local-capture-journal.mjs");
  const { recordSyntheticFolderDrop } =
    await import("../capture/fixtures/completed-folder-drop.mjs");
  const { openDevicePairing, openPairedLocalIngest } =
    await import("../capture/local-device-pairing.mjs");
  const { openResumableLocalSpool } =
    await import("../capture/resumable-local-spool.mjs");
  const root = await mkdtemp(join(tmpdir(), "studio-offline-"));
  const dropDir = join(root, "drop"),
    journalDir = join(root, "journal"),
    dest = join(root, "originals");
  for (const dir of [dropDir, journalDir]) await mkdir(dir, { mode: 0o700 });
  const bytes = png(12),
    path = join(dropDir, "frameone.ready");
  const scope = { workspace: "studio", project: "project", event: "event" };
  const producer = { device: "camera1", function: "ring" },
    ref = { ...scope, ...producer, source: "producer-frame1" };
  const actor = {},
    manager = {},
    binding = { ...ref, operator: "fixture-staff" };
  let journal,
    spool,
    local,
    pair,
    authorized = true;
  t.after(async () => {
    for (const store of [spool, journal, local, pair]) store?.close();
    await rm(root, { recursive: true, force: true });
  });
  pair = openDevicePairing({
    file: join(root, "pair.db"),
    authorizeManager: (a) => a === manager,
    identifyShooter: (a) => (a === actor ? binding : null),
    readEventState: (s) => ({ ...s, open: true, generation: 1 }),
    now: () => 100,
  });
  const id = pair.pair(manager, binding, 200);
  local = await openPairedLocalIngest({
    pairing: pair,
    file: join(root, "queue.db"),
    root: dest,
    allowance: (s) => ({
      ...s,
      open: true,
      version: "fixture",
      bytes: bytes.length,
    }),
  });
  function start() {
    journal = openLocalCaptureJournal(journalDir);
    spool = openResumableLocalSpool({
      file: join(root, "spool.db"),
      journal,
      authorize: (a) => authorized && a === actor,
      readPolicy: (s) => ({
        ...s,
        open: true,
        maxReservedBytes: bytes.length,
        maxSourceBytes: bytes.length,
        chunkBytes: 512,
      }),
      submitCapture: (...args) => local.transfer(...args),
    });
  }
  start();
  await writeFile(path, bytes, { mode: 0o600 });
  await recordSyntheticFolderDrop({
    dropDir,
    scope,
    producer,
    drop: { token: "frameone", source: ref.source },
    journal,
  });
  const br = await launch(t);
  const openScreen = () =>
    screen(
      br,
      "Camera intake",
      [
        "Stage first chunk",
        "Resume transfer",
        "Check local receipt",
        "Refresh",
      ],
      async (cmd) => {
        if (cmd === "Stage first chunk" || cmd === "Resume transfer") {
          const file = await open(path, "r");
          try {
            await spool.append(actor, ref, file, {
              maxChunks: cmd === "Stage first chunk" ? 1 : 64,
            });
          } finally {
            await file.close();
          }
        }
        if (cmd === "Check local receipt") await spool.feed(actor, id, ref);
        const status = spool.status(actor, ref);
        if (status.status === "not-available") return "Access ended";
        return (
          status.status +
          " · " +
          (status.receivedBytes || 0) +
          " of " +
          bytes.length +
          " bytes. Keep the original. No remote receipt."
        );
      },
    );
  const first = await openScreen();
  assert.equal(await first.evaluate(() => navigator.onLine), false);
  await click(first, "Stage first chunk", /collecting · 512/);
  await first.context().close();
  spool.close();
  journal.close();
  start();
  const second = await openScreen();
  await click(second, "Refresh", /collecting · 512/);
  await click(second, "Resume transfer", /ready/);
  await click(second, "Check local receipt", /sink-confirmed/);
  await click(second, "Check local receipt", /sink-confirmed/);
  await widths(second);
  const folders = await readdir(dest);
  assert.equal(folders.length, 1);
  assert.deepEqual(await readFile(join(dest, folders[0], "original")), bytes);
  assert.deepEqual(await readFile(path), bytes);
  authorized = false;
  await click(second, "Refresh", /Access ended/);
});

test("private handover keeps the paid term and blocks the previous account after acceptance", async (t) => {
  const { rehearsal } = await import("../service/commercial-review.mjs");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const old = {},
    client = {},
    other = {},
    accounts = new Map([
      [old, "Studio"],
      [client, "Client"],
      [other, "Other"],
    ]);
  const pilot = rehearsal(db, {
    authority: (s) => accounts.get(s),
    now: () => 10,
    reviewTransfer: (s, recipient) =>
      s.manifest === "approved-fixture" && recipient === "Client",
    verifyPurchase: () => false,
  });
  db.exec(
    "INSERT INTO pilot_claims VALUES('site','Studio',1,'https://example.invalid/fixture',100,'approved-fixture')",
  );
  let ticket;
  const br = await launch(t);
  const openScreen = (session, owner) =>
    screen(
      br,
      "Project handover",
      owner
        ? ["Request handover", "Withdraw", "Refresh"]
        : ["Accept", "Reject", "Refresh"],
      (cmd) => {
        try {
          if (cmd === "Request handover") {
            ticket = pilot.request(session, "site", "Client", 40);
            return "Waiting for Client";
          }
          const state = {
            Accept: "accepted",
            Reject: "rejected",
            Withdraw: "withdrawn",
          }[cmd];
          if (state) return pilot.decide(session, ticket, state);
          const current = db
            .prepare("SELECT * FROM pilot_claims WHERE site='site'")
            .get();
          if (!pilot.canRead(session, "site", current.epoch))
            return "No project access";
          return (
            "Owner " +
            current.owner +
            " · " +
            current.url +
            " · paid through " +
            current.paid_until
          );
        } catch {
          return "Action not available";
        }
      },
    );
  const sender = await openScreen(old, true),
    receiver = await openScreen(client, false),
    wrong = await openScreen(other, false);
  await click(sender, "Refresh", /Owner Studio/);
  await click(receiver, "Refresh", /No project access/);
  await click(sender, "Request handover", /Waiting for Client/);
  await click(wrong, "Accept", /Action not available/);
  await click(receiver, "Reject", /rejected/);
  await click(sender, "Refresh", /Owner Studio/);
  await click(sender, "Request handover", /Waiting for Client/);
  await click(sender, "Withdraw", /withdrawn/);
  await click(receiver, "Accept", /Action not available/);
  await click(sender, "Request handover", /Waiting for Client/);
  await click(receiver, "Accept", /accepted/);
  await click(sender, "Refresh", /No project access/);
  await click(sender, "Request handover", /Action not available/);
  await click(
    receiver,
    "Refresh",
    /Owner Client .*example.invalid\/fixture .*paid through 100/,
  );
  assert.equal(pilot.canRead(old, "site", 1), false);
  assert.equal(pilot.canRead(client, "site", 1), false);
  assert.equal(pilot.canRead(client, "site", 2), true);
  await widths(sender);
  await widths(receiver);
});
