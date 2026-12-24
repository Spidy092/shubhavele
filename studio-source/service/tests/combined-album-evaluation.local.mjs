// Integration rehearsal: requires the reviewed owner-evaluation module and migration already present.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import production from '../production-entry.mjs';
const base='https://shubhavele.life',owner='evaluation-owner-fixture',other='ordinary-fixture',sid='eval-studio-a';
async function ddl(db,p){
 let b='',trigger=false;
 for(const line of (await fs.readFile(p,'utf8')).split(/\r?\n/)) {
  const s=line.trim();if(!s||s.startsWith('--'))continue;
  b+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(b).run();b='';trigger=false;}
 } assert.equal(b,'');
}
const exec=(db,q,...a)=>db.prepare(q).bind(...a).run();
const count=async(db,t)=>(await db.prepare('SELECT count(*) n FROM '+t).first()).n;
test('normal live Studio entry, explicit private trial and paid isolation with native D1/R2',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'trial',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['PAID','EVAL','EXPIRY','CORRUPT'],r2Buckets:['PROOFS','EVAL_PROOFS','ALBUM_PAID']}]}));t.after(()=>mf.dispose());
 const paid=await mf.getD1Database('PAID','trial'),db=await mf.getD1Database('EVAL','trial'),expiry=await mf.getD1Database('EXPIRY','trial'),corrupt=await mf.getD1Database('CORRUPT','trial');
 for(const d of [paid,db,expiry,corrupt])for(const p of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql','migrations/0003_owner_activation.sql','proposed/0011_proof_allowance.sql','../../ops/cloudflare/studio-production/migrations/0012_production_proof_guard.sql'])await ddl(d,p);
 for(const d of [db,expiry,corrupt])for(const p of ['proposed/0009_album_delivery.sql','optional/hosted-album/0013_shared_album_storage.sql'])await ddl(d,p);
 await ddl(db,'optional/owner-evaluation/0015_evaluation.sql');
 await ddl(db,'optional/hosted-album/0016_refresh_evaluation_album_views.sql');
 const view=(await db.prepare("SELECT sql FROM sqlite_schema WHERE name='photo_album_history'").first()).sql;assert.match(view,/JOIN photo_studio_memberships/);assert.doesNotMatch(view,/photo_evaluation_membership_records/);
 await ddl(expiry,'optional/owner-evaluation/0015_evaluation.sql');
 await ddl(expiry,'optional/hosted-album/0016_refresh_evaluation_album_views.sql');
 await ddl(corrupt,'optional/owner-evaluation/0015_evaluation.sql');
 await exec(db,'INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',sid,'Normal evaluation workspace','owner-evaluation:'+sid,owner,'approved-fixture',new Date().toISOString());
 const now=Math.floor(Date.now()/1000);
 await exec(db,'INSERT INTO photo_evaluation_grants(studio_id,owner_subject,granted_by,issued_at,expires_at,max_bytes,max_photos) VALUES(?,?,?,?,?,?,?)',sid,owner,'approved-fixture',now,now+604800,1e9,100);
 assert.equal(await count(db,'photo_verified_purchases'),0);
 assert.equal(await count(db,'photo_team_operators'),0);
 assert.equal(await count(db,'photo_studio_memberships'),1);
 await assert.rejects(exec(db,'INSERT INTO photo_verified_purchases VALUES(?,?,1)','fake',owner),/cannot record purchases/);
 const proofs=await mf.getR2Bucket('PROOFS','trial'),evalProofs=await mf.getR2Bucket('EVAL_PROOFS','trial');
 const IDENTITY={fetch:async r=>{const cookie=r.headers.get('cookie');const u=cookie==='owner'?owner:cookie==='other'?other:cookie==='paid'?'paid-fixture':null;
 if(!u)return new Response(null,{status:401});
 return Response.json({user:{id:u,emailVerified:true},session:{userId:u,expiresAt:new Date(Date.now()+3600000).toISOString()}});
 }};
 const env={STUDIO_ENV:'production',AUTH_ORIGIN:base,STUDIO_OWNER_EVALUATION:'enabled',STUDIO_EVALUATION_REVIEW_ONLY:'enabled',STUDIO_EVALUATION_SUBJECT:owner,DB:paid,PROOFS:proofs,EVALUATION_STUDIO_DB:db,EVALUATION_STUDIO_PROOFS:evalProofs,IDENTITY,STUDIO_AUTH_UI:'enabled',STUDIO_PROOF_ALLOWANCE:'enabled',STUDIO_SHARED_ALBUM_QUOTA:'disabled',STUDIO_EVALUATION_SHARED_ALBUM_QUOTA:'enabled',STUDIO_ALBUM_EDITOR:'enabled',STUDIO_ALBUM_PILOT:'disabled',ALBUM_FILES:await mf.getR2Bucket('ALBUM_PAID','trial'),ALBUM_UI:{fetch:()=>Promise.resolve(new Response('<h1>Album design</h1>',{headers:{'content-type':'text/html'}}))}};
 const call=(path,data=null,cookie='owner',e=env,method=data?'POST':'GET')=>production.fetch(new Request(base+path,{method,headers:{cookie,origin:base,'content-type':'application/json'},body:data?JSON.stringify(data):undefined}),e);
 const route='/api/studios/'+sid;
 await t.test('the existing Studio home and session use real route, nonowner and paid path are isolated',async()=>{
  const home=await call('/desk/home/');assert.equal(home.status,200);
  const session=await (await call('/api/session')).json();assert.equal(session.studios[0].id,sid);
  assert.deepEqual(session.evaluation,{offerVersion:'owner-evaluation-v1',maxBytes:1e9,maxPhotos:100,expiresAt:now+604800,guestAccess:false,publicEvents:false,privateReview:true});
  assert.equal((await (await call('/api/session',null,'other')).json()).studios.length,0);
  assert.equal((await call(route+'/clients',null,'other')).status,404);
  assert.equal((await (await call('/api/session',null,'owner',{...env,STUDIO_OWNER_EVALUATION:'disabled'})).json()).studios.length,0);
  assert.equal(await count(paid,'photo_studios'),0);
  await assert.rejects(exec(db,'INSERT INTO photo_studios VALUES(?,?,?,?,?,?)','forbidden','Other tenant','owner-evaluation:forbidden',other,'fixture',new Date().toISOString()),/Non-purchase evaluation reference required/);
 });
 let gallery;
 await t.test('actual Studio client, project, gallery and revision work without fake purchase; quota readback is real',async()=>{
  const create=async(path,data)=>{const r=await call(route+path,data);assert.equal(r.status,201,await r.clone().text());return r.json()};
  const client=await create('/clients',{name:'Fictional client'});
  const project=await create('/projects',{name:'Fictional project',clientId:client.id});
  gallery=await create('/galleries',{name:'Fictional gallery',projectId:project.id});
  await create('/galleries/'+gallery.id+'/revisions',{expectedVersion:0,items:[{assetId:'example-a',fileName:'synthetic.png'}]});
  const result=await (await call(route+'/galleries?usage=1')).json();
  assert.equal(result.allowance.limitBytes,1e9);assert.equal(result.allowance.limitPhotos,100);assert.equal(result.allowance.storedPhotos,0);
  assert.equal(await count(paid,'photo_clients'),0);
  assert.equal(await count(db,'photo_clients'),1);
 });
 await t.test('100-photo cap includes concurrent reservations and real settled proof rows',async()=>{
  for(let i=0;i<100;i++)await exec(db,'INSERT INTO photo_proof_reservations(storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size) VALUES(?,?,?,?,?,?,?)','key-'+i,sid,gallery.id,'asset-'+i,owner,'owner-evaluation-v1',1);
  const over=await exec(db,'INSERT INTO photo_proof_reservations(storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size) VALUES(?,?,?,?,?,?,?)','over',sid,gallery.id,'extra',owner,'owner-evaluation-v1',1);
  assert.equal(over.meta.changes,0);assert.equal(await count(db,'photo_proof_reservations'),100);
  await exec(db,'INSERT INTO photo_proofs(studio_id,gallery_id,asset_id,storage_key,byte_size) VALUES(?,?,?,?,?)',sid,gallery.id,'asset-0','key-0',1);
  assert.equal(await count(db,'photo_proofs'),1);assert.equal(await count(db,'photo_proof_reservations'),99);
  const again=await exec(db,'INSERT INTO photo_proof_reservations(storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size) VALUES(?,?,?,?,?,?,?)','over2',sid,gallery.id,'extra',owner,'owner-evaluation-v1',1);
  assert.equal(again.meta.changes,0);
  const result=await (await call(route+'/galleries?usage=1')).json();
  assert.equal(result.allowance.storedPhotos,1);assert.equal(result.allowance.reservedPhotos,99);
 });
 await t.test('real proof upload refuses shared-byte overflow; evaluation cannot create team or purchase requests',async()=>{
  await exec(db,'DELETE FROM photo_proof_reservations');
  await exec(db,'INSERT INTO photo_proof_reservations(storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size) VALUES(?,?,?,?,?,?,?)','filled',sid,gallery.id,'held',owner,'owner-evaluation-v1',999999999);
  // Actual one-pixel RGB PNG: synthetic bytes, no real photographs.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC','base64');
  const endpoint=base+route+'/galleries/'+gallery.id+'/proofs/example-a';
  const upload=()=>production.fetch(new Request(endpoint,{method:'PUT',headers:{cookie:'owner',origin:base,'content-type':'image/png'},body:png}),env);
  const denied=await upload();assert.equal(denied.status,507,await denied.clone().text());
  await exec(db,'DELETE FROM photo_proof_reservations');
  const uploaded=await upload();assert.equal(uploaded.status,201,await uploaded.clone().text());
  assert.equal((await evalProofs.list()).objects.length,1);assert.equal((await proofs.list()).objects.length,0);
  assert.equal((await call('/api/team/studios',{name:'Not allowed'})).status,404);
  assert.equal((await call('/api/studio-requests',{name:'Not allowed'})).status,404);
  const falseToken='ps1_'+('f'.repeat(64));
  const pass=await call(route+'/galleries/'+gallery.id+'/grants',{version:1,role:'family',expiresInHours:1});
  assert.equal(pass.status,201);const grantResult=await pass.json();const token=grantResult.token;assert.equal(grantResult.reviewPath,'/review/?evaluation=1#review='+token);
  const review=async(cookie,bearer)=>production.fetch(new Request(base+'/api/review/?evaluation=1',{headers:{cookie,authorization:'Bearer '+bearer}}),env);
  assert.equal((await review('owner',token)).status,200);
  assert.equal((await review('other',token)).status,404);
  assert.equal((await review('owner',falseToken)).status,404);
  const old=await production.fetch(new Request(base+'/api/review?evaluation=1',{headers:{cookie:'owner',authorization:'Bearer '+token}}),env);
  assert.equal(old.status,404); // unslashed marked request is not a supported trial API URL

  assert.equal((await call('/review/?evaluation=1')).status,200);
  assert.equal((await call('/review/?evaluation=1',null,'other')).status,404);
  assert.equal((await call('/review/client.js')).status,200);
  assert.equal((await call('/review/client.js',null,'other')).status,404);
  assert.equal((await call('/review/?evaluation=1&evaluation=1')).status,404);
  const disabled={...env,STUDIO_EVALUATION_REVIEW_ONLY:'disabled'};
  assert.equal((await (await call('/api/session',null,'owner',disabled)).json()).evaluation.privateReview,false);
  assert.equal((await call('/review/?evaluation=1',null,'owner',disabled)).status,404);
  assert.equal((await call(route+'/galleries/'+gallery.id+'/grants',{version:1,role:'family',expiresInHours:1},'owner',disabled)).status,404);


 });
 await t.test('combined shared album reservation and trial photo cap, paid album bucket never inherited',async()=>{
   const capability=await (await call('/desk/album-capabilities')).json();
   assert.deepEqual(capability,{albumEditor:true,albumReview:false});
   assert.equal((await call('/desk/album/')).status,200);
   const pass=await call(route+'/galleries/'+gallery.id+'/grants',{version:1,role:'couple',expiresInHours:1});
   assert.equal(pass.status,201);const grantResult=await pass.json();const token=grantResult.token;assert.equal(grantResult.reviewPath,'/review/?evaluation=1#review='+token);
   const review=(path,data,method)=>production.fetch(new Request(base+path+'?evaluation=1',{method,headers:{cookie:'owner',authorization:'Bearer '+token,origin:base,'content-type':'application/json'},body:JSON.stringify(data)}),env);
   assert.equal((await review('/api/review/picks',{expectedEdition:0,selectedAssetIds:['example-a']},'PUT')).status,200);
   assert.equal((await review('/api/review/approve',{expectedEdition:1},'POST')).status,201);
   const used=(await db.prepare('SELECT bytes_used FROM photo_studio_shared_storage WHERE studio_id=?').bind(sid).first()).bytes_used;
   const spare=1e9-used;
   await exec(db,'INSERT INTO photo_album_reservations(storage_key,studio_id,gallery_id,version,actor,offer_version,byte_size,digest) VALUES(?,?,?,?,?,?,?,?)','synthetic-inflight',sid,gallery.id,1,owner,'owner-evaluation-v1',spare,'a'.repeat(64));
   const result=await (await call(route+'/galleries?usage=1')).json();
   assert.equal(result.allowance.storedPhotos,2);assert.equal(result.allowance.reservedPhotos,0);
   assert.equal(result.allowance.reservedBytes,spare);
   await assert.rejects(exec(db,'INSERT INTO photo_proof_reservations(storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size) VALUES(?,?,?,?,?,?,?)','shared-full',sid,gallery.id,'asset-extra',owner,'owner-evaluation-v1',1),/Shared proof storage allowance exhausted/);
   assert.equal((await env.ALBUM_FILES.list()).objects.length,0);
   await exec(db,'DELETE FROM photo_album_reservations WHERE storage_key=?','synthetic-inflight');
 });
 await t.test('statement-time lapse removes evaluation coverage without a cron',async()=>{
  const second='eval-studio-expiry',stamp=Math.floor(Date.now()/1000);
  await exec(expiry,'INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',second,'Expiry fixture','owner-evaluation:'+second,other,'approved-fixture',new Date().toISOString());
  await exec(expiry,'INSERT INTO photo_evaluation_grants(studio_id,owner_subject,granted_by,issued_at,expires_at,max_bytes,max_photos) VALUES(?,?,?,?,?,?,?)',second,other,'approved-fixture',stamp-604797,stamp+3,1e9,100);
  const e={...env,STUDIO_EVALUATION_SUBJECT:other,EVALUATION_STUDIO_DB:expiry};
  assert.equal((await (await call('/api/session',null,'other',e)).json()).studios[0].id,second);
  while(Math.floor(Date.now()/1000)<stamp+3)await new Promise(r=>setTimeout(r,50));
  const expired=await (await call('/api/session',null,'other',e)).json();assert.equal(expired.studios.length,0);
  assert.equal((await call('/api/studios/'+second+'/clients',{name:'No'},'other',e)).status,404);
 });
 await t.test('tampered multi-grant database with actual B review token cannot disclose to A',async()=>{
  const timestamp=new Date().toISOString(), n=Math.floor(Date.now()/1000),one='corrupt-a',two='corrupt-b';
  // Artificially bypass both migration fences ONLY in the isolated tamper fixture.
  await corrupt.prepare('DROP TRIGGER evaluation_studio_reference').run();
  await corrupt.prepare('DROP TRIGGER evaluation_grant_valid').run();
  for(const [id,user] of [[one,owner],[two,other]]){
   await exec(corrupt,'INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',id,'Synthetic '+id,'owner-evaluation:'+id,user,'fixture',timestamp);
   await exec(corrupt,'INSERT INTO photo_evaluation_grants(studio_id,owner_subject,granted_by,issued_at,expires_at,max_bytes,max_photos) VALUES(?,?,?,?,?,?,?)',id,user,'fixture',n,n+604800,1e9,100);
  }
  await exec(corrupt,'INSERT INTO photo_clients VALUES(?,?,?,?)','b-client',two,'B private client',timestamp);
  await exec(corrupt,'INSERT INTO photo_projects VALUES(?,?,?,?,?)','b-project',two,'b-client','B private project',timestamp);
  await exec(corrupt,'INSERT INTO photo_galleries VALUES(?,?,?,?,?)','b-gallery',two,'b-project','B private gallery',timestamp);
  await exec(corrupt,'INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',two,'b-gallery',1,'[{"assetId":"b-photo","fileName":"b.png"}]',other,timestamp);
  const pass='ps1_'+('ab'.repeat(32));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pass))),x=>x.toString(16).padStart(2,'0')).join('');
  await exec(corrupt,'INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at) VALUES(?,?,?,?,?,?,?,?)','b-pass',digest,two,'b-gallery',1,'family',other,n+3600);
  assert.equal(await count(corrupt,'photo_studio_memberships'),2);
  const response=await production.fetch(new Request(base+'/api/review/?evaluation=1',{headers:{cookie:'owner',authorization:'Bearer '+pass}}),{...env,EVALUATION_STUDIO_DB:corrupt});
  assert.equal(response.status,503);
  assert.doesNotMatch(await response.text(),/B private/);
  assert.equal((await (await call('/api/session',null,'other')).json()).studios.length,0);
  assert.equal(await count(paid,'photo_studios'),0);
 });
 await t.test('shared migration is required only for evaluation and ordinary paid allowance works without it',async()=>{
  const view=(await db.prepare("SELECT sql FROM sqlite_schema WHERE name='photo_studio_shared_storage'").first()).sql;
  await db.prepare('DROP VIEW photo_studio_shared_storage').run();
  assert.equal((await call('/api/session')).status,503);
  await db.prepare(view).run();
  assert.equal((await call('/api/session')).status,200);
  const tstamp=Math.floor(Date.now()/1000),pid='legacy-paid-fixture',powner='paid-fixture';
  await exec(paid,'INSERT INTO photo_verified_purchases VALUES(?,?,1)','fixture-only-purchase',powner);
  await exec(paid,'INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',pid,'Fictional paid studio','fixture-only-purchase',powner,'fixture',new Date().toISOString());
  await exec(paid,'UPDATE photo_owner_activations SET generation=1,issued_by=?,issued_at=?,expires_at=?,used_at=? WHERE studio_id=?','fixture',tstamp,tstamp+86400,tstamp,pid);
  await exec(paid,'INSERT INTO photo_proof_allowances(studio_id,offer_version,max_bytes,expires_at) VALUES(?,?,?,?)',pid,'fixture-legacy-plan',500000,tstamp+3600);
  const old=await call('/api/studios/'+pid+'/galleries?usage=1',null,'paid');
  assert.equal(old.status,200,await old.clone().text());
  assert.equal((await old.json()).allowance.limitBytes,500000);
  assert.equal(await paid.prepare("SELECT name FROM sqlite_schema WHERE name='photo_studio_shared_storage'").first(),null);
  const paidBase='/api/studios/'+pid;
  const pc=await (await call(paidBase+'/clients',{name:'Synthetic paid client'},'paid')).json();
  const pp=await (await call(paidBase+'/projects',{name:'Paid project',clientId:pc.id},'paid')).json();
  const pg=await (await call(paidBase+'/galleries',{name:'Paid gallery',projectId:pp.id},'paid')).json();
  assert.equal((await call(paidBase+'/galleries/'+pg.id+'/revisions',{expectedVersion:0,items:[{assetId:'p-fixture',fileName:'p.png'}]},'paid')).status,201);
  const pass=await (await call(paidBase+'/galleries/'+pg.id+'/grants',{version:1,role:'family',expiresInHours:1},'paid')).json();
  assert.match(pass.token,/^ps1_/);
  const recipient=(query,e)=>production.fetch(new Request(base+'/api/review'+query,{headers:{authorization:'Bearer '+pass.token}}),e);
  const denied=await recipient('',env);assert.equal(denied.status,404);
  const oldMode={...env,STUDIO_EVALUATION_REVIEW_ONLY:'disabled'};
  assert.equal((await recipient('',oldMode)).status,200);
  assert.equal((await recipient('?evaluation=1',oldMode)).status,404);
 });
 await t.test('revocation denies normal UI APIs and cannot be reactivated',async()=>{
  await exec(db,'UPDATE photo_evaluation_grants SET revoked_at=unixepoch() WHERE studio_id=?',sid);
  assert.equal(await count(db,'photo_studio_memberships'),0);
  assert.equal((await call(route+'/clients')).status,404);
  assert.equal((await call(route+'/clients',{name:'Denied'})).status,404);
  await assert.rejects(exec(db,'UPDATE photo_evaluation_grants SET revoked_at=NULL WHERE studio_id=?',sid),/cannot be rewritten/);
  assert.equal(await count(db,'photo_clients'),1);
 });
});
