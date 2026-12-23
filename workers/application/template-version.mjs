import {
  INVITATION_TEMPLATES,
  INVITATION_SCHEMA_VERSION,
  INVITATION_TEMPLATE_VERSION,
  INVITATION_RENDERER_VERSION,
} from "../shared/invitations.mjs";

// These are the only two explicit records in this slice. Installing a record
// does not add a template, choose assets, enable checkout or certify parity.
const V1 = Object.freeze({ schema: 1, template: 1, renderer: 1 });
const scopedV1 = Object.freeze({ active: 1, versions: Object.freeze({ 1: V1 }) });
const explicitRecords = Object.freeze({ naadu: scopedV1, "woodland-birthday": scopedV1 });

// Keep the exact existing global compatibility policy for all other IDs.
const legacy = Object.freeze({
  schema: INVITATION_SCHEMA_VERSION,
  template: INVITATION_TEMPLATE_VERSION,
  renderer: INVITATION_RENDERER_VERSION,
});
const known = id => typeof id === "string" && Object.hasOwn(INVITATION_TEMPLATES, id);
const explicitFor = id => Object.hasOwn(explicitRecords, id) ? explicitRecords[id] : null;

/** Resolve exactly the given pin. Callers never fall forward to the current version. */
export function resolveTemplateVersion(templateId, templateVersion) {
  if (!known(templateId) || !Number.isSafeInteger(templateVersion)) return null;
  const record = explicitFor(templateId);
  if (!record) return templateVersion === legacy.template ? legacy : null;
  return Object.hasOwn(record.versions, templateVersion) ? record.versions[templateVersion] : null;
}

/** Same default as before. Used only when the server freezes the saved draft. */
export function currentTemplatePins(templateId) {
  if (!known(templateId)) return null;
  return resolveTemplateVersion(templateId, explicitFor(templateId)?.active ?? legacy.template);
}

/** Check the server-stored revision's exact template, schema, and renderer together. */
export function compatibleRevisionPins(snapshot) {
  const actual = snapshot?._versions;
  const expected = resolveTemplateVersion(snapshot?.templateId, actual?.template);
  return expected !== null && actual.schema === expected.schema && actual.renderer === expected.renderer;
}
