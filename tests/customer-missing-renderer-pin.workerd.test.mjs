import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {emptyInvitation,renderInvitationHtml,getInvitationAssetIds} from '../workers/shared/invitations.mjs';
import {readPinnedPaidDraft} from '../workers/application/pinned-revision.mjs';
import {runPublicationJobs,liveKey} from '../workers/application/publication.mjs';

// Inert synthetic metadata only in disposable native D1/R2 (same fixture
// approach as paid-revision-pin.workerd.mjs). No auth, actual order/capture,
// grant action, provider, media, scheduled maintenance or hosted publication.
test('AT-A09 incompatible same-design renderer pin cannot replace prior valid local guest bytes on retry',{timeout:120000},async t=>{
 const holder='fixture-metadata',delivery='fixture-delivery',deny='fixture-deny',egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:holder,compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(){ return new Response(null,{status:404}); } }',
   d1Databases:{DB:'fixture-db'},r2Buckets:{PUBLISHED_HTML:'fixture-live'},outboundService:deny},
  {name:delivery,compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await fs.readFile('workers/delivery/index.mjs','utf8')}],
   r2Buckets:{PUBLISHED_HTML:'fixture-live'},outboundService:deny},
  {name:deny,compatibilityDate:'2026-12-10',modules:true,script:'export default { fetch(req,env){return env.DENY.fetch(req)} }',
   serviceBindings:{DENY(req){egress.push(new URL(req.url).origin);return new Response(null,{status:502})}}}
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const db=await mf.getD1Database('DB',holder),bucket=await mf.getR2Bucket('PUBLISHED_HTML',holder),guest=await mf.getWorker(delivery);
 const env={DB:db,PUBLISHED_HTML:bucket};
 for(const name of (await fs.readdir('workers/application/migrations')).sort()){
  const sql=(await fs.readFile('workers/application/migrations/'+name,'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const exec=(sql,...args)=>db.prepare(sql).bind(...args).run();
 const one=(sql,...args)=>db.prepare(sql).bind(...args).first();
 const all=async(sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
 const invitation='fictional-renderer-invitation',owner='fictional-renderer-owner',pub='fixture-unsupported-renderer';
 const valid={...emptyInvitation('naadu'),title:'Fictional last valid Naadu',_versions:{schema:1,template:1,renderer:1}};
 const invalid={...structuredClone(valid),title:'Fictional unavailable renderer candidate',_versions:{schema:1,template:1,renderer:999}};
 assert.equal(valid.templateId,invalid.templateId);assert.equal(valid._versions.schema,invalid._versions.schema);assert.equal(valid._versions.template,invalid._versions.template);
 await exec('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,0,0)',invitation,owner,pub,'naadu',JSON.stringify(valid));
 await exec('INSERT INTO revisions VALUES (?,?,?,?,0)','rev-a',invitation,1,JSON.stringify(valid));
 // Pre-recorded inert synthetic metadata required only for existing processor
 // eligibility. Do not call any authority, purchase, capture or grant API.
 await exec("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES (?,?,?,100,'INR','cashfree_sandbox','fictional-key','paid',0,1000)",'fixture-order',invitation,'rev-a');
 await exec('INSERT INTO entitlements VALUES (?,?,0)',invitation,'fixture-order');
 const finances=async()=>({orders:await all('SELECT * FROM payment_orders'),rights:await all('SELECT * FROM entitlements'),captures:await all('SELECT * FROM payment_captures')});
 const beforeFinances=await finances();assert.equal(beforeFinances.orders.length,1);assert.equal(beforeFinances.rights.length,1);assert.equal(beforeFinances.captures.length,0);
 const enqueue=(n,id)=>exec("INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,next_attempt_at,created_at) VALUES (?,?,?,?,'live',0,0)",invitation,n,'fixture-'+n,id);
 const attempts=[],rendered=[],rejected=[];
 // Exact production pin-reader followed by exact shared renderer for
 // text-only input, matching the ordinary no-media render path. Observe the
 // genuine incompatible-pin exception then rethrow it to the actual processor.
 const render=async args=>{
  attempts.push(args.revisionId);
  let draft;
  try{draft=await readPinnedPaidDraft(env,args);}
  catch(error){rejected.push({revisionId:args.revisionId,code:error.code,status:error.status});throw error;}
  assert.deepEqual(getInvitationAssetIds(draft),[]);
  rendered.push(args.revisionId);
  return renderInvitationHtml(draft,{mediaUrl:()=>{throw Error('fixture refuses media')}});
 };
 const process=()=>runPublicationJobs(env,{render,limit:1});
 const url='https://delivery.localhost/i/'+pub+'/';
 const getGuest=async(method='GET',headers={})=>guest.fetch(url,{method,headers});
 const observation=()=>one('SELECT * FROM publication_live WHERE invitation_id=?',invitation);
 const objects=async()=>{
  const listing=await bucket.list();assert.equal(listing.truncated,false);
  const rows=[];
  for(const x of listing.objects.sort((a,b)=>a.key.localeCompare(b.key))){
   const h=await bucket.get(x.key);rows.push({key:h.key,etag:h.etag,size:h.size,customMetadata:h.customMetadata,httpMetadata:h.httpMetadata,html:await h.text()});
  }
  return rows;
 };
 await enqueue(1,'rev-a');assert.deepEqual(await process(),{done:1});
 const a=await getGuest();assert.equal(a.status,200);
 const bytes=await a.text(),etag=a.headers.get('etag');assert.ok(etag);
 assert.ok(bytes.includes(valid.title));assert.ok(!bytes.includes(invalid.title));
 const before=await observation();assert.equal(before.public_id,pub);assert.equal(before.generation,1);assert.equal(before.revision_id,'rev-a');
 const beforeObjects=await objects();assert.equal(beforeObjects.length,2);
 const live=await bucket.head(liveKey(pub));assert.equal(live.customMetadata.generation,'1');assert.equal(live.customMetadata.revisionId,'rev-a');
 assert.deepEqual(attempts,['rev-a']);assert.deepEqual(rendered,['rev-a']);assert.deepEqual(rejected,[]);
 assert.deepEqual(await finances(),beforeFinances);
 // Same known design/schema/template, unavailable renderer only. Seed
 // synthetic incompatible revision directly: no claim customer can make it.
 await exec('INSERT INTO revisions VALUES (?,?,?,?,0)','rev-b',invitation,2,JSON.stringify(invalid));
 await enqueue(2,'rev-b');
 const job=()=>one('SELECT * FROM publication_jobs WHERE invitation_id=? AND generation=2',invitation);
 const assertPreserved=async()=>{
  const response=await getGuest();assert.equal(response.status,200);assert.equal(response.headers.get('etag'),etag);assert.equal(await response.text(),bytes);
  const head=await getGuest('HEAD');assert.equal(head.status,200);assert.equal(head.headers.get('etag'),etag);
  const conditional=await getGuest('GET',{'If-None-Match':etag});assert.equal(conditional.status,304);
  assert.deepEqual(await observation(),before);assert.deepEqual(await objects(),beforeObjects);
  assert.deepEqual(await finances(),beforeFinances);
  assert.equal((await one('SELECT count(*) AS n FROM publication_live')).n,1);
  assert.equal((await one('SELECT count(*) AS n FROM publication_jobs')).n,2);
  assert.deepEqual(await all('PRAGMA foreign_key_check'),[]);
 };
 assert.deepEqual(await process(),{retry:1});
 const first=await job();
 assert.equal(first.work_state,'retry');assert.equal(first.attempts,1);assert.equal(first.last_error,'publication-infrastructure-error');
 assert.equal(first.revision_id,'rev-b');assert.ok(first.next_attempt_at>0);assert.equal(first.lease_id,null);
 await assertPreserved();
 // Test-only advance of the existing due job timestamp in disposable DB;
 // no production timer or new job. Reuse same immutable incompatible snapshot.
 await exec('UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=2 AND work_state=\'retry\'',invitation);
 assert.deepEqual(await process(),{retry:1});
 const second=await job();
 assert.equal(second.work_state,'retry');assert.equal(second.attempts,2);assert.equal(second.last_error,'publication-infrastructure-error');
 assert.equal(second.revision_id,first.revision_id);assert.equal(second.request_key,first.request_key);
 assert.equal(second.lease_id,null);assert.ok(second.next_attempt_at>0);
 assert.deepEqual(attempts,['rev-a','rev-b','rev-b']);assert.deepEqual(rendered,['rev-a']);
 assert.deepEqual(rejected,Array(2).fill({revisionId:'rev-b',code:'revision_requires_compatible_renderer',status:409}));
 assert.equal((await one('SELECT snapshot FROM revisions WHERE id=?','rev-b')).snapshot,JSON.stringify(invalid));
 await assertPreserved();assert.deepEqual(egress,[]);
 t.diagnostic('Actual local pin reader rejected same-design renderer999 twice; existing processor retry preserved exact prior live/history bytes and ETag, no fallback render or new financial metadata.');
});
