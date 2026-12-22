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
const pins={schema:1,template:2,renderer:2};
const prefix='private-studies/woodland/1-2-2/';

test('two saved Woodland content versions retain distinct immutable owner-preview bytes and never fall forward', {timeout:90_000}, async t=>{
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    WOODLAND_STORYBOOK_STUDY:'true',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex')};
  const {outputFiles}=await build({stdin:{contents:"export { default } from './workers/application/index.mjs';",resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const egress=[];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'owner-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
      d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'disabled-egress'},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
  const db=await mf.getD1Database('DB','owner-fixture'), bucket=await mf.getR2Bucket('DRAFTS','owner-fixture');
  for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+file,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  let cookie;
  const call=(route,method='GET',data)=>{
    const url=new URL(route,origin);
    assert.equal(url.origin,origin);
    return mf.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},
      ...(data?{body:JSON.stringify(data)}:{})});
  };
  const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
  const html=async(url)=>{
    const response=await call(url);
    assert.equal(response.status,200,await response.clone().text());
    assert.match(response.headers.get('cache-control'),/private, no-store/);
    assert.match(response.headers.get('x-robots-tag'),/noindex/);
    return response.text();
  };
  const email='fixture-woodland-versions@example.invalid',password='Fixture passphrase '+randomBytes(12).toString('hex');
  const created=await json(await call('/api/auth/sign-up/email','POST',{name:'Fixture Owner',email,password}),200);
  const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email,email);
  assert.ok([302,303].includes((await call(mail.url)).status));
  const logged=await call('/api/auth/sign-in/email','POST',{email,password});
  const token=logged.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token='));
  assert.ok(token);
  await json(logged,200);
  cookie=token.split(';')[0];
  const session=await json(await call('/api/auth/get-session'),200);
  assert.equal(session.user.id,created.user.id);
  assert.equal(session.user.emailVerified,true);

  const initial=await json(await call('/api/invitations','POST',{templateId:'woodland-birthday'}),201);
  const draftPath='/api/invitations/'+initial.id, live='/preview/'+initial.id+'/woodland-storybook/';
  const save=(row,title,chapter)=>call(draftPath,'PUT',{version:row.version,draft:{...row.draft,title,eventDate:'2028-02-29',
    sections:[{id:'chapter',type:'text',enabled:true,title:'Story chapter',text:chapter}]}});
  async function freeze(row,title,chapter) {
    const rendered=await html(live);
    assert.match(rendered,/data-woodland-study="2"/);
    assert.ok(rendered.includes(title)&&rendered.includes(chapter));
    const receipt=await json(await call(live,'POST',{version:row.version}),201);
    assert.deepEqual(receipt,{version:row.version,templateId:'woodland-birthday',_versions:pins,url:live+'frozen/'+row.version+'/'});
    assert.equal(await html(receipt.url),rendered);
    const key=prefix+encodeURIComponent(created.user.id)+'/'+initial.id+'/'+row.version+'.json';
    const object=await bucket.get(key);
    assert.ok(object);
    const data=await object.text(),record=JSON.parse(data);
    assert.equal(record.version,row.version);
    assert.equal(record.ownerId,created.user.id);
    assert.equal(record.invitationId,initial.id);
    assert.deepEqual(record.snapshot._versions,pins);
    assert.equal(record.snapshot.title,title);
    return {receipt,rendered,key,data};
  }
  const phaseA=await json(await save(initial,'Fictional birch party','Find the birch branch.'),200);
  const first=await freeze(phaseA,'Fictional birch party','Find the birch branch.');
  const phaseB=await json(await save(phaseA,'Fictional chestnut party','Find the chestnut leaf.'),200);
  const second=await freeze(phaseB,'Fictional chestnut party','Find the chestnut leaf.');
  assert.equal(phaseB.version,phaseA.version+1);
  assert.notEqual(first.rendered,second.rendered);
  assert.equal(await html(first.receipt.url),first.rendered);
  assert.deepEqual((await bucket.list({prefix})).objects.map(object=>object.key).sort(),[first.key,second.key].sort());
  assert.deepEqual(await json(await call(live,'POST',{version:phaseB.version}),200),second.receipt);
  assert.equal(await (await bucket.get(first.key)).text(),first.data);
  assert.equal(await (await bucket.get(second.key)).text(),second.data);

  const current=await json(await save(phaseB,'Fictional present work','An unfrozen current chapter.'),200);
  assert.match(await html(live),/An unfrozen current chapter/);
  const missing=async url=>{
    for(const method of ['GET','HEAD']){
      const response=await call(url,method);
      assert.equal(response.status,404);
      assert.match(response.headers.get('cache-control'),/no-store/);
      if(method==='GET')assert.deepEqual(await response.json(),{error:'not_found'});
    }
  };
  await missing(live+'frozen/'+current.version+'/');
  // Simulate temporary storage loss only in this disposable bucket; production never uses this test.
  await bucket.delete(second.key);
  await missing(second.receipt.url);
  assert.equal(await html(first.receipt.url),first.rendered);
  assert.deepEqual(await json(await call(live,'POST',{version:phaseB.version}),409),{error:'woodland_study_version_changed'});
  assert.equal(await bucket.get(second.key),null);
  assert.deepEqual(await json(await call(draftPath),200),current);
  await bucket.put(second.key,second.data,{httpMetadata:{contentType:'application/json'}});
  assert.equal(await html(second.receipt.url),second.rendered);
  assert.equal(await html(first.receipt.url),first.rendered);
  for(const table of ['revisions','preview_grants','payment_orders','publication_jobs']){
    assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),0,table);
  }
});
