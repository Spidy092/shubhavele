import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {copy} from '../src/lib/guestbook/locales.mjs';

const origin='https://localhost:8788',project=fileURLToPath(new URL('..',import.meta.url));
const dist=resolve(process.env.CUSTOMER_GUESTBOOK_STATIC_DIST||'dist');
const {text}=copy('en'),policyRef='fiction',consent='Fixture only';
// Existing #184 synthetic native application wrapper, restricted here to the
// owner route only. Ordinary product Worker source and guest routes untouched.
const entry=`
import app from './workers/application/index.mjs';
import {getIdentity} from './workers/application/auth.mjs';
import {routeGuestbook} from './workers/application/guestbook/routes.mjs';
export default {fetch(r,env,ctx){
 const pathname=new URL(r.url).pathname;
 if(/^\\/api\\/invitations\\/[\\w-]+\\/guestbook$/.test(pathname)){
  if(env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEST_CUSTOMER_GUESTBOOK_OWNER!=='local-v1'||new URL(r.url).origin!==env.APP_ORIGIN)
   return new Response(null,{status:404});
  return routeGuestbook(r,env.DB,'owner',{
   mode:'local-rehearsal',origin:env.APP_ORIGIN,ref:'fiction',consent:'Fixture only',max:180,page:10,bytes:2048,ttl:3600000,
   ready:()=>true,admit:()=>false,identity:req=>getIdentity(req,env),
   // All synthetic accounts own their own invitation directly. The unchanged
   // service still checks verified session owner and exact context header.
   direct:()=>true,delivery:()=>false
  });
 }
 return app.fetch(r,env,ctx);
}};
`;
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await readFile(resolve(project,path),'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};

test('compiled ordinary owner guestbook: selected invitation moderation, current scope and account invalidation',{timeout:120000},async t=>{
 // Optional separate exact ordinary/default-off build readback. The controller
 // verifier can pin this to its independently compiled default artifact.
 if(process.env.CUSTOMER_GUESTBOOK_DEFAULT_STATIC_DIST){
  const off=await readFile(resolve(process.env.CUSTOMER_GUESTBOOK_DEFAULT_STATIC_DIST,'app/index.html'),'utf8');
  assert.doesNotMatch(off,/id=["']customer-guestbook-owner["']/);
 }
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_CUSTOMER_GUESTBOOK_OWNER:'local-v1',
  AUTH_EMAIL_MODE:'capture',AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:entry,resolveDir:project},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502});}}}
 ]}));t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[]);});
 const app=await runtime.getWorker('app'),db=await runtime.getD1Database('DB','app'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql'])await ddl(db,'workers/application/migrations/'+name);
 await ddl(db,'workers/application/optional-migrations/guestbook/0001.sql');
 const native=(path,{cookie,method='GET',data,owner}={})=>app.fetch(origin+path,{method,redirect:'manual',headers:{
  ...(cookie?{cookie}:{}),...(owner?{'x-invitation-context':encodeURIComponent(owner)}:{}),...(data?{origin,'content-type':'application/json'}:{})},
  ...(data?{body:JSON.stringify(data)}:{})});
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 async function account(label){
  const email=label+'@example.invalid',password='Fictional local passphrase '+randomBytes(12).toString('hex');
  const reg=await json(await native('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+label,email,password}}),200);
  const mails=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  const mail=(await Promise.all(mails.results.map(r=>readAuthEmail(bindings,r)))).find(x=>x.email===email);assert.ok(mail);
  const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  const signed=await native('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
  const user=(await json(await native('/api/auth/get-session',{cookie}),200)).user;assert.equal(user.id,reg.user.id);assert.equal(user.emailVerified,true);
  return {id:user.id,cookie};
 }
 const a=await account('guestbook-owner-a'),b=await account('guestbook-owner-b');
 async function invitation(who,title){
  const created=await json(await native('/api/invitations',{cookie:who.cookie,owner:who.id,method:'POST',data:{templateId:'naadu'}}),201);
  const path='/api/invitations/'+created.id;
  const saved=await json(await native(path,{cookie:who.cookie,owner:who.id,method:'PUT',data:{version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}}}),200);
  const prior=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(prior.owner_id,who.id);
  const revision='fiction',now=Date.now(),expiry=now+3600000,html='<!doctype html><html><p>Fictional local live fixture</p></html>';
  // Same intentionally inert #184 synthetic publication fixture; not a
  // paid entitlement, production artifact or actual guest delivery.
  await bucket.put('live/'+prior.public_id+'/index.html',html,{customMetadata:{publicId:prior.public_id,kind:'live',generation:'1',revisionId:revision,expiresAt:String(expiry),sha256:createHash('sha256').update(html).digest('hex')}});
  await db.prepare("INSERT INTO publication_live VALUES(?,?,1,?,'live',?,?)").bind(created.id,prior.public_id,revision,expiry,now).run();
  const endpoint=path+'/guestbook';
  // Explicit existing owner action, isolated setup current ref and scope.
  assert.equal((await native(endpoint,{cookie:who.cookie,owner:who.id,method:'POST',data:{enabled:true,generation:1,version:0,key:crypto.randomUUID()}})).status,200);
  const book=await db.prepare('SELECT * FROM gb_books WHERE site=?').bind(created.id).first();assert.equal(book.owner,who.id);assert.equal(book.generation,1);assert.equal(book.revision,revision);assert.equal(book.policy,policyRef);assert.equal(book.enabled,1);
  return {id:created.id,title,owner:who.id,revision,saved,endpoint};
 }
 const first=await invitation(a,'Fictional A first invitation'),second=await invitation(a,'Fictional A second invitation'),other=await invitation(b,'Fictional B invitation');
 // Pre-consented fictional messages as existing local fixtures, no public
 // composer route or actual consent claim; #443 already tests consent submit.
 async function seed(site,body,{policy=policyRef}={}){
  const id=crypto.randomUUID(),now=Date.now();
  await db.prepare(`INSERT INTO gb_messages(site,owner,generation,revision,policy,id,request,body,created,expires,updated,action)
    VALUES (?,?,1,?,?,?,?,?,?,?,?,?)`).bind(site.id,site.owner,site.revision,policy,id,crypto.randomUUID(),body,now,now+3600000,now,crypto.randomUUID()).run();
  return {id,body,site:site.id};
 }
 const approveWish=await seed(first,'Fictional wish for approval'),rejectWish=await seed(first,'Fictional wish for rejection');
 const obsolete=await seed(first,'Fictional obsolete policy wish',{policy:'fiction-old'});
 const secondWish=await seed(second,'Fictional other selected invitation wish'),otherWish=await seed(other,'Fictional B private wish');
 const row=async m=>db.prepare('SELECT id,site,state,version,body,policy FROM gb_messages WHERE id=?').bind(m.id).first();
 const books=async()=> (await db.prepare('SELECT * FROM gb_books ORDER BY site').all()).results;
 const messages=async()=> (await db.prepare('SELECT id,site,state,version,body,policy FROM gb_messages ORDER BY seq').all()).results;
 const events=async()=> (await db.prepare('SELECT site,message,actor,prior,state FROM gb_events ORDER BY seq').all()).results;
 const untouchedBooks=await books(),untouched=[await row(obsolete),await row(secondWish),await row(otherWish)];
 const baselineEvents=await events();
 // Navigation through the actual compiled Customer shell, no substitute mount.
 const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});t.after(()=>context.close());
 async function useCookie(who){
  await context.clearCookies();
  if(who){const at=who.cookie.indexOf('=');await context.addCookies([{name:who.cookie.slice(0,at),value:who.cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);}
 }
 await useCookie(a);
 const page=await context.newPage(),reads=[],posts=[],unexpected=[],errors=[];let held=null,forced401=false,forcePublication401=false;
 const firstPublication={started:defer(),release:defer()};let holdFirstPublication=true;t.after(()=>firstPublication.release.resolve());
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
  if(url.origin!==origin){unexpected.push(req.url());return route.abort();}
  if(p.startsWith('/i/')||p.startsWith('/preview/')||p.startsWith('/share-preview/')){unexpected.push(method+' '+p);return route.abort();}
  if(p.startsWith('/api/')){
   const isBook=/^\/api\/invitations\/[^/]+\/guestbook$/.test(p);
   if(method!=='GET'&&!(method==='POST'&&isBook)){unexpected.push(method+' '+p);return route.abort();}
   const headers=await req.allHeaders();
   const isPublication=method==='GET'&&p===`/api/invitations/${first.id}/publication`;
   const response=isBook&&method==='GET'&&forced401?(forced401=false,Response.json({}, {status:401})):isPublication&&forcePublication401?(forcePublication401=false,Response.json({}, {status:401})):await app.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   const bytes=Buffer.from(await response.arrayBuffer());
   if(isPublication&&holdFirstPublication){holdFirstPublication=false;assert.equal(response.status,200);assert.equal(JSON.parse(bytes.toString('utf8')).state,'live');firstPublication.started.resolve();await firstPublication.release.promise;}
   if(isBook){
    const data=JSON.parse(bytes.toString('utf8')),record={p,owner:headers['x-invitation-context'],status:response.status,...(method==='POST'?{data:req.postDataJSON()}:{data})};
    if(method==='POST')posts.push(record);else reads.push(record);
    if(method==='GET'&&held&&p===held.endpoint){const h=held;held=null;assert.equal(response.status,200);h.started.resolve(record);await h.release.promise;}
   }
   // Exact native return, no fabricated guestbook success DTO.
   try{return await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:bytes});}catch(e){if(!isBook||method!=='GET')throw e;}
   return;
  }
  if(p!=='/app/'&&!/^\/app\/(?:invitation-list-cards\.js|studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
  const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
  try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}catch{return route.abort();}
 });
 const section=page.locator('#customer-guestbook-owner'),content=page.locator('#customer-guestbook-content'),open=page.locator('#customer-guestbook-open');
 const select=async site=>{await page.locator('#invite-list button[data-id="'+site.id+'"]').click();await expect(page.getByLabel('Invitation title')).toHaveValue(site.title);};
 const noBody=async wish=>await expect(content.getByText(wish.body,{exact:true})).toHaveCount(0);
 const closed=async()=>{await expect(content).toHaveText('');};
 const openBook=async(site,wish)=>{
  await expect(section).toBeVisible();await expect(open).toBeVisible();await closed();
  await open.click();
  await expect(content.getByRole('heading',{name:text.title,exact:true})).toBeVisible();
  await expect(content.getByText(site.title,{exact:true})).toBeVisible();
  await expect(content.getByText(policyRef+' · '+consent,{exact:true})).toBeVisible();
  await expect(content.getByText(wish.body,{exact:true})).toBeVisible();
  assert.ok(reads.some(r=>r.p===site.endpoint&&r.owner===encodeURIComponent(site.owner)&&r.status===200));
 };
 await page.goto(origin+'/app/?invitation='+first.id);await expect(page.getByLabel('Invitation title')).toHaveValue(first.title);
 assert.deepEqual(reads,[]);assert.deepEqual(posts,[]);
 await firstPublication.started.promise;
 await openBook(first,approveWish);
 // The held genuine initial publication read does not invalidate the separately
 // authorized guestbook. Observe the real receipt rendered before asserting.
 firstPublication.release.resolve();await expect(page.locator('#publication-status')).toContainText('Hosting ends');
 await expect(content.getByText(approveWish.body,{exact:true})).toBeVisible();
 // An explicit failed publication access read clears the private mounted view;
 // fresh publication receipt restores only a collapsed control, not old data.
 forcePublication401=true;await page.locator('#refresh-publication').click();await closed();await noBody(approveWish);
 await page.locator('#refresh-publication').click();await expect(section).toBeVisible();await openBook(first,approveWish);
 await noBody(obsolete);await noBody(secondWish);await noBody(otherWish);
 const card=wish=>content.getByRole('article').filter({hasText:wish.body});
 await card(approveWish).getByRole('button',{name:text.approve,exact:true}).click();await expect(content.getByText(text.saved,{exact:true})).toBeVisible();
 await noBody(approveWish);assert.deepEqual(await row(approveWish),{id:approveWish.id,site:first.id,state:'approved',version:2,body:approveWish.body,policy:policyRef});
 page.once('dialog',dialog=>dialog.accept());await card(rejectWish).getByRole('button',{name:text.reject,exact:true}).click();
 await expect(content.getByText(text.empty,{exact:true})).toBeVisible();
 assert.deepEqual(await row(rejectWish),{id:rejectWish.id,site:first.id,state:'rejected',version:2,body:null,policy:policyRef});
 await content.getByRole('button',{name:/^Approved · 1$/}).click();await expect(card(approveWish)).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());await card(approveWish).getByRole('button',{name:text.remove,exact:true}).click();await expect(content.getByText(text.empty,{exact:true})).toBeVisible();
 assert.deepEqual(await row(approveWish),{id:approveWish.id,site:first.id,state:'removed',version:3,body:null,policy:policyRef});
 await content.getByRole('button',{name:text.history,exact:true}).click();await expect(content.getByRole('article')).toHaveCount(2);
 await noBody(approveWish);await noBody(rejectWish);await noBody(obsolete);await noBody(otherWish);await noBody(secondWish);
 assert.deepEqual(posts.map(p=>[p.p,p.owner,p.status,p.data.id,p.data.expected,p.data.state]),[
  [first.endpoint,encodeURIComponent(a.id),200,approveWish.id,1,'approved'],
  [first.endpoint,encodeURIComponent(a.id),200,rejectWish.id,1,'rejected'],
  [first.endpoint,encodeURIComponent(a.id),200,approveWish.id,2,'removed']
 ]);
 assert.deepEqual((await events()).slice(baselineEvents.length),[
  {site:first.id,message:approveWish.id,actor:a.id,prior:'pending',state:'approved'},
  {site:first.id,message:rejectWish.id,actor:a.id,prior:'pending',state:'rejected'},
  {site:first.id,message:approveWish.id,actor:a.id,prior:'approved',state:'removed'}
 ]);
 // Same-account selection switches destroy the old panel and require explicit
 // reopen on the newly verified exact selected invitation.
 await select(second);await closed();await openBook(second,secondWish);await noBody(approveWish);await noBody(otherWish);
 forced401=true;await content.getByRole('button',{name:text.refresh,exact:true}).click();
 await expect(content.getByText(text.unavailable,{exact:true})).toBeVisible();await noBody(secondWish);
 assert.ok(reads.some(r=>r.p===second.endpoint&&r.status===401));
 await content.getByRole('button',{name:text.refresh,exact:true}).click();await expect(content.getByText(secondWish.body,{exact:true})).toBeVisible();
 // Genuine previously authorized A response buffered after native GET. Switch
 // account synchronously; old successful response must not repopulate DOM.
 const h={endpoint:second.endpoint,started:defer(),release:defer()};held=h;t.after(()=>h.release.resolve());
 await content.getByRole('button',{name:text.refresh,exact:true}).click();
 const old=await Promise.race([h.started.promise,new Promise((_,reject)=>{const id=setTimeout(()=>reject(Error('native held guestbook read not reached')),15000);id.unref?.();})]);assert.equal(old.owner,encodeURIComponent(a.id));assert.equal(old.data.items[0].body,secondWish.body);
 await useCookie(b);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('#invite-list button[data-id="'+other.id+'"]')).toBeVisible();
 await closed();await noBody(secondWish);h.release.resolve();
 await select(other);await closed();await openBook(other,otherWish);await noBody(secondWish);await noBody(rejectWish);
 // Native signed-out session observation: clear only isolated browser cookie.
 await useCookie(null);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('#workspace')).toBeHidden();await closed();await noBody(otherWish);
 assert.deepEqual(await books(),untouchedBooks);assert.deepEqual([await row(obsolete),await row(secondWish),await row(otherWish)],untouched);
 assert.equal((await events()).length,baselineEvents.length+3);assert.equal(posts.length,3);
 assert.equal((await messages()).length,5);
 for(const table of ['payment_orders','payment_captures','entitlements','publication_jobs'])assert.equal(await db.prepare('SELECT count(*) n FROM '+table).first('n'),0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Compiled ordinary owner panel local-gated and explicitly mounted; exact current policy and synthetic consented rows, approve/reject/removal and history with no rejected/removed body; same-account selection, forced local 401/recovery, held successful response across actual synthetic session switch, sign-out clear. Three owner moderation writes only; no guest composer/route, real role/payment/production or formal REQ076 acceptance.');
});
