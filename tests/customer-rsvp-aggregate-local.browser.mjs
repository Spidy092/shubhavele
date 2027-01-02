import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {emptyInvitation} from '../workers/shared/invitations.mjs';
import {currentTemplatePins} from '../workers/application/template-version.mjs';

// Disposable exact ordinary native schema and real verified fictional sessions.
// Already-recorded inert publication/financial/RSVP metadata only. No job,
// guest response API, publication, capture, consent collection or provider.
const origin='https://localhost:8788',owner='fictional-aggregate-owner',other='fictional-aggregate-other';
const missing={state:'unavailable',visits:'off'};
const zero={submittedHouseholds:0,attendingHouseholds:0,declinedHouseholds:0,cancelledHouseholds:0,attendingHeadcount:0,reservedHeadcount:0};
const totals={submittedHouseholds:4,attendingHouseholds:2,declinedHouseholds:1,cancelledHouseholds:1,attendingHeadcount:3,reservedHeadcount:11};
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
async function ddl(db,path){
 let b='',trigger=false;
 for(const line of(await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;b+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(b).run();b='';trigger=false;}
 }
 assert.equal(b,'');
}

const root=fileURLToPath(new URL('..',import.meta.url)),dist=resolve(process.env.CUSTOMER_RSVP_AGGREGATE_STATIC_DIST||'dist');
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};
test('compiled ordinary Customer RSVP totals: exact native one-event aggregate, zero, denied and stale scope', {timeout:120000},async t=>{
 if(process.env.CUSTOMER_RSVP_AGGREGATE_DEFAULT_DIST){
  const html=await fs.readFile(resolve(process.env.CUSTOMER_RSVP_AGGREGATE_DEFAULT_DIST,'app/index.html'),'utf8');
  assert.doesNotMatch(html,/id=["']customer-rsvp-aggregate["']/);
 }
 const tuple=(ownerId,generation=1)=>({siteId:randomUUID(),publicId:randomUUID(),ownerId,generation,revisionId:randomUUID()});
 const scopes=[tuple(owner),tuple(owner),tuple(other,2)];
 // Test-only owner handler; composes the existing #871 read function and
 // actual currentRsvpAggregateScope without adding a product route.
 const entry=`
 import app from './workers/application/index.mjs';
 import {readOwnerRsvpAggregate} from './workers/application/rsvp-owner-aggregate.mjs';
 import {resolveRsvpOwnerSession} from './workers/application/rsvp.mjs';
 const scopes=${JSON.stringify(scopes)},unavailable={state:'unavailable',visits:'off'};
 const reply=value=>Response.json(value,{headers:{'cache-control':'private, no-store'}});
 export default{async fetch(request,env,ctx){
  const u=new URL(request.url),match=/^\\/api\\/invitations\\/([a-f0-9-]+)\\/rsvp-aggregate\\/([A-Za-z0-9_-]+)$/.exec(u.pathname);
  if(!match)return app.fetch(request,env,ctx);
  if(env.TEST_CUSTOMER_RSVP_AGGREGATE!=='local-v1'||env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||request.method!=='GET'||u.origin!==env.APP_ORIGIN||u.search||match[2]!=='main')return reply(unavailable);
  const actor=await resolveRsvpOwnerSession(request,env);
  if(!actor||request.headers.get('x-invitation-context')!==encodeURIComponent(actor.id)||!scopes.some(x=>x.siteId===match[1]&&x.ownerId===actor.id))return reply(unavailable);
  const mode=(await (await env.FIXTURE_CONFIG.fetch('https://fixture.invalid/current')).json()).mode;
  return reply(await readOwnerRsvpAggregate(request,env,{siteId:match[1],eventId:match[2],readDisclosurePolicy:async({scope,eventId,eventVersion,candidate})=>{
   const expected=scopes.find(p=>Object.keys(p).every(k=>p[k]===scope[k]));
   if(!expected||eventId!=='main')return null;
   if(candidate!==null&&Object.keys(candidate).sort().join(',')!=='attendingHeadcount,attendingHouseholds,cancelledHouseholds,declinedHouseholds,reservedHeadcount,submittedHouseholds')throw Error('nonaggregate policy input');
   if(mode==='missing')return null;
   return {state:mode==='denied'?'denied':'allowed',scope:{...expected},eventId,eventVersion,
    consentRevision:'fictional-consent-current',retentionRevision:'fictional-retention-current',suppressionRevision:'fictional-suppression-current'};
  }}));
 }};
 `;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_CUSTOMER_RSVP_AGGREGATE:'local-v1',RSVP_PILOT:'enabled',RSVP_OWNER_AGGREGATE_LOCAL:'enabled',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 let policyMode='allowed';
 const {outputFiles}=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'rsvp',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny',
   serviceBindings:{FIXTURE_CONFIG(){return Response.json({mode:policyMode});}}},
  {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const DB=await mf.getD1Database('DB','rsvp'),app=await mf.getWorker('rsvp'),bucket=await mf.getR2Bucket('PUBLISHED_HTML','rsvp');
 for(const name of ['0001_auth','0002_invitations','0003_payments','0004_publication'])await ddl(DB,resolve(root,'workers/application/migrations/'+name+'.sql'));
 await ddl(DB,resolve(root,'workers/application/optional-migrations/rsvp/0001.sql'));
 const password='Fictional local aggregate only '+randomBytes(12).toString('hex'),cookies={};
 for(const who of [owner,other]){
  await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',who,'Fictional native user',who+'@example.invalid',Date.now(),Date.now());
  await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',randomUUID(),who,'credential',who,await hashPassword(password),Date.now(),Date.now());
  const login=await app.fetch(origin+'/api/auth/sign-in/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({email:who+'@example.invalid',password})});
  assert.equal(login.status,200,await login.clone().text());cookies[who]=login.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await login.body?.cancel();
  const session=await app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:cookies[who]}});
  const value=await session.json();assert.equal(value.user.id,who);assert.equal(value.user.emailVerified,true);
 }
 async function createScope(scope,title){
  const {siteId,publicId,ownerId:who,generation,revisionId}=scope;
  const order=randomUUID(),now=Date.now(),expires=now+3600000;
  const snap=JSON.stringify({...emptyInvitation('naadu'),title,_versions:currentTemplatePins('naadu')});
  await run(DB,'INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)',siteId,who,publicId,'naadu',snap,now,now);
  await run(DB,'INSERT INTO revisions VALUES(?,?,1,?,?)',revisionId,siteId,snap,now);
  // Historical inert rows, not payment or publication operations.
  await run(DB,"INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?)",order,siteId,revisionId,randomUUID(),now,expires);
  await run(DB,'INSERT INTO entitlements VALUES(?,?,?)',siteId,order,now);
  await run(DB,"INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at) VALUES(?,?,?,?,'live',?,'done',?,?)",siteId,generation,randomUUID(),revisionId,expires,now,now);
  await run(DB,"INSERT INTO publication_live VALUES(?,?,?,?,'live',?,?)",siteId,publicId,generation,revisionId,expires,now);
  await run(DB,'INSERT INTO rsvp_site_scopes VALUES(?,?,?,?)',siteId,generation,revisionId,who);
  const marker='<!doctype html>\n<!-- sv:1:'+publicId.replaceAll('-','%2D')+':'+generation+':live:'+revisionId.replaceAll('-','%2D')+':'+expires+' -->\n';
  const bytes=marker+'fictional';
  const metadata={publicId,generation:String(generation),revisionId,kind:'live',expiresAt:String(expires),sha256:Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bytes))).toString('hex')};
  await bucket.put('live/'+publicId+'/index.html',bytes,{customMetadata:metadata});
  return {...scope,title,bytes,metadata};
 }
 const a=await createScope(scopes[0],'Fictional RSVP first'),empty=await createScope(scopes[1],'Fictional RSVP empty'),b=await createScope(scopes[2],'Fictional RSVP second account'),now=Date.now();
 const event=async(s,key,version,enabled=1)=>run(DB,'INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,details_json,questions_json) VALUES(?,?,?,?,?,?,?,?,?)',s.siteId,s.generation,s.revisionId,key,version,enabled,now+100000,'{"fictional":"event metadata omitted"}','[]');
 const h=async(s,key,active=1,expiry=now+100000)=>run(DB,'INSERT INTO rsvp_households VALUES(?,?,?,?,?,?,?,?,?)',s.siteId,s.generation,s.revisionId,key,1,'Fictional private label '+key,active?randomBytes(32).toString('hex'):null,active,expiry);
 const g=async(s,key,eventId,version,active=1)=>run(DB,'INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit) VALUES(?,?,?,?,?,?,?,?)',s.siteId,s.generation,key,eventId,version,active,'[]',1);
 const r=async(s,key,eventId,version,cv,gv,status,count)=>run(DB,'INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',s.siteId,s.generation,key,eventId,version,cv,gv,randomUUID(),randomBytes(32).toString('hex'),status,JSON.stringify(Array.from({length:count},(_,i)=>'fictional-private-member-'+i)),'[]','{"private":"not a metric"}',count);
 await event(a,'main',1);await event(a,'main',2);await event(empty,'main',1);await event(b,'main',1);
 for(const key of ['attend','decline','cancel','expired-bearer','stale-config','stale-grant','revoked-grant','revoked-household','none']){
  await h(a,key,key==='revoked-household'?0:1,key==='expired-bearer'?now-50:now+100000);
  await g(a,key,'main',1);
 }
 await r(a,'attend','main',1,1,1,'attending',3);
 await r(a,'attend','main',2,2,1,'attending',2);
 await r(a,'decline','main',1,2,1,'declined',0);
 await r(a,'cancel','main',1,2,1,'attending',1);
 await r(a,'cancel','main',2,2,1,'cancelled',0);
 await r(a,'expired-bearer','main',1,2,1,'attending',1);
 await r(a,'stale-config','main',1,1,1,'attending',4);
 await r(a,'stale-grant','main',1,2,1,'attending',4);await g(a,'stale-grant','main',2);
 await r(a,'revoked-grant','main',1,2,1,'attending',4);await g(a,'revoked-grant','main',2,0);
 await r(a,'revoked-household','main',1,2,1,'attending',4);
 await h(b,'other');await g(b,'other','main',1);await r(b,'other','main',1,1,1,'attending',5);
 const snapshot=async()=>Promise.all(['rsvp_responses','rsvp_grant_versions','rsvp_households','payment_orders','entitlements','publication_jobs','publication_live'].map(async table=>(await DB.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results));
 const baseline=await snapshot();
 const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});t.after(()=>context.close());
 const useAccount=async who=>{await context.clearCookies();if(who){const raw=cookies[who].split(';')[0],at=raw.indexOf('=');await context.addCookies([{name:raw.slice(0,at),value:raw.slice(at+1),url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);}};
 await useAccount(owner);
 const page=await context.newPage(),reads=[],writes=[],unexpected=[],errors=[];
 let held=null;page.on('pageerror',e=>errors.push(e.message));
 const path=scope=>'/api/invitations/'+scope.siteId+'/rsvp-aggregate/main';
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  if(url.origin!==origin){unexpected.push(req.url());return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/i/')||p.startsWith('/preview/')||p.startsWith('/share-preview/')||p.startsWith('/api/rsvp/')){unexpected.push(p);return route.abort();}
  if(p.startsWith('/api/')){
   const headers=await req.allHeaders();
   const response=await app.fetch(req.url(),{headers,redirect:'manual'}),bytes=Buffer.from(await response.arrayBuffer());
   const isAggregate=p.includes('/rsvp-aggregate/');
   if(isAggregate){
    assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
    const raw=bytes.toString('utf8'),data=JSON.parse(raw);assert.doesNotMatch(raw,/fictional-private|Fictional private|household_id|guestId|request_digest|consentRevision|retentionRevision|suppressionRevision/);
    const observed={p,owner:headers['x-invitation-context'],data};reads.push(observed);
    if(held&&p===held.path){const h=held;held=null;h.started.resolve(observed);await h.release.promise;}
   }
   try{return await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:bytes});}catch(e){if(!isAggregate)throw e;return;}
  }
  if(p!=='/app/'&&!/^\/app\/(?:invitation-list-cards\.js|studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer|rsvp-aggregate)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
  const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
  try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await fs.readFile(file)});}catch{return route.abort();}
 });
 const panel=page.locator('#customer-rsvp-aggregate'),button=page.locator('#customer-rsvp-aggregate-check'),status=page.locator('#customer-rsvp-aggregate-status'),counts=page.locator('#customer-rsvp-aggregate-counts');
 const labels=['Responded households','Attending households','Declined households','Cancelled households','Attending people','Reserved places'];
 const keys=['submittedHouseholds','attendingHouseholds','declinedHouseholds','cancelledHouseholds','attendingHeadcount','reservedHeadcount'];
 const noCounts=async()=>{await expect(counts).toBeHidden();await expect(counts).toHaveText('');};
 const select=async s=>{await page.locator('#invite-list button[data-id="'+s.siteId+'"]').click();await expect(page.getByLabel('Invitation title')).toHaveValue(s.title);await expect(panel).toBeVisible();await noCounts();await expect(button).toHaveText('Check RSVP totals');};
 const available=(version,counts)=>({state:'available',eventId:'main',eventVersion:version,counts,visits:'off'});
 async function check(s,expected){
  const before=reads.length;await button.click();await expect(button).toHaveText('Check again');await expect(button).toBeEnabled();
  assert.equal(reads.length,before+1);assert.deepEqual(reads.at(-1),{p:path(s),owner:encodeURIComponent(s.ownerId),data:expected});
  if(expected.state==='available'){
   await expect(counts).toBeVisible();assert.deepEqual(await counts.locator('dt').allTextContents(),labels);
   assert.deepEqual(await counts.locator('dd').allTextContents(),keys.map(k=>String(expected.counts[k])));
   await expect(status).toHaveText('Latest checked RSVP totals for this event. Reserved places and attending people are different.');
  }else{await noCounts();await expect(status).toHaveText('RSVP totals are unavailable. Check again.');}
  await expect(panel).not.toContainText(/Fictional private|fictional-private|attend.*member/);
 }
 async function holdCurrent(s){
  const h={path:path(s),started:deferred(),release:deferred()};held=h;
  await button.click();await expect(status).toHaveText('Checking RSVP totals…');await noCounts();
  let timer;try{const old=await Promise.race([h.started.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('native aggregate response never reached')),15000);})]);assert.equal(old.data.state,'available');}
  finally{clearTimeout(timer);}
  return h;
 }
 await page.goto(origin+'/app/?invitation='+a.siteId);await expect(page.getByLabel('Invitation title')).toHaveValue(a.title);await expect(panel).toBeVisible();
 await noCounts();assert.deepEqual(reads,[]);
 await check(a,available(2,totals));
 policyMode='denied';await check(a,missing);
 policyMode='allowed';await check(a,available(2,totals));
 await bucket.delete('live/'+a.publicId+'/index.html');await check(a,missing);
 await bucket.put('live/'+a.publicId+'/index.html',a.bytes,{customMetadata:a.metadata});await check(a,available(2,totals));
 // Hold actual A native aggregate while changing the selected invitation.
 const oldSelection=await holdCurrent(a);
 try{await select(empty);oldSelection.release.resolve();await noCounts();await check(empty,available(1,zero));}
 finally{oldSelection.release.resolve();}
 await select(a);await check(a,available(2,totals));
 // Hold old A response across a verified account change without navigation.
 const oldAccount=await holdCurrent(a);
 try{
  await useAccount(other);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#invite-list button[data-id="'+b.siteId+'"]')).toBeVisible();await noCounts();
  await select(b);oldAccount.release.resolve();await noCounts();
  await check(b,available(1,{...zero,submittedHouseholds:1,attendingHouseholds:1,attendingHeadcount:5,reservedHeadcount:5}));
 }finally{oldAccount.release.resolve();}
 // Retained historical rows are not represented as zero when owner policy
 // disables the event; only synthetic fixture configuration changes.
 await event(b,'main',2,0);await check(b,missing);
 await useAccount(null);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('#workspace')).toBeHidden();await expect(panel).toBeHidden();await noCounts();
 assert.deepEqual(await snapshot(),baseline);
 assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Exact current local known event aggregate via native reader and actual compiled ordinary Customer UI; no auto read; six counts, zero distinct from denied/withdrawn/disabled, held old data cleared across invitation/account changes, no visits or raw data, no browser writes/egress. Not production consent/authority, guest collection or formal acceptance.');
});

