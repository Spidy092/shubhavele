import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {emptyInvitation} from '../workers/shared/invitations.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_PUBLICATION_STATIC_DIST||path.join(root,'dist'));
const invitationId='00000000-0000-4000-8000-000000000031',publicId='fixture-mounted-public-01',revisionId='fixture-revision';
const generation=3,expiresAt=Date.now()+600_000,createdAt=1000,observedAt=2000;
const key='live/'+publicId+'/index.html',publicPath='/i/'+publicId+'/',apiPath='/api/invitations/'+invitationId+'/publication';
const html='<!doctype html>\n<!-- sv:1:'+publicId.replaceAll('-','%2D')+':'+generation+':live:'+revisionId.replaceAll('-','%2D')+':'+expiresAt+' -->\n<html lang="en"><title>Fictional freeze</title><body>Fictional stored invitation.</body></html>';
const bytes=Buffer.from(html),metadata={publicId,generation:String(generation),kind:'live',revisionId,expiresAt:String(expiresAt),sha256:createHash('sha256').update(bytes).digest('hex')};
const tables=['invitations','revisions','publication_jobs','publication_live','payment_orders','payment_captures','entitlements','media','preview_grants','reconciliation_cooldowns'];
const plain=x=>JSON.parse(JSON.stringify(x));

test('actual local App read to Customer browser: uncertain status retains only last-known link while independent Delivery remains unchanged',{timeout:120000},async t=>{
 let worker,origin,runtime,browser,setup=true;
 const contexts=[],outbound=[],outside=[],unexpected=[],pageErrors=[],serverErrors=[],nonreads=[];
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(u.pathname.startsWith('/api/')){
    if(!['GET','HEAD'].includes(req.method)){
     if(!setup||u.pathname!=='/api/auth/sign-in/email'){nonreads.push(req.method+' '+u.pathname);res.writeHead(405);res.end();return;}
    }
    const chunks=[];for await(const c of req)chunks.push(c);
    const r=await worker.fetch(u.href,{method:req.method,headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)}),redirect:'manual'});
    const h=Object.fromEntries(r.headers);delete h['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)h['set-cookie']=cookies;
    res.writeHead(r.status,h);res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   const file=path.resolve(dist,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
   if(!file.startsWith(dist+path.sep)||!types[path.extname(file)]||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return;}
   const data=await fs.readFile(file);res.writeHead(200,{'content-type':types[path.extname(file)],'cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:data);
  }catch(e){serverErrors.push(e.message);res.writeHead(404);res.end();}
 });
 t.after(async()=>{
  const failures=[],cleanup=async action=>{try{await action();}catch(e){failures.push(e);}};
  for(const ctx of contexts)await cleanup(()=>ctx.close());
  if(browser)await cleanup(()=>browser.close());
  if(server.listening)await cleanup(()=>new Promise((resolve,reject)=>{server.closeAllConnections();server.close(e=>e?reject(e):resolve());}));
  if(runtime)await cleanup(()=>runtime.dispose());
  await cleanup(()=>assert.deepEqual({outbound,outside,unexpected,pageErrors,serverErrors,nonreads},{outbound:[],outside:[],unexpected:[],pageErrors:[],serverErrors:[],nonreads:[]}));
  if(failures.length)throw new AggregateError(failures,'Local read fixture cleanup');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"import {createApp} from './workers/application/index.mjs';export default createApp();",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:'mounted-db'},r2Buckets:{DRAFTS:'mounted-drafts',PUBLISHED_HTML:'mounted-live',PUBLIC_ASSETS:'mounted-assets'},bindings,outboundService:'deny'},
  {name:'delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await fs.readFile(path.join(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'mounted-live'},outboundService:'deny'},
  {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 worker=await runtime.getWorker('app');const guest=await runtime.getWorker('delivery'),db=await runtime.getD1Database('DB','app'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const email='mounted-read-owner@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
 const signup=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Customer',email,password})});assert.equal(signup.status,200);await signup.body?.cancel();
 const captured=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(captured.email,email);
 assert.equal(new URL(captured.url).origin,origin);
 const verification=await worker.fetch(captured.url,{redirect:'manual'});assert.ok([302,303].includes(verification.status));await verification.body?.cancel();
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 async function context(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});contexts.push(ctx);
  const login=await ctx.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email,password}});assert.equal(login.status(),200);
  const session=await ctx.request.get(origin+'/api/auth/get-session');assert.equal(session.status(),200);
  const account=(await session.json()).user;assert.ok(account?.id);assert.equal(account.emailVerified,true);
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/i/')||p.startsWith('/preview/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
   return route.continue();
  });
  const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));
  return {page,owner:account.id};
 }
 const first=await context(),fresh=await context();assert.equal(first.owner,fresh.owner);
 const draft={...emptyInvitation('naadu'),title:'Fictional mounted read'};
 await db.batch([
  db.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(invitationId,first.owner,publicId,'naadu',JSON.stringify(draft),1,createdAt,observedAt),
  db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,?)').bind(revisionId,invitationId,1,JSON.stringify(draft),createdAt),
  db.prepare('INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at,finished_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(invitationId,generation,'fixture-request',revisionId,'live',expiresAt,'done',observedAt,createdAt,observedAt),
  db.prepare('INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES (?,?,?,?,?,?,?)').bind(invitationId,publicId,generation,revisionId,'live',expiresAt,observedAt),
 ]);
 await bucket.put(key,html,{customMetadata:metadata,httpMetadata:{contentType:'text/html; charset=utf-8'}});setup=false;
 async function snapshot(){
  const rows=Object.fromEntries(await Promise.all(tables.map(async name=>[name,plain((await db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()).results)])));
  const object=await bucket.get(key);assert.ok(object);const list=await bucket.list();
  return {rows,object:{metadata:plain(object.customMetadata),etag:object.httpEtag,bytes:Buffer.from(await object.arrayBuffer()).toString('hex')},keys:list.objects.map(v=>v.key).sort()};
 }
 const baseline=await snapshot();
 for(const n of ['entitlements','payment_orders','payment_captures'])assert.deepEqual(baseline.rows[n],[]);
 assert.deepEqual(baseline.keys,[key]);
 async function guestRead(){
  const response=await guest.fetch('https://guest.fixture'+publicPath);assert.equal(response.status,200);
  assert.equal(response.headers.get('etag'),baseline.object.etag);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
 }
 const match=r=>new URL(r.url()).pathname===apiPath&&r.request().method()==='GET';
 const elements=page=>({current:page.getByRole('link',{name:'Open permanent invitation'}),last:page.getByRole('link',{name:'Open last known guest link'}),
  copy:page.locator('#publication-link').getByRole('button',{name:'Copy link'}),qr:page.getByRole('link',{name:'Download invitation QR'}),
  publish:page.locator('#publish'),check:page.locator('#refresh-publication'),status:page.locator('#publication-status'),error:page.locator('#studio-error')});
 const known=elements(first.page),unknown=elements(fresh.page);
 await guestRead();
 const initial=first.page.waitForResponse(match);await first.page.goto(origin+'/app/?invitation='+invitationId);
 const receipt=await initial;assert.equal(receipt.status(),200);
 const dto=await receipt.json();assert.equal(dto.state,'live');assert.equal(dto.url,publicPath);assert.equal(dto.entitled,false);assert.equal(dto.qrAvailable,true);
 await expect(known.current).toHaveAttribute('href',origin+publicPath);await expect(known.copy).toBeVisible();await expect(known.qr).toBeVisible();
 // Existing live DTO UI derives display of Republish from the stored link;
 // entitlement is false. No permission claim and never click this control.
 await expect(known.publish).toHaveText('Republish saved changes');await expect(known.publish).toBeVisible();
 await expect(known.last).toHaveCount(0);await expect(known.check).toBeVisible();
 assert.deepEqual(await snapshot(),baseline);

 // Only test setup transition: seed known failure before the next read.
 // No production recovery, publish, payment, grant or mutation endpoint.
 const changed=await db.prepare("UPDATE publication_jobs SET work_state='retry',last_error='recovery-history-missing',finished_at=NULL WHERE invitation_id=? AND generation=? AND work_state='done'").bind(invitationId,generation).run();
 assert.equal(changed.meta.changes,1);
 const uncertainBaseline=await snapshot(),expected=structuredClone(baseline);
 Object.assign(expected.rows.publication_jobs[0],{work_state:'retry',last_error:'recovery-history-missing',finished_at:null});
 assert.deepEqual(uncertainBaseline,expected);
 async function errorReceipt(wait){
  const response=await wait;assert.equal(response.status(),409);assert.deepEqual(await response.json(),{error:'publication-recovery-unverified'});
 }
 const reread=first.page.waitForResponse(match);await known.check.click();await errorReceipt(reread);
 await expect(known.last).toHaveAttribute('href',origin+publicPath);await expect(known.current).toHaveCount(0);
 await expect(known.copy).toHaveCount(0);await expect(known.qr).toHaveCount(0);await expect(known.publish).toBeHidden();
 await expect(known.status).toHaveText('The current publishing status is not confirmed. Check it again before sharing or retrying.');
 await expect(known.error).toHaveText('Publishing status is still unavailable. Check again before sharing or retrying.');
 await expect(known.check).toBeEnabled();
 await guestRead();assert.deepEqual(await snapshot(),uncertainBaseline);

 const freshRead=fresh.page.waitForResponse(match);await fresh.page.goto(origin+'/app/?invitation='+invitationId);await errorReceipt(freshRead);
 await expect(unknown.check).toBeVisible();
 for(const x of [unknown.current,unknown.last,unknown.copy,unknown.qr])await expect(x).toHaveCount(0);
 await expect(unknown.publish).toBeHidden();
 const explicitFresh=fresh.page.waitForResponse(match);await unknown.check.click();await errorReceipt(explicitFresh);
 await expect(unknown.check).toBeEnabled();
 for(const x of [unknown.current,unknown.last,unknown.copy,unknown.qr])await expect(x).toHaveCount(0);
 await expect(unknown.publish).toBeHidden();
 await guestRead();assert.deepEqual(await snapshot(),uncertainBaseline);
 assert.deepEqual({outbound,outside,unexpected,pageErrors,serverErrors,nonreads},{outbound:[],outside:[],unexpected:[],pageErrors:[],serverErrors:[],nonreads:[]});
});
