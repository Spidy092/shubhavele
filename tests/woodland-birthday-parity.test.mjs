import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  emptyInvitation, getInvitationAssetIds, normalizeInvitation, renderInvitationHtml,
  INVITATION_TEMPLATES, INVITATION_SCHEMA_VERSION, INVITATION_TEMPLATE_VERSION,
  INVITATION_RENDERER_VERSION,
} from "../workers/shared/invitations.mjs";

/*
 * f2ff561 Woodland Birthday comparison, not a launch certificate.
 * Demo data is read only to check its provenance and assure it is not seeded into
 * a customer draft. Actual authoring animation/structure parity is not claimed.
 */
const demo = JSON.parse(readFileSync(
  new URL("../src/templates/woodland-birthday/demo.json", import.meta.url), "utf8",
));
const templateId = "woodland-birthday";
const cover = "b673336d-cea5-4291-805e-d7622a9fa725";
const gallery = "baa1f6df-6fa0-4149-931f-184a37f5e7cf";
const hidden = "0aaa6131-34fa-48ae-9b4b-a6701e2e2914";

const draft = () => normalizeInvitation({
  ...emptyInvitation(templateId),
  title: "Fern Club birthdays",
  description: "A fictional invitation with no demo defaults.",
  eventDate: "2028-03-01",
  eventTime: "00:15",
  venue: "Synthetic Reading Room",
  coverImageAssetId: cover,
  coverImageAlt: "An owner-selected paper fox",
  sections: [
    { id: "timeline", type: "schedule", title: "Our own schedule", enabled: true, text: "00:15 Arrive\n00:30 Cake & candles" },
    { id: "private-note", type: "image", title: "Private synthetic note", enabled: false, imageAssetId: hidden, imageAlt: "Private synthetic image" },
    { id: "gallery", type: "gallery", title: "Our own pictures", enabled: true, images: [{assetId: gallery, alt: "An owner-selected lantern & fern"}] },
    { id: "host-note", type: "note", title: "Read before visiting", enabled: true, text: "Use the side door." },
  ],
});

function markup(html, tag) {
  const match = html.match(new RegExp("<" + tag + "\\b[\\s\\S]*?</" + tag + ">"));
  assert.ok(match, "missing " + tag);
  return match[0];
}

test("Woodland Birthday v1 keeps source authoring metadata separate from blank customer drafts", () => {
  assert.deepEqual(
    [demo.id, demo.version, demo.category, demo.opening.type],
    [templateId, 1, "birthday", "book"],
  );
  assert.ok(demo.opening.label && demo.art.src && demo.milestones.length && demo.gallery.length);
  assert.ok(demo.features.countdown && demo.features.music);
  const theme = INVITATION_TEMPLATES[templateId];
  assert.deepEqual(
    [theme.category, theme.layout, theme.motif, theme.ground, theme.paper, theme.ink, theme.trim],
    ["birthday", "storybook", "leaf", "#fbf3df", "#fffaf0", "#2c3d22", "#7a9a4d"],
  );
  const blank = emptyInvitation(templateId);
  assert.equal(blank.title, "");
  assert.equal(blank.celebrants, "");
  assert.equal(blank.description, "");
  assert.equal(blank.venue, "");
  assert.equal(blank.coverImageAssetId, "");
  assert.deepEqual(blank.sections, []);
  for (const key of ["art", "opening", "milestones", "features", "families", "gallery"]) {
    assert.equal(Object.hasOwn(blank, key), false);
  }
});

test("Woodland Birthday v1 renders the same customer draft markup and CSS in preview and guest output", () => {
  const mutable = draft();
  const snapshot = JSON.parse(JSON.stringify({
    ...mutable,
    _versions: { schema: INVITATION_SCHEMA_VERSION, template: INVITATION_TEMPLATE_VERSION, renderer: INVITATION_RENDERER_VERSION },
  }));
  assert.deepEqual(snapshot._versions, {schema: 1, template: 1, renderer: 1});
  assert.deepEqual(getInvitationAssetIds(snapshot), [cover, hidden, gallery]);
  assert.deepEqual(getInvitationAssetIds(snapshot, {enabledOnly: true}), [cover, gallery]);
  const requested = [[], []];
  const ownerSrc = id => "/api/invitations/synthetic-birthday/uploads/" + id;
  const guestSrc = id => "https://assets.fixture.invalid/synthetic-birthday/" + id + ".webp";
  const preview = renderInvitationHtml(snapshot, {preview: true, mediaUrl: id => (requested[0].push(id), ownerSrc(id))});
  const guest = renderInvitationHtml(snapshot, {mediaUrl: id => (requested[1].push(id), guestSrc(id))});
  assert.deepEqual(requested, [[cover, gallery], [cover, gallery]]);
  let guestForComparison = markup(guest, "main");
  for (const id of [cover, gallery]) {
    assert.ok(guestForComparison.includes('src="' + guestSrc(id) + '"'));
    guestForComparison = guestForComparison.replace('src="' + guestSrc(id) + '"', 'src="' + ownerSrc(id) + '"');
  }
  assert.equal(markup(preview, "main"), guestForComparison);
  assert.equal(markup(preview, "style"), markup(guest, "style"));
  assert.match(guest, /data-template="woodland-birthday" data-layout="storybook"/);
  assert.match(guest, /<time datetime="2028-03-01">/);
  assert.match(guest, /<time datetime="00:15">12:15 AM<\/time>/);
  assert.match(guest, /Cake &amp; candles/);
  assert.match(guest, /alt="An owner-selected lantern &amp; fern"/);
  assert.deepEqual([...guest.matchAll(/<h2 id="section-([^"]+)">/g)].map(m => m[1]), ["timeline", "gallery", "host-note"]);
  for (const unavailable of [demo.title, demo.subtitle, demo.venue, demo.art.src, demo.gallery[0].src, demo.opening.label,
    "Private synthetic note", "Private synthetic image", "private-note", hidden]) {
    assert.ok(unavailable);
    assert.equal(guest.includes(unavailable), false);
    assert.equal(preview.includes(unavailable), false);
  }
  mutable.sections[0].text = "A later private draft edit.";
  assert.doesNotMatch(renderInvitationHtml(snapshot), /A later private draft edit/);
});
