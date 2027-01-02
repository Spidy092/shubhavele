import {isFormalV8DraftReference} from './pinned-revision.mjs';

// Explicit opt-in own-list transfer shape only; never used for editing,
// entitlement, pricing, authorization, or saved-detail reads.
export const INVITATION_CARDS_VIEW='cards-v1';
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=v=>typeof v==='string'&&idPattern.exec(v)?.[0]===v;
const nonempty=v=>typeof v==='string'&&v.length>0;
const unavailable=()=>Object.assign(new Error('temporary_failure'),{status:503,code:'temporary_failure'});
export function invitationListCard(row) {
  if(!row||!id(row.id)||!nonempty(row.template_id)||
    !Number.isSafeInteger(row.draft_version)||row.draft_version<1||
    !Number.isSafeInteger(row.updated_at)||row.updated_at<0)throw unavailable();
  let draft;
  try{draft=JSON.parse(row.draft);}catch{throw unavailable();}
  if(!draft||typeof draft!=='object'||Array.isArray(draft))throw unavailable();
  // Preserve the old title fallback and distinguish the row's design from
  // the actual saved draft design used by the create handoff.
  return {id:row.id,templateId:row.template_id,version:row.draft_version,
    updatedAt:row.updated_at,title:typeof draft.title==='string'?draft.title:'',
    draftTemplateId:nonempty(draft.templateId)?draft.templateId:null,
    formalCandidate:isFormalV8DraftReference(draft)};
}
