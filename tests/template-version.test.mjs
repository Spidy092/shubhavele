import test from "node:test";
import assert from "node:assert/strict";
import {
  compatibleRevisionPins, currentTemplatePins, resolveTemplateVersion,
} from "../workers/application/template-version.mjs";
import { emptyInvitation, normalizeInvitation, renderInvitationHtml } from "../workers/shared/invitations.mjs";

const previous = { schema: 1, template: 1, renderer: 1 };
const both = ["naadu", "woodland-birthday"];

test("explicit v1 records retain previous bytes for a draft without a stored pin", () => {
  for (const templateId of both) {
    const draft = normalizeInvitation({ ...emptyInvitation(templateId), title: "Synthetic celebration", eventDate: "2028-03-01" });
    assert.equal(Object.hasOwn(draft, "_versions"), false);
    const alreadyStored = { ...draft, _versions: previous };
    const newlyFrozen = { ...draft, _versions: currentTemplatePins(templateId) };
    assert.deepEqual(newlyFrozen._versions, previous);
    assert.equal(JSON.stringify(newlyFrozen), JSON.stringify(alreadyStored));
    assert.equal(renderInvitationHtml(newlyFrozen), renderInvitationHtml(alreadyStored));
    assert.equal(compatibleRevisionPins(alreadyStored), true);
    assert.ok(Object.isFrozen(resolveTemplateVersion(templateId, 1)));
  }
});

test("unknown template, incompatible pins, and non-numeric version values never select a different record", () => {
  for (const templateId of both) {
    for (const version of [undefined, null, 0, 2, "1", -1, 1.5]) {
      assert.equal(resolveTemplateVersion(templateId, version), null);
      assert.equal(compatibleRevisionPins({ templateId, _versions: { ...previous, template: version } }), false);
    }
    assert.equal(compatibleRevisionPins({ templateId }), false);
    assert.equal(compatibleRevisionPins({ templateId, _versions: { ...previous, schema: 2 } }), false);
    assert.equal(compatibleRevisionPins({ templateId, _versions: { ...previous, renderer: 2 } }), false);
  }
  for (const templateId of ["unreviewed-fixture", "constructor", "__proto__", undefined]) {
    assert.equal(currentTemplatePins(templateId), null);
    assert.equal(resolveTemplateVersion(templateId, 1), null);
    assert.equal(compatibleRevisionPins({ templateId, _versions: previous }), false);
  }
});

test("other existing designs retain the prior global v1 compatibility policy", () => {
  for (const templateId of ["nam-mane", "little-moon", "midnight-groove"]) {
    assert.deepEqual(currentTemplatePins(templateId), previous);
    assert.equal(compatibleRevisionPins({ templateId, _versions: previous }), true);
    assert.equal(resolveTemplateVersion(templateId, 2), null);
  }
});
