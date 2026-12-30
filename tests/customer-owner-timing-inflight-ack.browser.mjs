import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';
import {stat} from 'node:fs/promises';
import path from 'node:path';

const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
// Existing normalizer accepts explicit blank time but rejects noncanonical values.
// A segmented browser value is not an intentional blank while badInput is true.
for(const kind of ['event','ceremony','event-date-ack','ceremony-date-ack','ceremony-date-structure'])test('owned Naadu '+kind+' incomplete timing cannot be acknowledged as saved by an older in-flight PUT', {timeout:120_000}, async t=>{
const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
  const { outputFiles } = await build({
    stdin: { contents: `import app from './workers/application/index.mjs'; export default app;`, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const outbound = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: { DRAFTS: 'owned', PUBLISHED_HTML: 'live', PUBLIC_ASSETS: 'assets' },
      outboundService: 'no-egress',
    },
    {
      name: 'no-egress', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
      serviceBindings: { RECORD(request) {
        outbound.push(new URL(request.url).hostname);
        return new Response(null, { status: 502 });
      } },
    },
  ] }));
  let browser,ctx,releaseAck;const holdAck=new Promise(resolve=>{releaseAck=resolve;});
  t.after(async () => {
    // Stop routed browser requests before disposing Workerd.
    try { releaseAck?.();if(ctx){await Promise.all(ctx.pages().map(p=>p.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();} } finally { try { await browser?.close(); } finally { await runtime.dispose(); assert.deepEqual(outbound, []); } }
  });
  const appWorker = await runtime.getWorker('app-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql', '0005_hosting.sql', '0006_commerce.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }
  const post = (url, data, cookie) => appWorker.fetch(new URL(url,origin), {
    method:'POST',redirect:'manual', headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)
  });
  const json = async (resp, code) => {assert.equal(resp.status,code,await resp.clone().text());return resp.json();};
  const email='fictional-cover-content@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await post('/api/auth/sign-up/email',{name:'Fictional Owner',email,password}),200);
  const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email,email);
  const verified=await appWorker.fetch(mail.url,{redirect:'manual'});
  assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  await json(signed,200);
  const blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
  const api='/api/invitations/'+blank.id;
  const readDraft=async()=>json(await appWorker.fetch(origin+api,{headers:{cookie}}),200);
  const writeDraft=(version,draft)=>appWorker.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version,draft})});
  const seeded=await json(await writeDraft(blank.version,{...blank.draft,title:'Fictional Naadu timing',eventDate:kind==='event-date-ack'?'':'2027-02-03',eventTime:kind==='event-date-ack'?'':'09:30',ceremonies:[{id:'ceremony-note',enabled:true,title:'Fictional ceremony',date:kind==='ceremony-date-ack'?'':'2027-02-03',time:kind.startsWith('ceremony-date')?'':'09:30',timeZone:'Asia/Kolkata',venue:''},...(kind==='ceremony-date-structure'?[{id:'other-note',enabled:true,title:'Fictional other ceremony',date:'2027-02-03',time:'11:00',timeZone:'Asia/Kolkata',venue:''}]:[])]}),200);
  const dateAck=kind==='event-date-ack'||kind==='ceremony-date-ack';
  const withTime=(draft,value)=>kind==='event'?{...draft,eventTime:value}:kind==='event-date-ack'?{...draft,eventDate:value}:{...draft,ceremonies:draft.ceremonies.map(row=>row.id==='ceremony-note'?{...row,[dateAck?'date':'time']:value}:row)};
  if(kind!=='ceremony-date-structure'){
   // Existing authoritative API must reject malformed HH:mm before any version write.
   assert.equal((await writeDraft(seeded.version,withTime(seeded.draft,dateAck?'10000-01-01':'09:xx'))).status,400);assert.deepEqual(await readDraft(),seeded);
  }
  const owner=(await json(await appWorker.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;
  assert.equal(owner.emailVerified,true);assert.equal(typeof owner.id,'string');assert.ok(owner.id);
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use the existing designated Chromium');
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  const page=await ctx.newPage(),pageErrors=[],outside=[],unexpected=[],writes=[],uploads=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){outside.push(u.origin);return route.abort();}
    if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
    if(u.pathname.startsWith('/api/')){
      if(u.pathname.startsWith(api+'/uploads/'))return route.abort(); // Never retrieve even synthetic stored image bytes through the browser.
      const isPut=req.method()==='PUT'&&u.pathname===api;
      const isUpload=false;
      if(!['GET','HEAD'].includes(req.method())&&!isPut&&!isUpload){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
      if(isPut)writes.push(req.postDataJSON());
      if(isUpload)uploads.push({type:req.headers()['content-type'],bytes:req.postDataBuffer()?.length});
      const h={cookie,origin},type=req.headers()['content-type'];
      if(type)h['content-type']=type;
      const invitationContext=req.headers()['x-invitation-context'];
      if(invitationContext!==undefined)h['x-invitation-context']=invitationContext;
      const response=await appWorker.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
      const body=Buffer.from(await response.arrayBuffer());
      if(isPut&&writes.length===1&&kind!=='ceremony-date-structure'){assert.equal(response.status,200);await holdAck;}
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    }
    if(!['GET','HEAD'].includes(req.method())||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/i/')){
      unexpected.push(req.method()+' '+u.pathname);return route.abort();
    }
    let file=path.join(root,'dist',decodeURIComponent(u.pathname));
    if(!file.startsWith(path.join(root,'dist')+path.sep))return route.abort();
    try{if((await stat(file)).isDirectory())file=path.join(file,'index.html');return route.fulfill({path:file});}
    catch{return route.fulfill({status:404,body:'Not present in existing nonmedia static fixture'});}
  });
  const form=page.locator('#draft-form'),time=kind==='event'||kind==='event-date-ack'?form.locator('[name='+(dateAck?'eventDate':'eventTime')+']'):page.locator('#owner-ceremony-list [data-ceremony="ceremony-note"] [data-field="'+(kind.startsWith('ceremony-date')?'date':'time')+'"]'),title=form.locator('[name=title]');
  const state=page.locator('#save-state');
  async function open(){await page.goto(origin+'/app/?invitation='+blank.id);await expect(time).toBeVisible();await expect(state).toHaveText('Saved');}
  const native=()=>time.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
  await open();
  const before=await readDraft();
  if(kind==='ceremony-date-structure'){
    await expect(time).toHaveValue('2027-02-03');
    const other=page.locator('#owner-ceremony-list [data-ceremony="other-note"]'),add=page.locator('#owner-add-ceremony');
    const move=other.locator('[data-ceremony-action="up"]'),remove=other.locator('[data-ceremony-action="remove"]');
    let dialogs=0,acceptRemove=false;page.on('dialog',async dialog=>{dialogs++;if(acceptRemove)await dialog.accept();else await dialog.dismiss();});
    await time.focus();await time.press('Delete');const partial=await native();t.diagnostic('ceremony date partial '+JSON.stringify(partial));assert.deepEqual(partial,{value:'',badInput:true});await expect(time).toHaveAttribute('aria-invalid','true');
    await page.waitForTimeout(1000);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);
    await add.click();await page.waitForTimeout(1100);const afterAdd=await readDraft();t.diagnostic('ceremony date structural Add writes='+writes.length+' persisted version='+afterAdd.version+' date='+JSON.stringify(afterAdd.draft.ceremonies[0].date));assert.equal(writes.length,0,'Partial ceremony date cannot clear confirmed date by list redraw');assert.deepEqual(afterAdd,before);await expect(time).toBeFocused();assert.deepEqual(await native(),{value:'',badInput:true});
    await move.click();await page.waitForTimeout(1100);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);await expect(time).toBeFocused();
    await remove.click();await page.waitForTimeout(1100);assert.equal(dialogs,0);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);await expect(time).toBeFocused();
    await time.fill('2028-02-29');await expect(state).toHaveText('Saved',{timeout:8000});const valid=await readDraft();assert.equal(valid.version,before.version+1);assert.equal(valid.draft.ceremonies[0].date,'2028-02-29');assert.equal(valid.draft.ceremonies[0].time,'');assert.equal(writes.length,1);
    await add.click();await expect(state).toHaveText('Saved',{timeout:8000});const added=await readDraft();assert.equal(added.version,valid.version+1);assert.equal(added.draft.ceremonies.length,3);assert.deepEqual(added.draft.ceremonies.slice(0,2),valid.draft.ceremonies);assert.equal(writes.length,2);
    await move.click();await expect(state).toHaveText('Saved',{timeout:8000});const moved=await readDraft();assert.equal(moved.version,added.version+1);assert.deepEqual(moved.draft.ceremonies,[added.draft.ceremonies[1],added.draft.ceremonies[0],added.draft.ceremonies[2]]);assert.equal(writes.length,3);
    const addedId=added.draft.ceremonies[2].id;acceptRemove=true;await page.locator('#owner-ceremony-list [data-ceremony="'+addedId+'"] [data-ceremony-action="remove"]').click();await expect(state).toHaveText('Saved',{timeout:8000});const removed=await readDraft();assert.equal(removed.version,moved.version+1);assert.deepEqual(removed.draft.ceremonies,moved.draft.ceremonies.slice(0,2));assert.equal(dialogs,1);assert.equal(writes.length,4);
    await open();await expect(time).toHaveValue('2028-02-29');await time.fill('');await expect(state).toHaveText('Saved',{timeout:8000});const cleared=await readDraft();assert.equal(cleared.version,removed.version+1);assert.equal(cleared.draft.ceremonies.find(c=>c.id==='ceremony-note').date,'');assert.equal(writes.length,5);assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);return;
  }
  const initialValue=dateAck?'':'09:30',correctedValue=dateAck?'2028-02-29':'10:45';
  await expect(time).toHaveValue(initialValue);
  const earlierTitle='Fictional confirmed title before incomplete time edit';
  await title.fill(earlierTitle);await expect.poll(()=>writes.length).toBe(1);
  await expect(state).toHaveText('Saving…');
  // Native application committed exact earlier content but browser has not yet
  // received the response. This is not a fabricated success response.
  await expect.poll(async()=>(await readDraft()).version).toBe(before.version+1);
  const earlier=await readDraft();assert.deepEqual(earlier.draft,{...before.draft,title:earlierTitle});
  await time.focus();await time.press(dateAck?'1':'Delete');assert.deepEqual(await native(),{value:'',badInput:true});
  await expect(time).toHaveAttribute('aria-invalid','true');
  // Observe every subsequent receipt state until the incomplete entry is
  // repaired; even a transient "Saved" here must not occur.
  await state.evaluate(el=>{window.__fixtureReceipts=[];new MutationObserver(()=>window.__fixtureReceipts.push(el.textContent)).observe(el,{childList:true,subtree:true,characterData:true});});
  const acknowledged=page.waitForResponse(r=>r.url()===origin+api&&r.request().method()==='PUT');releaseAck();
  assert.equal((await acknowledged).status(),200);
  await page.waitForTimeout(1200);
  const receipts=await page.evaluate(()=>window.__fixtureReceipts);
  t.diagnostic(kind+' after older ACK receipt='+JSON.stringify(await state.textContent())+' transitions='+JSON.stringify(receipts)+' native='+JSON.stringify(await native()));
  assert.equal(writes.length,1);assert.deepEqual(await readDraft(),earlier);assert.deepEqual(await native(),{value:'',badInput:true});
  assert.ok(!receipts.includes('Saved'),'Old acknowledged draft must not claim new incomplete input saved');
  await expect(state).toHaveText('Not saved');await expect(time).toHaveAttribute('aria-invalid','true');
  await time.fill(correctedValue);await expect(time).not.toHaveAttribute('aria-invalid','true');await expect(state).toHaveText('Saved',{timeout:8000});
  const corrected=await readDraft();assert.equal(corrected.version,earlier.version+1);assert.deepEqual(corrected.draft,withTime(earlier.draft,correctedValue));assert.equal(writes.length,2);
  await open();await expect(time).toHaveValue(correctedValue);assert.deepEqual(await readDraft(),corrected);
  // Retain the separately documented deliberate blank behavior: exactly one
  // real save after an intentional full-value clear, no false incomplete write.
  await time.fill('');await expect(state).toHaveText('Saved',{timeout:8000});const cleared=await readDraft();
  assert.equal(cleared.version,corrected.version+1);assert.deepEqual(cleared.draft,withTime(corrected.draft,''));assert.equal(writes.length,3);
  assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
});
