import { copyFile, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const temp = await mkdtemp(join(root, ".owner-studio-build-"));
const stagedOut = join(temp, "dist");
const output = join(root, "dist-owner-studio");
const paths = [
  "astro.config.mjs",
  "src/pages/app/index.astro", "src/styles/base.css",
  "public/app/studio.css", "public/app/studio.js", "public/brand/brand-symbol.webp"
];
try {
  for (const path of paths) {
    const destination = join(temp, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(root, path), destination);
  }
  const studio = join(temp, "src/pages/app/index.astro");
  const html = await readFile(studio, "utf8");
  const registration = '<button type="button" data-auth-mode="signup">Create an account</button>';
  if (!html.includes(registration)) throw new Error("Owner studio build: registration control changed; review release shell.");
  const pilotShell = html.replace(registration, "")
    .replace('class="studio-wordmark" href="/"', 'class="studio-wordmark" href="https://shubhavele.life/"')
    .replace('href="/product-readiness/"', 'href="https://shubhavele.life/product-readiness/"');
  await writeFile(studio, pilotShell);
  const resources = join(temp, "public");
  await writeFile(join(resources, "_headers"), "/app/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n");
  await symlink(join(root, "node_modules"), join(temp, "node_modules"), "dir");
  for (const command of (process.argv.includes("--check") ? ["check", "build"] : ["build"])) {
    const result = spawnSync(process.execPath, [join(root, "node_modules/.bin/astro"), command], {cwd: temp, stdio: "inherit", env: {...process.env, ASTRO_TELEMETRY_DISABLED: "1"}});
    if (result.status !== 0) throw result.error ?? new Error(`Astro ${command} failed: ${result.status}`);
  }
  await rm(output, { recursive: true, force: true });
  await rename(stagedOut, output);
} finally {
  await rm(temp, { recursive: true, force: true });
}
