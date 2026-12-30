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
// Newly authored replacement; historical J 8f57d109 test unavailable, not reconstructed.
test('owned optional date: inline correction prevents invalid autosave and explicit Save, leap and blank persist', {timeout:120_000}, async t=>{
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
    // Verifier-only: close all pages, then drain registered route handlers
    // before disposing Workerd; preserve every product assertion below.
    try {
      if(ctx){await Promise.all(ctx.pages().map(page=>page.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();}
    } finally { try { await browser?.close(); } finally { await runtime.dispose(); assert.deepEqual(outbound, []); } }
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
  const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
  const api='/api/invitations/'+blank.id;
  const readDraft=async()=>json(await appWorker.fetch(origin+api,{headers:{cookie}}),200);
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
  const form=page.locator('#draft-form'), date=form.locator('[name=eventDate]'), title=form.locator('[name=title]');
  const save=page.locator('#draft-save-primary'), state=page.locator('#save-state');
  async function open(){await page.goto(origin+'/app/?invitation='+blank.id);await expect(date).toBeVisible();await expect(state).toHaveText('Saved');}
  await open();
  const before=await readDraft();
  await date.fill('10000-01-01');await expect(date).toHaveValue('10000-01-01');await expect(date).toHaveAttribute('aria-invalid','true');
  const associated=await date.getAttribute('aria-describedby'); assert.ok(associated);await expect(page.locator('#'+associated)).toBeVisible();await expect(page.locator('#'+associated)).toContainText(/date.*four-digit.*9999/i);
  await title.fill('Fictional title retained'); await page.waitForTimeout(1100);assert.equal(writes.length,0); await save.click();await expect(date).toBeFocused();await page.waitForTimeout(800);assert.equal(writes.length,0);assert.deepEqual(await readDraft(),before);
  await date.fill('2028-02-29');await expect(date).not.toHaveAttribute('aria-invalid','true');await expect(state).toHaveText('Saved',{timeout:10000});let current=await readDraft();assert.equal(current.version,before.version+1);assert.deepEqual(current.draft,{...before.draft,title:'Fictional title retained',eventDate:'2028-02-29'});assert.equal(writes.length,1);
  await open();await expect(date).toHaveValue('2028-02-29');await expect(title).toHaveValue('Fictional title retained');
  await date.fill('');await save.click();await expect(state).toHaveText('Saved',{timeout:10000});current=await readDraft();assert.equal(current.version,before.version+2);assert.deepEqual(current.draft,{...before.draft,title:'Fictional title retained',eventDate:''});assert.equal(writes.length,2);
  await open();await expect(date).toHaveValue('');await expect(title).toHaveValue('Fictional title retained');assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
});
