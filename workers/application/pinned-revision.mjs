import { compatibleRevisionPins } from './template-version.mjs';

const conflict=code=>Object.assign(new Error(code),{status:409,code});

// Exact stored record only: never substitute a different known design or the
// current template simply because the draft and renderer share a version number.
export function checkedRevisionDraft(snapshot,expectedTemplateId){
 const draft=JSON.parse(snapshot);
 if(!compatibleRevisionPins(draft)||draft.templateId!==expectedTemplateId)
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
