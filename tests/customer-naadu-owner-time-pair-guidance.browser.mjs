import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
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
test('ordinary Naadu owner date/time pairing: actionable correction retains legacy and saves corrected data', {timeout:120_000}, async t=>{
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
  t.after(async () => { await runtime.dispose(); assert.deepEqual(outbound, []); });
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
  const email='fictional-naadu-pair@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await post('/api/auth/sign-up/email',{name:'Fictional Owner',email,password}),200);
  const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email,email);
  const verified=await appWorker.fetch(mail.url,{redirect:'manual'});
  assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
  await json(signed,200);
  const blank=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
  const timed=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
  const legacy=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201);
  const apiFor=row=>'/api/invitations/'+row.id;
  const readDraft=async row=>json(await appWorker.fetch(origin+apiFor(row),{headers:{cookie}}),200);
  const write=async(row,draft)=>json(await appWorker.fetch(origin+apiFor(row),{method:'PUT',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify({version:row.version,draft})}),200);
  const timedSaved=await write(timed,{...timed.draft,eventDate:'2028-02-29',eventTime:'09:30'});
  const legacyDraft={...legacy.draft,eventTime:'09:30'};
  await db.prepare('UPDATE invitations SET draft=? WHERE id=?').bind(JSON.stringify(legacyDraft),legacy.id).run();
  const apiPaths=new Set([blank,timed,legacy].map(apiFor));
  const owner=(await json(await appWorker.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;
  assert.equal(owner.emailVerified,true);assert.equal(typeof owner.id,'string');assert.ok(owner.id);
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use the existing designated Chromium');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  t.after(()=>ctx.close());
  const page=await ctx.newPage(),pageErrors=[],outside=[],unexpected=[],writes=[],uploads=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){outside.push(u.origin);return route.abort();}
    if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
    if(u.pathname.startsWith('/api/')){
      if([...apiPaths].some(api=>u.pathname.startsWith(api+'/uploads/')))return route.abort(); // Never retrieve even synthetic stored image bytes through the browser.
      const isPut=req.method()==='PUT'&&apiPaths.has(u.pathname);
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
  const form=page.locator('#draft-form'), date=form.locator('[name=eventDate]'), time=form.locator('[name=eventTime]'), title=form.locator('[name=title]');
  const save=page.locator('#draft-save-primary'), state=page.locator('#save-state');
  async function open(row){await page.goto(origin+'/app/?invitation='+row.id);await expect(date).toBeVisible();await expect(state).toHaveText('Saved');}
  const result={};
  async function rejectPair(row,edit){
    await open(row);const before=await readDraft(row),count=writes.length;
    await edit();
    await page.waitForTimeout(1400);
    await expect(state).toHaveText('Not saved',{timeout:10000});
    await save.click();await page.waitForTimeout(900);
    const invalid=await date.getAttribute('aria-invalid')==='true'||await time.getAttribute('aria-invalid')==='true';
    const focused=await date.evaluate(el=>document.activeElement===el)||await time.evaluate(el=>document.activeElement===el);
    const guidance=(await page.locator('#event-date-error').isVisible()&&/date.*time|time.*date/i.test(await page.locator('#event-date-error').innerText()))
      ||(await page.locator('#event-time-error').isVisible()&&/date.*time|time.*date/i.test(await page.locator('#event-time-error').innerText()));
    assert.deepEqual(await readDraft(row),before,'Invalid pair must not commit');
    return {invalid,focused,guidance,writes:writes.length-count};
  }
  result.introduced=await rejectPair(blank,()=>time.fill('10:30'));
  await date.fill('2028-02-29');await expect(state).toHaveText('Saved',{timeout:10000});
  let current=await readDraft(blank);assert.equal(current.version,blank.version+1);assert.equal(current.draft.eventDate,'2028-02-29');assert.equal(current.draft.eventTime,'10:30');
  await open(blank);await expect(date).toHaveValue('2028-02-29');await expect(time).toHaveValue('10:30');
  result.removedDate=await rejectPair(timedSaved,()=>date.fill(''));
  await time.fill('');await expect(state).toHaveText('Saved',{timeout:10000});
  current=await readDraft(timed);assert.equal(current.version,timedSaved.version+1);assert.equal(current.draft.eventDate,'');assert.equal(current.draft.eventTime,'');
  await open(legacy);await expect(date).toHaveValue('');await expect(time).toHaveValue('09:30');
  await title.fill('Unrelated fictional legacy edit');await expect(state).toHaveText('Saved',{timeout:10000});
  current=await readDraft(legacy);assert.equal(current.draft.eventTime,'09:30');assert.equal(current.draft.eventDate,'');assert.equal(current.draft.title,'Unrelated fictional legacy edit');
  result.legacyChanged=await rejectPair(current,()=>time.fill('10:30'));
  await date.fill('2028-02-29');await expect(state).toHaveText('Saved',{timeout:10000});
  current=await readDraft(legacy);assert.equal(current.draft.eventTime,'10:30');assert.equal(current.draft.eventDate,'2028-02-29');assert.equal(current.draft.title,'Unrelated fictional legacy edit');
  t.diagnostic(JSON.stringify(result));
  assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
  const good={invalid:true,focused:true,guidance:true,writes:0};
  assert.deepEqual(result,{introduced:good,removedDate:good,legacyChanged:good});
});
