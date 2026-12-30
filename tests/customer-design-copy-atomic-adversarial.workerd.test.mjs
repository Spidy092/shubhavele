import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {emptyInvitation} from '../workers/shared/invitations.mjs';
import {readTemplateDraftCopyPlan,copyTemplateDraft} from '../workers/application/template-draft-copy.mjs';

// Direct disposable D1 fixture only: pre-recorded fictional account/session
// rows emulate the trusted caller contract. No auth route, real user, media,
// provider, permission, payment, deployment or external request is involved.
const files=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const simple=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const annotated=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const core=(await Promise.all(files.map(p=>load('workers/application/migrations/'+p)))).flatMap(simple);
const optional=annotated(await load('workers/application/optional-migrations/template-draft-copy/0001.sql'));
const owner='fictional-copy-owner',session='fictional-copy-session',origin='https://localhost:8787';
const request=new Request(origin+'/api/invitations/design-copy',{method:'POST'});
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const t=Date.now(),source={...emptyInvitation('naadu'),title:'Fictional original'};
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const rows=async(db,sql,...v)=>(await db.prepare(sql).bind(...v).all()).results;
const own=(sid,version=1)=>({request,ownerId:owner,sessionId:session,sourceId:sid,sourceVersion:version,targetTemplateId:'classic-ivory'});
const env=db=>({DB:db,APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',INVITATION_DESIGN_COPY_LOCAL:'true'});
const claim=(o,p,key)=>({...o,planRef:p.planRef,copyIntentId:key,reviewed:true});
const count=async(db,table)=>(await rows(db,'SELECT count(*) AS n FROM '+table))[0].n;
const state=async db=>({
 invitations:await rows(db,'SELECT * FROM invitations ORDER BY id'),
 receipts:await rows(db,'SELECT * FROM invitation_design_copy_receipts ORDER BY owner_id,copy_intent_id')
});
const failure=(status,code)=>e=>e?.status===status&&e?.code===code;
async function seed(db) {
 await db.batch([...core,...optional].map(x=>db.prepare(x)));
 await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',owner,'Fictional','fictional@example.invalid',1,t,t);
 await run(db,'INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)',session,t+3600000,'fixture-only-token',t,t,owner);
 for(const [n,draft] of [[1,source],[2,{...source,title:'Fictional second original'}],[3,{...source,unknownFields:{impossible:'fictional'}}],[4,{...source,_versions:{schema:1,template:4,renderer:4}}],[5,{...source,sections:[{type:'text',title:123}]}]]){
  await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id(n),owner,'public-fixture-'+n,'naadu',JSON.stringify(draft),t,t);
 }
}
test('native D1 copy atomicity, malformed stored input, intent collision and current-session loss',{timeout:120000},async tc=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'copy-data-fixture',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'copy-data'},outboundService:'denied'},{name:'denied',modules:true,script:'export default {fetch(){throw new Error("Unexpected fixture egress")}}',compatibilityDate:'2026-12-10'}]}));
 tc.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','copy-data-fixture'),e=env(db);
 await seed(db);
 const original=await state(db);
 // Actual schema trigger forces the second statement to ABORT. The first
 // receipt and invitation must be absent even though the selected plan is valid.
 const o1=own(id(1)),p1=await readTemplateDraftCopyPlan(e,o1),a1=claim(o1,p1,id(101));
 await run(db,"CREATE TRIGGER fixture_target_failure BEFORE INSERT ON invitations WHEN NEW.template_id='classic-ivory' BEGIN SELECT RAISE(ABORT,'fixture target failure'); END");
 await assert.rejects(copyTemplateDraft(e,a1),/fixture target failure/i);
 assert.deepEqual(await state(db),original);
 await run(db,'DROP TRIGGER fixture_target_failure');
 const accepted=await copyTemplateDraft(e,a1);
 assert.equal(accepted.replayed,false);assert.equal(accepted.version,1);
 assert.notEqual(accepted.invitationId,o1.sourceId);
 assert.deepEqual(await copyTemplateDraft(e,a1),{...accepted,replayed:true});
 assert.equal(await count(db,'invitation_design_copy_receipts'),1);
 // Two different valid source tuples under the same stable key cannot both
 // create a target. Race the genuine native batch; no fake conflict result.
 const o2=own(id(2)),p2=await readTemplateDraftCopyPlan(e,o2),key=id(102);
 const [r1,r2]=await Promise.allSettled([copyTemplateDraft(e,claim(o1,p1,key)),copyTemplateDraft(e,claim(o2,p2,key))]);
 const rs=[r1,r2],winner=rs.findIndex(x=>x.status==='fulfilled');
 assert.ok(winner>=0);assert.equal(rs.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(failure(409,'design_copy_intent_conflict')(rs[1-winner].reason));
 const receipt=(await rows(db,'SELECT * FROM invitation_design_copy_receipts WHERE owner_id=? AND copy_intent_id=?',owner,key))[0];
 assert.equal(receipt.source_invitation_id,[o1,o2][winner].sourceId);
 assert.equal(receipt.created_invitation_id,rs[winner].value.invitationId);
 assert.equal(await count(db,'invitation_design_copy_receipts'),2);
 const settled=await state(db);
 // Deliberately pre-recorded unsupported metadata and pin are not ordinary
 // writer output. They must not be silently normalized into a new copy.
 for(const n of [3,4,5]){
  await assert.rejects(readTemplateDraftCopyPlan(e,own(id(n))),failure(409,'design_copy_source_unavailable'));
  await assert.rejects(copyTemplateDraft(e,claim(own(id(n)),p1,id(200+n))),failure(409,'design_copy_source_unavailable'));
 }
 assert.deepEqual(await state(db),settled);
 // Intercept only the call boundary before the native D1 batch. Expire the
 // fictional session in the disposable DB, then execute the exact real batch.
 let calls=0,batchChanges=[];
 const held={prepare:db.prepare.bind(db),async batch(stmts){
  calls++;await run(db,'UPDATE session SET expiresAt=? WHERE id=?',t-1,session);
  const result=await db.batch(stmts);batchChanges=result.map(x=>x.meta.changes);return result;
 }};
 await assert.rejects(copyTemplateDraft(env(held),claim(o2,p2,id(103))),failure(401,'verified_sign_in_required'));
 assert.equal(calls,1);assert.deepEqual(batchChanges,[0,0]);
 assert.deepEqual(await state(db),settled);
 await assert.rejects(copyTemplateDraft(e,a1),failure(401,'verified_sign_in_required'));
 assert.deepEqual(await state(db),settled);
 assert.equal(await count(db,'invitations'),7);
 for(const table of ['revisions','media','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live'])assert.equal(await count(db,table),0,table);
 tc.diagnostic('Native target failure rolled back receipt; exact retry recovered; conflict race one persisted tuple; unsupported source rows unchanged; session expiry at prebatch produced [0,0], historical replay denied.');
});

test('actual native design copy unavailable ACK requires exact durable intent recovery, never a false creation',{timeout:120000},async tc=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'copy-data-fixture',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'copy-data'},outboundService:'denied'},{name:'denied',modules:true,script:'export default {fetch(){throw Error("Unexpected fixture egress")}}',compatibilityDate:'2026-12-10'}]}));tc.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','copy-data-fixture'),e=env(db);await seed(db);
 const o=own(id(1)),plan=await readTemplateDraftCopyPlan(e,o),original=await state(db),outcomes=[];
 const outcome=async fn=>{try{await fn();return 'unexpected-success'}catch(e){return e.status+':'+e.code}};
 // Genuine native zero-row schema read, then simulated unsuccessful response.
 for(const alter of [r=>({...r,success:false,results:[]}),r=>({results:r.results}),r=>({...r,results:null}),r=>({...r,results:[{}]})]){
  let seen=0;const wrapped={batch:db.batch.bind(db),prepare(sql){
   const p=db.prepare(sql);if(sql!=='SELECT owner_id,copy_intent_id FROM invitation_design_copy_receipts LIMIT 0')return p;
   return {bind(...args){const s=p.bind(...args);return {async all(){const native=await s.all();assert.equal(native.success,true);assert.deepEqual(native.results,[]);seen++;return alter(native)}}}};
  }};
  outcomes.push(await outcome(()=>readTemplateDraftCopyPlan(env(wrapped),o)));assert.equal(seen,1);
 }
 assert.deepEqual(await state(db),original);
 // These are exact real committed D1 writes; only the response envelope is
 // modified after commit. Retry same user intent must recover one known receipt.
 const variants=[
  r=>[{...r[0],success:false},r[1]],
  r=>{const {success,...uncertain}=r[1];return [r[0],uncertain]},
  r=>[...r,{success:true,meta:{changes:0}}]
 ];
 for(const [n,alter] of variants.entries()){
  const input=claim(o,plan,id(300+n)),before=await state(db);let batches=0;
  const wrapped={prepare:db.prepare.bind(db),async batch(stmts){
   batches++;const r=await db.batch(stmts);assert.deepEqual(r.map(x=>[x.success,x.meta.changes]),[[true,1],[true,1]]);return alter(r);
  }};
  outcomes.push(await outcome(()=>copyTemplateDraft(env(wrapped),input)));assert.equal(batches,1);
  const after=await state(db);assert.equal(after.receipts.length,before.receipts.length+1);assert.equal(after.invitations.length,before.invitations.length+1);
  const receipt=after.receipts.find(x=>x.copy_intent_id===input.copyIntentId);
  assert.ok(receipt);assert.deepEqual(await copyTemplateDraft(e,input),{invitationId:receipt.created_invitation_id,version:1,replayed:true});
  assert.deepEqual(await state(db),after);
 }
 // An unavailable batch acknowledgment before commit cannot manufacture a
 // success merely because a malformed meta.changes field claims two inserts.
 const input=claim(o,plan,id(399)),before=await state(db),bad={prepare:db.prepare.bind(db),async batch(){return [{success:false,meta:{changes:1}},{success:false,meta:{changes:1}}]}};
 outcomes.push(await outcome(()=>copyTemplateDraft(env(bad),input)));assert.deepEqual(await state(db),before);
 const recovered=await copyTemplateDraft(e,input);assert.equal(recovered.replayed,false);
 assert.deepEqual(await copyTemplateDraft(e,input),{...recovered,replayed:true});
 assert.equal(await count(db,'invitation_design_copy_receipts'),4);
 assert.equal(await count(db,'invitations'),9);
 assert.deepEqual(outcomes,outcomes.map(()=> '503:design_copy_receipt_unavailable'));
 for(const table of ['revisions','media','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live'])assert.equal(await count(db,table),0,table);
 tc.diagnostic('Actual native committed copy with malformed ACK denied, exact same intent recovers one durable creation; precommit malformed false success denied; original source and unrelated data preserved.');
});
