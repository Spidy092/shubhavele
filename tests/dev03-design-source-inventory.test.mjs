import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { saveDates } from "../src/lib/save-dates.ts";
import { INVITATION_TEMPLATES } from "../workers/shared/invitation-themes.mjs";
import { currentTemplatePins, resolveTemplateVersion } from "../workers/application/template-version.mjs";

// An engineering inventory, not a release switch. No template list is imported by production.
const manifest = JSON.parse(readFileSync(new URL("../docs/phase0/evidence/dev03-design-source-inventory.json", import.meta.url)));
const templateRoot = new URL("../src/templates/", import.meta.url);
const readText = target => readFileSync(target, "utf8");
const readDemo = id => JSON.parse(readText(new URL(id + "/demo.json", templateRoot)));
const pairs = groups => Object.entries(groups).flatMap(([category, ids]) => ids.map(id => ({id, category})));
const pilot = pairs(manifest.pilotCatalogue);
const extra = pairs(manifest.additionalReviewCatalogue);
const sorted = xs => [...xs].sort();

test("historical owner-pilot set and post-pilot concept remain explicitly distinct by stable ID", () => {
  assert.equal(pilot.length, 28);
  assert.deepEqual(sorted(Object.keys(manifest.pilotCatalogue)), ["baby-shower","birthday","housewarming","wedding"]);
  assert.deepEqual(extra, [{id:"midnight-groove",category:"new-year"}]);
  const ids = [...pilot, ...extra].map(x => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(sorted(ids), sorted(Object.keys(INVITATION_TEMPLATES)));
});

test("each catalogue source name, occasion and document version agree with its exact v1 identity; this does not approve motion or assets", () => {
  for (const {id, category} of [...pilot, ...extra]) {
    const demo = readDemo(id), theme = INVITATION_TEMPLATES[id], pins = currentTemplatePins(id);
    assert.deepEqual([demo.id, theme.id], [id, id], id);
    assert.deepEqual([demo.category, theme.category], [category, category], id);
    assert.equal(demo.name, theme.name, id);
    assert.equal(demo.version, 1, id);
    assert.deepEqual(pins, {schema:1, template:1, renderer:1}, id);
    assert.deepEqual(resolveTemplateVersion(id, demo.version), pins, id);
    assert.equal(resolveTemplateVersion(id, demo.version + 1), null, id);
    assert.ok(readText(new URL(id + "/Invitation.astro",templateRoot)).trim().length, id);
  }
});

test("save-the-date and bespoke demo identities cannot be mistaken for a catalogue renderer pin", () => {
  assert.deepEqual(sorted(saveDates.map(x => x.id)), sorted(manifest.standaloneSaveTheDates));
  const isolated = [...manifest.standaloneSaveTheDates, manifest.bespokeDemo];
  assert.equal(isolated.length, 8);
  assert.equal(new Set(isolated).size, isolated.length);
  assert.deepEqual(readdirSync(new URL("previews/", templateRoot), {withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort(),[manifest.bespokeDemo]);
  const demoPage = new URL("../src/pages/invitations/" + manifest.bespokeDemo + "/index.astro",import.meta.url);
  assert.ok(readText(demoPage).includes("templates/previews/" + manifest.bespokeDemo + "/Invitation.astro"));
  for (const id of isolated) {
    assert.equal(Object.hasOwn(INVITATION_TEMPLATES, id), false, id);
    assert.equal(currentTemplatePins(id), null, id);
    assert.equal(resolveTemplateVersion(id, 1), null, id);
  }
});
