import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
const origin='https://localhost:8788',root=fileURLToPath(new URL('..',import.meta.url));
const policy={scope:'account',recipientVerification:'verified-email',ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false};
const entry=String.raw`
import app from './workers/application/index.mjs';
const realNow=Date.now.bind(Date);let clock;Date.now=()=>clock??realNow();
export default {async fetch(request,env,ctx){
 const mode=request.headers.get('x-fixture-mode'),headers=new Headers(request.headers);headers.delete('x-fixture-mode');
 const req=new Request(request,{headers});
 const {fixtureClock,...approved}=await (await env.FIXTURE_CONFIG.fetch('https://fixture.invalid/current')).json();
 clock=fixtureClock;
 return app.fetch(req,mode==='production'?{...env,APP_ENV:'production',AUTH_LOCAL_DEV:'false',AUTH_PRODUCTION_APPROVED:'true',RESEND_API_KEY:'inert-fictional-fixture-key',AUTH_FROM:'fixture@example.invalid',SHARED_PREVIEW_POLICY:undefined,...approved}:env,ctx);
}};
`;
test('Actual Customer Studio pilot expiry presentation and stale-control protection', {timeout:180000},async t=>{
 let config={};const egress=[];
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
  SHARED_PREVIEW_POLICY:JSON.stringify(policy),MAX_UPLOAD_BYTES:'2000000',MAX_IMAGE_DIMENSION:'3000',MAX_IMAGES_PER_INVITATION:'10'};
 const bundled=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'preview-pilot',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'app.mjs',contents:bundled.outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],outboundService:'blocked-egress',serviceBindings:{FIXTURE_CONFIG(){return Response.json(config)}}},
  {name:'blocked-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const db=await mf.getD1Database('DB','preview-pilot'),drafts=await mf.getR2Bucket('DRAFTS','preview-pilot');
 const published=await mf.getR2Bucket('PUBLISHED_HTML','preview-pilot'),assets=await mf.getR2Bucket('PUBLIC_ASSETS','preview-pilot');
 for(const migration of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=(await readFile(new URL('../workers/application/migrations/'+migration,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const req=(path,{cookie,method='GET',json,photo,mode,requestOrigin=origin}={})=>mf.dispatchFetch(new URL(path,origin),{method,redirect:'manual',
  headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin:requestOrigin}),...(mode?{'x-fixture-mode':mode}:{}),
   ...(json?{'content-type':'application/json'}:{}),...(photo?{'content-type':'image/png'}:{})},...(json?{body:JSON.stringify(json)}:photo?{body:photo}:{})});
 const body=async(r,status)=>{const x=await r;assert.equal(x.status,status,await x.clone().text());return x.json()};
 const post=(who,path,json,mode)=>req(path,{cookie:who?.cookie,method:'POST',json,mode});
 const login=async who=>{const r=await post(null,'/api/auth/sign-in/email',{email:who.email,password:who.password});const token=r.headers.getSetCookie().find(v=>v.startsWith('__Secure-better-auth.session_token='));await body(r,200);assert.ok(token);who.cookie=token.split(';')[0];};
 async function account(label){
  const email=label+'@example.invalid',password='Fictional local passphrase '+randomBytes(12).toString('hex');
  const reg=await body(post(null,'/api/auth/sign-up/email',{name:label,email,password}),200);
  const queued=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  let matched=false;for(const q of queued.results){const mail=await readAuthEmail(bindings,q);if(mail.email!==email)continue;
   assert.ok([302,303].includes((await req(mail.url)).status));matched=true;break;}assert.ok(matched);
  const who={id:reg.user.id,email,password};await login(who);return who;
 }

 const owner=await account('pilot-owner'),other=await account('pilot-other'),a=await account('pilot-recipient-a'),b=await account('pilot-recipient-b'),c=await account('pilot-recipient-c');
 const path=x=>'/api/invitations/'+x.id;
 async function invite(who,title){
  const row=await body(post(who,'/api/invitations',{templateId:'naadu'}),201);
  return body(req(path(row),{cookie:who.cookie,method:'PUT',json:{version:row.version,draft:{...row.draft,title}}}),200);
 }
 const invitation=await invite(owner,'Fictional private preview invitation'),otherInvite=await invite(other,'Fictional other invitation');
 const fixed=Date.now();
 const approved={PRIVATE_SHARED_PREVIEW_PILOT_ENABLED:'true',PRIVATE_SHARED_PREVIEW_PILOT_ISSUER_IDS:JSON.stringify([owner.id]),
  PRIVATE_SHARED_PREVIEW_PILOT_RECIPIENTS:JSON.stringify([a,b,c].map(x=>({subject:x.id,email:x.email}))),PRIVATE_SHARED_PREVIEW_PILOT_POLICY:JSON.stringify(policy),fixtureClock:fixed};
 const count=async()=>(await db.prepare('SELECT count(*) AS n FROM preview_grants WHERE owner_id=?').bind(owner.id).first()).n;
 const dist=resolve(root,'dist');assert.ok(process.env.LOCAL_CHROMIUM,'Existing pinned Chromium required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const outside=[],unexpected=[],writes=[],errors=[],reads=[];
 async function visitor(who,{timerClock=false}={}){
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  t.after(()=>ctx.close());
  await ctx.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url()),p=u.pathname,method=request.method();
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(request.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(p))return route.abort();
   if(p.startsWith('/api/')||p.startsWith('/share-preview/')){
    if(!['GET','HEAD'].includes(method)&&!(who===owner&&((method==='POST'&&p===path(invitation)+'/previews')||(method==='DELETE'&&p.startsWith(path(invitation)+'/previews/'))))){
     unexpected.push(method+' '+p);return route.abort();
    }
    if(method==='POST')writes.push({method,path:p,body:request.postDataJSON()});else if(method==='DELETE')writes.push({method,path:p});else reads.push({who:who?.email??'anonymous',path:p});
    const response=await req(u.pathname+u.search,{cookie:who?.cookie,method,mode:'production',...(method==='POST'?{json:request.postDataJSON()}:{}),requestOrigin:origin});
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   }
   if(!['GET','HEAD'].includes(method)||p.startsWith('/i/')){unexpected.push(method+' '+p);return route.abort();}
   const file=resolve(dist,'.'+decodeURIComponent(p));
   if(!file.startsWith(dist+sep))return route.abort();
   try{const final=(await stat(file)).isDirectory()?resolve(file,'index.html'):file;return route.fulfill({path:final});}
   catch{return route.fulfill({status:404,body:'Not present in existing compiled fixture'});}
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  if(timerClock)await page.clock.install({time:new Date(fixed)});else await page.clock.setFixedTime(new Date(fixed));
  return {ctx,page};
 }
 const identityCapabilities=await body(req('/api/auth/capabilities',{cookie:owner.cookie,mode:'production'}),200);
 assert.equal(identityCapabilities.password,true);
 const identitySession=await body(req('/api/auth/get-session',{cookie:owner.cookie,mode:'production'}),200);
 assert.equal(identitySession.user.id,owner.id);assert.equal(identitySession.user.emailVerified,true);
 const vis=await visitor(owner,{timerClock:true}),p=vis.page,form=p.locator('#share-preview'),rows=p.locator('#preview-list li');
 await p.goto(origin+'/app/?invitation='+invitation.id);
 await expect(p.locator('#editor')).toBeVisible();
 await expect(form).toBeHidden();await expect(p.locator('#share-disabled')).toContainText('aren’t enabled');
 assert.equal(await count(),0);assert.deepEqual(writes,[]);
 config=approved;
 await p.reload();await expect(form).toBeVisible();await expect(p.locator('#share-disabled')).toBeHidden();
 await expect(p.locator('#formal-share-controls')).toContainText('three free previews');
 await expect(p.locator('#formal-share-controls')).toContainText('expire after one hour');
 await expect(p.locator('#checkout')).toBeHidden();await expect(p.locator('#publish')).toBeHidden();
 const input=form.locator('[name=memberEmails]'),create=form.getByRole('button',{name:'Create shareable preview',exact:true});
 await input.fill(owner.email.toUpperCase());await create.click();
 await expect(p.locator('#studio-error')).toContainText('You already have access');
 assert.equal(await count(),0);
 const expected=[[a.email],[a.email,b.email],[c.email]],issued=[];
 for(const [idx,emails] of expected.entries()){
  await input.fill(emails.join(', '));await create.click();
  await expect(rows).toHaveCount(idx+1);
  await expect(p.locator('#studio-status')).toHaveText('Shareable preview created.');
  await expect(input).toHaveValue('');
  assert.equal(await count(),idx+1);
  const grants=(await db.prepare('SELECT id,issued_at,expires_at,recipients FROM preview_grants WHERE owner_id=?').bind(owner.id).all()).results;
  assert.equal(grants.length,idx+1);
  const exact=grants.find(g=>!issued.some(x=>x.id===g.id));assert.ok(exact);
  assert.equal(exact.expires_at-exact.issued_at,3600000);
  assert.deepEqual(JSON.parse(exact.recipients).map(x=>x.email),emails.slice().sort());
  issued.push(exact);
  const row=p.locator('#preview-list [data-preview-id="'+exact.id+'"]');
  const url=origin+'/share-preview/'+exact.id+'/';
  await expect(row.getByRole('link',{name:'Open shareable preview',exact:true})).toHaveAttribute('href',url);
  await expect(row.getByRole('button',{name:'Copy link',exact:true})).toBeVisible();
  const expectedExpiry=await p.evaluate(ms=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(ms),exact.expires_at);
  await expect(row).toContainText('Expires '+expectedExpiry);
 }
 const first=issued[0],url=origin+'/share-preview/'+first.id+'/';
 const firstRow=p.locator('#preview-list [data-preview-id="'+first.id+'"]');
 await vis.ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin});
 await firstRow.getByRole('button',{name:'Copy link',exact:true}).click();
 await expect(p.locator('#studio-status')).toHaveText('Link copied.');
 assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),url);
 await input.fill(a.email);await create.click();
 await expect(p.locator('#studio-error')).toHaveText('The free preview allowance has been used.');
 await expect(rows).toHaveCount(3);assert.equal(await count(),3);assert.equal(writes.length,4);
 assert.equal((await drafts.list({prefix:'previews/'})).objects.length,3);
 const ownerPopupWait=p.waitForEvent('popup');await firstRow.getByRole('link',{name:'Open shareable preview',exact:true}).click();
 const ownerPopup=await ownerPopupWait;await expect(ownerPopup.locator('h1')).toHaveText('Fictional private preview invitation');
 const allowed=await visitor(a),wrong=await visitor(other),unlisted=await visitor(null);
 let response=await allowed.page.goto(url);assert.equal(response.status(),200);await expect(allowed.page.locator('h1')).toHaveText('Fictional private preview invitation');
 response=await wrong.page.goto(url);assert.equal(response.status(),404);await expect(wrong.page.locator('body')).not.toContainText('Fictional private preview invitation');
 response=await unlisted.page.goto(url);assert.equal(response.status(),200);await expect(unlisted.page.locator('body')).toContainText('Sign in');await expect(unlisted.page.locator('body')).not.toContainText('Fictional private preview invitation');
 await wrong.page.goto(origin+'/app/?invitation='+otherInvite.id);
 await expect(wrong.page.locator('#editor')).toBeVisible();await expect(wrong.page.locator('#share-preview')).toBeHidden();
 await expect(wrong.page.locator('#share-disabled')).toContainText('aren’t enabled');
 assert.equal((await db.prepare('SELECT count(*) AS n FROM preview_grants WHERE owner_id=?').bind(other.id).first()).n,0);

 const withdrawn=issued[1],withdrawnRow=p.locator('#preview-list [data-preview-id="'+withdrawn.id+'"]');
 p.once('dialog',dialog=>dialog.accept());
 await withdrawnRow.getByRole('button',{name:'Withdraw link',exact:true}).click();
 await expect(withdrawnRow).toHaveText('Preview withdrawn.');
 assert.equal(await withdrawnRow.locator('a,button').count(),0);
 assert.equal(await count(),3);
 assert.ok((await db.prepare('SELECT revoked_at FROM preview_grants WHERE id=?').bind(withdrawn.id).first()).revoked_at);
 const withdrawnRecipient=await visitor(b);
 response=await withdrawnRecipient.page.goto(origin+'/share-preview/'+withdrawn.id+'/');
 assert.equal(response.status(),404);
 assert.equal(writes.length,5);assert.equal(writes.filter(x=>x.method==='DELETE').length,1);
 // A second long-open tab has a deliberately delayed presentation timer.
 const staleCopy=await visitor(owner),staleOpen=await visitor(owner);
 for(const stale of [staleCopy,staleOpen]){
  await stale.page.goto(origin+'/app/?invitation='+invitation.id);
  await expect(stale.page.locator('#preview-list [data-action=copy]')).toHaveCount(2);
 }
 await staleCopy.ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin});
 await staleCopy.page.evaluate(()=>navigator.clipboard.writeText('fictional clipboard sentinel'));
 // The original normal timer remains active until the exact expiry boundary.
 config={...approved,fixtureClock:fixed+3600000-1};
 await p.clock.pauseAt(new Date(fixed+3600000-1));
 await expect(p.locator('#preview-list [data-action=copy]')).toHaveCount(2);
 await expect(firstRow.getByRole('link',{name:'Open shareable preview',exact:true})).toBeVisible();
 response=await allowed.page.reload();assert.equal(response.status(),200);
 await firstRow.getByRole('button',{name:'Copy link',exact:true}).focus();
 config={...approved,fixtureClock:fixed+3600000};
 await p.clock.runFor(1);
 const expiryBoundary={copy:await p.locator('#preview-list [data-action=copy]').count(),text:await p.locator('#preview-list').innerText()};
 t.diagnostic('EXPIRED_CONTINUOUS_BOUNDARY '+JSON.stringify(expiryBoundary));
 await expect(p.locator('#preview-list [data-action=copy]')).toHaveCount(0);
 await expect(firstRow).toHaveText('Preview expired.');
 await expect(firstRow).toBeFocused();
 await expect(withdrawnRow).toHaveText('Preview withdrawn.');
 // A throttled timer cannot leave a stale control usable; local date now says expired.
 await staleCopy.page.clock.setFixedTime(new Date(fixed+3600000));
 await staleCopy.page.locator('#preview-list [data-preview-id="'+first.id+'"] [data-action=copy]').click();
 await expect(staleCopy.page.locator('#studio-status')).toHaveText('This preview link has expired or is unavailable.');
 assert.equal(await staleCopy.page.evaluate(()=>navigator.clipboard.readText()),'fictional clipboard sentinel');
 await expect(staleCopy.page.locator('#preview-list [data-action=copy]')).toHaveCount(0);
 await staleOpen.page.clock.setFixedTime(new Date(fixed+3600000));let stalePopups=0;
 staleOpen.page.on('popup',()=>stalePopups++);
 await staleOpen.page.locator('#preview-list [data-preview-id="'+first.id+'"] a').click();
 await expect(staleOpen.page.locator('#studio-status')).toHaveText('This preview link has expired or is unavailable.');
 assert.equal(stalePopups,0);await expect(staleOpen.page.locator('#preview-list a')).toHaveCount(0);
 response=await allowed.page.reload();assert.equal(response.status(),404);await expect(allowed.page.locator('body')).not.toContainText('Fictional private preview invitation');
 await p.reload();await expect(rows).toHaveCount(3);
 await expect(firstRow).toHaveText('Preview expired.');await expect(withdrawnRow).toHaveText('Preview withdrawn.');
 assert.equal(await p.locator('#preview-list [data-action=copy]').count(),0);
 assert.equal(await p.locator('#preview-list a').count(),0);
 assert.equal(await count(),3);assert.equal(writes.length,5);
 await expect(p.locator('#checkout')).toBeHidden();await expect(p.locator('#publish')).toBeHidden();
 for(const table of ['payment_orders','entitlements','publication_jobs','publication_live'])assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),0,table);
 assert.equal((await published.list()).objects.length,0);assert.equal((await assets.list()).objects.length,0);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Actual native 3x one-hour previews, quota denied, active manual clipboard, withdrawn receipt preserved, exact continuous expiry focus, stale timer Copy/Open denied, reload and recipient access, no public/payment; four requested POST attempts and one explicit fictional revoke only.');
});
