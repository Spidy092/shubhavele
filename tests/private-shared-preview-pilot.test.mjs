import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {classifyPrivateSharedPreviewRecipients,privateSharedPreviewPilotKeys,preparePrivateSharedPreviewPilotGrant,privateSharedPreviewPilotReplayMatches,privateSharedPreviewPilotReadDecision} from '../workers/application/private-shared-preview-pilot.mjs';
import {readSharedPreviewMaterial} from '../workers/application/shared-preview-read.mjs';

const owner={id:'fictional-owner-subject-01',email:'owner@example.test',emailVerified:true,membershipEmailVerified:true};
const recipient={id:'fictional-recipient-subject-01',email:'friend@example.test',emailVerified:true,membershipEmailVerified:true};
const other={id:'fictional-other-subject-01',email:'other@example.test',emailVerified:true,membershipEmailVerified:true};
const successor={id:'fictional-replaced-subject-01',email:recipient.email,emailVerified:true,membershipEmailVerified:true};
const policy={scope:'account',recipientVerification:'verified-email',ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false};
const cfg={APP_ENV:'production',PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:'true',PRIVATE_SHARED_PREVIEW_PILOT_POLICY:JSON.stringify(policy),
 PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS:JSON.stringify([owner.id]),PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:JSON.stringify([{subject:recipient.id,email:recipient.email},{subject:other.id,email:other.email}])};
const request={invitationId:'fictional-invitation',rawKey:'fixture-key-0001',memberEmails:[recipient.email]};
const binding={v:1,subject:recipient.id,email:recipient.email};
const makeRow=prepared=>({owner_id:owner.id,request_key:prepared.keys.marked,recipients:prepared.recipients,fingerprint:prepared.fingerprint});
const fixture=t=>{
 const sqlDb=new DatabaseSync(':memory:');
 sqlDb.exec('PRAGMA foreign_keys=ON;');
 for(const name of ['0001_auth.sql','0002_invitations.sql'])sqlDb.exec(readFileSync(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8'));
 t.after(()=>sqlDb.close());
 const add=(id,e,verified=1)=>sqlDb.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').run(id,'Fictional user',e,verified,1,1);
 add(owner.id,owner.email);add(recipient.id,recipient.email);add(other.id,other.email);
 let calls=0;
 const DB={prepare(sql){const p=sqlDb.prepare(sql);return {bind(...args){return {async first(){calls++;return p.get(...args)??null}}}}}};
 return {sqlDb,DB,add,calls:()=>calls,env:{...cfg,DB}};
};

test('explicit isolated policy, native identity and exact verified roster lookup, no global or unknown default',async t=>{
 const f=fixture(t);const env=f.env;
 for(const changed of [
  {APP_ENV:'staging'},{PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:undefined},
  {PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS:'[]'},{PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:'[]'},
  {PRIVATE_SHARED_PREVIEW_PILOT_POLICY:JSON.stringify({...policy,ownerCounts:undefined})},
  {PRIVATE_SHARED_PREVIEW_PILOT_POLICY:JSON.stringify({...policy,extra:true})},
  {PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:JSON.stringify([{subject:recipient.id,email:recipient.email},{subject:recipient.id,email:other.email}])}
 ])assert.equal(await preparePrivateSharedPreviewPilotGrant({...env,...changed},owner,request),null);
 for(const identity of [null,other,{...owner,emailVerified:false},{...owner,membershipEmailVerified:false}])
  assert.equal(await preparePrivateSharedPreviewPilotGrant(env,identity,request),null);
 assert.equal(f.calls(),0);
 const p=await preparePrivateSharedPreviewPilotGrant(env,owner,{...request,memberEmails:[' FRIEND@EXAMPLE.TEST ']});
 assert.deepEqual(p.keys,{raw:request.rawKey,marked:'pilot-v1:'+request.rawKey});
 assert.deepEqual(p.subjectBindings,[{subject:owner.id,email:owner.email},{subject:recipient.id,email:recipient.email}]);
 assert.deepEqual(JSON.parse(p.recipients),[binding]);
 assert.equal(p.fingerprint,JSON.stringify([request.invitationId,[recipient.email]]));
 assert.deepEqual(p.policy,policy);assert.equal(f.calls(),2);
 assert.equal(f.sqlDb.prepare('SELECT count(*) n FROM preview_grants').get().n,0);
 for(const memberEmails of [[owner.email],['unknown@example.test'],[recipient.email,recipient.email],[recipient.email,other.email,'x@example.test','y@example.test']])
  assert.equal(await preparePrivateSharedPreviewPilotGrant(env,owner,{...request,memberEmails}),null);
 const ownerCounts={...env,PRIVATE_SHARED_PREVIEW_PILOT_POLICY:JSON.stringify({...policy,ownerCounts:true})};
 assert.ok(await preparePrivateSharedPreviewPilotGrant(ownerCounts,owner,{...request,memberEmails:[recipient.email,other.email]}));
 assert.equal(await preparePrivateSharedPreviewPilotGrant(ownerCounts,owner,{...request,memberEmails:[recipient.email,other.email,'x@example.test']}),null);
});

test('account changes or unverified roster fail before grant preparation; no lookup by email alone',async t=>{
 const f=fixture(t);
 f.sqlDb.prepare('UPDATE user SET emailVerified=0 WHERE id=?').run(recipient.id);
 assert.equal(await preparePrivateSharedPreviewPilotGrant(f.env,owner,request),null);
 f.sqlDb.prepare('DELETE FROM user WHERE id=?').run(recipient.id);f.add(successor.id,successor.email);
 assert.equal(await preparePrivateSharedPreviewPilotGrant(f.env,owner,request),null);
 f.sqlDb.prepare('UPDATE user SET emailVerified=0 WHERE id=?').run(owner.id);
 assert.equal(await preparePrivateSharedPreviewPilotGrant(f.env,owner,request),null);
 assert.equal(await preparePrivateSharedPreviewPilotGrant({...f.env,DB:{prepare(){throw Error('unavailable')}}},owner,request),null);
});

test('version marker, strict bindings, legacy raw key replay and exact new immutable replay',async t=>{
 const f=fixture(t),p=await preparePrivateSharedPreviewPilotGrant(f.env,owner,request),row=makeRow(p);
 assert.equal(privateSharedPreviewPilotKeys('pilot-v1:fixture-key-0001'),null);
 assert.deepEqual(classifyPrivateSharedPreviewRecipients(row.request_key,row.recipients),{kind:'pilot',bindings:[binding],emails:[recipient.email]});
 const legacy={...row,request_key:p.keys.raw,recipients:JSON.stringify([recipient.email])};
 assert.deepEqual(classifyPrivateSharedPreviewRecipients(legacy.request_key,legacy.recipients),{kind:'legacy',emails:[recipient.email]});
 assert.equal(privateSharedPreviewPilotReplayMatches(legacy,p),true);
 assert.equal(privateSharedPreviewPilotReplayMatches(row,p),true);
 assert.equal(privateSharedPreviewPilotReplayMatches({...row,recipients:JSON.stringify([{...binding,subject:successor.id}])},p),false);
 assert.equal(privateSharedPreviewPilotReplayMatches({...row,fingerprint:'different'},p),false);
 assert.equal(privateSharedPreviewPilotReplayMatches({...row,request_key:'different-key'},p),false);
 for(const [key,stored] of [[p.keys.raw,row.recipients],[p.keys.marked,legacy.recipients],['pilot-v2:'+p.keys.raw,row.recipients],
  [p.keys.marked,JSON.stringify([{...binding,v:2}])],[p.keys.marked,JSON.stringify([{...binding,extra:true}])],[p.keys.marked,JSON.stringify([binding,binding])],
  [p.keys.marked,'{}'],[p.keys.marked,'[null]']]){
   assert.deepEqual(classifyPrivateSharedPreviewRecipients(key,stored),{kind:'invalid'});
   assert.equal(privateSharedPreviewPilotReadDecision(f.env,{...row,request_key:key,recipients:stored},recipient),'deny');
 }
 assert.deepEqual(classifyPrivateSharedPreviewRecipients(p.keys.marked,'[]'),{kind:'pilot',bindings:[],emails:[]});
});

test('current immutable recipient and issuer roster plus verified identity; issue off retains valid reads only',async t=>{
 const f=fixture(t),p=await preparePrivateSharedPreviewPilotGrant(f.env,owner,request),row=makeRow(p);
 assert.equal(privateSharedPreviewPilotReadDecision(f.env,row,owner),'allow');
 assert.equal(privateSharedPreviewPilotReadDecision(f.env,row,recipient),'allow');
 for(const x of [null,other,successor,{...recipient,email:'changed@example.test'},{...recipient,emailVerified:false},{...recipient,membershipEmailVerified:false}])
  assert.equal(privateSharedPreviewPilotReadDecision(f.env,row,x),'deny');
 const issueOff={...f.env,PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:'false'};
 assert.equal(await preparePrivateSharedPreviewPilotGrant(issueOff,owner,request),null);
 assert.equal(privateSharedPreviewPilotReadDecision(issueOff,row,recipient),'allow');
 const replacement={...f.env,PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:JSON.stringify([{subject:successor.id,email:successor.email}])};
 for(const x of [recipient,successor,owner])assert.equal(privateSharedPreviewPilotReadDecision(replacement,row,x),'deny');
 assert.equal(privateSharedPreviewPilotReadDecision({...f.env,PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS:JSON.stringify([other.id])},row,recipient),'deny');
 assert.equal(privateSharedPreviewPilotReadDecision({...f.env,PRIVATE_SHARED_PREVIEW_PILOT_POLICY:undefined},row,recipient),'deny');
 assert.equal(privateSharedPreviewPilotReadDecision(f.env,{...row,request_key:p.keys.raw,recipients:JSON.stringify([recipient.email])},recipient),'legacy');
});

test('actual unchanged schema and current reader: marked default-off denies, explicit immutable pilot permits only bound verified accounts; legacy bytes/three slots intact',async t=>{
 const f=fixture(t),p=await preparePrivateSharedPreviewPilotGrant(f.env,owner,request),d=f.sqlDb,issued=Date.now();
 const inv=request.invitationId,revision='fictional-revision';
 d.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(inv,owner.id,'fictional-public','naadu','{}',issued,issued);
 d.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)').run(revision,inv,1,'{}',issued);
 const insert=(id,key,slot,recipients)=>d.prepare('INSERT INTO preview_grants(id,owner_id,invitation_id,revision_id,request_key,fingerprint,slot,recipients,issued_at,expires_at,html_key) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,owner.id,inv,revision,key,p.fingerprint,slot,recipients,issued,issued+3600000,'previews/'+id+'/index.html');
 const legacy=JSON.stringify([recipient.email]);insert('fictional-old',p.keys.raw,1,legacy);insert('fictional-new',p.keys.marked,2,p.recipients);insert('fictional-third','fictional-third-key',3,'[]');
 assert.throws(()=>insert('fictional-fourth','fictional-fourth-key',4,'[]'));
 assert.throws(()=>insert('fictional-replay',p.keys.marked,3,p.recipients));
 const rows=d.prepare('SELECT request_key,recipients,expires_at-issued_at AS duration FROM preview_grants ORDER BY slot').all();
 assert.equal(rows[0].recipients,legacy);assert.equal(rows[1].recipients,p.recipients);assert.ok(rows.every(x=>x.duration===3600000));
 // A future canonical recipient-union projection must count old text and
 // new object email as one identity; current production reservation untouched.
 const emails=d.prepare(`SELECT DISTINCT CASE WHEN j.type='text' THEN j.value WHEN j.type='object' THEN json_extract(j.value,'$.email') END AS email FROM preview_grants p,json_each(p.recipients) j WHERE p.owner_id=?`).all(owner.id);
 assert.deepEqual(emails.map(x=>x.email),[recipient.email]);
 let reads=0;
 const readEnv={...f.env,DRAFTS:{async get(){reads++;return {body:new Response('fictional bytes').body}}}};
 const read=(grantId,identity,allowPilot=false,env=readEnv)=>readSharedPreviewMaterial(env,new Request('https://fictional.example.test/share-preview/'+grantId+'/'),{grantId,identity,refreshIdentity:async()=>identity,allowPilot});
 // Historical actual old-reader rollback proof remains exact in #582. This
 // is the integrated current adapter, with an explicit native marker gate.
 assert.equal((await read('fictional-new',recipient)).state,'missing');
 assert.equal((await read('fictional-new',owner)).state,'missing');
 assert.equal((await read('fictional-new',successor,true)).state,'missing');
 assert.equal((await read('fictional-new',recipient,true,{...readEnv,PRIVATE_SHARED_PREVIEW_PILOT_POLICY:undefined})).state,'missing');
 assert.equal(reads,0);
 const old=await read('fictional-old',recipient);assert.equal(old.state,'ready');assert.equal(await new Response(old.body).text(),'fictional bytes');
 const own=await read('fictional-new',owner,true);assert.equal(own.state,'ready');assert.equal(await new Response(own.body).text(),'fictional bytes');
 const shared=await read('fictional-new',recipient,true);assert.equal(shared.state,'ready');assert.equal(await new Response(shared.body).text(),'fictional bytes');
 assert.equal(reads,3);
});
