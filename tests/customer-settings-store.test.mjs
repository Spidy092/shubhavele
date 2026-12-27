import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import admin from '../workers/operator-access/settings/customer-admin.mjs';
import service from '../workers/operator-access/settings/customer-service.mjs';
import {boundCustomerSettings} from '../workers/application/customer-settings-binding.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS as keys} from '../workers/application/customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS} from '../src/studio/assisted-suggestion-review.mjs';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`CREATE TABLE operator_subjects(subject TEXT PRIMARY KEY,role,active,revoked_at,mfa_enrolled_at);
 CREATE TABLE operator_audit_log(event_type,actor_subject,target_subject,action,reason,recorded_at);
 INSERT INTO operator_subjects VALUES('fiction','super_admin',1,NULL,1);`);
 for(const path of ['migrations/0004_business_settings.sql','optional-migrations/customer-publication/0001.sql'])
   db.exec(readFileSync(new URL('../workers/operator-access/'+path,import.meta.url),'utf8'));
 db.exec(`INSERT INTO operator_settings_scopes VALUES('fiction','settings.edit','fixture',1,NULL),('fiction','settings.read','fixture',1,NULL)`);
 const DB={
   prepare:sql=>({bind:(...args)=>{
     const stmt=db.prepare(sql);
     return {first:()=>stmt.get(...args),
       all:()=>{
         const before=db.prepare('SELECT total_changes() n').get().n;
         const results=stmt.all(...args);
         const changes=db.prepare('SELECT total_changes() n').get().n-before;
         if(results.length)assert.equal(changes,2); // publication and trigger audit
         return {success:true,results,meta:{changes}};
       },
       execute:()=>stmt.columns().length ? {success:true,results:stmt.all(...args)} : {success:true,meta:stmt.run(...args)}};
   }}),
   batch:list=>{
     db.exec('BEGIN');
     try{const out=list.map(x=>x.execute());db.exec('COMMIT');return out;}
     catch(e){db.exec('ROLLBACK');throw e;}
   }
 };
 const env={DB,APP_ENV:'development',OPERATOR_NATIVE_OWNER_ID:'fiction',OPERATOR_BUSINESS_SETTINGS_ENABLED:'true',CUSTOMER_POLICY_PUBLICATION:'enabled'};
 const cmd=(body)=>admin.fetch(new Request('https://operator.internal/business-settings',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
    subject:'fiction',issuedAt:Date.now()-100,expiresAt:Date.now()+10000,...body
   })}),env);
 const app={APP_ENV:'development',AUTH_LOCAL_DEV:'true',CUSTOMER_POLICY_PUBLICATION:'enabled',
   CUSTOMER_POLICY_SERVICE:{fetch:req=>service.fetch(req,env)}};
 const publish=(group,value,expectedRevision=0,extra={})=>cmd({
   action:'publishCustomerPolicy',group,operation:crypto.randomUUID(),expectedRevision,value,...extra
 });
 return {db,env,app,cmd,publish,...boundCustomerSettings(app)};
}
const request=()=>({requestReceivedAt:Date.now()});
const plan=()=>Object.fromEntries(keys.map(key=>[key,key.endsWith('_enabled')?false:key.endsWith('_currency')?'INR':2]));

test('scoped Admin write, revision change, public Customer read, revocation and loss of service',async t=>{
 const {db,env,cmd,publish,appOptions,app}=fixture(t);
 const read=()=>appOptions.customerPlanningReadPolicy(request());
 assert.equal(await read(),null);
 const value=plan();
 assert.equal((await publish('planning',value,0,{subject:'other'})).status,403);
 assert.equal((await publish('planning',value,0,{expiresAt:1})).status,403);
 assert.equal((await publish('planning',{...value,secret:1})).status,400);
 assert.equal((await publish('planning',value)).status,201);
 const before=await read();
 assert.equal(before.rows.length,15);
 assert.equal(before.rows[0].value,false);
 value['planning.tasks_enabled']=true;
 assert.equal((await publish('planning',value)).status,409);
 assert.equal((await publish('planning',value,1)).status,201);
 const after=await read();
 assert.equal(after.rows[0].value,true);
 assert.equal(after.rows[0].revision,2);
 assert.deepEqual(after.rows.slice(1),before.rows.slice(1));
 assert.doesNotMatch(JSON.stringify(after),/fiction|actor|reason|operation/);
 const current=await cmd({action:'readCustomerPolicy',group:'planning'});
 assert.equal((await current.json()).revision,2);
 db.exec("UPDATE operator_settings_scopes SET revoked_at=2 WHERE action='settings.edit'");
 assert.equal((await publish('planning',value,2)).status,403);
 assert.equal((await cmd({action:'list'})).status,403);
 assert.equal((await service.fetch(new Request('https://publication.internal/planning',{method:'POST'}),env)).status,404);
 env.CUSTOMER_POLICY_PUBLICATION='off';
 assert.equal(await read(),null);
 assert.equal(boundCustomerSettings({...app,APP_ENV:'production'}),null);
});
test('immutable audit rollback, AI manual safeguards and registration disable',async t=>{
 const {db,publish,appOptions,reviewSuggestion}=fixture(t);
 const flags=Object.fromEntries(ASSISTED_SUGGESTION_KEYS.map(k=>[k,k==='ai.wording_enabled']));
 db.exec("CREATE TRIGGER failaudit BEFORE INSERT ON operator_audit_log WHEN NEW.reason LIKE 'customer_policy:%' BEGIN SELECT RAISE(ABORT,'offline'); END;");
 assert.equal((await publish('suggestions',flags)).status,503);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM customer_policy_publications').get().n,0);
 db.exec('DROP TRIGGER failaudit');
 assert.equal((await publish('suggestions',flags)).status,201);
 assert.equal((await reviewSuggestion({purpose:'wording'})).reason,'policy-unavailable');
 assert.equal((await reviewSuggestion({purpose:'design'})).reason,'disabled');
 assert.throws(()=>db.exec('DELETE FROM customer_policy_publications'));
 const value={enabled:true,currency:'INR',precision:2,minTicketMinor:1,maxTicketMinor:20,maxCapacity:10,
  quantityLimit:2,feeMinor:0,feePayer:'organizer',feeBasis:'per_ticket',reservationTtlMs:1000,
  maxDeadlineHorizonMs:1000,nameLimit:30,maxEvents:2,allowDuplicateNames:false};
 assert.equal((await publish('registrationDraft',{...value,quantityLimit:11})).status,400);
 assert.equal((await publish('registrationDraft',value)).status,201);
 const customer=customerFixture(t);
 const readDraft=()=>readNamedRegistrationCapabilities(customer.env,{...customer.scope,readPolicy:appOptions.eventRegistrationDraftReadPolicy});
 const draft=await readDraft();
 assert.equal(draft.limits.maxCapacity,10);
 assert.equal(draft.registrationEnabled,false);
 assert.equal((await publish('registrationDraft',{enabled:false},1)).status,201);
 await assert.rejects(readDraft(),{status:503});
});

import {readCustomerPlanningCapabilities} from '../workers/application/customer-planning.mjs';
import {readNamedRegistrationCapabilities} from '../workers/application/event-registration-names.mjs';
function customerFixture(t){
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

test('separate operator and customer stores: publishing changes only capabilities, never saved entries',async t=>{
 const {publish,appOptions}=fixture(t);
 const {env,db,scope}=customerFixture(t);
 const saved=()=>db.prepare('SELECT * FROM customer_planning_modules').all();
 const before=saved();
 const read=()=>readCustomerPlanningCapabilities(env,{...scope,readPolicy:appOptions.customerPlanningReadPolicy});
 assert.equal((await read()).modules.tasks.available,false);
 const data=plan();
 data['planning.tasks_enabled']=true;
 assert.equal((await publish('planning',data)).status,201);
 const first=await read();
 assert.equal(first.modules.tasks.available,true);
 assert.equal(first.modules.seating.available,false);
 data['planning.tasks_entry_limit']=7;
 assert.equal((await publish('planning',data,1)).status,201);
 const next=await read();
 assert.equal(next.modules.tasks.limits.entryLimit,7);
 assert.notEqual(next.modules.tasks.configRef,first.modules.tasks.configRef);
 assert.equal((await publish('planning',plan(),2)).status,201);
 assert.equal((await read()).modules.tasks.available,false);
 assert.deepEqual(saved(),before);
 db.exec("UPDATE invitations SET owner_id='unrelated'");
 await assert.rejects(read(),{status:404});
});
