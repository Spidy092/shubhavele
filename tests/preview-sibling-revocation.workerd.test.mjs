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
const images=[
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO41CMHAAOwAX3z2KkBAAAAAElFTkSuQmCC',
].map(x=>Buffer.from(x,'base64'));

test('revoking one outstanding personal preview withdraws its HTML and image without changing its sibling or draft', {timeout:90_000}, async t=>{
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
    MAX_UPLOAD_BYTES:'500000',MAX_IMAGE_DIMENSION:'1000',MAX_IMAGES_PER_INVITATION:'3',
    SHARED_PREVIEW_POLICY:JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:false,
      pendingReserves:true,replacements:false,clock:'issuance',replenish:false})};
  const {outputFiles}=await build({stdin:{contents:"export { default } from './workers/application/index.mjs';",resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const outbound=[];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'invitation-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'index.mjs',contents:outputFiles[0].text}],bindings,
      d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'disabled-egress'},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{await mf.dispose();assert.deepEqual(outbound,[]);});
  const db=await mf.getD1Database('DB','invitation-fixture');
  for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+file,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  function call(path,{cookie,method='GET',data,photo}={}){
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    return mf.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
        ...(data?{'content-type':'application/json'}:{}),...(photo?{'content-type':'image/png'}:{})},
      ...(data?{body:JSON.stringify(data)}:photo?{body:photo}:{})});
  }
  const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
  const post=(cookie,path,data)=>call(path,{cookie,method:'POST',data});
  async function account(label){
    const email=label+'@example.invalid',password='Fixture passphrase '+randomBytes(12).toString('hex');
    const signup=await json(await post(null,'/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
    assert.equal(signup.user.emailVerified,false);
    const mails=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
    const mail=(await Promise.all(mails.results.map(row=>readAuthEmail(bindings,row)))).find(x=>x.email===email);
    assert.ok(mail);
    assert.ok([302,303].includes((await call(mail.url)).status));
    const response=await post(null,'/api/auth/sign-in/email',{email,password});
    const value=response.headers.getSetCookie().find(row=>row.startsWith('__Secure-better-auth.session_token='));
    assert.ok(value);
    await json(response,200);
    const cookie=value.split(';')[0];
    const session=await json(await call('/api/auth/get-session',{cookie}),200);
    assert.equal(session.user.emailVerified,true);
    assert.equal(session.user.id,signup.user.id);
    return {email,cookie};
  }
  const owner=await account('share-owner'), recipient=await account('share-recipient');
  const created=await json(await post(owner.cookie,'/api/invitations',{templateId:'classic-ivory'}),201);
  const path='/api/invitations/'+created.id;
  const save=(row,title,coverImageAssetId)=>call(path,{cookie:owner.cookie,method:'PUT',data:{version:row.version,
    draft:{...row.draft,title,eventDate:'2028-02-29',coverImageAssetId,coverImageAlt:'Fictional cover'}}});
  async function makePreview(row,index,label){
    const media=await json(await call(path+'/uploads',{cookie:owner.cookie,method:'POST',photo:images[index]}),201);
    const saved=await json(await save(row,label,media.id),200);
    const grant=await json(await post(owner.cookie,path+'/previews',{idempotencyKey:'revoke-one-preview-'+index,memberEmails:[recipient.email]}),201);
    assert.equal(grant.revokedAt,null);
    assert.deepEqual(grant.recipients,[recipient.email]);
    return {media,saved,grant,label,asset:grant.url+'media/'+media.id};
  }
  const a=await makePreview(created,0,'First shared fictional invitation');
  const b=await makePreview(a.saved,1,'Second shared fictional invitation');
  const current=await json(await save(b.saved,'Unshared current invitation draft',b.media.id),200);
  assert.notEqual(a.asset,b.asset);
  const privateBody=async(url,cookie,method='GET')=>{
    const response=await call(url,{cookie,method});
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/private, no-store/);
    return Buffer.from(await response.arrayBuffer());
  };
  const before=[];
  for(const [index,item] of [a,b].entries()){
    const html=await privateBody(item.grant.url,recipient.cookie);
    assert.ok(html.toString().includes(item.label));
    assert.ok(html.toString().includes(item.asset));
    assert.ok(!html.toString().includes(current.draft.title));
    assert.deepEqual(await privateBody(item.grant.url,owner.cookie),html);
    for(const {cookie} of [owner,recipient])assert.deepEqual(await privateBody(item.asset,cookie),images[index]);
    before.push(html);
  }
  const ownedBefore=await privateBody('/preview/'+created.id+'/',owner.cookie);
  assert.ok(ownedBefore.toString().includes(current.draft.title));
  const revoke=()=>call(path+'/previews/'+a.grant.id,{cookie:owner.cookie,method:'DELETE'});
  const grantRows=async()=> (await db.prepare('SELECT * FROM preview_grants WHERE invitation_id=? ORDER BY slot').bind(created.id).all()).results;
  const prevRows=await grantRows();
  assert.deepEqual(prevRows.map(row=>row.slot),[1,2]);
  assert.deepEqual(await json(await revoke(),200),{revoked:true});
  const afterRows=await grantRows();
  assert.ok(Number.isSafeInteger(afterRows[0].revoked_at));
  assert.deepEqual({...afterRows[0],revoked_at:null},prevRows[0]);
  assert.deepEqual(afterRows[1],prevRows[1]);

  for(const {cookie} of [owner,recipient]) {
    for(const url of [a.grant.url,a.asset])for(const method of ['GET','HEAD']){
      const denied=await call(url,{cookie,method});
      assert.equal(denied.status,404);
      assert.match(denied.headers.get('cache-control'),/no-store/);
      if(method==='GET')assert.deepEqual(await denied.json(),{error:'not_found'});
    }
    assert.deepEqual(await privateBody(b.grant.url,cookie),before[1]);
    assert.deepEqual(await privateBody(b.asset,cookie),images[1]);
    for(const url of [b.grant.url,b.asset])assert.equal((await privateBody(url,cookie,'HEAD')).length,0);
  }
  for(const item of [a,b]){
    const anonymous=await call(item.grant.url);
    assert.equal(anonymous.status,200);
    const generic=await anonymous.text();
    assert.doesNotMatch(generic,/shared fictional invitation|Unshared current invitation draft/);
    assert.equal((await call(item.asset)).status,404);
  }
  assert.deepEqual(await json(await revoke(),200),{revoked:true});
  assert.deepEqual(await grantRows(),afterRows,'the legitimate retried revoke does not change its timestamp or sibling');
  assert.deepEqual(await json(await call(path,{cookie:owner.cookie}),200),current);
  assert.deepEqual(await privateBody('/preview/'+created.id+'/',owner.cookie),ownedBefore);
  assert.deepEqual(await privateBody(a.media.url,owner.cookie),images[0],'withdrawing a shared link does not delete the original private owner image');
  assert.deepEqual(await privateBody(b.media.url,owner.cookie),images[1]);
  assert.equal(await db.prepare('SELECT count(*) AS n FROM payment_orders').first('n'),0);
});
