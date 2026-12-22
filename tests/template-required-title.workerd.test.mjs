import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));
const wrapper=`
import application from './workers/application/index.mjs';
export default {async fetch(request,env,ctx) {
  if(request.method==='POST'&&new URL(request.url).pathname==='/__fixture/run-jobs'){
    const tasks=[];await application.scheduled({},env,{waitUntil(task){tasks.push(task)}});
    await Promise.all(tasks);return new Response(null,{status:204});
  }
  return application.fetch(request,env,ctx);
}};`;

test('required titles allow incomplete private saves without freezing or changing a published Naadu or Woodland v1 snapshot', {timeout:120_000}, async t=>{
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
    SHARED_PREVIEW_POLICY:JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:false,
      pendingReserves:true,replacements:false,clock:'issuance',replenish:false})};
  const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const delivery=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
  const egress=[];
  const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
      bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'private-fixture',PUBLISHED_HTML:'public-fixture'},outboundService:'no-egress'},
    {name:'delivery-fixture',compatibilityDate:'2026-12-10',
      modules:[{type:'ESModule',path:'delivery.mjs',contents:delivery}],
      r2Buckets:{PUBLISHED_HTML:'public-fixture'},outboundService:'no-egress'},
    {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[]);});
  const db=await runtime.getD1Database('DB','app-fixture');
  const app=await runtime.getWorker('app-fixture'), guest=await runtime.getWorker('delivery-fixture');
  for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  let cookie;
  const call=(path,method='GET',data)=>{
    const url=new URL(path,origin);assert.equal(url.origin,origin);
    return app.fetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),...(data?{'content-type':'application/json'}:{})},
      ...(data?{body:JSON.stringify(data)}:{})});
  };
  const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
  const email='fixture-required-title@example.invalid',password='Fictional title-path passphrase '+randomBytes(12).toString('hex');
  const signedUp=await json(await call('/api/auth/sign-up/email','POST',{name:'Fictional owner',email,password}),200);
  const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email,email);
  assert.ok([302,303].includes((await call(mail.url)).status));
  const signedIn=await call('/api/auth/sign-in/email','POST',{email,password});
  const session=signedIn.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token='));
  assert.ok(session);
  await json(signedIn,200);
  cookie=session.split(';')[0];
  const active=await json(await call('/api/auth/get-session'),200);
  assert.equal(active.user.id,signedUp.user.id);
  assert.equal(active.user.emailVerified,true);

  const html=async(response,templateId,title)=>{
    assert.equal(response.status,200,await response.clone().text());
    const bytes=await response.text();
    assert.ok(bytes.includes('data-template="'+templateId+'"'));
    assert.ok(bytes.includes(title));
    return bytes;
  };
  const invalid={error:'invalid_invitation_content'};
  const count=(table,id)=>db.prepare('SELECT count(*) AS n FROM '+table+' WHERE invitation_id=?').bind(id).first('n');
  for(const [templateId,title] of [['naadu','ಮದುವೆಯ ಆಹ್ವಾನ'],['woodland-birthday','Fictional Woodland celebration']]){
    const base=await json(await call('/api/invitations','POST',{templateId}),201);
    const path='/api/invitations/'+base.id, preview='/preview/'+base.id+'/';
    const publicId=await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(base.id).first('public_id');
    const guestPath='/i/'+publicId+'/';
    const save=(row,nextTitle)=>call(path,'PUT',{version:row.version,draft:{...row.draft,title:nextTitle,eventDate:'2028-02-29'}});
    const share=(suffix)=>call(path+'/previews','POST',{idempotencyKey:'title-'+templateId+'-'+suffix,memberEmails:[]});
    const publish=(suffix)=>call(path+'/publish','POST',{idempotencyKey:'publish-title-'+templateId+'-'+suffix});
    const incomplete=await json(await save(base,'   '),200);
    assert.equal(incomplete.draft.title,'');
    assert.equal(incomplete.version,base.version+1);
    assert.deepEqual(await json(await call(path),200),incomplete);
    assert.deepEqual(await json(await call(preview),400),invalid);
    assert.deepEqual(await json(await share('blank-before'),400),invalid);
    assert.equal(await count('revisions',base.id),0);
    assert.equal(await count('preview_grants',base.id),0);
    assert.equal((await guest.fetch(origin+guestPath)).status,404);

    const named=await json(await save(incomplete,'  '+title+'  '),200);
    assert.equal(named.draft.title,title);
    const ownerPreview=await call(preview);
    assert.match(ownerPreview.headers.get('cache-control'),/private, no-store/);
    await html(ownerPreview,templateId,title);
    const shared=await json(await share('named'),201);
    const originalShared=await html(await call(shared.url),templateId,title);
    const revision=await db.prepare('SELECT id,snapshot FROM revisions WHERE invitation_id=? AND draft_version=?').bind(base.id,named.version).first();
    assert.deepEqual(JSON.parse(revision.snapshot)._versions,{schema:1,template:1,renderer:1});
    assert.equal(JSON.parse(revision.snapshot).title,title);

    // Seed only a synthetic existing entitlement for this exact local saved
    // revision. This is not a checkout, verification or permission change.
    const order='shv_'+randomBytes(16).toString('hex'), now=Date.now();
    await db.batch([
      db.prepare(`INSERT INTO payment_orders
        (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at)
        VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?,?)`).bind(order,base.id,revision.id,'seed-title-'+templateId,now,now+60_000,now),
      db.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES(?,?,?)').bind(base.id,order,now),
    ]);
    await json(await publish('named'),202);
    assert.equal((await call('/__fixture/run-jobs','POST')).status,204);
    const originalGuest=await guest.fetch(origin+guestPath);
    const etag=originalGuest.headers.get('etag');
    assert.ok(etag);
    const guestBody=await html(originalGuest,templateId,title);
    const held=await json(await save(named,'   '),200);
    assert.equal(held.draft.title,'');
    assert.deepEqual(await json(await call(path),200),held);
    assert.deepEqual(await json(await share('blank-after'),400),invalid);
    assert.deepEqual(await json(await publish('blank-after'),400),invalid);
    assert.equal(await count('revisions',base.id),1);
    assert.equal(await count('preview_grants',base.id),1);
    assert.equal(await count('publication_jobs',base.id),1);
    assert.equal(await count('payment_orders',base.id),1);
    assert.equal(await (await call(shared.url)).text(),originalShared);
    const stillGuest=await guest.fetch(origin+guestPath);
    assert.equal(stillGuest.headers.get('etag'),etag);
    assert.equal(await html(stillGuest,templateId,title),guestBody);
  }
});
