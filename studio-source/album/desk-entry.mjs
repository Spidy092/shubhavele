import { mountLab } from "./lab.mjs";
let disposeLab;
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
  disposeLab?.();
  dispose?.();
  root.replaceChildren();
  document.querySelector("#delivery").replaceChildren();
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
      afterProofPDF: offerProof,
      load: () => JSON.parse(localStorage.getItem(key) || "null"),
      localAlbumMirror: true,
      beforeAlbumSave: verify,
      save: (_, next) => {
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
    disposeLab = mountLab(document.querySelector("#lab"), root, key);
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
  await offerProof();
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

// The optional local pilot requires an explicit owner action after PDF generation.
async function offerProof(blob, number) {
  const box = document.querySelector("#delivery");
  const path = "/api/albums/" + encodeURIComponent(gallery);
  const headers = { "x-studio-context": encodeURIComponent(actor) };
  const digest =
    blob &&
    Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
      ),
      (x) => x.toString(16).padStart(2, "0"),
    ).join("");
  const list = async () => {
    const r = await fetch(path + "?version=" + revision, { headers });
    box.replaceChildren();
    box.hidden = true;
    if (!r.ok || closed) return;
    const rows = await r.json();
    if (closed) return;
    box.hidden = false;
    function add(tag, text) {
      const n = document.createElement(tag);
      n.textContent = text;
      box.append(n);
      return n;
    }
    function input(title) {
      const label = add("label", title),
        n = document.createElement("input");
      label.append(n);
      n.required = true;
      return n;
    }
    function button(label, fn) {
      add("button", label).onclick = async () => {
        box.inert = true;
        try {
          await verify();
          const response = await fn();
          if (response && !response.ok)
            throw Error(
              "Could not save. Refresh proof history before retrying.",
            );
          if (response) await list();
        } catch (e) {
          status.textContent = e.message;
        } finally {
          box.inert = false;
        }
      };
    }
    add("h2", "Private client review");
    if (blob) {
      add(
        "p",
        "Frozen proof " + number + " · PDF " + digest.slice(0, 16) + "…",
      );
      add(
        "p",
        "Only the named account can access this PDF at /albums/. A new proof ends previous access. No message will be sent.",
      );
      const recipient = input("Verified client account ID"),
        minutes = input("Access in minutes (1–1440)");
      minutes.type = "number";
      minutes.min = 1;
      minutes.max = 1440;
      button("Share frozen PDF", () => {
        if (
          !recipient.reportValidity() ||
          !minutes.reportValidity() ||
          !confirm(
            "Share this PDF with " +
              recipient.value +
              " and end access to the prior proof?",
          )
        )
          return;
        return fetch(path, {
          method: "PUT",
          headers: {
            ...headers,
            "content-type": "application/pdf",
            "x-digest": digest,
            "x-recipient": encodeURIComponent(recipient.value),
            "x-edition": String(rows[0]?.edition || 0),
            "x-version": String(revision),
            "x-minutes": minutes.value,
          },
          body: blob,
        });
      });
    } else if (!rows.length) {
      box.hidden = true;
      return;
    }
    button("Refresh proof history", list);
    for (const row of rows) {
      add(
        "p",
        "Proof " +
          row.edition +
          " · " +
          row.recipient +
          " · " +
          row.digest.slice(0, 16) +
          "… · " +
          (row.delivered ? "delivered" : row.decision || "waiting") +
          (row.current ? "" : " · access ended"),
      );
      if (row.feedback) add("p", row.feedback);
      if (!row.current) continue;
      const action = (op) =>
        fetch(
          path.substring(0, path.lastIndexOf("/")) + "/" + row.id + "/" + op,
          {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({ digest: row.digest }),
          },
        );
      if (row.decision === "approved" && !row.delivered)
        button("Deliver approved PDF", () => action("deliver"));
      button("Revoke album access", () =>
        confirm("End access to this proof?") ? action("revoke") : undefined,
      );
    }
  };
  await list();
}
