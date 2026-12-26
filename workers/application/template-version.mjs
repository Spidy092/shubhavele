import {
  INVITATION_TEMPLATES,
  INVITATION_SCHEMA_VERSION,
  INVITATION_TEMPLATE_VERSION,
  INVITATION_RENDERER_VERSION, NAVIGATION_TEMPLATE_VERSION, NAVIGATION_RENDERER_VERSION,
} from "../shared/invitations.mjs";
import { NAADU_FORMAL_V8_PINS, matchesNaaduFormalV8Pins } from "../shared/naadu-formal-v8.mjs";

// These are the only two explicit records in this slice. Installing a record
// does not add a template, choose assets, enable checkout or certify parity.
const V1 = Object.freeze({ schema: 1, template: 1, renderer: 1 });
const navigationV4 = Object.freeze({schema:1,template:NAVIGATION_TEMPLATE_VERSION,renderer:NAVIGATION_RENDERER_VERSION});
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
  // A resolver knows how to read already frozen V4 even if a release is later disabled.
  if (templateVersion === NAVIGATION_TEMPLATE_VERSION) return navigationV4;
  // Proposed local formal source compatibility; the existing default stays V1.
  if (templateVersion === NAADU_FORMAL_V8_PINS.template) return templateId === "naadu" ? NAADU_FORMAL_V8_PINS : null;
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
  if (expected === NAADU_FORMAL_V8_PINS) return matchesNaaduFormalV8Pins(actual);
  return expected !== null && actual.schema === expected.schema && actual.renderer === expected.renderer;
}

// Source capability is not release approval. Explicit, default-off server
// configuration names only independently reviewed template IDs and its effective
// timestamp. No request body or browser flag may select a renderer.
export function navigationPinsForNewInvitation(id, rawRelease, createdAt, at=Date.now()) {
 const fallback=currentTemplatePins(id);
 if(!fallback||typeof rawRelease!=="string"||!Number.isSafeInteger(createdAt)||!Number.isSafeInteger(at))return fallback;
 try {
  const r=JSON.parse(rawRelease);
  if(!r||Array.isArray(r)||Object.keys(r).sort().join(',')!=='approvalRef,effectiveAt,templates,version'||r.version!==NAVIGATION_TEMPLATE_VERSION||
   typeof r.approvalRef!=='string'||!/^[A-Za-z0-9_.:-]{1,128}$/.test(r.approvalRef)||
   !Number.isSafeInteger(r.effectiveAt)||r.effectiveAt<=0||createdAt<r.effectiveAt||r.effectiveAt>at||createdAt>at||
   !Array.isArray(r.templates)||!r.templates.length||r.templates.length>Object.keys(INVITATION_TEMPLATES).length||
   new Set(r.templates).size!==r.templates.length||!r.templates.every(known)||!r.templates.includes(id))return fallback;
  return navigationV4;
 } catch { return fallback; }
}


// Engineering-local technical fixture enable only. No hosted release,
// approved ritual copy, permission, payment, or design acceptance.
export function formalNaaduLocalReleaseEnabled(env, request, createdAt, at=Date.now()) {
 if(env?.APP_ENV!=="development"||env.AUTH_LOCAL_DEV!=="true"||
    typeof env.INVITATION_FORMAL_NAADU_RELEASE!=="string"||
    !Number.isSafeInteger(createdAt)||!Number.isSafeInteger(at))return false;
 try {
  const origin=new URL(env.APP_ORIGIN);
  if(origin.protocol!=="https:"||!["localhost","127.0.0.1"].includes(origin.hostname)||
     origin.origin!==env.APP_ORIGIN||new URL(request.url).origin!==origin.origin)return false;
  const r=JSON.parse(env.INVITATION_FORMAL_NAADU_RELEASE);
  return !!r&&!Array.isArray(r)&&Object.keys(r).sort().join(',')==="approvalRef,effectiveAt,templates,version"&&
   r.version===NAADU_FORMAL_V8_PINS.template&&typeof r.approvalRef==="string"&&
   /^[A-Za-z0-9_.:-]{1,128}$/.exec(r.approvalRef)?.[0]===r.approvalRef&&
   Number.isSafeInteger(r.effectiveAt)&&r.effectiveAt>0&&createdAt>=r.effectiveAt&&createdAt<=at&&
   Array.isArray(r.templates)&&r.templates.length===1&&r.templates[0]==="naadu";
 }catch{return false;}
}
