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
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC','base64');
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve};};

// Only this isolated Worker wrapper controls the synthetic clock and pauses the two
// requests. Real app code, storage writes and the D1 account-credit decision are unmodified.
const wrapper=`
import app from './workers/application/index.mjs';
const actualNow=Date.now.bind(Date);
let fixtureNow;
Date.now=()=>fixtureNow??actualNow();
export default {async fetch(request, env, ctx){
  const fields=new Headers(request.headers);
  const gate=fields.get('x-fixture-preview-gate');
  const instant=fields.has('x-fixture-preview-clock')?Number(fields.get('x-fixture-preview-clock')):undefined;
  if(gate===null&&instant===undefined)return app.fetch(request,env,ctx);
  fields.delete('x-fixture-preview-gate');
  fields.delete('x-fixture-preview-clock');
  const forwarded=new Request(request,{headers:fields});
  if(instant!==undefined){
    if(!['GET','HEAD'].includes(request.method)||!new URL(request.url).pathname.startsWith('/share-preview/')||
       !Number.isSafeInteger(instant)||fixtureNow!==undefined) return new Response(null,{status:500});
    fixtureNow=instant;
    try { return await app.fetch(forwarded,env,ctx); } finally { fixtureNow=undefined; }
  }
  if(request.method!=='POST'||!new URL(request.url).pathname.endsWith('/previews'))return new Response(null,{status:500});
  const bucket=env.DRAFTS;
  const DRAFTS={
    get:bucket.get.bind(bucket),head:bucket.head.bind(bucket),delete:bucket.delete.bind(bucket),
    async put(key,...options){
      const object=await bucket.put(key,...options);
      if(key.startsWith('previews/')){
        const result=await env.PAUSE.fetch('https://fixture.test/ready/'+gate);
        if(!result.ok)throw new Error('Synthetic gate unavailable');
      }
      return object;
    },
  };
  return app.fetch(forwarded,{...env,DRAFTS},ctx);
}};`;

test('only one authorized tab wins the last account slot; frozen resources expire at the exact millisecond', {timeout: 90_000}, async t=>{
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
    MAX_UPLOAD_BYTES:'500000',MAX_IMAGE_DIMENSION:'1000',MAX_IMAGES_PER_INVITATION:'3',
    SHARED_PREVIEW_POLICY:JSON.stringify({scope:'account',recipientVerification:'verified-email',ownerCounts:false,
      pendingReserves:true,replacements:false,clock:'issuance',replenish:false})};
  const bundle=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,
    platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const ready=deferred(), finish=deferred(), arrivals=[], outbound=[];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'index.mjs',contents:bundle.outputFiles[0].text}],bindings,
      d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'disabled-egress',
      serviceBindings:{async PAUSE(request){
        arrivals.push(new URL(request.url).pathname);
        if(arrivals.length===2)ready.resolve();
        await finish.promise;
        return new Response(null,{status:204});
      }}},
    {name:'disabled-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default { fetch(request, env) { return env.RECORD.fetch(request) } }',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(async()=>{finish.resolve();await mf.dispose();assert.deepEqual(outbound,[]);});
  const db=await mf.getD1Database('DB','app-fixture'), bucket=await mf.getR2Bucket('DRAFTS','app-fixture');
  for(const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
    const sql=(await readFile(new URL('../workers/application/migrations/'+file,import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const call=(route,{cookie,method='GET',data,photo,headers={}}={})=>{
    const url=new URL(route,origin);
    assert.equal(url.origin,origin);
    return mf.dispatchFetch(url,{method,redirect:'manual',
      headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
        ...(data?{'content-type':'application/json'}:{}),...(photo?{'content-type':'image/png'}:{}),...headers},
      ...(data?{body:JSON.stringify(data)}:photo?{body:photo}:{})});
  };
  const post=(cookie,path,data,headers)=>call(path,{cookie,method:'POST',data,headers});
  const json=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
  const email='preview-owner@example.invalid',password='Fixture passphrase '+randomBytes(12).toString('hex');
  const created=await json(await post(null,'/api/auth/sign-up/email',{name:'Fictional Owner',email,password}),200);
  const message=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(message.email,email);
  assert.ok([302,303].includes((await call(message.url)).status));
  async function login(){
    const response=await post(null,'/api/auth/sign-in/email',{email,password});
    const cookie=response.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token='));
    assert.ok(cookie);
    await json(response,200);
    const session=cookie.split(';')[0];
    const visible=await json(await call('/api/auth/get-session',{cookie:session}),200);
    assert.equal(visible.user.emailVerified,true);
    assert.equal(visible.user.id,created.user.id);
    return session;
  }
  const tabA=await login(),tabB=await login();
  assert.notEqual(tabA,tabB);
  const create=async(cookie,title)=>{
    const row=await json(await post(cookie,'/api/invitations',{templateId:'classic-ivory'}),201);
    const path='/api/invitations/'+row.id;
    const cover=await json(await call(path+'/uploads',{cookie,method:'POST',photo:png}),201);
    const draft=await json(await call(path,{cookie,method:'PUT',data:{version:row.version,draft:{...row.draft,
      title,eventDate:'2027-02-14',coverImageAssetId:cover.id,coverImageAlt:'Synthetic cover'}}}),200);
    return {path,cover,draft,title};
  };
  const left=await create(tabA,'Fictional left invitation'),right=await create(tabB,'Fictional right invitation');
  const issue=(cookie,item,key,headers)=>post(cookie,item.path+'/previews',{idempotencyKey:key,memberEmails:[]},headers);
  const creditRows=async()=> (await db.prepare('SELECT * FROM preview_grants ORDER BY slot').all()).results;
  await json(await issue(tabA,left,'first-account-credit'),201);
  await json(await issue(tabB,right,'second-account-credit'),201);
  assert.deepEqual((await creditRows()).map(row=>row.slot),[1,2]);

  const contenderA=issue(tabA,left,'third-credit-left',{'x-fixture-preview-gate':'left'});
  const contenderB=issue(tabB,right,'third-credit-right',{'x-fixture-preview-gate':'right'});
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Both R2 preparations must arrive before D1 reservation')),10_000);});
  try{
    await Promise.race([ready.promise,deadline]);
    assert.deepEqual(arrivals.slice().sort(),['/ready/left','/ready/right']);
    assert.deepEqual((await creditRows()).map(row=>row.slot),[1,2],'both HTML objects are prepared but neither final credit was granted yet');
    assert.equal((await bucket.list({prefix:'previews/'})).objects.length,4);
  }finally{clearTimeout(timer);finish.resolve();}
  const [a,b]=await Promise.all([contenderA,contenderB]);
  assert.deepEqual([a.status,b.status].sort(),[201,409]);
  assert.deepEqual(await json(a.status===409?a:b,409),{error:'preview_allowance_exhausted'});
  const winner=await json(a.status===201?a:b,201);
  const winningItem=a.status===201?left:right, winningTab=a.status===201?tabA:tabB;
  const winningKey=a.status===201?'third-credit-left':'third-credit-right';
  const rows=await creditRows();
  assert.deepEqual(rows.map(row=>row.slot),[1,2,3]);
  assert.equal(rows[2].owner_id,created.user.id);
  assert.equal(rows[2].invitation_id,winningItem.draft.id);
  assert.equal(rows[2].id,winner.id);
  assert.equal(rows[2].expires_at-rows[2].issued_at,3_600_000);
  assert.equal(winner.expiresAt-winner.issuedAt,3_600_000);
  assert.equal((await bucket.list({prefix:'previews/'})).objects.length,3,'losing preparation is removed');
  assert.deepEqual(await json(await issue(winningTab,winningItem,winningKey),201),winner);

  const at=(url,instant,method='GET')=>call(url,{cookie:tabB,method,headers:{'x-fixture-preview-clock':String(instant)}});
  const oldHtmlResponse=await call(winner.url,{cookie:tabA});
  assert.equal(oldHtmlResponse.status,200);
  const oldHtml=await oldHtmlResponse.text(), asset=winner.url+'media/'+winningItem.cover.id;
  assert.ok(oldHtml.includes(winningItem.title));
  assert.ok(oldHtml.includes(asset));
  const saved=await json(await call(winningItem.path,{cookie:tabA,method:'PUT',
    data:{version:winningItem.draft.version,draft:{...winningItem.draft.draft,title:'New private work',coverImageAssetId:'',coverImageAlt:''}}}),200);
  assert.equal(saved.draft.title,'New private work');
  for(const method of ['GET','HEAD']){
    const html=await at(winner.url,winner.expiresAt-1,method);
    assert.equal(html.status,200);
    assert.match(html.headers.get('cache-control'),/private, no-store/);
    assert.equal(await html.text(),method==='GET'?oldHtml:'');
    const image=await at(asset,winner.expiresAt-1,method);
    assert.equal(image.status,200);
    assert.match(image.headers.get('cache-control'),/private, no-store/);
    assert.deepEqual(Buffer.from(await image.arrayBuffer()),method==='GET'?png:Buffer.alloc(0));
    for(const url of [winner.url,asset]){
      const expired=await at(url,winner.expiresAt,method);
      assert.equal(expired.status,404);
      assert.match(expired.headers.get('cache-control'),/no-store/);
      if(method==='GET')assert.deepEqual(await expired.json(),{error:'not_found'});
    }
  }
  assert.deepEqual((await creditRows()).map(row=>row.slot),[1,2,3]);
  assert.equal(await db.prepare('SELECT count(*) AS n FROM payment_orders').first('n'),0);
});
