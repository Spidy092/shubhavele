import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import {
  INVITATION_TEMPLATES,
  SECTION_TYPES,
  emptyInvitation,
  getInvitationAssetIds,
  normalizeInvitation,
  renderInvitationHtml,
} from "../workers/shared/invitations.mjs";

const ASSET = "b673336d-cea5-4291-805e-d7622a9fa725";
const ALT = "baa1f6df-6fa0-4149-931f-184a37f5e7cf";
const DISABLED = "0aaa6131-34fa-48ae-9b4b-a6701e2e2914";
const COVER = "c7b2f147-58ce-4748-bfdb-805f17ee7379";
const sample = (templateId = "mysuru-royal") => ({
  templateId,
  title: "A new invitation · ಹೊಸ ಆಹ್ವಾನ",
  celebrants: "Example Host",
  description: "Made for our friends and family.",
  eventDate: "2028-02-29",
  eventTime: "17:30",
  venue: "Local community hall",
  address: "Room 4, Second floor",
  mapUrl: "https://maps.example.test/?q=local+hall&lang=kn",
  coverImageAssetId: COVER,
  coverImageAlt: "The host's hand-drawn map",
});

test("customer registry covers every catalogue theme and none of the separate demo-only routes", () => {
  const all = readdirSync(new URL("../src/templates/", import.meta.url), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(new URL(`../src/templates/${entry.name}/demo.json`, import.meta.url)))
    .map((entry) => entry.name).sort();
  assert.deepEqual(Object.keys(INVITATION_TEMPLATES).sort(), all);
  assert.equal(all.length, 29);
  assert.equal(new Set(Object.values(INVITATION_TEMPLATES).map((t) => [t.ground, t.paper, t.ink, t.trim].join())).size, all.length);
  for (const templateId of all) {
    const draft = emptyInvitation(templateId);
    assert.deepEqual(Object.values(draft).filter((entry) => typeof entry === "string" && entry.length > 0), [templateId]);
    assert.throws(() => renderInvitationHtml(draft), /title is required/);
    const html = renderInvitationHtml(sample(templateId));
    assert.match(html, new RegExp(`data-template="${templateId}"`));
    assert.match(html, /<h1>A new invitation · ಹೊಸ ಆಹ್ವಾನ<\/h1>/);
    assert.match(html, /Local community hall/);
    assert.match(html, /datetime="2028-02-29"/);
    assert.match(html, />5:30 PM<\/time>/);
    assert.match(html, /aria-hidden="true" focusable="false"/);
    assert.doesNotMatch(html, /\/art\/|\/invitations\/|<script\b|<iframe\b|<form\b/);
  }
});

test("invalid template IDs, changes to pinned IDs, dates, times, maps, and section types fail closed", () => {
  for (const templateId of ["__proto__", "constructor", "not-real", "../little-moon", undefined]) {
    assert.throws(() => normalizeInvitation({ ...sample(), templateId }), /Unknown invitation template/);
  }
  assert.throws(() => normalizeInvitation(sample(), { templateId: "little-moon" }), /does not match/);
  for (const eventDate of ["2027-02-29", "2026-02-30", "2028-13-01", "2028-01-00", "2028-1-01"]) {
    assert.throws(() => normalizeInvitation({ ...sample(), eventDate }), /eventDate/);
  }
  for (const eventTime of ["9:00", "24:00", "18:60", "10:05:05"]) {
    assert.throws(() => normalizeInvitation({ ...sample(), eventTime }), /eventTime/);
  }
  for (const mapUrl of ["javascript:print()", "//maps.example.test", "http://example.test", "https://hi:p@example.test"]) {
    assert.throws(() => normalizeInvitation({ ...sample(), mapUrl }), /mapUrl/);
  }
  assert.throws(() => normalizeInvitation({ ...sample(), mapUrl: "https://exam\tple.test/" }), /mapUrl/);
  assert.throws(() => normalizeInvitation({ ...sample(), coverImageAssetId: "https://example.test/demo.webp" }), /uploaded asset ID/);
  assert.throws(() => normalizeInvitation({ ...sample(), sections: [{ type: "raw-html" }] }), /Unknown invitation section type/);
  assert.throws(() => normalizeInvitation({ ...sample(), sections: [{ type: "text", enabled: "false" }] }), /enabled/);
  assert.throws(() => normalizeInvitation({ ...sample(), sections: [{ type: "text", id: "x" }, { type: "text", id: "x" }] }), /distinct/);
});

test("only explicit customer data appears, with untrusted text and attributes escaped", () => {
  const data = {
    ...sample("little-moon"),
    title: '</title><script>alert("name")</script>',
    heading: "ignored demo-shaped property",
    coverImageAlt: 'photo" onload="alert(1)',
    sections: [{
      type: "text-image", id: "a-b", title: 'Guest & "friends"', text: '<img onerror="alert(1)">\nKeep this line',
      imageAssetId: ASSET, ignored: "not part of the snapshot",
    }],
  };
  const normalized = normalizeInvitation(data);
  assert.equal("heading" in normalized, false);
  assert.equal("ignored" in normalized.sections[0], false);
  assert.equal(normalized.sections[0].id, "a-b");
  assert.equal(normalized.sections[0].enabled, true);
  const html = renderInvitationHtml(normalized, { mediaUrl: (id) => "/private/assets/" + id });
  assert.doesNotMatch(html, /<script|<img onerror| onload="alert/);
  assert.match(html, /&lt;\/title&gt;&lt;script&gt;alert\(&quot;name&quot;\)&lt;\/script&gt;/);
  assert.match(html, /Guest &amp; &quot;friends&quot;/);
  assert.match(html, /photo&quot; onload=&quot;alert\(1\)/);
  assert.match(html, /q=local\+hall&amp;lang=kn/);
  assert.match(html, /Keep this line/);
  assert.match(html, /\bnoindex, nofollow\b/);
});

test("disabled sections are retained in a draft and remain absent from rendered content and guest media IDs", () => {
  const draft = normalizeInvitation({ ...sample(), sections: [
    { type: "gallery", title: "Pictures", imageAssetId: ASSET, imageAlt: "Primary picture", images: [
      { assetId: ALT, alt: "Second picture" }, { assetId: ASSET, alt: "Alternate primary picture description" },
    ] },
    { id: "private-notes", type: "note", enabled: false, title: "Private copy", text: "Never publish", imageAssetId: DISABLED },
  ] });
  assert.deepEqual(getInvitationAssetIds(draft), [COVER, ASSET, ALT, DISABLED]);
  assert.deepEqual(getInvitationAssetIds(draft, { enabledOnly: true }), [COVER, ASSET, ALT]);
  const lookups = [];
  const html = renderInvitationHtml(draft, { mediaUrl: (id) => {
    lookups.push(id);
    return "/uploads/" + id;
  } });
  assert.deepEqual(lookups, [COVER, ASSET, ALT]);
  assert.doesNotMatch(html, /Private copy|Never publish|0aaa6131/);
  assert.match(html, /Second picture/);
  assert.match(html, /Primary picture/);
  assert.doesNotMatch(html, /Alternate primary picture description/);
});

test("built-ins, custom text and image sections render; unsupported media paths are omitted", () => {
  const cases = SECTION_TYPES.map((type, index) => ({
    id: `editor-${index}`,
    type,
    title: `Edited section ${index}`,
    text: type === "schedule" ? "5:00 · Arrival\n5:30 · Celebration" : "Customer copy",
    imageAssetId: ALT,
  }));
  const html = renderInvitationHtml({ ...sample(), sections: cases }, {
    mediaUrl: (assetId) => assetId === ALT ? "//disallowed.test/image.gif" : "https://media.example.test/nice.png",
    preview: true,
    expiresAt: Date.UTC(2027, 5, 12, 12),
  });
  assert.doesNotMatch(html, /disallowed.test/);
  assert.match(html, /https:\/\/media.example.test\/nice.png/);
  for (const type of SECTION_TYPES) assert.match(html, new RegExp(`section-${type}"`));
  assert.match(html, /<li>5:00 · Arrival<\/li><li>5:30 · Celebration<\/li>/);
  assert.match(html, /Invitation preview · expires <time datetime="2027-06-12T12:00:00.000Z">/);
  assert.doesNotMatch(renderInvitationHtml(sample()), /Invitation preview/);
});

test("limits and the private-only untitled renderer option", () => {
  assert.throws(() => normalizeInvitation({ ...sample(), title: "x".repeat(161) }), /too long/);
  assert.throws(() => normalizeInvitation({ ...sample(), sections: Array.from({ length: 33 }, () => ({ type: "text" })) }), /Too many/);
  assert.match(renderInvitationHtml(emptyInvitation("panna"), { requireTitle: false, preview: true }), /Untitled invitation/);
});

test("the record sleeve accepts only the draft cover and links to readable details", () => {
  const html = renderInvitationHtml(sample("midnight-groove"), { mediaUrl: id => "/private/assets/" + id });
  assert.match(html, /data-layout="record"/);
  assert.match(html, /<div class="jacket"><img src="\/private\/assets\//);
  assert.match(html, /href="#programme"/);
  assert.match(html, /id="programme" tabindex="-1"/);
  assert.doesNotMatch(html, /Side B Social|Mira Vale|Skylark Terrace|\/media\/|<script|<video|<audio/);
  const blank = renderInvitationHtml({templateId:"midnight-groove",title:"Test"});
  assert.match(blank, /<div class="jacket"><svg/);
  assert.doesNotMatch(blank, /href="#programme"/);
});

test('Naadu stores each ceremony with its stable ID and named zone; guest markup only contains visible rows in order',()=>{
 const items=Array.from({length:12},(_,i)=>({
   id:'event-'+i,enabled:i!==3,title:i===3?'Private ceremony only':'ಸ್ವಾಗತ '+i,date:'2028-02-14',time:'17:30',
   timeZone:i===3?'Pacific/Honolulu':'Asia/Kolkata',venue:i===3?'Private venue only':'Fictional hall'
 })).reverse();
 const d=normalizeInvitation({templateId:'naadu',title:'Fictional invite',ceremonies:items});
 assert.deepEqual(normalizeInvitation(JSON.parse(JSON.stringify(d))).ceremonies,items);
 const html=renderInvitationHtml(d);
 assert.match(html,/datetime="2028-02-14T17:30"[^]*5:30 PM[^]*Asia\/Kolkata/);
 assert.deepEqual([...html.matchAll(/<li id="ceremony-entry-([^"]+)">/g)].map(x=>x[1]),items.filter(x=>x.enabled).map(x=>x.id));
 for(const marker of ['ce'+'remony-entry-event-3','Private ceremony only','Private venue only','Pacific/Honolulu'])assert(!html.includes(marker));
 const data={templateId:'naadu',title:'Synthetic'};
 assert.deepEqual(normalizeInvitation(data).ceremonies,[]);
 for(const change of [{enabled:undefined},{timeZone:'+05:30'},{date:'2028-02-30'}])assert.throws(()=>normalizeInvitation({...data,ceremonies:[{...items[0],...change}]}),TypeError);
 assert.throws(()=>normalizeInvitation({...data,ceremonies:[items[0],items[0]]}),/distinct/);
});
