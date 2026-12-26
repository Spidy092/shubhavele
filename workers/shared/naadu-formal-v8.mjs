// Local REQ-116 version-specific contract, NOT a release or access gate.
// Existing V1/V4 normalize/render paths remain untouched. The future caller
// must independently establish the exact stored pin, project and review authority.
import {emptyInvitation, normalizeInvitation, SECTION_TYPES, MAX_CEREMONIES} from './invitations.mjs';
import {FORMAL_BLOCK, formalBlockBinding, compileFormalBlock, formalReviewMarker} from '../../src/studio/formal-invitation-block.mjs';

const freeze=value=>{
 if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
 return value;
};
export const NAADU_FORMAL_V8_PINS=freeze({schema:2,template:8,renderer:8});
export const NAADU_FORMAL_V8_MANIFEST=freeze({
 manifestVersion:1,templateId:'naadu',pins:{...NAADU_FORMAL_V8_PINS},
 baseFields:{
  title:{kind:'text',maximum:160,requiredForGuest:true},description:{kind:'text',maximum:1400},
  celebrants:{kind:'text',maximum:180},eventDate:{kind:'local-date'},eventTime:{kind:'local-time'},
  venue:{kind:'text',maximum:260},address:{kind:'text',maximum:720},mapUrl:{kind:'https-url'},
  coverImageAssetId:{kind:'existing-invitation-upload-reference'},coverImageAlt:{kind:'text',maximum:240}
 },
 sections:{types:[...SECTION_TYPES],maximum:32,titleMaximum:160,textMaximum:1500,
  imageAltMaximum:240,maximumImagesPerSection:12,maximumUniqueAssets:48,visibility:true,ordering:true},
 ceremonies:{maximum:MAX_CEREMONIES,fields:['id','enabled','title','date','time','timeZone','venue'],
  timeRequiresDateAndNamedZone:true},
 formal:{kind:FORMAL_BLOCK.kind,version:FORMAL_BLOCK.version,storage:'formalBindings',
  placement:FORMAL_BLOCK.placement,maximum:32,maxParties:32,maxFunctionIds:MAX_CEREMONIES,
  partyLimits:{name:180,role:160,honorific:160},
  fields:{title:'section.title',wording:'section.text',visible:'section.enabled',order:'sections',
   parties:['name','role','honorific'],functions:'ceremonies.id'},
  duplicate:{supported:true,initiallyHidden:true},media:false,prewrittenCopy:false}
});
const own=(v,key)=>Object.hasOwn(v,key);
const plain=v=>Boolean(v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v)));
const reject=code=>{throw Object.assign(new TypeError(code),{code});};
const hasOnly=(v,keys)=>plain(v)&&Reflect.ownKeys(v).every(k=>typeof k==='string'&&keys.includes(k));
const exactShape=(v,keys)=>hasOnly(v,keys)&&keys.every(k=>own(v,k));
const dense=(value,max)=>Array.isArray(value)&&Object.getPrototypeOf(value)===Array.prototype&&value.length<=max&&
 Reflect.ownKeys(value).length===value.length+1&&Array.from({length:value.length},(_,i)=>own(value,i)).every(Boolean);
const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.exec(value)?.[0]===value;
const marker=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.exec(value)?.[0]===value;
function same(v,expected){
 if(expected===null||typeof expected!=='object')return Object.is(v,expected);
 if(Array.isArray(expected))return dense(v,expected.length)&&v.length===expected.length&&expected.every((x,i)=>same(v[i],x));
 return exactShape(v,Object.keys(expected))&&Object.keys(expected).every(k=>same(v[k],expected[k]));
}
export const matchesNaaduFormalV8Pins=value=>same(value,NAADU_FORMAL_V8_PINS);
export const matchesNaaduFormalV8Manifest=value=>same(value,NAADU_FORMAL_V8_MANIFEST);

const draftFields=['templateId','title','description','celebrants','eventDate','eventTime','venue','address','mapUrl',
 'coverImageAssetId','coverImageAlt','sections','ceremonies','formalBindings','_versions'];
const sectionFields=['id','type','enabled','title','text','imageAssetId','imageAlt','images'];
const ceremonyFields=NAADU_FORMAL_V8_MANIFEST.ceremonies.fields;
const bindingFields=['kind','version','sectionId','parties','functionIds'];

function canonicalBinding(input,projectId){
 if(!id(projectId))reject('formal_project_mismatch');
 if(!exactShape(input,bindingFields)||!id(input.sectionId)||
    !dense(input.parties,32)||!dense(input.functionIds,MAX_CEREMONIES))reject('invalid_formal_binding');
 for(const p of input.parties)if(!hasOnly(p,['name','role','honorific'])||!own(p,'name'))reject('invalid_party');
 for(const f of input.functionIds)if(!id(f))reject('invalid_function_id');
 // Use the actual existing formal-invitation@1 compiler contract. The
 // server-derived project ID is never persisted in or taken from the binding.
 const b=formalBlockBinding({...input,projectId});
 return {kind:b.kind,version:b.version,sectionId:b.sectionId,
  parties:b.parties.map(p=>({...p})),functionIds:[...b.functionIds]};
}

export function emptyNaaduFormalV8Draft(){
 return {...emptyInvitation('naadu'),formalBindings:[],_versions:{...NAADU_FORMAL_V8_PINS}};
}

/** Exact new-version canonical draft; preserve incomplete but well-shaped
 * editing data. Missing formerly selected functions are diagnosed by the
 * compiler, never replaced from sample facts. No caller authority implied. */
export function normalizeNaaduFormalV8Draft(input,{projectId,requireTitle=false}={}){
 if(!id(projectId))reject('formal_project_mismatch');
 if(!plain(input)||input.templateId!=='naadu'||!matchesNaaduFormalV8Pins(input._versions))
  reject('formal_version_unsupported');
 if(!hasOnly(input,draftFields)||!dense(input.sections,32)||!dense(input.ceremonies,MAX_CEREMONIES)||
    !dense(input.formalBindings,32))reject('invalid_formal_draft');
 for(const row of input.sections){
  if(!hasOnly(row,sectionFields)||!id(row.id)||typeof row.enabled!=='boolean')reject('invalid_formal_section');
  if(own(row,'images')&&row.images!=null){
   if(!dense(row.images,12)||row.images.some(im=>!hasOnly(im,['assetId','alt'])||!own(im,'assetId')))reject('invalid_formal_section');
  }
 }
 for(const c of input.ceremonies)if(!hasOnly(c,ceremonyFields)||!id(c.id)||typeof c.enabled!=='boolean')
  reject('invalid_formal_ceremony');
 // The actual base normalizer remains authoritative for canonical fields,
 // section types, date/time/zone, asset IDs and total capacity. Never pass a
 // formal pin to the old renderer or silently persist unrecognized fields.
 const base=normalizeInvitation(input,{templateId:'naadu',requireTitle});
 const byId=new Map(base.sections.map(s=>[s.id,s])), bindings=new Map();
 for(const raw of input.formalBindings){
  const b=canonicalBinding(raw,projectId);
  if(bindings.has(b.sectionId))reject('duplicate_formal_binding');
  const slot=byId.get(b.sectionId);
  if(!slot)reject('formal_section_missing'); // delete/undo must carry both parts explicitly
  if(slot.type!==FORMAL_BLOCK.placement||slot.imageAssetId||slot.imageAlt||slot.images.length)
   reject('formal_placement_unsupported');
  bindings.set(b.sectionId,b);
 }
 return {...base,formalBindings:base.sections.filter(s=>bindings.has(s.id)).map(s=>bindings.get(s.id)),
  _versions:{...NAADU_FORMAL_V8_PINS}};
}

/** Server save boundary: allow a previously retained reference after its
 * ceremony was removed, but never accept a newly invented absent reference.
 * previous must be independently loaded from the exact current owned row;
 * this pure function neither looks up a row nor establishes that authority. */
export function validateNaaduFormalV8Transition(previous,next,{projectId,requireTitle=false}={}){
 const draft=normalizeNaaduFormalV8Draft(next,{projectId,requireTitle});
 const old=previous===null?null:normalizeNaaduFormalV8Draft(previous,{projectId});
 const currentIds=new Set(draft.ceremonies.map(c=>c.id));
 const oldRefs=new Map((old?.formalBindings??[]).map(b=>[b.sectionId,new Set(b.functionIds)]));
 // Deletion is paired with the stable slot. Silently removing only the
 // binding would turn reviewed formal data into ordinary text and lose facts.
 const currentSlots=new Set(draft.sections.map(s=>s.id));
 const currentBindings=new Set(draft.formalBindings.map(b=>b.sectionId));
 for(const slotId of oldRefs.keys())if(currentSlots.has(slotId)&&!currentBindings.has(slotId))
  reject('formal_binding_removal_requires_section_delete');
 for(const b of draft.formalBindings)for(const ref of b.functionIds){
  if(!currentIds.has(ref)&&!oldRefs.get(b.sectionId)?.has(ref))reject('formal_function_not_found');
 }
 return draft;
}

/** Copy metadata independently; caller must add a distinct hidden text
 * section and validate the complete draft/capacity. No mutation or ID mint. */
export function copyNaaduFormalV8Binding(binding,newSectionId,{projectId}={}){
 if(!id(newSectionId)||newSectionId===binding?.sectionId)reject('invalid_formal_copy');
 const b=canonicalBinding(binding,projectId);
 return canonicalBinding({...b,sectionId:newSectionId},projectId);
}

async function inspect(draft,{projectId}){
 const normalized=normalizeNaaduFormalV8Draft(draft,{projectId});
 const project={id:projectId,draft:normalized}, blocks=[], markers=[];
 for(const binding of normalized.formalBindings){
  const position=normalized.sections.findIndex(section=>section.id===binding.sectionId);
  const slot=normalized.sections[position];
  const bound={...binding,projectId};
  const result=await compileFormalBlock(project,bound);
  const entry={sectionId:binding.sectionId,position,title:slot.title,state:result.state,html:result.html};
  if(result.reason)entry.reason=result.reason;
  blocks.push(entry);
  if(result.state==='rendered')markers.push({sectionId:binding.sectionId,marker:await formalReviewMarker(project,bound)});
 }
 const status=blocks.some(b=>b.state==='needs-edit')?'needs-edit':markers.length?'ready':'not-required';
 return {normalized,project,blocks,status,markers:status==='ready'?markers:[]};
}

/** Exact visible wording/parties/function markers from the existing compiler.
 * NOT a receipt, actor, permission, revision approval or signature. A future
 * server must bind the entire stored draft version to an explicit host review. */
export async function formalNaaduV8Review(draft,{projectId}={}){
 const {status,markers}=await inspect(draft,{projectId});
 return {status,markers};
}

/** Version-specific renderer input. Private preview may show recoverable
 * edit status, never stale facts. Reviewed-proof supplies an independently
 * trusted marker array, exact canonical visible order, not browser authority.
 * Any needs-edit or needs-review withholds ALL visible formal HTML for a
 * reviewed proof; a consuming renderer must withhold the whole artifact. */
export async function compileNaaduFormalV8Blocks(draft,{projectId,mode='private-preview',trustedMarkers}={}){
 if(!['private-preview','reviewed-proof'].includes(mode))reject('unknown_formal_mode');
 const found=await inspect(draft,{projectId});
 if(mode==='private-preview')return {status:found.status,blocks:found.blocks};
 if(found.status==='not-required')return {status:'not-required',blocks:found.blocks};
 const withhold=status=>({status,blocks:found.blocks.map(b=>b.state==='hidden'?b:{...b,
  state:b.state==='needs-edit'?'needs-edit':'needs-review',html:'',
  reason:b.reason??'review_exact_wording_and_functions'})});
 if(found.status==='needs-edit')return withhold('needs-edit');
 if(!dense(trustedMarkers,32)||trustedMarkers.some(m=>!exactShape(m,['sectionId','marker'])||!id(m.sectionId)||!marker(m.marker))||
    !same(trustedMarkers,found.markers))return withhold('needs-review');
 const blocks=[];
 for(const b of found.blocks){
  if(b.state==='hidden'){blocks.push(b);continue;}
  const binding=found.normalized.formalBindings.find(x=>x.sectionId===b.sectionId);
  const proof=trustedMarkers.find(x=>x.sectionId===b.sectionId);
  const compiled=await compileFormalBlock(found.project,{...binding,projectId},
   {mode:'reviewed-proof',trustedReviewMarker:proof.marker});
  if(compiled.state!=='rendered')return withhold('needs-review');
  blocks.push({...b,state:'rendered',html:compiled.html});
 }
 return {status:'ready',blocks};
}
