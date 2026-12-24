// Entry point for the isolated private review build. Local originals stay on the device.
import { mountAlbum } from "./index.js";

const status = document.querySelector("#notice"),
  form = document.querySelector("form"),
  root = document.querySelector("#editor");
const params = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, "", location.pathname);
const [studio, gallery, project] = ["studio", "gallery", "project"].map((k) =>
  params.get(k),
);
const revision = Number(params.get("revision"));
const scope = [studio, project, gallery, revision];
const base =
  "/api/studios/" +
  encodeURIComponent(studio) +
  "/galleries/" +
  encodeURIComponent(gallery);
const urls = [];
let actor,
  initial,
  dispose,
  closed = false;
const fail = () => {
  throw Error(
    "This selection is no longer available. Return to Gallery delivery and refresh.",
  );
};
async function api(path) {
  const res = await fetch(path, {
    cache: "no-store",
    redirect: "error",
    headers: actor ? { "x-studio-context": encodeURIComponent(actor) } : {},
  });
  if (!res.ok || closed) fail();
  return res.json();
}
async function read() {
  const current = await api(base);
  if (
    current.projectId !== project ||
    current.id !== gallery ||
    current.currentVersion !== revision
  )
    fail();
  const { approval } = await api(base + "/couple-approval");
  if (!approval || approval.version !== revision || !approval.assetIds.length)
    fail();
  const items = new Map(
    current.latestRevision.items.map((x) => [x.assetId, x]),
  );
  const selected = approval.assetIds.map((id) => {
    if (!items.has(id) || !/^sha256:[a-f0-9]{64}$/.test(id)) fail();
    return items.get(id);
  });
  if (new Set(approval.assetIds).size !== selected.length) fail();
  return { selected, revision, approvedAt: approval.approvedAt };
}
function close() {
  closed = true;
  dispose?.();
  root.replaceChildren();
  form.reset();
  form.hidden = true;
  for (const url of urls) URL.revokeObjectURL(url);
  status.textContent = "Return to Gallery delivery to reopen this selection.";
}
window.addEventListener("pagehide", close);
async function verify() {
  if (JSON.stringify(await read()) !== JSON.stringify(initial)) fail();
}
form.onsubmit = async (event) => {
  event.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const files = [...form.querySelector("input").files];
    if (files.length !== initial.selected.length)
      throw Error("Choose exactly the approved originals.");
    const sources = new Map();
    for (const [i, file] of files.entries()) {
      status.textContent =
        "Matching original " + (i + 1) + " of " + files.length + "…";
      if (
        !file.size ||
        file.size > 30 * 1024 * 1024 ||
        !["image/jpeg", "image/png"].includes(file.type)
      )
        throw Error("Choose JPEG or PNG originals up to 30 MiB.");
      const hash = new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      );
      const id =
        "sha256:" +
        Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
      sources.set(id, file);
    }
    if (initial.selected.some((x) => !sources.has(x.assetId)))
      throw Error(
        "Originals do not match the approved photographs. Check file contents, including duplicate filenames.",
      );
    await verify();
    const photos = initial.selected.map((x) => {
      const src = URL.createObjectURL(sources.get(x.assetId));
      urls.push(src);
      return { id: x.assetId, name: x.fileName, ceremony: x.ceremony, src };
    });
    const id = JSON.stringify(["desk", actor, ...scope, initial.approvedAt]);
    const key = "private-album:" + id;
    dispose = mountAlbum(root, {
      project: { id, title: "Gallery selection v" + revision },
      beforeExport: verify,
      load: () => JSON.parse(localStorage.getItem(key) || "null"),
      save: async (_, next) => {
        await verify();
        if (closed) fail();
        localStorage.setItem(key, JSON.stringify(next));
      },
      getAlbumSource: async () => {
        await verify();
        return {
          approved: photos,
          selection: { revision, approvedAt: initial.approvedAt },
        };
      },
    });
    form.reset();
    form.hidden = true;
    status.textContent =
      "Originals matched. Drafts and frozen proofs stay on this device.";
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
  }
};
async function open() {
  if (
    ![studio, project, gallery].every((x) =>
      /^[a-zA-Z0-9_-]{1,128}$/.test(x),
    ) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  )
    fail();
  actor = (await api("/api/session")).subject;
  initial = await read();
  status.textContent =
    "Gallery v" +
    revision +
    " · " +
    initial.selected.length +
    " approved. Match each original before editing.";
  form.hidden = false;
}
open().catch((e) => {
  status.textContent = e.message;
});
