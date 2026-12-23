// In-memory offline resolver using the real v1 registry. No application imports this file.
// controls is synthetic setup only, not a simulated platform auth credential or HTTP route.
import {isDeepStrictEqual} from 'node:util';
import {INVITATION_TEMPLATES, normalizeInvitation} from '../../workers/shared/invitations.mjs';
import {resolveTemplateVersion} from '../../workers/application/template-version.mjs';
import {checkedRevisionDraft} from '../../workers/application/pinned-revision.mjs';

const reject=code=>{throw Object.assign(new Error(code),{code});};
function obj(o,ks){if(!o||typeof o!=='object'||Array.isArray(o)||Object.getPrototypeOf(o)!==Object.prototype||Object.keys(o).some(k=>!ks.includes(k)))reject('invalid_fixture');}
function ref(x){if(typeof x!=='string'||!/^[-_a-z0-9]{1,80}$/i.test(x))reject('invalid_fixture');return x;}
const pack=(...args)=>JSON.stringify(args);
function pinsFor(t,p){obj(p,['schema','template','renderer']);const exact=resolveTemplateVersion(t,p.template);if(!exact||!isDeepStrictEqual(p,exact))reject('unrecognized_pin');return {...exact};}
const actions=['view-existing','edit-existing'];
function validate(d){const frozen=JSON.parse(d.snapshot),canonical=normalizeInvitation(frozen,{templateId:d.templateId});
 const pinned=pinsFor(d.templateId,frozen._versions);if(!isDeepStrictEqual(frozen,{...canonical,_versions:pinned}))reject('noncanonical_or_extra_source_data');
 checkedRevisionDraft(d.snapshot,d.templateId);return pinned;}
const none=()=>({available:false});
function positive(x){return Number.isSafeInteger(x)&&x>0;}
export function createPrivateReleaseRehearsal({clock}={}){
 if(typeof clock!=='function')reject('explicit_fixture_clock_required');
 let serial=0;const releases=new Map(), drafts=new Map(), rights=new Map(), terms=new Map();
 function now(){const n=clock();if(!Number.isSafeInteger(n)||n<0)reject('invalid_fixture_clock');return n;}
 function publicRecord(r){const t=INVITATION_TEMPLATES[r.templateId];return {templateId:r.templateId,pins:{...r.pins},releaseRevision:r.revision,name:t.name,category:t.category};}
 function existing(c,action){
  // Private authorization is re-evaluated on each read or save. A catalogue
  // record or a cached positive result can never substitute for a resource grant.
  try{obj(c,['actor','workspace','draftId']);ref(c.actor);ref(c.workspace);ref(c.draftId);}catch{return null;}
  const d=drafts.get(c.draftId),g=rights.get(pack(c.actor,c.workspace,c.draftId)),e=terms.get(c.draftId),n=now();
  if(!d||d.workspace!==c.workspace||!g||!e||!d.entitlementRef||!g.actions.includes(action)||!g.actions.includes('view-existing')||g.state!=='allowed'||g.until<=n||
    e.state!=='active'||e.until<=n||e.entitlementRef!==d.entitlementRef||e.workspace!==c.workspace||g.entitlementRef!==e.entitlementRef||
    g.templateId!==d.templateId||e.templateId!==d.templateId||!isDeepStrictEqual(g.pins,d.pins)||!isDeepStrictEqual(e.pins,d.pins))return null;
  const r=releases.get(pack(d.templateId,d.pins.template));
  if(!r||!isDeepStrictEqual(r.pins,d.pins)||r.state==='draft')return null;
  // Explicit independent policy decision for retired use; no fallback to
  // ordinary ownership, purchase, catalogue listing or membership.
  if(r.state==='retired'&&(d.createdSerial>=r.changeSerial||g.retiredReleaseRevision!==r.revision||!g.retiredActions.includes(action)||!g.retiredActions.includes('view-existing')||!g.policyRef))return null;
  return d;
 }
 const customer=Object.freeze({
  listNew(){return [...releases.values()].filter(r=>r.state==='published').map(publicRecord);},
  selectNew(templateId,templateVersion,seenReleaseRevision){const r=releases.get(pack(templateId,templateVersion));return r&&r.state==='published'&&r.revision===seenReleaseRevision?{available:true,design:publicRecord(r)}:none();},
  viewExisting(c){const d=existing(c,'view-existing');if(!d)return none();return {available:true,revision:d.revision,pins:{...d.pins},draft:checkedRevisionDraft(d.snapshot,d.templateId)};},
  saveExistingTitle(c,expectedRevision,title){const d=existing(c,'edit-existing');if(!d)return none();if(expectedRevision!==d.revision)return {available:false,conflict:'draft_changed'};
    if(typeof title!=='string'||!title.trim())reject('valid_fixture_title_required');
    const prior=checkedRevisionDraft(d.snapshot,d.templateId);const nextTitle=normalizeInvitation({...prior,title},{templateId:d.templateId,requireTitle:true}).title;
    const next={...prior,title:nextTitle};d.snapshot=JSON.stringify(next);d.revision++;
    return {available:true,revision:d.revision,pins:{...d.pins}};},
 });
 const controls=Object.freeze({
  setRelease(data){obj(data,['templateId','pins','state','expectedRevision']);const {templateId,state,expectedRevision}=data,pins=pinsFor(templateId,data.pins);if(!['draft','published','retired'].includes(state))reject('invalid_fixture_release');
   const key=pack(templateId,pins.template),old=releases.get(key);if((old?.revision||0)!==expectedRevision)reject('stale_fixture_release');
   const revision=expectedRevision+1;releases.set(key,{templateId,state,pins,revision,changeSerial:++serial});return revision;},
  seedExisting(d){obj(d,['id','workspace','templateId','entitlementRef','snapshot','revision']);for(const x of [d.id,d.workspace,d.templateId,d.entitlementRef])ref(x);
   if(drafts.has(d.id)||!positive(d.revision)||typeof d.snapshot!=='string'||Buffer.byteLength(d.snapshot)>128*1024)reject('invalid_fixture_draft');
   const pins=validate(d);drafts.set(d.id,{...d,pins,createdSerial:++serial});},
  setEntitlement(data){obj(data,['draftId','workspace','templateId','pins','entitlementRef','state','until']);for(const x of [data.draftId,data.workspace,data.templateId,data.entitlementRef])ref(x);
   if(!positive(data.until)||!['active','revoked'].includes(data.state))reject('invalid_fixture_entitlement');terms.set(data.draftId,{...data,pins:pinsFor(data.templateId,data.pins)});},
  setGrant(data){obj(data,['actor','workspace','draftId','templateId','pins','entitlementRef','actions','retiredActions','retiredReleaseRevision','policyRef','until','state']);for(const x of [data.actor,data.workspace,data.draftId,data.templateId,data.entitlementRef])ref(x);
   for(const list of [data.actions,data.retiredActions])if(!Array.isArray(list)||list.some(a=>!actions.includes(a))||new Set(list).size!==list.length)reject('invalid_fixture_actions');
   if(data.retiredReleaseRevision!==null&&!positive(data.retiredReleaseRevision))reject('invalid_fixture_policy_revision');if(data.retiredActions.some(a=>!data.actions.includes(a)))reject('retired_scope_exceeds_grant');if(data.policyRef!==null)ref(data.policyRef);
   if(!positive(data.until)||!['allowed','revoked'].includes(data.state))reject('invalid_fixture_grant');
   rights.set(pack(data.actor,data.workspace,data.draftId),{...data,pins:pinsFor(data.templateId,data.pins),actions:[...data.actions],retiredActions:[...data.retiredActions]});},
  // Inspect exact synthetic source bytes in tests, not on the customer surface.
  inspect(draftId){const d=drafts.get(ref(draftId));return d?{revision:d.revision,snapshot:d.snapshot,pins:{...d.pins}}:null;},
 });
 return Object.freeze({customer,controls});
}
