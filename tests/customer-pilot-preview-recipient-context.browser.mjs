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
test('Actual verified owner native shareable preview recipient row context', {timeout:180000},async t=>{
 let config={},browser=null;const egress=[],contexts=[],routeTasks=new Set();
 const drainRouteWork=async()=>{while(routeTasks.size)await Promise.all([...routeTasks]);};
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
 ]}));
 t.after(async()=>{
  try{
   await drainRouteWork();
   for(const ctx of contexts){
    await ctx.setOffline(true);
    await ctx.unrouteAll({behavior:'wait'});
    await ctx.close();
   }
   await drainRouteWork();
  }finally{
   try{await browser?.close();}finally{await mf.dispose();assert.deepEqual(egress,[]);}
  }
 });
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
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const outside=[],unexpected=[],writes=[],errors=[],reads=[];
 async function visitor(who){
  let viewer=who;
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  contexts.push(ctx);
  const handleRoute=async route=>{
   const request=route.request(),u=new URL(request.url()),p=u.pathname,method=request.method();
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(request.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(p))return route.abort();
   if(p.startsWith('/api/')||p.startsWith('/share-preview/')){
    if(!['GET','HEAD'].includes(method)&&!(viewer===owner&&method==='POST'&&p===path(invitation)+'/previews')){
     unexpected.push(method+' '+p);return route.abort();
    }
    if(method==='POST')writes.push({method,path:p,body:request.postDataJSON()});else reads.push({who:viewer?.email??'anonymous',path:p});
    const response=await req(u.pathname+u.search,{cookie:viewer?.cookie,method,mode:'production',...(method==='POST'?{json:request.postDataJSON()}:{}),requestOrigin:origin});
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   }
   if(!['GET','HEAD'].includes(method)||p.startsWith('/i/')){unexpected.push(method+' '+p);return route.abort();}
   const file=resolve(dist,'.'+decodeURIComponent(p));
   if(!file.startsWith(dist+sep))return route.abort();
   try{const final=(await stat(file)).isDirectory()?resolve(file,'index.html'):file;return route.fulfill({path:final});}
   catch{return route.fulfill({status:404,body:'Not present in existing compiled fixture'});}
  };
  await ctx.route('**/*',route=>{
   const work=handleRoute(route);routeTasks.add(work);
   return work.finally(()=>routeTasks.delete(work));
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(fixed));
  return {ctx,page,switchAccount(next){viewer=next;}};
 }

 config=approved;
 const identityCaps=await body(req('/api/auth/capabilities',{cookie:owner.cookie,mode:'production'}),200);assert.equal(identityCaps.password,true);
 const ownSession=await body(req('/api/auth/get-session',{cookie:owner.cookie,mode:'production'}),200);assert.equal(ownSession.user.id,owner.id);assert.equal(ownSession.user.emailVerified,true);
 const vis=await visitor(owner),p=vis.page,form=p.locator('#share-preview'),rows=p.locator('#preview-list li');
 await p.goto(origin+'/app/?invitation='+invitation.id);await expect(form).toBeVisible();
 const input=form.locator('[name=memberEmails]'),create=form.getByRole('button',{name:'Create shareable preview',exact:true});
 const expected=[[a.email,b.email],[c.email],[]],issued=[];
 for(const [i,emails] of expected.entries()){
  await input.fill(emails.join(', '));await create.click();await expect(rows).toHaveCount(i+1);
  await expect(p.locator('#studio-status')).toHaveText('Shareable preview created.');
  const native=(await body(req(path(invitation)+'/previews',{cookie:owner.cookie,mode:'production'}),200)).previews;
  assert.equal(native.length,i+1);const receipt=native.find(x=>!issued.some(g=>g.id===x.id));assert.ok(receipt);
  assert.deepEqual(receipt.recipients,emails.slice().sort());assert.equal(receipt.expiresAt-receipt.issuedAt,3600000);
  assert.ok(!JSON.stringify(receipt).includes(a.id)&&!JSON.stringify(receipt).includes(b.id)&&!JSON.stringify(receipt).includes(c.id));
  issued.push(receipt);
 }
 assert.equal(await count(),3);assert.equal(writes.length,3);assert.equal(new Set(issued.map(x=>x.expiresAt)).size,1);
 // Reload: the form's staging values are not a reliable way to identify each immutable share.
 await p.reload();await expect(rows).toHaveCount(3);await expect(input).toHaveValue('');
 const snapshots=[];
 for(const width of [320,390]){
  await p.setViewportSize({width,height:844});
  const rowSnapshots=[];
  for(const receipt of issued){
   const row=p.locator('#preview-list [data-preview-id="'+receipt.id+'"]');
   await expect(row.getByRole('link',{name:'Open shareable preview',exact:true})).toBeVisible();
   await expect(row.getByRole('button',{name:'Copy link',exact:true})).toBeVisible();
   await expect(row.getByRole('button',{name:'Withdraw link',exact:true})).toBeVisible();
   const snapshot=await row.evaluate(el=>({
    text:el.innerText,actions:[...el.querySelectorAll('a,button')].map(control=>({text:control.innerText,described:(control.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)).filter(Boolean).map(n=>({text:n.innerText,visible:n.getClientRects().length>0}))})),
    geometry:{width:document.documentElement.scrollWidth,viewport:innerWidth}
   }));
   rowSnapshots.push({expected:receipt.recipients.length?'Invited recipients: '+receipt.recipients.join(', '):'No invited recipients.',...snapshot});
  }
  snapshots.push(...rowSnapshots.map(x=>({width,...x})));
 }
 t.diagnostic('VERIFIED_OWNER_ROW_AUDIENCES '+JSON.stringify(snapshots));
 // Explicit native per-owner endpoint access; recipient can open approved share,
 // but never reads its owner's list or sees any audience emails in guest HTML.
 for(const who of [a,b,c,other]){
  const denied=await req(path(invitation)+'/previews',{cookie:who.cookie,mode:'production'});assert.equal(denied.status,404);assert.doesNotMatch(await denied.text(),/@example\.invalid/);
 }
 const noSession=await req(path(invitation)+'/previews',{mode:'production'});assert.equal(noSession.status,401);assert.doesNotMatch(await noSession.text(),/@example\.invalid/);
 const recipientA=await visitor(a),recipientC=await visitor(c),wrong=await visitor(other),anonymous=await visitor(null);
 const links=issued.map(x=>origin+x.url);
 for(const [context,url] of [[recipientA,links[0]],[recipientC,links[1]]]){
  const response=await context.page.goto(url);assert.equal(response.status(),200);await expect(context.page.locator('h1')).toHaveText('Fictional private preview invitation');assert.doesNotMatch(await context.page.content(),/pilot-recipient-[abc]@example\.invalid/);
 }
 for(const [context,url] of [[recipientA,links[1]],[recipientA,links[2]],[wrong,links[0]]]){
  const response=await context.page.goto(url);assert.equal(response.status(),404);assert.doesNotMatch(await context.page.content(),/pilot-recipient-[abc]@example\.invalid/);
 }
 const signedOut=await anonymous.page.goto(links[0]);assert.equal(signedOut.status(),200);assert.doesNotMatch(await anonymous.page.content(),/pilot-recipient-[abc]@example\.invalid/);await expect(anonymous.page.locator('body')).not.toContainText('Fictional private preview invitation');
 await wrong.page.goto(origin+'/app/?invitation='+otherInvite.id);await expect(wrong.page.locator('#editor')).toBeVisible();await expect(wrong.page.locator('#share-preview')).toBeHidden();assert.doesNotMatch(await wrong.page.content(),/pilot-recipient-[abc]@example\.invalid/);
 // Same browser account rotation must clear prior view before rendering a new owner.
 const priorOtherChecks=reads.filter(x=>x.who===other.email&&x.path==='/api/auth/get-session').length;
 vis.switchAccount(other);await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect.poll(()=>reads.filter(x=>x.who===other.email&&x.path==='/api/auth/get-session').length).toBeGreaterThan(priorOtherChecks);
 await expect(rows).toHaveCount(0);
 await expect(p.locator('#studio-status')).toHaveText('Your account changed. Only the current account is shown.');
 await expect.poll(()=>routeTasks.size).toBe(0);
 assert.doesNotMatch(await p.locator('#preview-list').innerText(),/pilot-recipient-[abc]@example\.invalid/);
 assert.equal(writes.length,3);assert.equal(await count(),3);
 for(const table of ['payment_orders','entitlements','publication_jobs','publication_live'])assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),0,table);
 assert.equal((await published.list()).objects.length,0);assert.equal((await assets.list()).objects.length,0);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 // Strict row presentation oracle last, after proving native recipient and scope.
 for(const s of snapshots){assert.ok(s.geometry.width<=s.geometry.viewport+1);assert.ok(s.text.includes(s.expected),'Owner cannot identify audience '+s.expected+' at '+s.width);assert.equal(s.actions.length,3);for(const action of s.actions)assert.ok(action.described.some(d=>d.visible&&d.text===s.expected),'Each preview action needs its row audience description');}
 t.diagnostic('Actual native three distinct owner DTO audiences identified after reload; all three row actions associated; recipient/other/signed-out list and guest page do not disclose audiences; same-tab account change cleared; no external calls.');
});
