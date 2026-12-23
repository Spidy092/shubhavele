// Private compiler for the confirmed formal-invitation content block. The caller
// must load an already-authorized project and, for a proof, a trusted review
// receipt. This module is not a route, an entitlement check, or a public renderer.
import {normalizeInvitation, MAX_CEREMONIES} from '../../workers/shared/invitations.mjs';

const freeze=value=>{if(value && typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const formId=/^[A-Za-z0-9_-]{1,80}$/;
const controls=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const reject=code=>{throw Object.assign(new TypeError(code),{code});};
const plain=v=>Boolean(v && typeof v==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(v)));
const hasOnly=(v,keys)=>plain(v) && Object.keys(v).every(k=>keys.includes(k));
const id=(v,code)=>typeof v==='string' && formId.test(v)?v:reject(code);
const text=(v,max)=>typeof v==='string' && v.length<=max && !controls.test(v)?v.trim():reject('invalid_party_text');
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');

// No launch language, family relationship, honorific, religion, business
// entitlement, imagery licence or review grant is specified by this contract.
export const FORMAL_BLOCK=freeze({
 kind:'formal-invitation',version:1,compatibleDesigns:['naadu'],placement:'text',
 fields:{heading:'section.title',wording:'section.text',visible:'section.enabled',order:'project.sections',
   parties:['name','role','honorific'],functions:'ceremonies.id'},
 capabilities:{scriptRequired:false,photoRequired:false,prewrittenRitualCopy:false,customGuestAuth:false},
});
export function formalBlockBinding(input) {
 if(!hasOnly(input,['kind','version','projectId','sectionId','parties','functionIds']) ||
    input.kind!==FORMAL_BLOCK.kind || input.version!==FORMAL_BLOCK.version ||
    !Array.isArray(input.parties) || input.parties.length>32 ||
    !Array.isArray(input.functionIds) || input.functionIds.length>MAX_CEREMONIES)reject('invalid_formal_binding');
 const parties=Array.from(input.parties,p=>{
   if(!hasOnly(p,FORMAL_BLOCK.fields.parties)) reject('invalid_party');
   const name=text(p.name,180),role=text(p.role===undefined?'':p.role,160),honorific=text(p.honorific===undefined?'':p.honorific,160);
   if(!name)reject('party_name_required');
   return {name,role,honorific};
 });
 const functionIds=Array.from(input.functionIds,x=>id(x,'invalid_function_id'));
 if(new Set(functionIds).size!==functionIds.length)reject('duplicate_function_reference');
 return freeze({kind:FORMAL_BLOCK.kind,version:FORMAL_BLOCK.version,projectId:id(input.projectId,'invalid_project_id'),sectionId:id(input.sectionId,'invalid_section_id'),parties,functionIds});
}

// A section and a function are both identified by stable project-scoped IDs.
// There are no editable copies of date, time, zone, or venue in the binding.
function resolve(project,input) {
 const binding=formalBlockBinding(input);
 if(!plain(project)||project.id!==binding.projectId)reject('formal_project_mismatch');
 if(!FORMAL_BLOCK.compatibleDesigns.includes(project.draft?.templateId))reject('formal_design_unsupported');
 if(!Array.isArray(project.draft.sections) || !project.draft.sections.some(s=>s?.id===binding.sectionId)) return {state:'unplaced',reason:'section_removed'};
 const draft=normalizeInvitation(project.draft);
 const index=draft.sections.findIndex(s=>s.id===binding.sectionId);
 if(index===-1)return {state:'unplaced',reason:'section_removed'};
 const s=draft.sections[index];
 if(s.type!==FORMAL_BLOCK.placement || s.imageAssetId || s.imageAlt || s.images.length)reject('formal_placement_unsupported');
 if(!s.enabled)return {state:'hidden'};
 if(!s.text) return {state:'needs-edit',reason:'invitation_wording_required'};
 const requested=new Set(binding.functionIds);
 if(binding.functionIds.some(key=>!draft.ceremonies.some(c=>c.id===key)))return {state:'needs-edit',reason:'function_reference_removed'};
 const visible=draft.ceremonies.filter(c=>requested.has(c.id) && c.enabled);
 if(visible.some(c=>!c.title)) return {state:'needs-edit',reason:'selected_function_needs_title'};
 return {state:'ready',index,projectId:binding.projectId,sectionId:s.id,
   title:s.title,wording:s.text,parties:binding.parties,
   functions:visible.map(({id,title,date,time,timeZone,venue})=>({id,title,date,time,timeZone,venue}))};
}
const marker = async r=>digest(JSON.stringify([FORMAL_BLOCK.kind,FORMAL_BLOCK.version,r.projectId,r.sectionId,r.title,r.wording,r.parties,r.functions]));

// A comparison token for exact reviewed copy and its visible facts, not a
// signature or proof that a user is entitled to review. Store only after an
// authenticated reviewer explicitly approves; do not trust client-supplied values.
export async function formalReviewMarker(project,binding) {
 const r=resolve(project,binding);
 if(r.state!=='ready')reject(r.reason||'formal_hidden');
 return marker(r);
}
export async function compileFormalBlock(project,binding,{mode='private-preview',trustedReviewMarker}={}) {
 if(!['private-preview','reviewed-proof'].includes(mode))reject('unknown_formal_mode');
 const r=resolve(project,binding);
 if(r.state!=='ready')return freeze({...r,html:''});
 if(mode==='reviewed-proof' && (typeof trustedReviewMarker!=='string'||trustedReviewMarker!==await marker(r))) {
   return freeze({state:'needs-review',reason:'review_exact_wording_and_functions',html:''});
 }
 const anchor='formal-'+r.sectionId,hid='heading-'+anchor;
 const parties=r.parties.length?'<ul class="inviting-parties">'+r.parties.map(p=>'<li>'+
   (p.honorific?'<bdi>'+escape(p.honorific)+'</bdi> ':'')+'<bdi>'+escape(p.name)+'</bdi>'+
   (p.role?' <span class="formal-role">(<bdi>'+escape(p.role)+'</bdi>)</span>':'')+'</li>').join('')+'</ul>':'';
 const functions=r.functions.length?'<ul class="formal-functions">'+r.functions.map(c=>{
   const when=c.date?'<time datetime="'+escape(c.date+(c.time?'T'+c.time:''))+'">'+escape(c.date+(c.time?' '+c.time:''))+'</time>'+(c.time?' <bdi>'+escape(c.timeZone)+'</bdi>':''):'';
   return '<li><strong dir="auto">'+escape(c.title)+'</strong>'+(when?'<div>'+when+'</div>':'')+
     (c.venue?'<p dir="auto">'+escape(c.venue)+'</p>':'')+'</li>';
 }).join('')+'</ul>':'';
 const heading=r.title?'<h2 id="'+hid+'" dir="auto">'+escape(r.title)+'</h2>':'';
 const wording='<p class="formal-wording" dir="auto">'+r.wording.split('\n').map(escape).join('<br>')+'</p>';
 const html='<section class="formal-invitation" id="'+anchor+'"'+(heading?' aria-labelledby="'+hid+'"':'')+'>'+heading+parties+wording+functions+'</section>';
 return freeze({state:'rendered',sectionId:r.sectionId,position:r.index,html});
}
