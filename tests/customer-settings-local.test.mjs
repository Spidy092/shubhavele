import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSettingsPublisher} from '../workers/operator-access/settings/customer-publication.mjs';
import {localCustomerSettings} from '../workers/application/customer-settings-local.mjs';
import {readCustomerPlanningCapabilities,CUSTOMER_PLANNING_SETTING_KEYS as keys} from '../workers/application/customer-planning.mjs';
import {readNamedRegistrationCapabilities} from '../workers/application/event-registration-names.mjs';
import {ASSISTED_SUGGESTION_KEYS as ai} from '../src/studio/assisted-suggestion-review.mjs';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 const invitationId='11111111-1111-4111-8111-111111111111';
 db.exec(`
 CREATE TABLE user(id,emailVerified);
 CREATE TABLE session(id,userId,expiresAt);
 CREATE TABLE invitations(id,owner_id);
 CREATE TABLE customer_planning_modules(invitation_id,owner_id,module,selected,version,items_json,currency,minor_unit_precision,config_ref);
 CREATE TABLE event_registration_offer_draft_versions(invitation_id,owner_id,event_key,version,config_ref);
 CREATE TABLE event_registration_named_ids(registration_id,invitation_id,owner_id,create_intent_id);
 CREATE TABLE event_registration_name_versions(registration_id,version,name);
 INSERT INTO user VALUES('fiction',1);
 INSERT INTO session VALUES('sid','fiction',4102444800000);
 INSERT INTO invitations VALUES('${invitationId}','fiction');
 INSERT INTO customer_planning_modules VALUES('${invitationId}','fiction','tasks',1,3,'["keep"]',null,null,'old');
 `);
 const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost',
 CUSTOMER_PLANNING_LOCAL:'true',EVENT_REGISTRATION_DRAFT_LOCAL:'true',
 DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),all:()=>db.prepare(sql).all(...args)})})}};
 return {db,env,scope:{invitationId,ownerId:'fiction',sessionId:'sid',request:new Request(env.APP_ORIGIN)}};
}
const list=(active=true)=>keys.map(key=>({key,recordedAt:1,revision:1,actorSubject:'secret',
 value:key.endsWith('_enabled')?active:key.endsWith('_currency')?'INR':2}));
const connect=(source,options)=>localCustomerSettings(createSettingsPublisher(source),options);

test('published revision changes reach the Customer capability reader without rewriting stored content',async t=>{
 const {db,env,scope}=fixture(t);
 const saved=()=>db.prepare('SELECT * FROM customer_planning_modules').all();
 const before=saved();
 let settings=list();
 const queries=[];
 const {appOptions}=connect(query=>{
   queries.push(query);
   return {group:query.group,settings,observedAt:Date.now()};
 });
 const read=()=>readCustomerPlanningCapabilities(env,{...scope,readPolicy:appOptions.customerPlanningReadPolicy});
 const a=await read();
 assert.equal(a.modules.tasks.available,true);
 settings[0].revision++;
 const b=await read();
 assert.notEqual(b.modules.tasks.configRef,a.modules.tasks.configRef);
 assert.equal(b.modules.seating.configRef,a.modules.seating.configRef);
 settings=list(false);
 assert.equal((await read()).modules.tasks.state,'disabled');
 settings=[];
 assert.equal((await read()).modules.tasks.available,false);
 assert.deepEqual(saved(),before);
 assert.deepEqual(Object.keys(queries[0]).sort(),['group','requestReceivedAt']);
 assert.doesNotMatch(JSON.stringify(a),/secret|actorSubject|keep/);
});
test('owner changed during read cannot receive the result',async t=>{
 const {db,env,scope}=fixture(t);
 const {appOptions}=connect(({group})=>{
   db.exec("UPDATE invitations SET owner_id='other'");
   return {group,settings:list(),observedAt:Date.now()};
 });
 await assert.rejects(readCustomerPlanningCapabilities(env,{...scope,readPolicy:appOptions.customerPlanningReadPolicy}),{status:404});
});
test('bounded unavailable read and local gate',async t=>{
 const {env,scope}=fixture(t);
 const {appOptions}=connect(()=>new Promise(()=>{}),{timeoutMs:20});
 const read=()=>readCustomerPlanningCapabilities(env,{...scope,readPolicy:appOptions.customerPlanningReadPolicy});
 assert.equal((await read()).modules.tasks.available,false);
 env.CUSTOMER_PLANNING_LOCAL='false';
 await assert.rejects(read(),{status:404});
});
test('named registration consumes organizer limits but stays draft only',async t=>{
 const {env,scope}=fixture(t);
 let maxCapacity=10;
 const {appOptions}=connect(({group})=>({group,registrationDraft:{
 enabled:true,revision:1,recordedAt:1,observedAt:Date.now(),currency:'INR',precision:2,
 minTicketMinor:1,maxTicketMinor:20,maxCapacity,quantityLimit:2,feeMinor:0,feePayer:'organizer',
 feeBasis:'per_ticket',reservationTtlMs:1000,maxDeadlineHorizonMs:1000,nameLimit:30,maxEvents:2,
 allowDuplicateNames:false}}));
 const read=()=>readNamedRegistrationCapabilities(env,{...scope,readPolicy:appOptions.eventRegistrationDraftReadPolicy});
 const cap=await read();
 assert.equal(cap.registrationEnabled,false);
 assert.equal(cap.limits.maxCapacity,10);
 maxCapacity=1;
 await assert.rejects(read(),{status:503});
});
test('suggestion flags cannot replace provider and consent policy',async()=>{
 const {reviewSuggestion}=connect(({group})=>({group,observedAt:Date.now(),
 settings:ai.map((key,i)=>({key,value:i===0,revision:1,recordedAt:1}))}));
 assert.equal((await reviewSuggestion({purpose:'translation'})).reason,'disabled');
 assert.equal((await reviewSuggestion({purpose:'wording'})).reason,'policy-unavailable');
});
