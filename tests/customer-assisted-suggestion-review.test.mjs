import test from 'node:test';
import assert from 'node:assert/strict';
import {ASSISTED_SUGGESTION_KEYS,normalizeAssistedSettings,beginSuggestionReview,offerSuggestionReview,decideSuggestionReview} from '../src/studio/assisted-suggestion-review.mjs';

// Fictional, trusted-caller-shape fixtures only. These are not a provider or
// live config/consent/cap producer. No I/O or automatic update.
const at=1766760000000;
const settings=(enabled=['wording','translation','design'])=>({observedAt:at+1,rows:ASSISTED_SUGGESTION_KEYS.map((key,i)=>({key,revision:i+1,value:enabled.includes(key.split('.')[1].slice(0,-8)),recordedAt:at-1}))});
const policy=purpose=>({purpose,policyRef:'fictional-policy-1',inputPolicy:'customer-reviewed-description-text-only',providerApproved:true,providerAvailable:true,dataProcessingApproved:true,consentRecorded:true,maxInputChars:120,maxOutputChars:120,remainingRequests:2});
const context=purpose=>({scope:'fictional-owner-selection',draftId:'fictional-draft',draftVersion:1,editEpoch:0,field:'description',value:'Fictional invitation text.',sourceLanguage:purpose==='translation'?'en':null,targetLanguage:purpose==='translation'?'kn':null});
const input=(purpose='wording',changes={})=>({purpose,settings:settings(),policy:policy(purpose),context:context(purpose),receivedAt:at,now:at+2,requestRef:'fictional-request-1',...changes});
const reply=(i,text='Fictional reviewed candidate.')=>({requestRef:i.requestRef,purpose:i.purpose,text});
const flow=i=>offerSuggestionReview(beginSuggestionReview(i),reply(i),i);
const expectUnavailable=(out,reason)=>assert.deepEqual(out,{available:false,reason});
test('exact independently configurable published booleans, missing or malformed fail off',()=>{
 const i=input();
 assert.ok(normalizeAssistedSettings(i.settings,i.receivedAt,i.now));
 for(const purpose of ['wording','translation','design']){
  assert.equal(beginSuggestionReview(input(purpose,{settings:settings([purpose])})).available,true);
  for(const other of ['wording','translation','design'].filter(x=>x!==purpose))
   expectUnavailable(beginSuggestionReview(input(other,{settings:settings([purpose])})),'disabled');
 }
 for(const bad of [undefined,{}, {...i.settings,observedAt:at-1},{...i.settings,observedAt:at+3},
  {...i.settings,rows:i.settings.rows.slice(0,2)},{...i.settings,rows:[...i.settings.rows.slice(0,2),i.settings.rows[0]]},
  {...i.settings,rows:i.settings.rows.map((r,n)=>n===0?{...r,value:'true'}:r)},
  {...i.settings,rows:i.settings.rows.map((r,n)=>n===0?{...r,revision:0}:r)},
  {...i.settings,rows:i.settings.rows.map((r,n)=>n===0?{...r,recordedAt:at+3}:r)},
  {...i.settings,rows:i.settings.rows.map((r,n)=>n===0?{...r,key:'private.operator.secret'}:r)}])
  expectUnavailable(beginSuggestionReview(input('wording',{settings:bad})),'settings-unavailable');
});
test('policy/provider/data/consent/cap and text boundary all fail closed',()=>{
 const i=input();
 expectUnavailable(beginSuggestionReview(input('wording',{policy:undefined})),'policy-unavailable');
 for(const field of ['providerApproved','providerAvailable'])
  expectUnavailable(beginSuggestionReview({...i,policy:{...i.policy,[field]:false}}),'provider-unavailable');
 for(const field of ['dataProcessingApproved','consentRecorded'])
  expectUnavailable(beginSuggestionReview({...i,policy:{...i.policy,[field]:false}}),'data-policy-unavailable');
 expectUnavailable(beginSuggestionReview({...i,policy:{...i.policy,remainingRequests:0}}),'cap-reached');
 expectUnavailable(beginSuggestionReview({...i,policy:{...i.policy,maxOutputChars:1401}}),'policy-unavailable');
 expectUnavailable(beginSuggestionReview({...i,policy:{...i.policy,inputPolicy:'all-customer-data'}}),'policy-unavailable');
 for(const c of [{...i.context,field:'guestList'},{...i.context,value:'x'.repeat(121)},{...i.context,value:'   '},{...i.context,value:'bad\u0000text'}])
  expectUnavailable(beginSuggestionReview({...i,context:c}),'input-unavailable');
 const tr=input('translation');
 expectUnavailable(beginSuggestionReview({...tr,context:{...tr.context,targetLanguage:'EN'}}),'input-unavailable');
});
test('exact fictional wording and translation replies are reviewed before editable text is returned',()=>{
 for(const purpose of ['wording','translation']){
  const i=input(purpose),ref=beginSuggestionReview(i),raw=JSON.stringify(i),candidate=reply(i,'Fictional <proposal> & text');
  const review=offerSuggestionReview(ref,candidate,i);
  assert.equal(review.textReview.draft,i.context.value);
  assert.equal(review.textReview.proposal.text,candidate.text);
  assert.ok(Object.isFrozen(review.textReview.proposal));
  expectUnavailable(decideSuggestionReview(review,'auto',i),'explicit-review-required');
  assert.deepEqual(decideSuggestionReview(review,'reject',i),{available:true,review:null,editableText:null,advice:null});
  assert.deepEqual(decideSuggestionReview(review,'accept',i),{available:true,review:null,editableText:candidate.text,advice:null});
  assert.equal(JSON.stringify(i),raw);
  expectUnavailable(decideSuggestionReview(null,'accept',i),'stale-review');
 }
});
test('design suggestion acceptance returns only advisory text, never a draft replacement or template change',()=>{
 const i=input('design'),review=flow(i);
 assert.equal(review.textReview.draft,i.context.value);
 assert.deepEqual(decideSuggestionReview(review,'accept',i),{available:true,review:null,editableText:null,advice:'Fictional reviewed candidate.'});
 assert.equal(i.context.value,'Fictional invitation text.');
});
test('draft identity, account scope, version, edit epoch, source, locale, request, and policy changes invalidate old offer and apply',()=>{
 const i=input(),ref=beginSuggestionReview(i),review=flow(i);
 const edits=[{scope:'other'},{draftId:'other'},{draftVersion:2},{editEpoch:1},{value:'New manual text'}];
 const stale=edits.map(x=>({...i,context:{...i.context,...x}}));
 stale.push({...i,requestRef:'another-request'},{...i,settings:settings([])},{...i,settings:{...i.settings,rows:i.settings.rows.map((r,n)=>n===0?{...r,revision:99}:r)}},{...i,policy:{...i.policy,policyRef:'fictional-policy-2'}},{...i,policy:{...i.policy,remainingRequests:0}});
 for(const n of stale){
  expectUnavailable(offerSuggestionReview(ref,reply(i),n),'stale-review');
  expectUnavailable(decideSuggestionReview(review,'accept',n),'stale-review');
 }
 const tr=input('translation'),trReview=flow(tr);
 expectUnavailable(decideSuggestionReview(trReview,'accept',{...tr,context:{...tr.context,targetLanguage:'hi'}}),'stale-review');
 // A fresh coherent observation of the exact unchanged revision is allowed.
 const later={...i,receivedAt:at+4,now:at+6,settings:{...i.settings,observedAt:at+5}};
 assert.equal(decideSuggestionReview(review,'accept',later).editableText,'Fictional reviewed candidate.');
});
test('wrong or malformed injected response cannot produce a proposal',()=>{
 const i=input(),ref=beginSuggestionReview(i);
 for(const bad of [undefined,{...reply(i),requestRef:'wrong'},{...reply(i),purpose:'design'},
  {...reply(i),text:'  '},{...reply(i),text:'x'.repeat(121)},{...reply(i),text:'bad\u0000text'},{...reply(i),unapproved:'extra'}])
  expectUnavailable(offerSuggestionReview(ref,bad,i),'reply-unavailable');
});

import {openSuggestionReview} from '../workers/application/suggestion-review-session.mjs';
import {localCustomerSettings} from '../workers/application/customer-settings-local.mjs';

function sessionFixture(purpose='wording'){
 const state={draft:context(purpose),policy:policy(purpose),enabled:true,reads:0};
 const {appOptions}=localCustomerSettings({readPublished(){
   state.reads++;
   return {...settings(state.enabled?[purpose]:[]),observedAt:Date.now()};
 }});
 state.open=()=>openSuggestionReview({purpose,readPolicy:appOptions.suggestionStatusPolicy,
   readCurrent:()=>({context:state.draft,policy:state.policy})});
 return state;
}

test('local review reads publication on each step and consumes a proposal only once',async()=>{
 const state=sessionFixture(),ref=await state.open();
 const [offered,duplicate]=await Promise.all([ref.offer(reply(ref)),ref.offer(reply(ref))]);
 expectUnavailable(duplicate,'stale-review');
 assert.equal(offered.text,reply(ref).text);
 assert.equal('policy' in offered,false);
 const [accepted,replay]=await Promise.all([offered.decide('accept'),offered.decide('accept')]);
 assert.equal(accepted.editableText,reply(ref).text);
 expectUnavailable(replay,'stale-review');
 assert.equal(state.reads,3);
 assert.deepEqual(state.draft,context('wording'));
});

test('unpublished switch, changed draft and consent withdrawal discard pending work',async()=>{
 for(const mutation of [s=>s.enabled=false,s=>s.draft.draftVersion++,s=>s.policy.consentRecorded=false]){
   const s=sessionFixture('translation'),ref=await s.open();
   mutation(s);
   expectUnavailable(await ref.offer(reply(ref)),'stale-review');
   const t=sessionFixture(),r=await t.open(),offer=await r.offer(reply(r));
   mutation(t);
   expectUnavailable(await offer.decide('accept'),'stale-review');
 }
 const s=sessionFixture('design'),ref=await s.open(),offer=await ref.offer(reply(ref));
 const decision=await offer.decide('accept');
 assert.equal(decision.advice,reply(ref).text);
 assert.equal(decision.editableText,null);
});
