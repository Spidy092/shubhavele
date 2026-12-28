import test from "node:test";
import assert from "node:assert/strict";
import {
  inventory,
  compare,
  registryIndex,
} from "../../tools/admin-reconciliation/inventory.mjs";
import { compatibleRevisionPins } from "../../workers/application/template-version.mjs";

const current = inventory();
test("every tracked catalogue demo resolves a matching default renderer without inferring permissions", () => {
  assert.ok(current.templates.length > 0);
  for (const t of current.templates) {
    assert.ok(t.folderMatches && t.compatible, t.id);
    assert.match(t.renderSha256, /^[0-9a-f]{64}$/);
    assert.ok(
      t.source.some((f) => f.path.endsWith("/Invitation.astro")),
      t.id,
    );
    assert.deepEqual(t.missing, [], t.id);
    assert.equal(
      compatibleRevisionPins({
        templateId: t.id,
        _versions: { ...t.pins, renderer: -1 },
      }),
      false,
    );
  }
  assert.deepEqual(compare(current, inventory()), {
    globalChange: false,
    assets: [],
    templates: [],
    dependencies: [],
    models: [],
  });
});
test("grouped rights entries and ambiguous matches need manual review", () => {
  const record = (asset) => ({ asset, rights: "Demo only" });
  const result = registryIndex(
    [
      record("a"),
      record("a"),
      record("{a,b}"),
      record("folder/"),
      { asset: "b", rights: " " },
    ],
    new Set(["a", "b"]),
  );
  assert.deepEqual(result.manual, [2, 3, 4]);
  assert.deepEqual(result.exact.get("a"), [0, 1]);
  assert.equal(result.exact.has("b"), false);
});
test("asset drift identifies all linked versions and removed designs", () => {
  const next = structuredClone(current);
  const path = next.templates.find((t) => t.assets.length).assets[0];
  const removed = next.templates.pop();
  next.assets.find((a) => a.path === path).sha256 = "changed";
  const diff = compare(current, next);
  assert.deepEqual(diff.assets, [path]);
  assert.deepEqual(
    diff.templates,
    current.templates
      .filter((t) => t.id === removed.id || t.assets.includes(path))
      .map((t) => t.id)
      .sort(),
  );
});
test("dependency, model and shared renderer drift remain visible", () => {
  const next = structuredClone(current);
  next.direct[0].version = "changed";
  next.models.push({ path: "synthetic.onnx" });
  next.shared[0].sha256 = "changed";
  const diff = compare(current, next);
  assert.deepEqual(diff.dependencies, [current.direct[0].name]);
  assert.deepEqual(diff.models, ["synthetic.onnx"]);
  assert.equal(diff.templates.length, current.templates.length);
});

import { openPrivateMigrationDesk } from "../../tools/rehearsal/template-migration-desk.mjs";
import { renderInvitationHtml } from "../../workers/shared/invitations.mjs";

test("only supported migration source enters review and mixed-script content survives exact rollback", (t) => {
  const desk = openPrivateMigrationDesk();
  t.after(() => desk.close());
  for (const { id, pins } of current.templates) {
    const draft = {
      templateId: id,
      _versions: pins,
      title: "Synthetic gathering",
      sections: [
        {
          type: "gallery",
          id: "archived",
          enabled: false,
          images: [{ assetId: "demo_media_a", alt: "ಖಾಸಗಿ चित्र" }],
        },
        { type: "text", text: "ಶುಭಾಶಯಗಳು • बधाई", enabled: true },
      ],
      ceremonies: [
        {
          id: "demo-fn",
          title: "Fictional ceremony",
          enabled: false,
          venue: "Hidden hall",
        },
      ],
    };
    if (id !== "naadu") {
      assert.throws(() => desk.seed("draft", draft), {
        code: "source_pins_not_supported",
      });
      continue;
    }
    const original = renderInvitationHtml(draft);
    desk.seed("draft", draft);
    const plan = desk.plan("draft");
    assert.equal(plan.losses.length, 1);
    assert.doesNotMatch(
      JSON.stringify(plan),
      /demo_media_a|Hidden hall|ಖಾಸಗಿ|बधाई/,
    );
    desk.apply({
      draftId: "draft",
      opId: "apply",
      expectedRevision: 1,
      planRef: plan.planRef,
    });
    const migrated = desk.read("draft").payload;
    assert.equal(migrated.blocks[0].sourcePosition, 1);
    assert.equal(migrated.blocks[0].data.text, draft.sections[1].text);
    assert.equal(compatibleRevisionPins(migrated), false);
    desk.rollback({
      draftId: "draft",
      opId: "rollback",
      expectedRevision: 2,
      appliedOp: "apply",
    });
    const restored = desk.read("draft").payload;
    assert.deepEqual(restored, draft);
    assert.equal(renderInvitationHtml(restored), original);
  }
});
