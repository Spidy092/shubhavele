import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';
import {chromium} from 'playwright';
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
for(const navigation of [false,true])test('hidden duplicated text and galleries survive real editor saves without leaking before republish ('+(navigation?'explicit navigation v4':'legacy v1')+')', {timeout: 120_000}, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'local-checkout-fixture',
    CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret', PAYMENT_PRICE_PAISA: '12345',
    MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',
    PUBLIC_ASSET_ORIGIN:'https://assets.example.test', TEST_GATEWAY_ORIGIN: 'https://gateway.fixture.invalid',
    ...(navigation?{INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']})}:{}) ,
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
  const email='local-duplicate@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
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
  const readDraft=async()=>(await json(await appWorker.fetch(origin+api,{headers:{cookie}}),200)).draft;
  const uploaded=await json(await appWorker.fetch(origin+api+'/uploads',{
    method:'POST',headers:{origin,cookie,'content-type':'image/png'},
    body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC','base64')
  }),201);
  const first=[{id:'opening-note',type:'text',enabled:true,title:'Original greeting',text:'Welcome original guests'},
    {id:'family-gallery',type:'gallery',enabled:true,title:'Family gallery',images:[{assetId:uploaded.id,alt:'Original guest caption'}]}];
  const saved=await json(await appWorker.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
    body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional ceremony',sections:first}})}),200);
  const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?
    {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
  const pageErrors=[],outside=[];page.on('pageerror',e=>pageErrors.push(e.message));
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){outside.push(u.origin);return route.abort();}
    // The V4 regression examines only stored fictional metadata and public HTML.
    // No browser image or media retrieval, including private upload URLs.
    if(navigation&&['image','media'].includes(req.resourceType()))return route.abort();
    if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
      const h={'cookie':cookie,origin};const type=req.headers()['content-type'];if(type)h['content-type']=type;
      const response=await appWorker.fetch(req.url(),{method:req.method(),headers:h,body:req.postDataBuffer()||undefined,redirect:'manual'});
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }
    const p=path.join(root,'dist',u.pathname==='/app/'?'app/index.html':u.pathname);
    if(!p.startsWith(path.join(root,'dist')+path.sep))return route.abort();
    return route.fulfill({path:p});
  });
  await page.goto(origin+'/app/?invitation='+blank.id);
  if(navigation)assert.equal(await page.getByText('Hide a section to keep its content. Delete it to remove it from your draft. Duplicated sections start hidden.',{exact:true}).count(),1);
  const sections=page.locator('#section-list > [data-section]');
  const card=id=>sections.locator('xpath=self::*[@data-section="'+id+'"]');
  await card('opening-note').getByRole('button',{name:/^Duplicate section/}).press('Enter');
  await card('family-gallery').getByRole('button',{name:/^Duplicate section/}).click();
  const ids=await sections.evaluateAll(ns=>ns.map(n=>n.dataset.section));
  assert.equal(new Set(ids).size,4);assert.equal(ids[0],'opening-note');assert.equal(ids[2],'family-gallery');
  const [copy,gallery]=[ids[1],ids[3]];
  for(const id of [copy,gallery])assert.equal(await card(id).getByLabel('Show this section').isChecked(),false);
  await card(copy).locator('[data-field="title"]').fill('Family-only message');
  await card(copy).locator('[data-field="text"]').fill('Private text of our working copy');
  await card(gallery).locator('[data-field="title"]').fill('Private family album');
  let hiddenAsset,hiddenAssetKey,hiddenAssetUrl,originalAssetKey,assets,publications;
  if(navigation){
    // Independently generated, distinct valid red 1×1 PNG, not a real photograph.
    await card(gallery).getByRole('button',{name:'Remove photo 1 — Section 4',exact:true}).click();
    await card(gallery).getByLabel('Photo 1 description').waitFor({state:'detached'});
    await card(gallery).getByLabel('Add photo').setInputFiles({name:'fictional-hidden-pixel.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64')});
    await card(gallery).getByLabel('Photo 1 description').waitFor({state:'visible'});
    hiddenAsset=await db.prepare('SELECT id,sha256,storage_key,bytes,width,height FROM media WHERE invitation_id=? AND id<>?').bind(blank.id,uploaded.id).first();
    assert.ok(hiddenAsset);
    assert.notEqual(hiddenAsset.id,uploaded.id);
    assert.equal(hiddenAsset.width,1);assert.equal(hiddenAsset.height,1);
    const original=await db.prepare('SELECT sha256,storage_key FROM media WHERE id=?').bind(uploaded.id).first();
    assert.notEqual(hiddenAsset.sha256,original.sha256);
    originalAssetKey='customers/'+blank.id+'/'+original.sha256+'.'+original.storage_key.split('.').at(-1);
    hiddenAssetKey='customers/'+blank.id+'/'+hiddenAsset.sha256+'.png';
    hiddenAssetUrl='https://assets.example.test/'+hiddenAssetKey;
    assets=await runtime.getR2Bucket('PUBLIC_ASSETS','app-fixture');
    publications=await runtime.getR2Bucket('PUBLISHED_HTML','guest-fixture');
    assert.equal(await assets.head(hiddenAssetKey),null);
  }
  await card(gallery).getByLabel('Photo 1 description').fill('Private family photo caption');
  const save=async()=>{await page.getByRole('button',{name:'Save changes',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');};
  await save();
  const draft=await readDraft();
  assert.deepEqual(draft.sections.map(x=>x.id),ids);
  for(const [index,orig] of [[0,0],[2,1]])assert.deepEqual(draft.sections[index],saved.draft.sections[orig]);
  assert.equal(draft.sections[1].enabled,false);assert.equal(draft.sections[3].enabled,false);
  // Exact whole hidden rows, not just flags: every edited value persists.
  assert.deepEqual(draft.sections[1],{...saved.draft.sections[0],id:copy,enabled:false,title:'Family-only message',text:'Private text of our working copy'});
  assert.deepEqual(draft.sections[3],{...saved.draft.sections[1],id:gallery,enabled:false,title:'Private family album',images:[{...saved.draft.sections[1].images[0],assetId:navigation?hiddenAsset.id:uploaded.id,alt:'Private family photo caption'}]});
  assert.equal(draft.sections[3].images[0].assetId,navigation?hiddenAsset.id:uploaded.id);
  assert.equal(draft.sections[3].images[0].alt,'Private family photo caption');
  await page.reload();await card(copy).getByLabel('Show this section').waitFor();
  assert.deepEqual((await readDraft()).sections,draft.sections);
  const priv=async()=>(await appWorker.fetch(origin+'/preview/'+blank.id+'/',{headers:{cookie}})).text();
  const editedHidden=['Family-only message','Private text of our working copy','Private family album','Private family photo caption'];
  const hidden=html=>{for(const term of [copy,gallery,...editedHidden])assert.equal(html.includes(term),false,term);
    assert.ok(html.includes('Original guest caption'));assert.ok(html.includes('Welcome original guests'));};
  hidden(await priv());
  const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
  const payment=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});
  assert.equal(payment.status,303,await payment.clone().text());await payment.body?.cancel();
  assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
  const promote=async()=>json(await post('/__fixture/run-publication',{}),200);
  await promote();
  const publication=await json(await appWorker.fetch(origin+api+'/publication',{headers:{cookie}}),200);
  const link=publication.publicPath;assert.ok(link?.startsWith('/i/'));
  const guest=async()=>{const r=await guestWorker.fetch(origin+link);assert.equal(r.status,200);
    assert.match(r.headers.get('content-type')||'',/^text\/html\b/i);
    assert.match(r.headers.get('cache-control')||'',/must-revalidate/);
    return {html:await r.text(),etag:r.headers.get('etag')};};
  const revalidatePrior=async(prior,current)=>{
    assert.ok(prior.etag);assert.ok(current.etag);assert.notEqual(prior.etag,current.etag);
    const r=await guestWorker.fetch(origin+link,{headers:{'if-none-match':prior.etag}});
    assert.equal(r.status,200,'the previous generation cannot be reused as current content');
    assert.match(r.headers.get('content-type')||'',/^text\/html\b/i);
    assert.match(r.headers.get('cache-control')||'',/must-revalidate/);
    assert.equal(r.headers.get('etag'),current.etag);
    assert.equal(await r.text(),current.html);
    // The exact current HEAD is metadata only; no parallel content payload.
    const headerOnly=await guestWorker.fetch(origin+link,{method:'HEAD'});
    assert.equal(headerOnly.status,200);
    assert.match(headerOnly.headers.get('content-type')||'',/^text\/html\b/i);
    assert.equal(headerOnly.headers.get('etag'),current.etag);
    assert.equal(await headerOnly.text(),'');
  };
  const publicA=await guest();hidden(publicA.html);
  const pubId=link.split('/')[2];
  const liveKey='live/'+pubId+'/index.html';
  const history=async generation=>publications.get('history/'+pubId+'/'+generation+'/index.html');
  const assetMetadata=object=>({key:object.key,size:object.size,etag:object.etag,httpMetadata:object.httpMetadata,customMetadata:object.customMetadata});
  const omitHiddenAsset=markup=>{for(const value of [hiddenAsset.id,hiddenAsset.sha256,hiddenAssetKey,hiddenAssetUrl])assert.ok(!markup.includes(value),'hidden-only asset reference '+value);};
  const exactAssetKeys=async expected=>{
    const listed=await assets.list({prefix:'customers/'+blank.id+'/'});
    assert.deepEqual(listed.objects.map(item=>item.key).sort(),[...expected].sort());
  };
  const checkLive=async markup=>{
    const object=await publications.head(liveKey);assert.ok(object);
    assert.equal(object.key,liveKey);
    assert.equal(object.customMetadata.publicId,pubId);
    assert.equal(object.customMetadata.kind,'live');
    assert.equal(object.customMetadata.sha256,createHash('sha256').update(markup).digest('hex'));
    assert.ok(object.customMetadata.generation);
    return object;
  };
  let generationA,historyA;
  if(navigation){
    omitHiddenAsset(publicA.html);
    assert.equal(await assets.head(hiddenAssetKey),null);
    await exactAssetKeys([originalAssetKey]);
    const liveA=await checkLive(publicA.html);generationA=liveA.customMetadata.generation;
    omitHiddenAsset(JSON.stringify(liveA.customMetadata));
    const archivedA=await history(generationA);assert.ok(archivedA);historyA=await archivedA.text();
    assert.equal(historyA,publicA.html);omitHiddenAsset(historyA);
    assert.ok(!JSON.stringify(publication).includes(hiddenAssetUrl));
  }
  const anchors=html=>page.evaluate(markup=>{
    const doc=new DOMParser().parseFromString(markup,'text/html');
    const ids=[...doc.querySelectorAll('[id]')].map(el=>el.id);
    const links=[...doc.querySelectorAll('a[href^="#"]')].map(el=>el.getAttribute('href').slice(1)).filter(Boolean);
    return {ids,links};
  },html);
  const A=await anchors(publicA.html);
  for(const id of [copy,gallery]){assert.ok(!A.ids.includes('section-'+id));assert.ok(!A.links.includes('section-'+id));assert.ok(!A.links.includes('guest-section-'+id));assert.ok(!A.ids.includes('guest-section-'+id));}
  // Legacy remains exactly pinned; only a separately selected v4 new invitation includes navigation.
  for(const target of A.links)assert.ok(A.ids.includes(target),target);
  for(const id of [copy,gallery])await card(id).getByLabel('Show this section').check();
  await save();
  const privateB=await priv();assert.ok(privateB.includes('Private family photo caption'));
  for(const term of editedHidden)assert.ok(privateB.includes(term),'shown private preview: '+term);
  const shownRows=(await readDraft()).sections;
  assert.deepEqual(shownRows,draft.sections.map(section=>[copy,gallery].includes(section.id)?{...section,enabled:true}:section),'show restores exact whole edited rows except enabled');
  if(navigation){
    const shown=await readDraft();
    assert.deepEqual(shown.sections[3],{...draft.sections[3],enabled:true});
    assert.equal(await assets.head(hiddenAssetKey),null);
  }
  assert.deepEqual(await guest(),publicA,'saving does not publish');
  await json(await post(api+'/publish',{idempotencyKey:'republish-hidden-duplicates'},cookie),202);
  await promote();
  const publicB=await guest();assert.notEqual(publicB.etag,publicA.etag);
  await revalidatePrior(publicA,publicB);
  const B=await anchors(publicB.html);
  for(const id of ids)assert.ok(B.ids.includes('section-'+id),id);
  for(const target of B.links)assert.ok(B.ids.includes(target),target);
  const linked=B.links.filter(target=>ids.some(id=>target==='guest-section-'+id));
  assert.equal(linked.length,navigation?ids.length:0);
  if(navigation)for(const id of ids)assert.ok(B.ids.includes('guest-section-'+id),id);
  t.diagnostic('Visible-section anchors linked by the served guest page: '+linked.length+'/'+ids.length);
  assert.ok(publicB.html.includes('Private text of our working copy'));assert.ok(publicB.html.includes('Private family photo caption'));
  for(const term of editedHidden)assert.ok(publicB.html.includes(term),'shown guest payload: '+term);
  if(navigation){
    assert.ok(publicB.html.includes(hiddenAssetUrl));
    assert.equal((await json(await appWorker.fetch(origin+api+'/publication',{headers:{cookie}}),200)).publicPath,link);
    const exposed=await assets.head(hiddenAssetKey);assert.ok(exposed);
    assert.equal(exposed.customMetadata.sha256,hiddenAsset.sha256);assert.equal(exposed.size,hiddenAsset.bytes);
    await exactAssetKeys([originalAssetKey,hiddenAssetKey]);
    const priorAsset=assetMetadata(exposed);
    const liveB=await checkLive(publicB.html);
    const generationB=liveB.customMetadata.generation;assert.notEqual(generationB,generationA);
    const archivedB=await history(generationB);assert.ok(archivedB);assert.equal(await archivedB.text(),publicB.html);
    // Hide the same two copies again; retained private values do not imply erasure of earlier shared assets.
    for(const id of [copy,gallery])await card(id).getByLabel('Show this section').uncheck();
    await save();
    assert.deepEqual((await readDraft()).sections,draft.sections);
    assert.deepEqual(await guest(),publicB,'hiding in draft alone does not publish');
    await json(await post(api+'/publish',{idempotencyKey:'republish-hidden-duplicates-again'},cookie),202);
    await promote();
    const publicC=await guest();assert.notEqual(publicC.etag,publicB.etag);hidden(publicC.html);omitHiddenAsset(publicC.html);
    await revalidatePrior(publicB,publicC);
    const C=await anchors(publicC.html);
    for(const id of [copy,gallery])for(const target of ['section-'+id,'guest-section-'+id]){
      assert.ok(!C.ids.includes(target));assert.ok(!C.links.includes(target));
    }
    for(const target of C.links)assert.ok(C.ids.includes(target),target);
    assert.equal((await json(await appWorker.fetch(origin+api+'/publication',{headers:{cookie}}),200)).publicPath,link);
    const liveC=await checkLive(publicC.html);
    const generationC=liveC.customMetadata.generation;
    assert.notEqual(generationC,generationA);assert.notEqual(generationC,generationB);
    omitHiddenAsset(JSON.stringify(liveC.customMetadata));
    const archivedC=await history(generationC);assert.ok(archivedC);
    assert.equal(await archivedC.text(),publicC.html);omitHiddenAsset(publicC.html);
    assert.equal(await (await history(generationA)).text(),historyA);
    assert.equal(await (await history(generationB)).text(),publicB.html);
    assert.deepEqual(assetMetadata(await assets.head(hiddenAssetKey)),priorAsset,'already released asset remains immutable; hiding is not revocation');
    await exactAssetKeys([originalAssetKey,hiddenAssetKey]);
    t.diagnostic('V4 hidden-only asset excluded from current guest HTML and newly published asset keys; prior released object remained unchanged.');
  }
  assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);
});
