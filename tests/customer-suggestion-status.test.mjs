import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {boundCustomerSettings} from '../workers/application/customer-settings-binding.mjs';
import {readSuggestionStatus} from '../workers/application/customer-settings-local.mjs';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`CREATE TABLE invitations(id,owner_id,draft_version,draft);
 CREATE TABLE session(id,userId,expiresAt);
 CREATE TABLE user(id,emailVerified);
 INSERT INTO invitations VALUES('card','fiction',2,'manual text');
 INSERT INTO session VALUES('session','fiction',4102444800000);
 INSERT INTO user VALUES('fiction',1);`);
 const state={calls:[],flags:[true,false,true]};
 const env={APP_ENV:'development',APP_ORIGIN:'https://localhost',AUTH_LOCAL_DEV:'true',
   CUSTOMER_POLICY_PUBLICATION:'enabled',
   DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args)})})},
   CUSTOMER_POLICY_SERVICE:{fetch:async req=>{
     state.calls.push([req.url,req.method,req.body]);
     state.during?.();
     if(!state.flags)return new Response(null,{status:503});
     return Response.json({observedAt:Date.now(),rows:state.flags.map((value,i)=>({
       key:'ai.'+['wording','translation','design'][i]+'_enabled',revision:1,recordedAt:1,value}))});
   }}};
 const scope={ownerId:'fiction',invitationId:'card',draftVersion:2,sessionId:'session'};
 const read=(change={},headers={})=>readSuggestionStatus(env,new Request(env.APP_ORIGIN+'/api/invitations/card',{headers}),
   {...scope,...change},boundCustomerSettings(env)?.appOptions.suggestionStatusPolicy);
 return {db,state,env,read};
}

test('one fresh projection per draft read, no provider or assumed consent',async t=>{
 const {db,state,read}=fixture(t);
 const off={available:false,reason:'disabled'},held={available:false,reason:'policy-unavailable'};
 assert.deepEqual(await read(),{draftVersion:2,purposes:{wording:held,translation:off,design:held}});
 assert.deepEqual(state.calls,[['https://publication.internal/suggestions','GET',null]]);
 state.flags=[false,true,false];
 assert.deepEqual((await read()).purposes,{wording:off,translation:held,design:off});
 for(const flags of [null,[true],[true,false,1]]){
   state.flags=flags;
   for(const p of Object.values((await read()).purposes))
     assert.deepEqual(p,{available:false,reason:'settings-unavailable'});
 }
 assert.equal(db.prepare('SELECT draft FROM invitations').get().draft,'manual text');
});

test('no publication read outside current local verified scope',async t=>{
 const {env,state,read}=fixture(t);
 for(const change of [{ownerId:'other'},{invitationId:'other'},{draftVersion:3},{sessionId:'old'}])
   assert.equal(await read(change),null);
 assert.equal(await read({},{'sec-fetch-site':'cross-site'}),null);
 env.APP_ENV='production';
 assert.equal(await read(),null);
 assert.equal(state.calls.length,0);
});

for(const sql of ['UPDATE session SET expiresAt=1','UPDATE user SET emailVerified=0',
  'UPDATE invitations SET draft_version=3',"UPDATE invitations SET owner_id='other'"]){
 test('discard in-flight result on '+sql,async t=>{
   const {db,state,read}=fixture(t);
   state.during=()=>db.exec(sql);
   assert.equal(await read(),null);
   assert.equal(state.calls.length,1);
 });
}
