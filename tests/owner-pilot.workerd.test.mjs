import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('owner-only staging: verify email, save and reopen, private preview, integrations remain closed', async () => {
  const origin='https://localhost:8788';
  const owner='owner@example.test', other='other@example.test', pass='Fictional strong password 418';
  const throwaway='Fictional operator password not shared 7';
  const bootstrap='Fictional_Operator_Secret_Not_For_Live_use1';
  assert.equal(bootstrap.length,43);
  const bindings={
    APP_ORIGIN:origin, APP_ENV:'staging', AUTH_ACCESS_MODE:'owner-pilot', AUTH_PILOT_OWNER_EMAIL:owner,
    AUTH_PILOT_BOOTSTRAP_TOKEN:bootstrap,
    AUTH_FROM:'verify@shubhavele.life', RESEND_API_KEY:'fake-resend-no-live-use',
    BETTER_AUTH_SECRET:'fixture-session-signing-secret-over-32-chars-long',
    AUTH_EMAIL_OUTBOX_KEY:'fixture-separate-mail-secret-over-32-characters',
    GOOGLE_CLIENT_ID:'fake-client', GOOGLE_CLIENT_SECRET:'fake-google-secret',
    CASHFREE_MODE:'sandbox', CASHFREE_CLIENT_ID:'fake-sandbox', CASHFREE_CLIENT_SECRET:'fake-secret', PAYMENT_PRICE_PAISA:'100',
    SHARED_PREVIEW_POLICY:JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:true,pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
  };
  const fixture = `
    import app from './workers/application/index.mjs';
    import {env as fixtureEnv} from 'cloudflare:workers';
    globalThis.fetch=async(input, init)=>{
      if(String(input)!=='https://api.resend.com/emails') throw new Error('Unexpected provider call in local test');
      await fixtureEnv.MAIL_CAPTURE.put('only-message',init.body);return Response.json({id:'mock-resend'});
    };
    export default { async fetch(req,env,ctx) {
      const tasks=[];
      if(req.headers.get('x-fixture-bootstrap-removed')==='1') env={...env,AUTH_PILOT_BOOTSTRAP_TOKEN:undefined};
      const response=await app.fetch(req,env,{waitUntil(p){tasks.push(p)}});
      await Promise.all(tasks);
      return response;
    }};
  `;
  const c=await build({stdin:{contents:fixture,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pilot',compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:c.outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS','MAIL_CAPTURE']}]}));
  try {
    const db=await mf.getD1Database('DB','pilot');
    for (const path of (await fs.readdir('workers/application/migrations')).sort()){
      const sql=(await fs.readFile('workers/application/migrations/'+path,'utf8')).replace(/^\s*--.*$/gm,'');
      await db.batch(sql.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
    }
    const worker=await mf.getWorker('pilot');
    const capturedMail=await mf.getR2Bucket('MAIL_CAPTURE','pilot');
    const req=(path,{data,method=data===undefined?'GET':'POST',cookie,bootstrapHeader,removeBootstrap=false}={})=>worker.fetch(new URL(path,origin).href,{method,redirect:'manual',
      headers:{'CF-Connecting-IP':'192.0.2.10',...(cookie?{Cookie:cookie}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...(bootstrapHeader?{'x-shubhavele-owner-bootstrap':bootstrapHeader}:{}),...(removeBootstrap?{'x-fixture-bootstrap-removed':'1'}:{})},
      body:data===undefined?undefined:JSON.stringify(data)});
    assert.deepEqual(await (await req('/api/auth/capabilities')).json(),{google:false,password:true});
    const catalog=await (await req('/api/templates')).json();
    assert.equal(catalog.checkoutEnabled,false);assert.equal(catalog.sharedPreviewsEnabled,false);
    const signUp=(email=owner,options)=>req('/api/auth/sign-up/email',{data:{name:'Synthetic fixture',email,password:throwaway},...options});
    assert.equal((await signUp(other,{bootstrapHeader:bootstrap})).status,403);
    assert.equal((await signUp()).status,403);
    assert.equal((await signUp(owner,{bootstrapHeader:bootstrap.replace('use1','use2')})).status,403);
    assert.equal((await signUp(owner,{bootstrapHeader:bootstrap,removeBootstrap:true})).status,403);
    assert.equal((await req('/api/auth/sign-in/email',{data:{email:other,password:pass}})).status,403);
    const otherReset=await req('/api/auth/request-password-reset',{data:{email:other}});assert.equal(otherReset.status,200,await otherReset.clone().text());
    assert.equal(await capturedMail.head('only-message'),null);
    assert.equal(await db.prepare('SELECT count(*) AS n FROM "user"').first('n'),0);
    const signups=await Promise.all([
      signUp(owner,{bootstrapHeader:bootstrap}),
      signUp(owner.toUpperCase(),{bootstrapHeader:bootstrap}),
    ]);
    assert.ok(signups.some(r=>r.status===200),signups.map(r=>r.status).join(','));
    for (const signup of signups) assert.ok(!(await signup.text()).includes(bootstrap));
    assert.equal(await db.prepare('SELECT count(*) AS n FROM "account" WHERE "providerId" = ?').bind('credential').first('n'),1);
    assert.equal((await signUp(owner,{bootstrapHeader:bootstrap})).status,409);
    const capture=await capturedMail.get('only-message');
    assert.ok(capture,JSON.stringify((await db.prepare('SELECT state,error_code,attempts FROM auth_email_outbox').all()).results));
    const mail=await capture.json();assert.deepEqual(mail.to,[owner]);
    assert.ok(!mail.text.includes(bootstrap));
    assert.ok(!mail.text.includes(throwaway));
    assert.equal(await db.prepare("SELECT count(*) AS n FROM auth_email_outbox WHERE state='sent'").first('n'),1);
    const verifyURL=mail.text.split('\n').find(s=>s.startsWith(origin+'/api/auth/'));
    assert.ok(verifyURL);
    assert.equal((await req('/api/auth/sign-in/email',{data:{email:owner,password:throwaway}})).status,403);
    assert.ok([200,302,303].includes((await req(verifyURL)).status));
    const resetRequest=await req('/api/auth/request-password-reset',{data:{email:owner},removeBootstrap:true});
    assert.equal(resetRequest.status,200,await resetRequest.clone().text());
    const resetMail=await (await capturedMail.get('only-message')).json();
    assert.deepEqual(resetMail.to,[owner]);
    assert.match(resetMail.subject,/Reset your password/);
    const resetURL=resetMail.text.split('\n').find(s=>s.startsWith(origin+'/api/auth/'));
    const resetPage=await req(resetURL,{removeBootstrap:true});
    assert.ok([302,303].includes(resetPage.status));
    const token=new URL(resetPage.headers.get('location'),origin).searchParams.get('token');
    assert.ok(token);
    const reset=await req('/api/auth/reset-password',{data:{newPassword:pass,token},removeBootstrap:true});
    assert.equal(reset.status,200,await reset.clone().text());
    const oldPassword=await req('/api/auth/sign-in/email',{data:{email:owner,password:throwaway},removeBootstrap:true});
    assert.equal(oldPassword.status,401);
    const login=await req('/api/auth/sign-in/email',{data:{email:owner,password:pass},removeBootstrap:true});
    assert.equal(login.status,200,await login.clone().text());
    const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
    assert.ok(cookie);
    const create=await req('/api/invitations',{data:{templateId:'classic-ivory'},cookie});
    assert.equal(create.status,201,await create.clone().text());
    const entry=await create.json(), route='/api/invitations/'+entry.id;
    const title='Synthetic owner pilot invitation';
    const save=await req(route,{method:'PUT',data:{version:entry.version,draft:{...entry.draft,title,eventDate:'2027-01-30',venue:'Synthetic Hall'}},cookie});
    assert.equal(save.status,200,await save.clone().text());
    assert.equal((await (await req(route,{cookie})).json()).draft.title,title);
    const preview=await req('/preview/'+entry.id,{cookie});
    assert.equal(preview.status,200);assert.match(preview.headers.get('cache-control'),/private, no-store/);
    assert.match(await preview.text(),new RegExp(title));
    assert.equal((await req(route)).status,401);
    assert.equal((await req('/preview/'+entry.id)).status,401);
    assert.equal((await req(route+'/previews',{data:{},cookie})).status,404);
    assert.equal((await req(route+'/orders',{data:{},cookie})).status,404);
    assert.equal((await req(route+'/publish',{data:{},cookie})).status,404);
    assert.equal((await req('/api/webhooks/cashfree',{data:{}})).status,404);
    assert.equal(await db.prepare('SELECT count(*) AS n FROM "user"').first('n'),1);
  } finally {await mf.dispose();}
});
