import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin='https://localhost:8788';
const root=fileURLToPath(new URL('..',import.meta.url));

test('a real personal account switch isolates private drafts and a stale guest claim can resume only in its original account', {timeout:90_000}, async t=>{
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex')};
  const {outputFiles}=await build({stdin:{contents:"export { default } from './workers/application/index.mjs';",resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const outgoing=[];
  const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
      bindings,d1Databases:['DB'],outboundService:'no-egress'},
    {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await runtime.dispose();assert.deepEqual(outgoing,[]);});
  const db=await runtime.getD1Database('DB','app-fixture');
  for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }

  // One normal same-origin cookie jar for the whole session sequence; no identity adapter.
  const jar=new Map();
  const sessionName='__Secure-better-auth.session_token';
  async function call(path,method='GET',data) {
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    const response=await runtime.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(jar.size?{cookie:[...jar].map(([key,value])=>key+'='+value).join('; ')}:{}),
        ...(data?{origin,'content-type':'application/json'}:{})},
      ...(data?{body:JSON.stringify(data)}:{})});
    for(const header of response.headers.getSetCookie()){
      const pair=header.split(';')[0];
      const equals=pair.indexOf('=');
      const name=pair.slice(0,equals),value=pair.slice(equals+1);
      if(!value||/;\s*Max-Age=0(?:;|$)/i.test(header))jar.delete(name);
      else jar.set(name,value);
    }
    return response;
  }
  const json=async(response,status)=>{
    const body=await response.json();
    assert.equal(response.status,status,JSON.stringify(body));
    return body;
  };
  async function enroll(label){
    const email=label+'@example.invalid',password='Fictional owner passphrase '+randomBytes(12).toString('hex');
    const signup=await json(await call('/api/auth/sign-up/email','POST',{name:'Fictional '+label,email,password}),200);
    assert.equal(signup.user.emailVerified,false);
    assert.equal(jar.has(sessionName),false);
    const records=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
    const mail=(await Promise.all(records.results.map(row=>readAuthEmail(bindings,row)))).find(record=>record.email===email);
    assert.ok(mail);
    const verified=await call(mail.url);
    assert.ok([302,303].includes(verified.status));
    return {id:signup.user.id,email,password};
  }
  async function signIn(account){
    const response=await call('/api/auth/sign-in/email','POST',{email:account.email,password:account.password});
    await json(response,200);
    assert.ok(jar.has(sessionName));
    const session=await json(await call('/api/auth/get-session'),200);
    assert.equal(session.user.id,account.id);
    assert.equal(session.user.emailVerified,true);
  }
  async function signOut(){
    await json(await call('/api/auth/sign-out','POST',{}),200);
    assert.equal(jar.has(sessionName),false);
    assert.equal(await json(await call('/api/auth/get-session'),200),null);
    assert.deepEqual(await json(await call('/api/invitations'),401),{error:'sign_in_required'});
  }
  const drafts=async()=>{
    const response=await call('/api/invitations');
    assert.match(response.headers.get('cache-control'),/no-store/);
    return (await json(response,200)).invitations;
  };
  const invitationPath=id=>'/api/invitations/'+id;
  const ownerPreview=id=>'/preview/'+id+'/';
  const save=(row,title)=>call(invitationPath(row.id),'PUT',
    {version:row.version,draft:{...row.draft,title,eventDate:'2028-02-29'}});
  const claimPath='/api/invitations/claim-local';
  const accounts=[await enroll('owner-one'),await enroll('owner-two')];
  const [a,b]=accounts;
  assert.notEqual(a.id,b.id);

  await signIn(a);
  assert.deepEqual(await drafts(),[]);
  const payload={templateId:'naadu',expectedOwnerId:a.id,localDraftId:randomUUID(),
    draft:{templateId:'naadu',title:'First private guest draft',eventDate:'2028-02-29'}};
  const claimed=await json(await call(claimPath,'POST',payload),201);
  const savedA=await json(await save(claimed,'First account latest acknowledged draft'),200);
  assert.deepEqual(await drafts(),[savedA]);
  const originalHtml=await call(ownerPreview(savedA.id));
  assert.equal(originalHtml.status,200);
  assert.match(originalHtml.headers.get('cache-control'),/private, no-store/);
  const originalBytes=await originalHtml.text();
  assert.match(originalBytes,/First account latest acknowledged draft/);

  await signOut();
  await signIn(b);
  assert.deepEqual(await drafts(),[]);
  const createdB=await json(await call('/api/invitations','POST',{templateId:'classic-ivory'}),201);
  const savedB=await json(await save(createdB,'Second account independent draft'),200);
  assert.deepEqual(await drafts(),[savedB]);
  assert.deepEqual(await json(await call(invitationPath(savedA.id)),404),{error:'not_found'});
  assert.deepEqual(await json(await call(ownerPreview(savedA.id)),404),{error:'not_found'});
  assert.deepEqual(await json(await call(claimPath,'POST',payload),409),{error:'claim_account_changed'});
  assert.deepEqual(await drafts(),[savedB]);
  const bHtml=await call(ownerPreview(savedB.id));
  assert.equal(bHtml.status,200);
  const bText=await bHtml.text();
  assert.match(bText,/Second account independent draft/);
  assert.doesNotMatch(bText,/First account latest acknowledged draft/);

  await signOut();
  await signIn(a);
  assert.deepEqual(await drafts(),[savedA]);
  assert.deepEqual(await json(await call(invitationPath(savedA.id)),200),savedA);
  const replay=await json(await call(claimPath,'POST',payload),200);
  assert.deepEqual(replay,savedA,'ordinary retry in the correct account recovers the saved edits instead of replaying the original data');
  assert.equal(await (await call(ownerPreview(savedA.id))).text(),originalBytes);
  assert.deepEqual(await json(await call(invitationPath(savedB.id)),404),{error:'not_found'});
  const stored=(await db.prepare('SELECT id,owner_id,draft_version FROM invitations ORDER BY id').all()).results;
  assert.deepEqual(stored,[
    {id:savedA.id,owner_id:a.id,draft_version:savedA.version},{id:savedB.id,owner_id:b.id,draft_version:savedB.version},
  ].sort((x,y)=>x.id.localeCompare(y.id)));
  for(const table of ['revisions','preview_grants','payment_orders','publication_jobs'])
    assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM '+table).first('n'),0,table);
});
