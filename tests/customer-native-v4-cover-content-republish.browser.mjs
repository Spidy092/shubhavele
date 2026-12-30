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
const wrapper = `import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
export default {async fetch(req,env,ctx){
  if(new URL(req.url).pathname === '/__fixture/pay-owned-local-order' && req.method === 'POST'){
    const {session}=await req.json();
    return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
  }
  return fixture.fetch(req,env,ctx);
}};`;

// Build the editor first. All external requests are denied. The browser reaches
// the actual App API through a local Worker stub; static resources come from dist.
// Existing approved V4-only disposable native App and Delivery fixture.
test('AT-A03 partial: current V4 cover and wording persist, preview and explicit same-link local republish match', {timeout: 150_000}, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'local-checkout-fixture',
    CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret', PAYMENT_PRICE_PAISA: '12345',
    MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',
    PUBLIC_ASSET_ORIGIN:'https://assets.example.test', TEST_GATEWAY_ORIGIN: 'https://gateway.fixture.invalid',
    INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']}),
  };
  const { outputFiles } = await build({
    stdin: { contents: wrapper, resolveDir: root }, bundle: true, write: false, platform: 'browser',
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
      name: 'guest-fixture', compatibilityDate: '2026-12-10',
      modules: [{ type: 'ESModule', path: 'delivery.mjs',
        contents: await readFile(new URL('../workers/delivery/index.mjs', import.meta.url), 'utf8') }],
      r2Buckets: { PUBLISHED_HTML: 'live' }, outboundService: 'no-egress',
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
  const guestWorker = await runtime.getWorker('guest-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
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
  // The two tiny PNGs are the exact already approved synthetic 1px inputs from AT-A04.
  const firstPixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC','base64');
  const replacementPixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64');
  const first=await json(await appWorker.fetch(origin+api+'/uploads',{
    method:'POST',headers:{origin,cookie,'content-type':'image/png'},body:firstPixel
  }),201);
  const beforeFields={title:'Fictional first event title',celebrants:'Fictional first celebrants',
    description:'Fictional first invitation wording',eventDate:'2028-02-29',eventTime:'23:45',
    venue:'Fictional first venue',address:'Fictional optional address',mapUrl:'https://maps.example.invalid/fictional-first',
    coverImageAssetId:first.id,coverImageAlt:'Fictional first cover description',
    sections:[{id:'stable-note',type:'text',enabled:true,title:'Fictional stable section',text:'Fictional stable section wording'}]};
  const seed=await json(await appWorker.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
    body:JSON.stringify({version:blank.version,draft:{...blank.draft,...beforeFields}})}),200);
  assert.equal(seed.draft._versions.renderer,4);
  let version=seed.version,expected=structuredClone(seed.draft);
  const savedState=async()=>{
    const current=await readDraft();assert.equal(current.id,blank.id);assert.equal(current.version,version);assert.deepEqual(current.draft,expected);
    const stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
    assert.equal(stored.version,version);assert.deepEqual(JSON.parse(stored.draft),expected);
    return current;
  };
  await savedState();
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
      if(u.pathname.startsWith(api+'/uploads/'))return route.abort(); // Never retrieve even synthetic stored image bytes through the browser.
      const isPut=req.method()==='PUT'&&u.pathname===api;
      const isUpload=req.method()==='POST'&&u.pathname===api+'/uploads';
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
  // Actual emitted owner-scoped list and selected detail readiness (not a fake receipt).
  const ready=async(navigate,want)=>{
    const match=p=>r=>new URL(r.url()).pathname===p&&r.request().method()==='GET';
    const [listResponse,detailResponse]=await Promise.all([page.waitForResponse(match('/api/invitations')),page.waitForResponse(match(api)),navigate()]);
    assert.equal(await listResponse.request().headerValue('x-invitation-context'),encodeURIComponent(owner.id));
    assert.equal(listResponse.status(),200);const list=await listResponse.json();
    assert.equal(list.ownerId,owner.id);const item=list.invitations.find(x=>x.id===blank.id);assert.ok(item);
    assert.equal(item.version,want.version);assert.deepEqual(item.draft,want.draft);
    assert.equal(detailResponse.status(),200);const detail=await detailResponse.json();
    assert.equal(detail.id,blank.id);assert.equal(detail.version,want.version);assert.deepEqual(detail.draft,want.draft);
    await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
    await expect(page.locator('#save-state')).toHaveText('Saved');
  };
  await ready(()=>page.goto(origin+'/app/?invitation='+blank.id),seed);
  const form=page.locator('#editor #draft-form');
  const editable=['title','celebrants','description','eventDate','eventTime','venue','address','mapUrl','coverImageAlt'];
  const fields=Object.fromEntries(editable.map(name=>[name,form.locator('[name="'+name+'"]')]));
  const editorValues=async()=>{for(const name of editable)await expect(fields[name]).toHaveValue(expected[name]);};
  await editorValues();
  const assets=await runtime.getR2Bucket('PUBLIC_ASSETS','app-fixture');
  const publications=await runtime.getR2Bucket('PUBLISHED_HTML','guest-fixture');
  const assetRow=async id=>{
    const row=await db.prepare('SELECT id,sha256,storage_key,bytes,width,height FROM media WHERE invitation_id=? AND id=?').bind(blank.id,id).first();
    assert.ok(row);assert.equal(row.width,1);assert.equal(row.height,1);return row;
  };
  const key=row=>'customers/'+blank.id+'/'+row.sha256+'.'+row.storage_key.split('.').at(-1);
  const firstRow=await assetRow(first.id),firstKey=key(firstRow);
  const assetMetadata=o=>({key:o.key,size:o.size,etag:o.etag,httpMetadata:o.httpMetadata,customMetadata:o.customMetadata});
  const exactAssets=async expectedKeys=>{
    const listed=await assets.list({prefix:'customers/'+blank.id+'/'});
    assert.deepEqual(listed.objects.map(x=>x.key).sort(),[...expectedKeys].sort());
  };
  const readPreview=async()=>{
    const r=await appWorker.fetch(origin+'/preview/'+blank.id+'/',{headers:{cookie}});assert.equal(r.status,200);return r.text();
  };
  // Inert DOM parse only. No guest navigation, image or map acquisition.
  const visibleContent=async markup=>page.evaluate(html=>{
    const doc=new DOMParser().parseFromString(html,'text/html'),details=doc.querySelector('#guest-details');
    const image=doc.querySelector('.hero figure.cover img');
    return {
      title:doc.querySelector('.hero h1')?.textContent,
      celebrants:doc.querySelector('.hero .celebrants')?.textContent??null,
      description:doc.querySelector('.hero-copy p:not(.kicker):not(.celebrants)')?.textContent??null,
      detail:details?[...details.querySelectorAll('dt')].map(dt=>{
        const dd=dt.nextElementSibling;return {label:dt.textContent,value:dd.textContent,datetime:dd.querySelector('time')?.getAttribute('datetime')??null};
      }):[],
      directions:details?.querySelector('a.directions')?.getAttribute('href')??null,
      images:doc.querySelectorAll('main img').length,
      coverAlt:image?.getAttribute('alt')??null,coverSrc:image?.getAttribute('src')??null,
      section:doc.querySelector('#guest-section-stable-note')?.textContent??null
    };
  },markup);
  const checkVisible=async(markup,want,src,dates)=>{
    const result=await visibleContent(markup);
    assert.equal(result.title,want.title);assert.equal(result.celebrants,want.celebrants);
    assert.equal(result.description,want.description);
    const detail=[];
    if(want.eventDate)detail.push({label:'Date',value:dates.date,datetime:want.eventDate});
    if(want.eventTime)detail.push({label:'Time',value:dates.time,datetime:want.eventTime});
    if(want.venue||want.address)detail.push({label:'Venue',value:[want.venue,want.address].filter(Boolean).join('\n'),datetime:null});
    assert.deepEqual(result.detail,detail);assert.equal(result.directions,want.mapUrl||null);
    assert.equal(result.images,1);assert.equal(result.coverSrc,src);assert.equal(result.coverAlt,want.coverImageAlt);
    assert.ok(result.section.includes(want.sections[0].title));assert.ok(result.section.includes(want.sections[0].text));
    assert.doesNotMatch(markup,/<(?:audio|video|script)\b/i);
    return {...result,coverSrc:'scoped-reference'};
  };
  const initial=structuredClone(expected),dateA={date:'Tuesday, 29 February 2028',time:'11:45 PM'};
  const initialPrivate=await checkVisible(await readPreview(),initial,api+'/uploads/'+first.id,dateA);
  // Existing explicitly local synthetic checkout fixture, no provider/real purchase.
  const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
  const payment=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});
  assert.equal(payment.status,303,await payment.clone().text());await payment.body?.cancel();
  assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
  const promote=async()=>json(await post('/__fixture/run-publication',{}),200);
  await promote();
  const readPublication=async()=>json(await appWorker.fetch(origin+api+'/publication',{headers:{cookie}}),200);
  const publicationA=await readPublication(),link=publicationA.publicPath;assert.ok(link?.startsWith('/i/'));
  const guest=async()=>{const r=await guestWorker.fetch(origin+link);assert.equal(r.status,200);return {html:await r.text(),etag:r.headers.get('etag')};};
  const publicA=await guest();assert.ok(publicA.etag);
  assert.deepEqual(await checkVisible(publicA.html,initial,'https://assets.example.test/'+firstKey,dateA),initialPrivate);
  await exactAssets([firstKey]);const oldAsset=await assets.head(firstKey);assert.ok(oldAsset);
  assert.equal(oldAsset.customMetadata.sha256,firstRow.sha256);assert.equal(oldAsset.size,firstRow.bytes);
  const oldAssetMeta=assetMetadata(oldAsset);
  const pubId=link.split('/')[2],liveKey='live/'+pubId+'/index.html';
  const checkLive=async markup=>{
    const object=await publications.head(liveKey);assert.ok(object);
    assert.equal(object.customMetadata.kind,'live');assert.equal(object.customMetadata.publicId,pubId);
    assert.equal(object.customMetadata.sha256,createHash('sha256').update(markup).digest('hex'));
    assert.ok(object.customMetadata.generation);return object;
  };
  const generationA=(await checkLive(publicA.html)).customMetadata.generation;
  const history=async generation=>publications.get('history/'+pubId+'/'+generation+'/index.html');
  const archiveA=await history(generationA);assert.ok(archiveA);
  const archiveMeta=assetMetadata(archiveA);assert.equal(await archiveA.text(),publicA.html);
  const financialCounts=async()=>Promise.all(['payment_orders','entitlements'].map(async table=>(await db.prepare('SELECT COUNT(*) AS n FROM '+table).first()).n));
  const paidCounts=await financialCounts();assert.deepEqual(paidCounts,[1,1]);
  const ack=async(name,value)=>{
    const responsePromise=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
    await fields[name].fill(value);await expect(fields[name]).toHaveValue(value);
    const response=await responsePromise;assert.equal(response.status(),200);const saved=await response.json();
    expected[name]=value;assert.equal(saved.version,++version);assert.deepEqual(saved.draft,expected);
    assert.deepEqual(response.request().postDataJSON(),{version:version-1,draft:expected});
    await expect(page.locator('#save-state')).toHaveText('Saved');await savedState();
  };
  const changes={title:'Fictional revised event title',celebrants:'Fictional revised ಕುಟುಂಬ celebrants',
    description:'Fictional revised wording. '+('Our fictional gathering includes the exact words you chose. '.repeat(14)).trim(),
    eventDate:'2028-03-01',eventTime:'',venue:'Fictional revised venue',address:'',mapUrl:'',coverImageAlt:'Fictional revised cover description'};
  for(const [name,value] of Object.entries(changes))await ack(name,value);
  const previousVersion=version;
  const uploadResponse=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/uploads'&&r.request().method()==='POST');
  const saveResponse=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await page.locator('#cover-file').setInputFiles({name:'fictional-replacement-pixel.png',mimeType:'image/png',buffer:replacementPixel});
  const upload=await uploadResponse;assert.equal(upload.status(),201);const replaced=await upload.json();
  assert.ok(replaced.id);assert.notEqual(replaced.id,first.id);
  const replacement=await assetRow(replaced.id),replacementKey=key(replacement);
  assert.notEqual(replacement.sha256,firstRow.sha256);
  const saved=await saveResponse;assert.equal(saved.status(),200);const savedB=await saved.json();
  expected.coverImageAssetId=replaced.id;assert.equal(savedB.version,++version);
  assert.deepEqual(savedB.draft,expected);assert.deepEqual(saved.request().postDataJSON(),{version:previousVersion,draft:expected});
  await expect(page.locator('#save-state')).toHaveText('Saved');
  const currentB=await savedState();await ready(()=>page.reload(),currentB);await editorValues();
  await expect(page.locator('#cover-status')).toHaveText('Cover image attached.');
  assert.deepEqual(expected.sections,initial.sections);
  assert.equal(writes.length,Object.keys(changes).length+1);
  assert.deepEqual(uploads,[{type:'image/png',bytes:replacementPixel.length}]);
  const newMarkup=await readPreview(),dateB={date:'Wednesday, 1 March 2028'};
  const revisedPrivate=await checkVisible(newMarkup,expected,api+'/uploads/'+replacement.id,dateB);
  for(const obsolete of [initial.title,initial.celebrants,initial.description,initial.venue,initial.address,initial.mapUrl,initial.coverImageAlt,api+'/uploads/'+first.id]){
    assert.ok(!newMarkup.includes(obsolete),'obsolete private value '+obsolete);
  }
  // New private save is not a public action: guest stays exact first generation until deliberate republish.
  assert.deepEqual(await guest(),publicA);assert.equal((await readPublication()).publicPath,link);
  assert.equal(await assets.head(replacementKey),null);await exactAssets([firstKey]);
  assert.deepEqual(await financialCounts(),paidCounts);
  await json(await post(api+'/publish',{idempotencyKey:'fictional-cover-content-republish'},cookie),202);
  await promote();
  const publicationB=await readPublication();assert.equal(publicationB.publicPath,link);
  const publicB=await guest();assert.notEqual(publicB.etag,publicA.etag);
  assert.deepEqual(await checkVisible(publicB.html,expected,'https://assets.example.test/'+replacementKey,dateB),revisedPrivate);
  for(const obsolete of [initial.title,initial.celebrants,initial.description,initial.venue,initial.address,initial.mapUrl,initial.coverImageAlt,'https://assets.example.test/'+firstKey]){
    assert.ok(!publicB.html.includes(obsolete),'obsolete guest value '+obsolete);
  }
  const generationB=(await checkLive(publicB.html)).customMetadata.generation;assert.notEqual(generationB,generationA);
  const archiveB=await history(generationB);assert.ok(archiveB);assert.equal(await archiveB.text(),publicB.html);
  const unchangedArchive=await history(generationA);assert.ok(unchangedArchive);assert.deepEqual(assetMetadata(unchangedArchive),archiveMeta);assert.equal(await unchangedArchive.text(),publicA.html);
  assert.deepEqual(assetMetadata(await assets.head(firstKey)),oldAssetMeta,'previously released asset remains immutable, not revoked');
  const newAsset=await assets.head(replacementKey);assert.ok(newAsset);assert.equal(newAsset.customMetadata.sha256,replacement.sha256);assert.equal(newAsset.size,replacement.bytes);
  await exactAssets([firstKey,replacementKey]);assert.deepEqual(await financialCounts(),paidCounts);
  await savedState();assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);
  t.diagnostic('AT-A03 partial current V4: '+writes.length+' native ACKs and exact reload; explicit same-link fictional republish, cover and wording parity, previous asset/generation immutable. Palette/font persistence not covered.');
});
