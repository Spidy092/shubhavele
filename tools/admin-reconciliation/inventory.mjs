// Local source inventory. Registry mentions are leads for human review, never
// permission to publish. No external URLs are opened and no demos are exported.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  currentTemplatePins,
  compatibleRevisionPins,
} from "../../workers/application/template-version.mjs";
import {
  emptyInvitation,
  normalizeInvitation,
  renderInvitationHtml,
} from "../../workers/shared/invitations.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();
const read = (p) => readFileSync(root + p);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const media =
  /\.(?:webp|avif|png|jpe?g|gif|svg|woff2?|ttf|otf|mp3|ogg|wav|mp4|webm|vtt)$/i;
const model = /\.(?:onnx|safetensors|gguf|tflite|pt)$/i;

// Only unambiguous individual paths get an exact reference. Do not silently
// treat narrative descriptions, folders or wildcard entries as licences.
export function registryIndex(registry, paths) {
  const exact = new Map(),
    manual = [];
  registry.forEach(({ asset, rights }, index) => {
    if (!paths.has(asset) || !rights?.trim()) {
      manual.push(index);
      return;
    }
    if (!exact.has(asset)) exact.set(asset, []);
    exact.get(asset).push(index);
  });
  return { exact, manual };
}

export function inventory() {
  const names = git("ls-files", "-z").split("\0").filter(Boolean);
  const tracked = new Set(names);
  const manifest = "design/asset-library/asset-registry.json";
  const { exact, manual } = registryIndex(JSON.parse(read(manifest)), tracked);
  const files = new Map();
  function inspect(path) {
    if (!tracked.has(path)) return null;
    if (!files.has(path)) {
      const bytes = read(path);
      files.set(path, { path, bytes: bytes.length, sha256: digest(bytes) });
    }
    return files.get(path);
  }
  const assets = names
    .filter((p) => media.test(p) && /^(public|src\/templates)\//.test(p))
    .map((p) => ({ ...inspect(p), registryIndexes: exact.get(p) ?? [] }));
  const templates = names
    .filter((p) => /^src\/templates\/[^/]+\/demo\.json$/.test(p))
    .map((p) => {
      const folder = p.slice(0, -"demo.json".length),
        id = p.split("/")[2];
      const demo = JSON.parse(read(p));
      const pins = currentTemplatePins(id);
      const snapshot = pins
        ? {
            ...normalizeInvitation({
              ...emptyInvitation(id),
              title: "Synthetic rehearsal",
            }),
            _versions: pins,
          }
        : null;
      const compatible = !!snapshot && compatibleRevisionPins(snapshot);
      const html = compatible ? renderInvitationHtml(snapshot) : "";
      const localRefs = new Set();
      // Only literal asset paths in this template and synthetic renderer output.
      const source = names.filter(
        (f) =>
          f.startsWith(folder) && /\.(?:astro|ts|js|mjs|css|json)$/.test(f),
      );
      for (const text of [html, ...source.map((f) => read(f).toString())]) {
        for (const match of text.matchAll(
          /(?:^|["'(\s=])(\/(?:art|media|brand|audio|music)\/[A-Za-z0-9_.\/-]+)/g,
        )) {
          const asset = "public" + match[1];
          if (media.test(asset)) localRefs.add(asset);
        }
      }
      const localAssets = assets.filter(
        (a) => a.path.startsWith(folder) || localRefs.has(a.path),
      );
      return {
        id,
        folderMatches: demo.id === id,
        pins,
        compatible,
        renderSha256: html ? digest(html) : null,
        source: source.map(inspect),
        assets: localAssets.map((a) => a.path),
        missing: [...localRefs].filter((p) => !tracked.has(p)).sort(),
        review: localAssets
          .filter((a) => a.registryIndexes.length !== 1)
          .map((a) => a.path),
      };
    });
  const lock = JSON.parse(read("package-lock.json")).packages;
  const direct = Object.keys({
    ...lock[""].dependencies,
    ...lock[""].devDependencies,
  })
    .sort()
    .map((name) => {
      const item = lock["node_modules/" + name];
      return {
        name,
        version: item?.version ?? null,
        license: item?.license ?? null,
        integrity: item?.integrity ?? null,
      };
    });
  return {
    head: git("rev-parse", "HEAD"),
    scope: "working tree, tracked files only, no release approval",
    registry: inspect(manifest),
    manual,
    assets,
    templates,
    models: names.filter((p) => model.test(p)).map(inspect),
    direct,
    lock: inspect("package-lock.json"),
    shared: [
      "workers/shared/invitations.mjs",
      "workers/shared/invitation-themes.mjs",
      "workers/application/template-version.mjs",
      "src/templates/shared/catalogue.ts",
    ].map(inspect),
  };
}

// Identify evidence to revisit after changes. The full inventory remains the
// source for inspecting individual files and resolving manual references.
export function compare(before, after) {
  const changes = (rows, next, key) => {
    const previous = new Map(rows.map((r) => [r[key], JSON.stringify(r)]));
    const current = new Map(next.map((r) => [r[key], JSON.stringify(r)]));
    return [...new Set([...previous.keys(), ...current.keys()])]
      .filter((k) => previous.get(k) !== current.get(k))
      .sort();
  };
  const assets = changes(before.assets, after.assets, "path");
  const affected = new Set(changes(before.templates, after.templates, "id"));
  const globalChange =
    JSON.stringify(before.shared) !== JSON.stringify(after.shared) ||
    before.registry.sha256 !== after.registry.sha256 ||
    before.lock.sha256 !== after.lock.sha256;
  for (const row of [...before.templates, ...after.templates])
    if (globalChange || row.assets.some((p) => assets.includes(p)))
      affected.add(row.id);
  return {
    globalChange,
    templates: [...affected].sort(),
    assets,
    models: changes(before.models, after.models, "path"),
    dependencies: changes(before.direct, after.direct, "name"),
  };
}
if (import.meta.main) console.log(JSON.stringify(inventory(), null, 2));
