import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const png = [
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO41CMHAAOwAX3z2KkBAAAAAElFTkSuQmCC',
].map(value => Buffer.from(value, 'base64'));

test('same-owner sessions replace private media without stale saves or changes to a frozen preview', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'), BETTER_AUTH_SECRET: randomBytes(36).toString('hex'),
    MAX_UPLOAD_BYTES: '500000', MAX_IMAGE_DIMENSION: '1000', MAX_IMAGES_PER_INVITATION: '3',
    SHARED_PREVIEW_POLICY: JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:false,
      pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
  };
  const { outputFiles } = await build({stdin:{
    contents:"export { default } from './workers/application/index.mjs';",resolveDir:root},
    bundle:true,write:false,platform:'browser',format:'esm',
    conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const outbound = [];
  const mf = new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app-fixture', compatibilityDate:'2026-12-10', compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'index.mjs',contents:outputFiles[0].text}], bindings,
      d1Databases:['DB'], r2Buckets:['DRAFTS'], outboundService:'blocked-egress'},
    {name:'blocked-egress', compatibilityDate:'2026-12-10', modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async () => { await mf.dispose(); assert.deepEqual(outbound, []); });
  const db = await mf.getD1Database('DB','app-fixture');
  const drafts = await mf.getR2Bucket('DRAFTS','app-fixture');
  for(const migration of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+migration,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }

  const email='media-owner@example.invalid', password='Fixture passphrase '+randomBytes(12).toString('hex');
  function request(path,{ cookie, method='GET', json, image }={}) {
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    return mf.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
        ...(json?{'content-type':'application/json'}:{}),...(image?{'content-type':'image/png'}:{})},
      ...(json?{body:JSON.stringify(json)}:image?{body:image}:{})});
  }
  async function responseJson(response,status) {
    const body=await response.json();
    assert.equal(response.status,status,JSON.stringify(body));
    return body;
  }
  const post=(cookie,path,json)=>request(path,{method:'POST',cookie,json});
  const registered=await responseJson(await post(null,'/api/auth/sign-up/email',{name:'Fictional Owner',email,password}),200);
  assert.equal(registered.user.emailVerified,false);
  const queued=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
  const verification=await readAuthEmail(bindings,queued);
  assert.equal(verification.email,email);
  const verified=await request(verification.url);
  assert.ok([302,303].includes(verified.status),await verified.text());

  const signIn=async ()=>{
    const response=await post(null,'/api/auth/sign-in/email',{email,password});
    const cookie=response.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token='));
    await responseJson(response,200);
    assert.ok(cookie);
    const sessionCookie=cookie.split(';')[0];
    const session=await responseJson(await request('/api/auth/get-session',{cookie:sessionCookie}),200);
    assert.equal(session.user.id,registered.user.id);
    assert.equal(session.user.emailVerified,true);
    return sessionCookie;
  };
  const browserA=await signIn(), browserB=await signIn();
  assert.notEqual(browserA,browserB,'two independently issued authenticated sessions');
  const created=await responseJson(await post(browserA,'/api/invitations',{templateId:'classic-ivory'}),201);
  const path='/api/invitations/'+created.id;
  const upload=async(cookie,index)=>responseJson(await request(path+'/uploads',{method:'POST',cookie,image:png[index]}),201);
  const save=(cookie, row, title, asset)=>request(path,{method:'PUT',cookie,json:{version:row.version,
    draft:{...row.draft,title,eventDate:'2027-02-14',coverImageAssetId:asset.id,coverImageAlt:title+' illustration'}}});
  async function assertPrivateImage(url,cookie,index){
    const response=await request(url,{cookie});
    assert.equal(response.status,200,await response.clone().text());
    assert.match(response.headers.get('cache-control'),/private, no-store/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),png[index]);
  }

  const old=await upload(browserA,0);
  const savedOld=await responseJson(await save(browserA,created,'Old synthetic cover',old),200);
  const grant=await responseJson(await post(browserA,path+'/previews',{idempotencyKey:'media-replacement-preview'}),201);
  const frozenBefore=await request(grant.url,{cookie:browserA});
  assert.equal(frozenBefore.status,200);
  const frozenHtml=await frozenBefore.text();
  assert.ok(frozenHtml.includes(grant.url+'media/'+old.id));
  await assertPrivateImage(grant.url+'media/'+old.id,browserB,0);
  const otherTab=await responseJson(await request(path,{cookie:browserB}),200);
  assert.deepEqual(otherTab,savedOld);

  const replacement=await upload(browserB,1);
  const savedNew=await responseJson(await save(browserB,otherTab,'New synthetic cover',replacement),200);
  assert.equal(savedNew.version,savedOld.version+1);
  assert.equal(savedNew.draft.coverImageAssetId,replacement.id);
  const stale=await responseJson(await save(browserA,savedOld,'Stale tab overwrite',old),409);
  assert.deepEqual(stale,{error:'version_conflict',...savedNew});
  const refreshed=await responseJson(await request(path,{cookie:browserA}),200);
  assert.deepEqual(refreshed,savedNew);
  const privatePreview=await request('/preview/'+created.id+'/',{cookie:browserA});
  const newHtml=await privatePreview.text();
  assert.equal(privatePreview.status,200);
  assert.ok(newHtml.includes(replacement.url));
  assert.ok(!newHtml.includes(old.url));
  assert.equal(await (await request(grant.url,{cookie:browserB})).text(),frozenHtml);
  await assertPrivateImage(replacement.url,browserA,1);
  await assertPrivateImage(grant.url+'media/'+old.id,browserB,0);

  // This is prescribed in-fixture missing storage, not an application deletion or retention rule.
  const formerObject=await db.prepare('SELECT storage_key FROM media WHERE id=? AND invitation_id=?').bind(old.id,created.id).first('storage_key');
  await drafts.delete(formerObject);
  for(const url of [old.url,grant.url+'media/'+old.id])for(const method of ['GET','HEAD']){
    const missing=await request(url,{cookie:browserA,method});
    assert.equal(missing.status,404);
    assert.match(missing.headers.get('cache-control'),/no-store/);
    if(method==='GET')assert.deepEqual(await missing.json(),{error:'not_found'});
  }
  await assertPrivateImage(replacement.url,browserB,1);
  assert.deepEqual(await responseJson(await request(path,{cookie:browserB}),200),savedNew);
  assert.equal(await db.prepare('SELECT count(*) AS n FROM payment_orders').first('n'),0);
});
