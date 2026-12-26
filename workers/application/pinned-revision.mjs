import { compatibleRevisionPins } from './template-version.mjs';
import { matchesNaaduFormalV8Pins, normalizeNaaduFormalV8Draft } from '../shared/naadu-formal-v8.mjs';

const conflict=code=>Object.assign(new Error(code),{status:409,code});

// A proposed V8 reference must never leak into the old fallback renderer.
// This also catches incomplete/malformed V8-shaped data, not only exact pins.
export function isFormalV8DraftReference(draft){
 if(!draft||typeof draft!=='object')return false;
 const p=draft._versions;
 return Object.hasOwn(draft,'formalBindings')||Object.hasOwn(draft,'_formalReview')||
  p?.schema===2||p?.schema==='2'||p?.template===8||p?.template==='8'||p?.renderer===8||p?.renderer==='8';
}

export function checkedCurrentNaaduFormalDraft(snapshot, expectedTemplateId, projectId){
 try{
  const raw=JSON.parse(snapshot);
  if(expectedTemplateId!=='naadu'||raw?.templateId!==expectedTemplateId||!matchesNaaduFormalV8Pins(raw._versions))throw Error();
  const draft=normalizeNaaduFormalV8Draft(raw,{projectId});
  if(JSON.stringify(draft)!==snapshot)throw Error();
  return draft;
 }catch{throw conflict('revision_requires_compatible_renderer');}
}

// Exact stored record only: never substitute a different known design or the
// current template simply because the draft and renderer share a version number.
export function checkedRevisionDraft(snapshot,expectedTemplateId){
 const draft=JSON.parse(snapshot);
 // Phase 1: old immutable renderer callers are unavailable for formal V8.
 // J/I must explicitly branch to reviewed version-specific dispatch, never fall back.
 if(isFormalV8DraftReference(draft)||!compatibleRevisionPins(draft)||draft.templateId!==expectedTemplateId)
  throw conflict('revision_requires_compatible_renderer');
 return draft;
}

export async function readPinnedPaidDraft(env,{invitationId,revisionId}){
 const row=await env.DB.prepare(`
  SELECT r.snapshot,i.template_id FROM revisions r
  JOIN invitations i ON i.id=r.invitation_id
  JOIN entitlements e ON e.invitation_id=i.id
  WHERE r.id=? AND i.id=?`).bind(revisionId,invitationId).first();
 if(!row)throw conflict('paid_revision_required');
 return checkedRevisionDraft(row.snapshot,row.template_id);
}
