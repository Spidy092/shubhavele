// Build an isolated TEST handoff locally. This command performs no remote writes.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const [destination, ...extra] = process.argv.slice(2);
if (!destination || extra.length)
  throw Error("Usage: node stage.mjs <new-local-package-directory>");
const folder = resolve(destination);
mkdirSync(folder, { mode: 0o700 });
const wrangler = resolve(here, "../../../node_modules/.bin/wrangler");
const template = resolve(here, "wrangler.template.toml");
const result = spawnSync(
  wrangler,
  ["deploy", "--dry-run", "--config", template, "--outdir", folder],
  {
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "inherit",
  },
);
if (result.error || result.status !== 0)
  throw result.error ?? Error("TEST Worker bundle failed");
const migrations = resolve(folder, "migrations");
mkdirSync(migrations);
for (const [directory, files] of [
  [
    "migrations",
    [
      "0001_photo_studio.sql",
      "0002_private_review.sql",
      "0003_owner_activation.sql",
    ],
  ],
  [
    "proposed",
    [
      "0004_studio_requests.sql",
      "0005_booking_history.sql",
      "0006_studio_operations.sql",
      "0007_guest.sql",
      "0008_review_notes.sql",
      "0009_album_delivery.sql",
      "0010_directory.sql",
      "0011_proof_allowance.sql",
    ],
  ],
]) {
  for (const file of files)
    copyFileSync(
      resolve(here, "..", directory, file),
      resolve(migrations, file),
    );
}
const config = readFileSync(template, "utf8").replace(
  'main = "./entry.mjs"',
  'main = "./entry.js"',
);
writeFileSync(resolve(folder, "wrangler.template.toml"), config, {
  flag: "wx",
});
console.log(
  "Packaged TEST candidate, numbered migration sources and unfilled binding template.",
);
