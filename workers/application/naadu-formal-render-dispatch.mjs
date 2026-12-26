// Version-specific application renderer dispatch. Only trusted server callers
// may provide the local release gate, canonical manifest and exact owned or
// immutable stored snapshot/version. This does not authorize a route, issue
// a preview grant, start checkout, publish or fetch any media.
import { renderInvitationHtml } from '../shared/invitations.mjs';
import { matchesNaaduFormalV8Pins, matchesNaaduFormalV8Manifest, normalizeNaaduFormalV8Draft } from '../shared/naadu-formal-v8.mjs';
import { renderNaaduFormalV8Html } from '../shared/naadu-formal-renderer-v8.mjs';
import { validateFrozenNaaduFormalReview } from './formal-invitation-review.mjs';

const conflict=code=>Object.assign(new Error(code),{status:409,code});
const unavailable=()=>conflict('formal_renderer_unavailable');
const deepFreeze=value=>{
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  for(const child of Object.values(value))deepFreeze(child);
  Object.freeze(value);
 }
 return value;
};

// Do not silently erase formal data through the legacy renderer even when a
// mixed/malformed pin or legacy-shaped snapshot carries formal-only fields.
export function hasNaaduFormalRenderIntent(snapshot){
 if(!snapshot||typeof snapshot!=='object')return false;
 const p=snapshot._versions;
 return Object.hasOwn(snapshot,'formalBindings')||Object.hasOwn(snapshot,'_formalReview')||
  p?.schema===2||p?.schema==='2'||p?.template===8||p?.template==='8'||p?.renderer===8||p?.renderer==='8';
}

/**
 * Prepare a renderer for exactly one application snapshot. Caller decides
 * private vs frozen from its trusted owned-row/immutable-revision read, never
 * from a request body. formalEnabled is the explicit local server release
 * predicate result, and formalManifest must match the exact server manifest.
 * Frozen mode validates the actual stored revision version and the full J
 * proof BEFORE returning anything usable for media resolution or rendering.
 * Returned formal draft and review markers are immutable copies so a later
 * edit cannot alter the artifact after the proof check.
 */
export async function prepareInvitationRender(snapshot,{
 projectId,draftVersion,mode,formalEnabled=false,formalManifest
}={}){
 if(!['private','frozen'].includes(mode))throw unavailable();
 if(!hasNaaduFormalRenderIntent(snapshot)){
  // Existing legacy behavior and options stay exactly as before.
  return {draft:snapshot,render:options=>renderInvitationHtml(snapshot,options)};
 }
 if(formalEnabled!==true||!matchesNaaduFormalV8Manifest(formalManifest)||
  snapshot?.templateId!=='naadu'||!matchesNaaduFormalV8Pins(snapshot?._versions))throw unavailable();
 let draft,markers;
 if(mode==='private'){
  if(Object.hasOwn(snapshot,'_formalReview'))throw unavailable();
  try{
   draft=normalizeNaaduFormalV8Draft(snapshot,{projectId});
   if(JSON.stringify(snapshot)!==JSON.stringify(draft))throw unavailable();
  }catch{throw unavailable();}
 }else{
  const result=await validateFrozenNaaduFormalReview(snapshot,{projectId,draftVersion});
  if(!['reviewed','not-required'].includes(result.state))throw conflict('formal_review_required');
  try{draft=normalizeNaaduFormalV8Draft(result.draft,{projectId,requireTitle:true});}
  catch{throw unavailable();}
  markers=deepFreeze(result.markers);
 }
 draft=deepFreeze(draft);
 return {draft,render:async(options={})=>{
  if(options.ownerComparison!=null)throw unavailable();
  const artifact=await renderNaaduFormalV8Html(draft,{
   projectId,mode:mode==='private'?'private-preview':'reviewed-proof',trustedMarkers:markers,
   mediaUrl:options.mediaUrl,preview:mode==='private'||options.preview===true,expiresAt:options.expiresAt
  });
  if(!artifact.html)throw conflict('formal_review_required');
  return artifact.html;
 }};
}
