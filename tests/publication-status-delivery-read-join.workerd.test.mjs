import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {getPublicationStatus,liveKey} from '../workers/application/publication.mjs';

let Miniflare, convertV4MiniflareOptions;
if (process.env.SHUBHAVELE_MINIFLARE_PATH) {
 ({Miniflare,convertV4MiniflareOptions}=await import(pathToFileURL(process.env.SHUBHAVELE_MINIFLARE_PATH).href));
} else {
 try {({Miniflare,convertV4MiniflareOptions}=await import('miniflare'));}
 catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND')throw error;}
}
const source=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const ownerId='fixture-owner',invitationId='fixture-invitation',publicId='fixture-published-read-01',revisionId='fixture-revision';
const generation=3,createdAt=1000,observedAt=2000,expiresAt=Date.now()+600_000;
const key=liveKey(publicId);
const html='<!doctype html>\n<!-- sv:1:'+publicId.replaceAll('-','%2D')+':'+generation+':live:'+revisionId.replaceAll('-','%2D')+':'+expiresAt+' -->\n<html lang="en"><title>Fictional freeze</title><body>Fictional stored invitation.</body></html>';
const bytes=Buffer.from(html),sha256=createHash('sha256').update(bytes).digest('hex');
const metadata={publicId,generation:String(generation),kind:'live',revisionId,expiresAt:String(expiresAt),sha256};
const expected={state:'live',publicId,publicPath:'/i/'+publicId+'/',hostingExpiresAt:expiresAt,liveGeneration:generation,pending:null};
const tables=['invitations','revisions','publication_jobs','publication_live','media','preview_grants','reconciliation_cooldowns'];
const schemas=['0002_invitations.sql','0004_publication.sql'].map(name=>source('../workers/application/migrations/'+name));
const plain=value=>JSON.parse(JSON.stringify(value));

async function fixture(t,uncertain){
 // Disposable local storage, separate fixture instance for each seed state.
 // No Application HTTP route needed: the exact existing owner-status reader
 // receives native local D1 and R2 bindings (SELECT/head only). The existing
 // Delivery Worker runs independently with only the same local R2 binding.
 const options={cf:false,workers:[
  {name:'read-bindings-fixture',compatibilityDate:'2026-12-01',
   modules:[{type:'ESModule',path:'unused.mjs',contents:'export default {fetch(){return new Response(null,{status:404})}}'}],
   d1Databases:{DB:'read-join-db'},r2Buckets:{PUBLISHED_HTML:'read-join-bucket'}},
  {name:'delivery-fixture',compatibilityDate:'2026-12-01',
   modules:[{type:'ESModule',path:'delivery.mjs',contents:source('../workers/delivery/index.mjs')}],
   r2Buckets:{PUBLISHED_HTML:'read-join-bucket'}},
 ]};
 const sh=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 t.after(()=>sh.dispose());
 const db=await sh.getD1Database('DB','read-bindings-fixture');
 const bucket=await sh.getR2Bucket('PUBLISHED_HTML','read-bindings-fixture');
 const guest=await sh.getWorker('delivery-fixture');
 await db.batch(schemas.join('\n').replace(/--[^\n]*/g,'').split(';').filter(v=>v.trim()).map(v=>db.prepare(v)));
 await db.batch([
  db.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
   .bind(invitationId,ownerId,publicId,'naadu',JSON.stringify({title:'Fictional saved draft, not public'}),1,createdAt,observedAt),
  db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,?)')
   .bind(revisionId,invitationId,1,JSON.stringify({title:'Fictional stored invitation'}),createdAt),
  db.prepare('INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at,finished_at,last_error) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
   .bind(invitationId,generation,'fixture-request',revisionId,'live',expiresAt,uncertain?'retry':'done',observedAt,createdAt,uncertain?null:observedAt,uncertain?'recovery-history-missing':null),
  db.prepare('INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES (?,?,?,?,?,?,?)')
   .bind(invitationId,publicId,generation,revisionId,'live',expiresAt,observedAt),
 ]);
 await bucket.put(key,html,{customMetadata:metadata,httpMetadata:{contentType:'text/html; charset=utf-8'}});
 // Seeding ends here. Readers cannot write; snapshot comparison includes
 // original D1 rows, object identity, bytes and all fixture bucket keys.
 async function snapshot(){
  const dbRows=Object.fromEntries(await Promise.all(tables.map(async table=>[table,plain((await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results)])));
  const object=await bucket.get(key);
  assert.ok(object);
  const list=await bucket.list();
  return {dbRows,object:{customMetadata:plain(object.customMetadata),httpEtag:object.httpEtag,
   bytes:Buffer.from(await object.arrayBuffer()).toString('hex')},keys:list.objects.map(v=>v.key).sort()};
 }
 const baseline=await snapshot(),queries=[],heads=[];
 const env={DB:{prepare(sql){
  assert.match(sql.trim(),/^SELECT\b/i);queries.push(sql);
  return {bind(...args){return {first:()=>db.prepare(sql).bind(...args).first()};}};
 }},PUBLISHED_HTML:{async head(name){heads.push(name);assert.equal(name,key);return bucket.head(name);}}};
 const url='https://guest.fixture'+expected.publicPath;
 async function guestRead(){
  const response=await guest.fetch(url);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('etag'),baseline.object.httpEtag);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
 }
 return {baseline,queries,heads,status:actor=>getPublicationStatus(env,{ownerId:actor,invitationId}),
  guestRead,unchanged:async()=>assert.deepEqual(await snapshot(),baseline)};
}

test('local read join: confirmed owner path and unconfirmed recovery preserve independently delivered frozen bytes', {
 skip:!Miniflare&&'Miniflare not installed. See workers/delivery/README.md.',
},async t=>{
 const confirmed=await fixture(t,false),uncertain=await fixture(t,true);
 // Independently seeded stored guest object is identical. No recovery,
 // publication, owner change, or write follows either seed.
 assert.deepEqual(confirmed.baseline.object,uncertain.baseline.object);
 assert.deepEqual(confirmed.baseline.keys,[key]);
 assert.deepEqual(uncertain.baseline.keys,[key]);
 for(const f of [confirmed,uncertain]){
  await f.guestRead();
  await assert.rejects(f.status('fixture-unrelated'),e=>e.code==='invitation-not-found'&&e.status===404);
  assert.equal(f.queries.length,1);
  assert.deepEqual(f.heads,[]);
 }
 assert.deepEqual(await confirmed.status(ownerId),expected);
 await assert.rejects(uncertain.status(ownerId),e=>e.code==='publication-recovery-unverified');
 for(const f of [confirmed,uncertain]){
  assert.deepEqual(f.heads,[key]);
  assert.equal(f.queries.length,3);
  await f.guestRead();
  await f.unchanged();
 }
});
