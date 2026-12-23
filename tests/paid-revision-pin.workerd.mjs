import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {emptyInvitation} from '../workers/shared/invitations.mjs';

// Local synthetic DB inconsistency, not a claim that a customer can create this record.
test('paid publication keeps the old guest bytes when the queued revision names a different supported design',async()=>{
 const app='app',delivery='delivery',deny='deny';const egress=[];
 const compiled=await build({stdin:{contents:`
  import app from './workers/application/index.mjs';
  export default {async fetch(_req,env){const tasks=[];await app.scheduled({},env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);return new Response('tick');}}
 `,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const date='2026-12-01';
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:app,compatibilityDate:date,compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings:{APP_ENV:'development',AUTH_EMAIL_MODE:'capture'},d1Databases:{DB:'db'},r2Buckets:{PUBLISHED_HTML:'live'},outboundService:deny},
  {name:delivery,compatibilityDate:date,modules:[{type:'ESModule',path:'guest.mjs',contents:await fs.readFile('workers/delivery/index.mjs','utf8')}],r2Buckets:{PUBLISHED_HTML:'live'},outboundService:deny},
  {name:deny,compatibilityDate:date,modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',serviceBindings:{DENY(req){egress.push(new URL(req.url).origin);return new Response(null,{status:502});}}}
 ]}));
 try{
  const db=await mf.getD1Database('DB',app);
  for(const name of (await fs.readdir('workers/application/migrations')).sort()){
   const sql=(await fs.readFile('workers/application/migrations/'+name,'utf8')).replace(/^\s*--.*$/gm,'');
   await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const application=await mf.getWorker(app),guest=await mf.getWorker(delivery),bucket=await mf.getR2Bucket('PUBLISHED_HTML',app);
  const execute=(sql,...args)=>db.prepare(sql).bind(...args).run();
  const tick=()=>application.fetch('https://app.localhost/tick');
  const url='https://delivery.localhost/i/fixture-guest-design/';
  const pins={schema:1,renderer:1,template:1};
  const snap=(design,title)=>JSON.stringify({...emptyInvitation(design),title,_versions:pins});
  await execute('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,0,0)','i','fictional-owner','fixture-guest-design','naadu','{}');
  await execute('INSERT INTO revisions VALUES (?,?,?,?,0)','rev-a','i',1,snap('naadu','Old paid Naadu'));
  await execute("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES ('o','i','rev-a',100,'INR','cashfree_sandbox','fixture-key','paid',0,1000)");
  await execute("INSERT INTO entitlements VALUES ('i','o',0)");
  const queue=(n,id)=>execute("INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,next_attempt_at,created_at) VALUES ('i',?,?,?,'live',0,0)",n,'synthetic-'+n,id);
  await queue(1,'rev-a');assert.equal((await tick()).status,200);
  const a=await guest.fetch(url);assert.equal(a.status,200);const body=await a.text(),etag=a.headers.get('etag');assert.ok(etag);assert.match(body,/Old paid Naadu/);
  const objects=async()=>(await bucket.list()).objects.map(o=>o.key);
  const before=await objects();
  await execute('INSERT INTO revisions VALUES (?,?,?,?,0)','rev-b','i',2,snap('woodland-birthday','Wrong supported design'));
  await queue(2,'rev-b');assert.equal((await tick()).status,200);
  const b=await guest.fetch(url);assert.equal(b.status,200);assert.equal(b.headers.get('etag'),etag);assert.equal(await b.text(),body);
  assert.deepEqual(await objects(),before);
  assert.equal(await db.prepare("SELECT work_state FROM publication_jobs WHERE generation=2").first('work_state'),'retry');
  assert.equal(await db.prepare("SELECT revision_id FROM publication_live WHERE invitation_id='i'").first('revision_id'),'rev-a');
  assert.deepEqual(egress,[]);
 }finally{await mf.dispose();}
});
