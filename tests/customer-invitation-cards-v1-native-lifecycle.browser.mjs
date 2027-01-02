import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {normalizeNaaduFormalV8Draft,NAADU_FORMAL_V8_PINS} from '../workers/shared/naadu-formal-v8.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=path.resolve(process.env.CUSTOMER_INVITATION_CARDS_DIST||path.join(root,'dist'));
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const listPath='/api/invitations',detailPath=id=>listPath+'/'+id;
// Prior native Worker entry is exact alias-main before compact cards, not a
// synthetic old payload. Alias source remains present but gated off here.
const priorBlob='76ad168d12e9c15a1b20621ce60e25c0dcf7dab0';
const gitBlob=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
const bounded=async(p,label)=>{let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),15000)})])}finally{clearTimeout(timer)}};
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
assert.ok(process.env.CUSTOMER_INVITATION_CARDS_PRIOR_APP,'exact old native Worker entry required for mixed release');
const priorBytes=await fs.readFile(path.resolve(process.env.CUSTOMER_INVITATION_CARDS_PRIOR_APP));
assert.equal(gitBlob(priorBytes),priorBlob);

test('Actual compiled saved cards, mixed old backend, newer save and account fences retain full native detail',{timeout:150000},async t=>{
 let origin,mf,browser,ctx,variant='current',held=null;
 const reads=[],writes=[],outside=[],outbound=[],unexpected=[],errors=[],known=new Set(),holds=new Set();
 const apiAllowed=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/templates','/api/save-date/capabilities',listPath]);
 let ownerA,ownerB,workers={},allowCreate=false,allowSaveId=null;
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),p=u.pathname,m=req.method;
   const detail=/^\/api\/invitations\/([^/]+)(?:\/(orders|publication|previews))?$/.exec(p);
   const allowedRead=m==='GET'&&(apiAllowed.has(p)||detail&&known.has(detail[1]));
   const create=m==='POST'&&allowCreate&&p===listPath+'/create-intent'&&!u.search;
   const save=m==='PUT'&&p===detailPath(allowSaveId)&&!u.search;
   if(allowedRead||create||save){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=Buffer.concat(chunks),target=variant;
    if(create)allowCreate=false;if(save)allowSaveId=null;
    const r=await workers[target].fetch(u.href,{method:m,redirect:'manual',
      headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k!=='host')),
      ...(m==='GET'?{}:{body})});
    const bytes=Buffer.from(await r.arrayBuffer()),value=JSON.parse(bytes.toString('utf8'));
    const record={variant:target,path:p,query:u.search,method:m,status:r.status,view:req.headers['x-invitation-list-view']??null,
      context:req.headers['x-invitation-context']??null,bytes:bytes.length,value};
    if(create||save){writes.push({...record,input:JSON.parse(body.toString('utf8'))});if(create&&r.status===201)known.add(value.id);}
    else reads.push(record);
    // Only delay delivery of the exact selected native HTTP response, never
    // synthesize records/statuses or change the application response.
    const h=held;if(h&&h.match(record)&&!h.taken){h.taken=true;held=null;h.arrived.resolve(record);await h.release.promise;}
    const headers=Object.fromEntries(r.headers);delete headers['set-cookie'];const cookies=r.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;
    headers['cache-control']='no-store';delete headers['content-length'];headers['content-length']=bytes.length;
    res.writeHead(r.status,headers);res.end(bytes);return;
   }
   if(m==='GET'&&p==='/art/wedding.webp'&&!u.search){res.writeHead(404,{'content-length':'0','cache-control':'no-store'});res.end();return;}
   if(m!=='GET'||(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p))){
    unexpected.push(m+' '+p.replace(/\/api\/invitations\/[a-f0-9-]+/,'/api/invitations/<fictional>'));res.writeHead(404);res.end();return;
   }
   const file=path.resolve(dist,'.'+p+(p.endsWith('/')?'index.html':''));
   if(!file.startsWith(dist+path.sep)||!types[path.extname(file)])throw Error('Outside static app fixture');
   const bytes=await fs.readFile(file);res.writeHead(200,{'content-type':types[path.extname(file)],'cache-control':'no-store','content-length':bytes.length});res.end(bytes);
  }catch(e){unexpected.push('Native HTTP fixture failed: '+e.name);if(!res.headersSent)res.writeHead(404);res.end();}
 });
 t.after(async()=>{
  for(const h of holds)h.release.resolve();
  if(ctx)await ctx.close();if(browser)await browser.close();
  if(server.listening)await new Promise((yes,no)=>{server.closeAllConnections();server.close(e=>e?no(e):yes())});
  if(mf)await mf.dispose();
  assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 });
 await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
 origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex')};
 const bundler={bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']};
 const current=(await build({...bundler,entryPoints:[path.join(root,'workers/application/index.mjs')]})).outputFiles[0].text;
 const old=(await build({...bundler,stdin:{contents:priorBytes.toString('utf8'),resolveDir:path.join(root,'workers/application'),sourcefile:'prior-index.mjs'}})).outputFiles[0].text;
 const native=(name,script)=>({name,modules:true,script,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  d1Databases:{DB:'same-cards-db'},r2Buckets:{DRAFTS:'cards-drafts',PUBLISHED_HTML:'cards-live',PUBLIC_ASSETS:'cards-assets'},bindings,outboundService:'deny'});
 mf=new Miniflare(convertV4MiniflareOptions({workers:[native('current',current),native('old',old),
  {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}]}));
 workers={current:await mf.getWorker('current'),old:await mf.getWorker('old')};
 const db=await mf.getD1Database('DB','current');
 for(const name of migrations){
  const sql=(await fs.readFile(path.join(root,'workers/application/migrations',name),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(sql.split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const request=(p,{actor,method='GET',data,headers={}}={})=>workers.current.fetch(origin+p,{method,redirect:'manual',headers:{origin,
  ...(actor?{cookie:actor.cookie,'x-invitation-context':encodeURIComponent(actor.id)}:{}),
  ...(data===undefined?{}:{'content-type':'application/json'}),...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,code)=>{const response=await r;assert.equal(response.status,code,await response.clone().text());return response.json()};
 async function account(label){
  const email='fictional-compact-'+label+'@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
  const before=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(request('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+label,email,password}}),200);
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!before.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  const verified=await workers.current.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const login=await request('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=login.headers.getSetCookie().find(h=>/^(?:__Secure-)?better-auth.session_token=/.test(h)).split(';')[0];await json(login,200);
  const session=await json(request('/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}),200);
  assert.equal(session.user.emailVerified,true);assert.equal(session.session.userId,session.user.id);return {id:session.user.id,cookie};
 }
 ownerA=await account('owner');ownerB=await account('other');assert.notEqual(ownerA.id,ownerB.id);
 const phrase='Fictional private wording — ಕನ್ನಡ समारोह. ';
 async function make(actor,title){
  const created=await json(request(listPath,{actor,method:'POST',data:{templateId:'naadu'}}),201);known.add(created.id);
  const saved=await json(request(detailPath(created.id),{actor,method:'PUT',data:{version:created.version,draft:{...created.draft,title,description:phrase.repeat(6),
   sections:Array.from({length:8},(_,i)=>({id:'fictional-'+i,type:'text',enabled:true,title:'Fictional '+i,text:phrase.repeat(4)}))}}}),200);
  return {id:created.id,path:detailPath(created.id),version:saved.version,draft:saved.draft};
 }
 const a1=await make(ownerA,'Same fictional invitation'),a2=await make(ownerA,'Same fictional invitation'),b1=await make(ownerB,'Other fictional invitation');
 const tie=1_800_000_000_000;await db.batch([a1,a2].map(a=>db.prepare('UPDATE invitations SET updated_at=? WHERE id=?').bind(tie,a.id)));
 // Canonical historical formal V8 fixture only; no formal allow flag,
 // manifest, publication, review or editing authority. Native owner detail
 // validates the stored canonical bytes and leaves editor held.
 const formalId=randomUUID(),formalPath=detailPath(formalId);known.add(formalId);
 const formalDraft=normalizeNaaduFormalV8Draft({...a1.draft,title:'Historical formal fixture',formalBindings:[],_versions:NAADU_FORMAL_V8_PINS},{projectId:formalId});
 await db.prepare('INSERT INTO invitations (id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
  .bind(formalId,ownerA.id,randomUUID(),'naadu',JSON.stringify(formalDraft),1,tie-1,tie-1).run();
 const row=id=>db.prepare('SELECT * FROM invitations WHERE id=?').bind(id).first();
 const snap=async()=>(await db.prepare('SELECT * FROM invitations ORDER BY id').all()).results;
 const starting=await snap(),ownRowsBefore=starting.filter(x=>x.owner_id===ownerA.id);
 assert.equal(starting.length,4);assert.equal(ownRowsBefore.length,3);
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){outside.push(u.origin);return route.abort()}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname==='/favicon.ico')return route.abort();
  return route.continue();
 });
 // Observation only: the actual native ordinary bounded detail fetch has a
 // real AbortSignal; formal and initial ordinary full-detail API calls do
 // not receive one. Wrapper passes identical arguments and response.
 await ctx.addInitScript(()=>{const original=window.fetch;window.__cardsReadSignals=[];
  window.fetch=function(input,options){const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);
   if(/^\/api\/invitations\/[-\w]+$/.test(u.pathname)&&(options?.method||'GET')==='GET')window.__cardsReadSignals.push({id:u.pathname.split('/').at(-1),signal:Boolean(options?.signal)});
   return original.apply(this,arguments);
  };
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 async function cookie(actor){await ctx.clearCookies();if(actor){const n=actor.cookie.indexOf('=');await ctx.addCookies([{name:actor.cookie.slice(0,n),value:actor.cookie.slice(n+1),url:origin,httpOnly:true,sameSite:'Lax'}])}}
 await cookie(ownerA);
 const card=id=>page.locator('#invite-list button[data-id="'+id+'"]'),cards=page.locator('#invite-list button[data-id]'),
  title=page.locator('#draft-form [name=title]'),editor=page.locator('#editor'),save=page.locator('#save-state'),refresh=page.locator('#invite-list-refresh');
 const latestList=()=>reads.filter(r=>r.path===listPath).at(-1);
 const latestDetail=id=>reads.filter(r=>r.path===detailPath(id)).at(-1);
 const matches=(p,m='GET')=>r=>new URL(r.url()).pathname===p&&r.request().method()===m;
 const go=async()=>{const wait=page.waitForResponse(matches(listPath));await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal((await wait).status(),200);await expect(page.locator('#workspace')).toBeVisible()};
 const signal=async(id,wanted)=>{await expect.poll(()=>page.evaluate(id=>window.__cardsReadSignals.filter(x=>x.id===id).at(-1)?.signal,id)).toBe(wanted)};
 const describe=async(id)=>{const desc=await card(id).getAttribute('aria-describedby');assert.ok(desc);return page.locator('#'+desc)};
 function hold(match){assert.equal(held,null);const h={match,taken:false,arrived:deferred(),release:deferred()};held=h;holds.add(h);return {read:()=>bounded(h.arrived.promise,'native held response'),done:()=>{h.release.resolve();holds.delete(h);if(held===h)held=null}}}
 await go();await expect(cards).toHaveCount(3);
 const compact=latestList();assert.equal(compact.view,'cards-v1');assert.equal(compact.context,encodeURIComponent(ownerA.id));assert.equal(compact.value.view,'cards-v1');
 assert.deepEqual(compact.value.invitations.map(x=>x.id).sort(),[a1.id,a2.id,formalId].sort());
 assert.ok(compact.value.invitations.every(x=>!Object.hasOwn(x,'draft')));
 assert.equal(compact.value.invitations.find(x=>x.id===formalId).formalCandidate,true);
 for(const a of [a1,a2]){await expect(card(a.id)).toHaveAccessibleName('Same fictional invitation');await expect(await describe(a.id)).toContainText('Saved draft version '+a.version);await expect(await describe(a.id)).toContainText('Ref '+a.id.slice(0,8));}
 await expect(editor).toBeHidden();
 // Actual old backend source, same native DB/cookies, current compiled client
 // opt-in header ignored by legacy Worker; full response never inferred card.
 variant='old';await go();await expect(cards).toHaveCount(3);
 const legacy=latestList();assert.equal(legacy.variant,'old');assert.equal(legacy.view,'cards-v1');assert.equal(Object.hasOwn(legacy.value,'view'),false);
 assert.ok(legacy.value.invitations.every(x=>Object.hasOwn(x,'draft')));assert.ok(compact.bytes<legacy.bytes/4);
 t.diagnostic(JSON.stringify({scope:'three same native saved records',compactBytes:compact.bytes,legacyBytes:legacy.bytes}));
 await card(a1.id).click();await expect(title).toHaveValue(a1.draft.title);await expect(card(a1.id)).toHaveAttribute('aria-current','true');await signal(a1.id,true);
 assert.deepEqual(latestDetail(a1.id).value.draft,a1.draft);assert.equal(latestDetail(a1.id).variant,'old');
 await expect.poll(()=>reads.some(r=>r.variant==='old'&&r.path===a1.path+'/orders'&&r.value.order===null)).toBe(true);
 assert.deepEqual(await snap(),starting);
 // New compact list never substitutes into editor. Hold genuine detail after
 // native read; editor still empty until this exact selected detail arrives.
 variant='current';await go();await expect(cards).toHaveCount(3);
 const compactDetail=hold(r=>r.path===a1.path&&r.method==='GET');
 try{
  await card(a1.id).click();const native=await compactDetail.read();
  assert.deepEqual(native.value.draft,a1.draft);assert.equal(native.context,encodeURIComponent(ownerA.id));
  await expect(editor).toBeHidden();await signal(a1.id,true);
 }finally{compactDetail.done()}
 await expect(title).toHaveValue(a1.draft.title);await expect(card(a1.id)).toHaveAttribute('aria-current','true');await expect(save).toHaveText('Saved');
 await expect.poll(()=>reads.some(r=>r.variant==='current'&&r.path===a1.path+'/orders'&&r.value.order===null)).toBe(true);
 assert.deepEqual(await snap(),starting);
 // Actual same-owner stale list captured before a real newer save. The older
 // card response cannot overwrite acknowledged title/version.
 const oldList=hold(r=>r.path===listPath&&r.value.ownerId===ownerA.id);
 try{
  await refresh.click();const receipt=await oldList.read();assert.equal(receipt.value.invitations.find(x=>x.id===a1.id).version,a1.version);
  allowSaveId=a1.id;const ackWait=page.waitForResponse(matches(a1.path,'PUT'));
  await title.fill('Newer fictional saved title');const ack=await ackWait;assert.equal(ack.status(),200);
  const saved=await ack.json();assert.equal(saved.version,a1.version+1);assert.equal(saved.draft.title,'Newer fictional saved title');
  await expect(save).toHaveText('Saved');await expect(card(a1.id)).toHaveAccessibleName(saved.draft.title);
  assert.equal((await row(a1.id)).draft_version,saved.version);
 }finally{oldList.done()}
 await expect(refresh).toBeEnabled();await expect(card(a1.id)).toHaveAccessibleName('Newer fictional saved title');
 await expect(await describe(a1.id)).toContainText('Saved draft version '+(a1.version+1));
 await expect(title).toHaveValue('Newer fictional saved title');
 assert.equal(writes.length,1);
 // Current confirmed-create handoff must consume card draftTemplateId
 // without losing its bounded ordinary native detail read.
 allowCreate=true;await page.getByRole('link',{name:'New invitation',exact:true}).click();
 await page.locator('#template-select').selectOption('classic-ivory');await expect(page.locator('#create-submit')).toBeEnabled();
 const createWait=page.waitForResponse(matches(listPath+'/create-intent','POST'));
 await page.locator('#create-submit').click();const made=await createWait;assert.equal(made.status(),201);const newItem=await made.json();
 assert.equal(newItem.templateId,'classic-ivory');assert.equal(newItem.draft.templateId,'classic-ivory');
 await expect(card(newItem.id)).toHaveAttribute('aria-current','true');await signal(newItem.id,true);
 await expect(title).toHaveValue(newItem.draft.title);await expect(save).toHaveText('Saved');
 const confirmedList=latestList();assert.equal(confirmedList.value.view,'cards-v1');assert.deepEqual(confirmedList.value.invitations.find(x=>x.id===newItem.id).draftTemplateId,'classic-ivory');
 assert.deepEqual(latestDetail(newItem.id).value.draft,newItem.draft);assert.equal(writes.length,2);assert.equal(writes[1].input.expectedOwnerId,ownerA.id);
 // Current real formal fallback remains a full native owner-detail read,
 // never an ordinary editing grant or 10s bounded ordinary read. Exact
 // canonical historical row, no formal manifest in this environment.
 const formalHold=hold(r=>r.path===formalPath);
 try{
  await card(formalId).click();const native=await formalHold.read();assert.equal(native.status,200);
  assert.deepEqual(native.value.draft,formalDraft);assert.equal(Object.hasOwn(native.value,'formalManifest'),false);
  await signal(formalId,false);await expect(card(newItem.id)).toHaveAttribute('aria-current','true');
 }finally{formalHold.done()}
 await expect(card(formalId)).toHaveAttribute('aria-current','true');await expect(page.locator('#draft-form')).toBeHidden();
 await expect(page.locator('#formal-editor-unavailable:visible,#formal-editor-cache-unavailable:visible')).toBeVisible();
 assert.deepEqual(JSON.parse((await row(formalId)).draft),formalDraft);assert.equal(writes.length,2);
 // Actual other-account cookie while prior owner list response held. Use
 // deterministic focus lifecycle stimulus, not claim of trusted user focus.
 const staleOwner=hold(r=>r.path===listPath&&r.value.ownerId===ownerA.id);
 try{
  await refresh.click();assert.equal((await staleOwner.read()).value.ownerId,ownerA.id);
  await cookie(ownerB);const sessionWait=page.waitForResponse(matches('/api/auth/get-session'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const sessionRes=await sessionWait;assert.equal(sessionRes.status(),200);assert.equal((await sessionRes.json()).user.id,ownerB.id);
  await expect(cards).toHaveCount(1);await expect(card(b1.id)).toBeVisible();await expect(editor).toBeHidden();
 }finally{staleOwner.done()}
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await expect(cards).toHaveCount(1);await expect(card(b1.id)).toBeVisible();await expect(card(a1.id)).toHaveCount(0);
 await expect(editor).toBeHidden();await expect(title).toHaveValue('');
 assert.deepEqual(await row(a2.id),starting.find(x=>x.id===a2.id));assert.deepEqual(await row(b1.id),starting.find(x=>x.id===b1.id));assert.deepEqual(await row(formalId),starting.find(x=>x.id===formalId));
 assert.equal(writes.length,2);assert.deepEqual(writes.map(r=>[r.method,r.path,r.status]),[['PUT',a1.path,200],['POST',listPath+'/create-intent',201]]);
 assert.equal((await snap()).length,5);assert.equal((await row(newItem.id)).owner_id,ownerA.id);
 for(const table of ['media','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','revisions'])
  assert.equal(Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n),0,table);
 for(const name of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'])assert.deepEqual((await (await mf.getR2Bucket(name,'current')).list()).objects,[]);
 assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});
