import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readTemplateProposal, validateTemplateProposal } from "../docs/phase0/proposals/template-manifest-v1.mjs";
import {
  emptyInvitation, normalizeInvitation, renderInvitationHtml,
  INVITATION_TEMPLATES, SECTION_TYPES, MAX_CEREMONIES, INVITATION_TEMPLATE_VERSION,
  INVITATION_SCHEMA_VERSION, INVITATION_RENDERER_VERSION,
} from "../workers/shared/invitations.mjs";

const ids = ["woodland-birthday", "naadu"];
const fixture = id => ({ ...emptyInvitation(id), title: "Synthetic invitation" });
const demo = id => JSON.parse(readFileSync(new URL("../src/templates/" + id + "/demo.json", import.meta.url), "utf8"));

test("pinned proposal matches demo/version identity without treating source as a runtime capability", () => {
  for (const id of ids) {
    const p = readTemplateProposal(id), d = demo(id), t = INVITATION_TEMPLATES[id];
    assert.equal(p.category, t.category);
    assert.deepEqual(p.sourceDemo, { version: d.version, openingDeclared: d.opening.type, languagesDeclared: d.languages });
    assert.deepEqual(p.snapshotPins, { template: INVITATION_TEMPLATE_VERSION, schema: INVITATION_SCHEMA_VERSION, renderer: INVITATION_RENDERER_VERSION });
    assert.deepEqual([p.savedRenderer.layout, p.savedRenderer.motif], [t.layout, t.motif]);
    assert.equal(p.savedRenderer.authoringOpeningParity, "not-verified");
    assert.deepEqual(p.review.demoAssetsApprovedByThisProposal, []);
    assert.deepEqual(p.review.productionLanguagesApprovedByThisProposal, []);
    assert.equal(p.review.canGrantPublication, false);
    assert.equal(validateTemplateProposal(JSON.parse(JSON.stringify(p))), p);
    assert.ok(Object.isFrozen(p.ownerControls.fields.title));
  }
});

test("proposal validation fails closed for unknown controls, pins, releases and rights claims", () => {
  assert.equal(readTemplateProposal("little-moon"), null);
  const raw = () => JSON.parse(JSON.stringify(readTemplateProposal("woodland-birthday")));
  const edits = [
    p => { p.templateId = "little-moon"; },
    p => { p.snapshotPins.renderer += 1; },
    p => { p.ownerControls.fields.title.maxLength += 1; },
    p => { p.ownerControls.sections.types.push("video"); },
    p => { p.ownerControls.structuredCeremonies = readTemplateProposal("naadu").ownerControls.structuredCeremonies; },
    p => { p.savedRenderer.authoringOpeningParity = "complete"; },
    p => { p.review.demoAssetsApprovedByThisProposal.push("placeholder-not-rights"); },
    p => { p.review.canGrantPublication = true; },
  ];
  for (const edit of edits) {
    const input = raw(); edit(input);
    assert.throws(() => validateTemplateProposal(input), /changed manifest proposal/);
  }
});

test("existing normalization enforces the observed owner field and section limits", () => {
  for (const id of ids) {
    const p = readTemplateProposal(id), input = fixture(id);
    for (const [name, field] of Object.entries(p.ownerControls.fields)) {
      if (field.kind !== "text") continue;
      assert.equal(normalizeInvitation({ ...input, [name]: "a".repeat(field.maxLength) })[name].length, field.maxLength);
      assert.throws(() => normalizeInvitation({ ...input, [name]: "a".repeat(field.maxLength + 1) }), RangeError);
    }
    assert.equal(normalizeInvitation({ ...input, eventDate: "2028-02-29", eventTime: "00:15" }).eventTime, "00:15");
    assert.throws(() => normalizeInvitation({ ...input, eventDate: "2028-02-30" }), /valid date/);
    assert.throws(() => normalizeInvitation({ ...input, eventTime: "24:00" }), /valid time/);
    assert.throws(() => normalizeInvitation({ ...input, mapUrl: "http://fixture.invalid/map" }), /HTTPS/);
    assert.deepEqual(p.ownerControls.sections.types, SECTION_TYPES);
    const sections = Array.from({ length: p.ownerControls.sections.maximum }, (_, i) => ({
      id: "section-" + i, enabled: i !== 1, type: p.ownerControls.sections.types[i % SECTION_TYPES.length],
    }));
    assert.deepEqual(normalizeInvitation({ ...input, sections }).sections.map(s => [s.id, s.enabled]), sections.map(s => [s.id, s.enabled]));
    assert.throws(() => normalizeInvitation({ ...input, sections: [...sections, {id:"excess", type:"text"}] }), /Too many/);
  }
});

test("structured ceremonies are observed only for Naadu; hidden records stay out of rendered markup", () => {
  const c = {id:"private-rehearsal", enabled:false, title:"Hidden fictional rehearsal", date:"2028-03-01",
    time:"09:30", timeZone:"Asia/Kolkata", venue:"Synthetic room"};
  assert.equal(readTemplateProposal("woodland-birthday").ownerControls.structuredCeremonies, null);
  const controls = readTemplateProposal("naadu").ownerControls.structuredCeremonies;
  assert.equal(controls.maximum, MAX_CEREMONIES);
  assert.deepEqual(controls.fields, Object.keys(c));
  assert.throws(() => normalizeInvitation({ ...fixture("woodland-birthday"), ceremonies:[c] }), /Unsupported ceremony list/);
  const data = normalizeInvitation({ ...fixture("naadu"), ceremonies:[c] });
  assert.deepEqual(data.ceremonies, [c]);
  assert.throws(() => normalizeInvitation({ ...fixture("naadu"), ceremonies:[{...c,timeZone:""}] }), /time zone/);
  assert.doesNotMatch(renderInvitationHtml(data), /Hidden fictional rehearsal|private-rehearsal|Synthetic room/);
});
