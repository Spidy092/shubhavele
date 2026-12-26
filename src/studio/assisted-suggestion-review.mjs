// Provider-neutral, engineering-only review contract. Trusted server callers
// must establish the published settings snapshot and actual policy/consent.
// This module does not fetch, generate, persist, debit, publish or authorize.
const PURPOSES=Object.freeze(['wording','translation','design']);
export const ASSISTED_SUGGESTION_KEYS=Object.freeze(PURPOSES.map(p=>'ai.'+p+'_enabled'));
const keys=(v,list)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).sort().join('|')===[...list].sort().join('|');
const positive=n=>Number.isSafeInteger(n)&&n>0;
const time=n=>positive(n)&&n<=8_640_000_000_000_000;
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(s);
const plain=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s);
const locale=s=>typeof s==='string'&&/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8}){0,4}$/.test(s);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Same small explicit offer/edit/accept/dismiss semantics extracted from #167.
// Fixture supplies its own fixed text and labels; no sample text lives here.
export function initialTextReview(draft){
 return {draft,proposal:null,status:'Manual editing is available.'};
}
export function reviewTextAction(state,action){
 switch(action.type){
  case 'edit':return {...state,draft:action.value,proposal:null,status:state.proposal?'Draft edited. Review a fresh suggestion before using it.':'Draft edited.'};
  case 'offer':return {...state,proposal:{base:state.draft,text:action.text},status:action.status};
  case 'unavailable':return {...state,proposal:null,status:'Suggestion unavailable. Your draft is unchanged; continue editing.'};
  case 'accept':
   if(!state.proposal||state.proposal.base!==state.draft)return state;
   return {...state,draft:state.proposal.text,proposal:null,status:'Suggestion copied to the editable draft. Review and edit before use.'};
  case 'reject':
   if(!state.proposal)return state;
   return {...state,proposal:null,status:'Suggestion dismissed. Your draft is unchanged.'};
  default:return state;
 }
}

// Exact allowlisted public values, in the existing observedAt/rows pattern.
// A well-shaped object is not proof of a trustworthy read. The caller must
// supply a coherent read-only published slice for THIS request, not browser
// toggles or private operator rows. No arbitrary freshness TTL is inferred.
export function normalizeAssistedSettings(snapshot,receivedAt,now){
 if(!time(receivedAt)||!time(now)||receivedAt>now||!keys(snapshot,['observedAt','rows'])||
   !time(snapshot.observedAt)||snapshot.observedAt<receivedAt||snapshot.observedAt>now||
   !Array.isArray(snapshot.rows)||snapshot.rows.length!==ASSISTED_SUGGESTION_KEYS.length)return null;
 const rows=new Map();
 for(const r of snapshot.rows){
  if(!keys(r,['key','revision','value','recordedAt'])||!ASSISTED_SUGGESTION_KEYS.includes(r.key)||rows.has(r.key)||
    !positive(r.revision)||typeof r.value!=='boolean'||!time(r.recordedAt)||r.recordedAt>snapshot.observedAt)return null;
  rows.set(r.key,Object.freeze({key:r.key,revision:r.revision,value:r.value,recordedAt:r.recordedAt}));
 }
 return Object.freeze(ASSISTED_SUGGESTION_KEYS.map(k=>rows.get(k)));
}
const policyKeys=['purpose','policyRef','inputPolicy','providerApproved','providerAvailable','dataProcessingApproved','consentRecorded','maxInputChars','maxOutputChars','remainingRequests'];
function normalizePolicy(p,purpose){
 if(!keys(p,policyKeys)||p.purpose!==purpose||!opaque(p.policyRef)||p.inputPolicy!=='customer-reviewed-description-text-only'||
  ![p.providerApproved,p.providerAvailable,p.dataProcessingApproved,p.consentRecorded].every(v=>typeof v==='boolean')||
  !positive(p.maxInputChars)||p.maxInputChars>1400||!positive(p.maxOutputChars)||p.maxOutputChars>1400||
  !Number.isSafeInteger(p.remainingRequests)||p.remainingRequests<0)return null;
 return Object.freeze(Object.fromEntries(policyKeys.map(k=>[k,p[k]])));
}
const contextKeys=['scope','draftId','draftVersion','editEpoch','field','value','sourceLanguage','targetLanguage'];
function normalizeContext(c,purpose){
 if(!keys(c,contextKeys)||!opaque(c.scope)||!opaque(c.draftId)||!positive(c.draftVersion)||
  !Number.isSafeInteger(c.editEpoch)||c.editEpoch<0||c.field!=='description'||!plain(c.value,1400)||!c.value.trim())return null;
 if(purpose==='translation'){
  if(!locale(c.sourceLanguage)||!locale(c.targetLanguage)||c.sourceLanguage.toLowerCase()===c.targetLanguage.toLowerCase())return null;
 }else if(c.sourceLanguage!==null||c.targetLanguage!==null)return null;
 return Object.freeze(Object.fromEntries(contextKeys.map(k=>[k,c[k]])));
}
const unavailable=reason=>Object.freeze({available:false,reason});
function current(input){
 if(!input||!PURPOSES.includes(input.purpose))return unavailable('unsupported-purpose');
 const rows=normalizeAssistedSettings(input.settings,input.receivedAt,input.now);
 if(!rows)return unavailable('settings-unavailable');
 const selected=rows[PURPOSES.indexOf(input.purpose)];
 if(!selected.value)return unavailable('disabled');
 const policy=normalizePolicy(input.policy,input.purpose);
 if(!policy)return unavailable('policy-unavailable');
 if(!policy.providerApproved||!policy.providerAvailable)return unavailable('provider-unavailable');
 if(!policy.dataProcessingApproved||!policy.consentRecorded)return unavailable('data-policy-unavailable');
 if(!policy.remainingRequests)return unavailable('cap-reached');
 const context=normalizeContext(input.context,input.purpose);
 if(!context||context.value.length>policy.maxInputChars)return unavailable('input-unavailable');
 return {available:true,purpose:input.purpose,selected,policy,context};
}

// Internal local review reference only; never pass this to a provider. Fresh
// requests and actual consent/cap consumption are not implemented here.
export function beginSuggestionReview(input){
 const c=current(input);
 if(!c.available)return c;
 if(!opaque(input.requestRef))return unavailable('request-unavailable');
 return Object.freeze({...c,requestRef:input.requestRef});
}
function matches(ref,input){
 if(!ref?.available||!opaque(ref.requestRef)||input?.requestRef!==ref.requestRef)return false;
 const c=current(input);
 return c.available&&c.purpose===ref.purpose&&same(c.selected,ref.selected)&&same(c.policy,ref.policy)&&same(c.context,ref.context);
}
export function offerSuggestionReview(ref,reply,input){
 if(!matches(ref,input))return unavailable('stale-review');
 if(!keys(reply,['requestRef','purpose','text'])||reply.requestRef!==ref.requestRef||reply.purpose!==ref.purpose||
  !plain(reply.text,ref.policy.maxOutputChars)||!reply.text.trim())return unavailable('reply-unavailable');
 const textReview=reviewTextAction(initialTextReview(ref.context.value),{type:'offer',text:reply.text,status:'Suggestion ready for review. Your draft is unchanged.'});
 Object.freeze(textReview.proposal);
 return Object.freeze({available:true,purpose:ref.purpose,ref,textReview:Object.freeze(textReview)});
}
// Pure result. Caller must discard the consumed proposal; no editor or
// publish operation occurs here. Design is advisory text, never a switch.
export function decideSuggestionReview(review,decision,input){
 if(!review?.available||review.purpose!==review.ref?.purpose||!matches(review.ref,input))return unavailable('stale-review');
 if(decision==='reject')return Object.freeze({available:true,review:null,editableText:null,advice:null});
 if(decision!=='accept')return unavailable('explicit-review-required');
 const textReview=review.textReview;
 if(!textReview?.proposal||textReview.proposal.base!==review.ref.context.value||
   textReview.draft!==review.ref.context.value||!plain(textReview.proposal.text,review.ref.policy.maxOutputChars)||
   !textReview.proposal.text.trim())return unavailable('stale-review');
 if(review.purpose==='design')return Object.freeze({available:true,review:null,editableText:null,advice:textReview.proposal.text});
 const accepted=reviewTextAction(textReview,{type:'accept'});
 return Object.freeze({available:true,review:null,editableText:accepted.draft,advice:null});
}
