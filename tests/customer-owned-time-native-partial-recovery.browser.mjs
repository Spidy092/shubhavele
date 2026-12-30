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
for(const kind of ['event','ceremony','structure'])test('owned Naadu '+kind+' time: native partial value cannot clear confirmed data', {timeout:120_000}, async t=>{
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
  let browser,ctx;
  t.after(async () => {
    // Stop routed browser requests before disposing Workerd.
    try { await ctx?.close(); } finally { try { await browser?.close(); } finally { await runtime.dispose(); assert.deepEqual(outbound, []); } }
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
  const seeded=await json(await writeDraft(blank.version,{...blank.draft,title:'Fictional Naadu timing',eventDate:'2027-02-03',eventTime:'09:30',ceremonies:[{id:'ceremony-note',enabled:true,title:'Fictional ceremony',date:'2027-02-03',time:'09:30',timeZone:'Asia/Kolkata',venue:''},...(kind==='structure'?[{id:'other-note',enabled:true,title:'Fictional other ceremony',date:'2027-02-03',time:'11:00',timeZone:'Asia/Kolkata',venue:''}]:[])]}),200);
  const withTime=(draft,time)=>kind==='event'?{...draft,eventTime:time}:{...draft,ceremonies:draft.ceremonies.map(row=>row.id==='ceremony-note'?{...row,time}:row)};
  // Existing authoritative API must reject malformed HH:mm before any version write.
  assert.equal((await writeDraft(seeded.version,withTime(seeded.draft,'09:xx'))).status,400);
  assert.deepEqual(await readDraft(),seeded);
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
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    if(!['GET','HEAD'].includes(req.method())||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/i/')){
      unexpected.push(req.method()+' '+u.pathname);return route.abort();
    }
    let file=path.join(root,'dist',decodeURIComponent(u.pathname));
    if(!file.startsWith(path.join(root,'dist')+path.sep))return route.abort();
    try{if((await stat(file)).isDirectory())file=path.join(file,'index.html');return route.fulfill({path:file});}
    catch{return route.fulfill({status:404,body:'Not present in existing nonmedia static fixture'});}
  });
  const form=page.locator('#draft-form'),time=kind==='event'?form.locator('[name=eventTime]'):page.locator('#owner-ceremony-list [data-ceremony="ceremony-note"] [data-field="time"]'),title=form.locator('[name=title]');
  const state=page.locator('#save-state');
  async function open(){await page.goto(origin+'/app/?invitation='+blank.id);await expect(time).toBeVisible();await expect(state).toHaveText('Saved');}
  const native=()=>time.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
  await open();
  const before=await readDraft();await expect(time).toHaveValue('09:30');
  if(kind==='structure'){
    // A partially edited row must not be erased by rerendering the list.
    // Test actions while partial and again after deliberate valid correction.
    const other=page.locator('#owner-ceremony-list [data-ceremony="other-note"]');
    const add=page.locator('#owner-add-ceremony');
    const move=other.locator('[data-ceremony-action="up"]');
    const remove=other.locator('[data-ceremony-action="remove"]');
    let dialogs=0,acceptRemove=false;
    page.on('dialog',async dialog=>{dialogs++;if(acceptRemove)await dialog.accept();else await dialog.dismiss();});
    await time.focus();await time.press('Delete');
    assert.deepEqual(await native(),{value:'',badInput:true});
    await expect(time).toHaveAttribute('aria-invalid','true');
    await add.click();await page.waitForTimeout(1100);
    const afterAdd=await readDraft();t.diagnostic('partial structural Add writes='+writes.length+' persisted version='+afterAdd.version+' time='+JSON.stringify(afterAdd.draft.ceremonies.find(row=>row.id==='ceremony-note')?.time));
    assert.equal(writes.length,0,'Partial time must not be erased by Add rerender');assert.deepEqual(afterAdd,before);
    await expect(time).toBeFocused();assert.deepEqual(await native(),{value:'',badInput:true});
    await move.click();await page.waitForTimeout(1100);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);await expect(time).toBeFocused();
    await remove.click();await page.waitForTimeout(1100);assert.equal(dialogs,0);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);await expect(time).toBeFocused();
    await time.fill('10:45');await expect(state).toHaveText('Saved',{timeout:8000});
    const valid=await readDraft();assert.equal(valid.version,before.version+1);assert.deepEqual(valid.draft,withTime(before.draft,'10:45'));assert.equal(writes.length,1);
    await add.click();await expect(state).toHaveText('Saved',{timeout:8000});
    const added=await readDraft();assert.equal(added.version,valid.version+1);assert.equal(added.draft.ceremonies.length,3);assert.deepEqual(added.draft.ceremonies.slice(0,2),valid.draft.ceremonies);assert.equal(writes.length,2);
    await move.click();await expect(state).toHaveText('Saved',{timeout:8000});
    const moved=await readDraft();assert.equal(moved.version,added.version+1);assert.deepEqual(moved.draft.ceremonies,[added.draft.ceremonies[1],added.draft.ceremonies[0],added.draft.ceremonies[2]]);assert.equal(writes.length,3);
    const addedId=added.draft.ceremonies[2].id;acceptRemove=true;
    await page.locator('#owner-ceremony-list [data-ceremony="'+addedId+'"] [data-ceremony-action="remove"]').click();await expect(state).toHaveText('Saved',{timeout:8000});
    const removed=await readDraft();assert.equal(removed.version,moved.version+1);assert.deepEqual(removed.draft.ceremonies,moved.draft.ceremonies.slice(0,2));assert.equal(dialogs,1);assert.equal(writes.length,4);
    await open();await expect(time).toHaveValue('10:45');assert.deepEqual(await readDraft(),removed);
    assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
    return;
  }
  await title.fill('Fictional unrelated edit while time incomplete');
  await time.focus();await time.press('Delete');
  const partial=await native();t.diagnostic(kind+' native partial '+JSON.stringify(partial));
  assert.deepEqual(partial,{value:'',badInput:true});
  // Capture actual autosave effect before checking accessibility guidance, so
  // baseline failure records the persistence regression rather than just a label.
  await page.waitForTimeout(1300);
  const mid=await readDraft();t.diagnostic(kind+' partial writes='+writes.length+' persisted version='+mid.version+' time='+JSON.stringify(kind==='event'?mid.draft.eventTime:mid.draft.ceremonies[0].time));
  assert.equal(writes.length,0,'Native partial time cannot be serialized as a deliberate blank');
  assert.deepEqual(mid,before);
  await expect(time).toHaveAttribute('aria-invalid','true');
  const associated=await time.getAttribute('aria-describedby');assert.ok(associated);await expect(page.locator('#'+associated)).toBeVisible();await expect(page.locator('#'+associated)).toContainText('complete valid time');
  await page.locator('#draft-save-primary').click();await expect(time).toBeFocused();
  await page.locator('#private-preview').click();await expect(time).toBeFocused();
  await expect(page.locator('#private-preview-feedback')).toContainText('Correct the highlighted field');
  await page.waitForTimeout(800);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);
  await time.fill('10:45');
  await expect(time).not.toHaveAttribute('aria-invalid','true');
  await expect(state).toHaveText('Saved',{timeout:8000});
  const corrected=await readDraft();assert.equal(corrected.version,before.version+1);
  assert.deepEqual(corrected.draft,{...withTime(before.draft,'10:45'),title:'Fictional unrelated edit while time incomplete'});assert.equal(writes.length,1);
  await open();await expect(time).toHaveValue('10:45');
  // Explicit whole-value clearing is permitted; it is not a new required field.
  await time.fill('');await expect(state).toHaveText('Saved',{timeout:8000});
  assert.deepEqual(await native(),{value:'',badInput:false});
  const clear=await readDraft();assert.equal(clear.version,corrected.version+1);assert.deepEqual(clear.draft,withTime(corrected.draft,''));assert.equal(writes.length,2);
  // Clearing a new partial value may not dispatch input/change when the exposed
  // value was already blank; keyboard recovery must still resume a pending edit.
  await title.fill('Fictional pending edit after deliberate blank');
  await time.focus();await time.press('1');
  const blankPartial=await native();t.diagnostic(kind+' blank partial '+JSON.stringify(blankPartial));
  assert.deepEqual(blankPartial,{value:'',badInput:true});
  await page.waitForTimeout(1100);assert.equal(writes.length,2);assert.deepEqual(await readDraft(),clear);
  await time.press('Delete');assert.deepEqual(await native(),{value:'',badInput:false});
  await expect(time).not.toHaveAttribute('aria-invalid','true');
  await expect(state).toHaveText('Saved',{timeout:8000});const final=await readDraft();
  assert.equal(final.version,clear.version+1);assert.deepEqual(final.draft,{...clear.draft,title:'Fictional pending edit after deliberate blank'});assert.equal(writes.length,3);
  await open();await expect(time).toHaveValue('');await expect(title).toHaveValue('Fictional pending edit after deliberate blank');
  assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
});
