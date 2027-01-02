import { mountLab } from "./lab.mjs";
import { approvalPin } from "./print-export.mjs";
import { mountPrintPanel } from "./print-panel.mjs";
let disposeLab;
// Entry point for the isolated private review build. Local originals stay on the device.
import { mountAlbum } from "./index.js";
import {draftSnapshot,restoreLayout,album as makeAlbum,clone} from "./model.mjs";
import {validateAlbumLayoutSnapshot} from "./layout-contract.mjs";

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
let earlierLocalDraftPreserved=false;
let actor,
  initial,
  matchedOriginals=null,
  hosted=false, hostedReview=false, hostedHead=null, archive=null, localExpected=null, localKey=null,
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
  matchedOriginals=null;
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
const layoutPath=()=>base+'/album-layout/'+revision+'?project='+encodeURIComponent(project);
const canonical=snapshot=>validateAlbumLayoutSnapshot(snapshot,initial.selected.map(p=>p.assetId));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const readHead=async()=> (await api(layoutPath())).head;
const conflict=()=>Object.assign(Error('This album changed on another device. Reopen the saved Studio version.'),{code:'ALBUM_LOCAL_SAVE_CONFLICT'});
function readLocal(){
 const raw=localStorage.getItem(localKey);
 try{const data=JSON.parse(raw||'null');return {raw,data:data?.version===1&&Array.isArray(data.spreads)&&Array.isArray(data.proofs)?data:null};}
 catch {return {raw,data:null};}
}
async function loadHostedArchive(){
 const previous=readLocal();localExpected=previous.raw;
 hostedHead=await readHead();
 if(hostedHead){
   let earlier=null;try{if(previous.data)earlier=canonical(draftSnapshot(previous.data));}catch{}
   if(previous.data&&!same(earlier,hostedHead.layout)){
     // Never silently erase the earlier device-local working copy.
     localStorage.setItem(localKey+':recovered:'+crypto.randomUUID(),previous.raw);
     earlierLocalDraftPreserved=true;
     status.textContent='An earlier local draft was preserved on this device. The Studio version is open.';
   }
   archive={...makeAlbum('Gallery selection v'+revision),...restoreLayout(hostedHead.layout),proofs:previous.data?.proofs||[]};
 }else archive=previous.data||makeAlbum('Gallery selection v'+revision);
 return clone(archive);
}
async function saveHosted(next){
 if(closed)fail();
 if(localStorage.getItem(localKey)!==localExpected)throw conflict();
 await verify();
 const visible=canonical(draftSnapshot(next));
 if(!hostedHead||!same(visible,hostedHead.layout)){
   status.textContent='Saving album layout to Studio…';
   const request={expectedRevision:hostedHead?.revision||0,layout:visible};
   const result=await fetch(layoutPath(),{method:'POST',cache:'no-store',redirect:'error',headers:{
     'content-type':'application/json','x-studio-context':encodeURIComponent(actor)},body:JSON.stringify(request)});
   if(result.status===409)throw conflict();
   if(!result.ok)throw Error('Studio could not save the album. Keep this editor open and retry.');
   const data=await result.json();
   if(!data.head?.isCurrent||!same(data.head.layout,visible))throw conflict();
   hostedHead=data.head;
 }
 if(localStorage.getItem(localKey)!==localExpected)throw conflict();
 const encoded=JSON.stringify(next);localStorage.setItem(localKey,encoded);localExpected=encoded;
 archive=clone(next);
 status.textContent='Studio layout v'+hostedHead.revision+' saved. Frozen proof files stay on this device until shared.';
}

form.onsubmit = async (event) => {
  event.preventDefault();
  earlierLocalDraftPreserved=false;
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
    localKey=key;
    if(hosted)await loadHostedArchive();
    dispose = mountAlbum(root, {
      project: { id, title: "Gallery selection v" + revision },
      beforeExport: verify,
      afterProofPDF: offerProof,
      load: () => hosted?clone(archive):JSON.parse(localStorage.getItem(key) || "null"),
      ...(hosted?{reload:loadHostedArchive}:{}),
      localAlbumMirror: !hosted,
      beforeAlbumSave: verify,
      save: (_, next) => {
        if(hosted)return saveHosted(next);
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
    matchedOriginals=sources;
    disposeLab = mountLab(document.querySelector("#lab"), root, key);
    if(hosted&&hostedReview)await offerProof();
    form.reset();
    form.hidden = true;
    status.textContent =
      hosted ? "Originals matched. Studio layout will save to your account. Frozen proof files stay on this device until shared." + (earlierLocalDraftPreserved ? " An earlier local draft was preserved on this device. The Studio version is open." : "") :
      "Originals matched. Hosted layout saving is unavailable; this is a device-local draft.";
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
  const capResponse=await fetch("/desk/album-capabilities",{cache:"no-store",headers:{"x-studio-context":encodeURIComponent(actor)}});
  if(capResponse.status===404){hosted=false;hostedReview=true;} // legacy isolated editor: actual review API decides visibility
  else{
    if(!capResponse.ok)fail();
    const capabilities=await capResponse.json();
    hosted=capabilities.albumLayout===true;hostedReview=capabilities.albumReview===true;
  }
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
async function offerProof(blob, number, proofSnapshot) {
  const box = document.querySelector("#delivery");
  const path = "/api/albums/" + encodeURIComponent(gallery);
  if(!hostedReview){box.hidden=false;box.textContent="Hosted client review is not enabled. You can design and export an exact PDF without sharing it.";return;}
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
    if (blob && hosted && (!proofSnapshot || !hostedHead || !same(canonical(proofSnapshot),hostedHead.layout))) {
      add("p","This frozen PDF belongs to an earlier layout. Reopen the current saved layout and make a new proof before sharing.");
    } else if (blob) {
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
        if(hosted){
          if(!hostedHead||!same(canonical(proofSnapshot),hostedHead.layout))throw conflict();
        }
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
            ...(hosted?{"x-layout-revision":String(hostedHead.revision),"x-layout-sha256":hostedHead.layoutSha256}:{}),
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
      if(hosted){
        try{
          const detailsResponse=await fetch("/api/albums/"+encodeURIComponent(row.id)+"/layout-review",{headers,cache:"no-store"});
          if(detailsResponse.ok&&!closed){
            const evidence=await detailsResponse.json(),details=document.createElement("details"),summary=document.createElement("summary");
            summary.textContent="Spread feedback · layout v"+evidence.revision+" · "+evidence.events.length+" entries";
            details.append(summary);box.append(details);
            for(const [i,s] of evidence.layout.spreads.entries()){
              const title=document.createElement("h3");title.textContent="Spread "+(i+1)+(s.title?" · "+s.title:"");details.append(title);
              const list=document.createElement("ul");details.append(list);
              for(const event of evidence.events.filter(e=>e.spreadId===s.id)){
                const item=document.createElement("li");item.textContent=(event.side?event.side+" frame "+(event.frameIndex+1)+": ":"")+event.decision+(event.note?" · "+event.note:"");list.append(item);
              }
              if(!list.children.length){const none=document.createElement("li");none.textContent="No feedback yet.";list.append(none);}
            }
            if(row.current&&row.decision==="approved"&&evidence.isCurrent&&evidence.isOwner&&evidence.decision==="approved"){
              if(!matchedOriginals)add("p","Match approved originals to prepare a lab-size candidate.");
              else {
                const getPin=async()=>{
                  await verify();
                  const latest=await api(path+"?version="+revision);
                  const exact=latest.find(x=>x.id===row.id);
                  const proof=await api("/api/albums/"+encodeURIComponent(row.id)+"/layout-review");
                  const head=await readHead();
                  return {...approvalPin(proof,head,exact),sourceVersion:revision,sourceApprovedAt:initial.approvedAt};
                };
                mountPrintPanel(box,{getPin,originals:matchedOriginals,format:evidence.layout.format,key:localKey});
              }
            }
          }
        }catch{add("p","Spread feedback could not be loaded. Refresh proof history to retry.");}
      }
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
