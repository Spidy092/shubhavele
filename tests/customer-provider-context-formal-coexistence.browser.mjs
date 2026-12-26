// Actual local native owner GET + compiled Customer UI, text-only display/cache
// coexistence. Synthetic persisted active TEST order metadata only; no SDK,
// checkout/start/verify/capture, real merchant, media, provider or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {emptyNaaduFormalV8Draft} from '../workers/shared/naadu-formal-v8.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_PROVIDER_STATIC_DIST||'dist');
const priorFormal=process.env.CUSTOMER_PROVIDER_PRIOR_FORMAL_DIST;
const priorPreFormal=process.env.CUSTOMER_PROVIDER_PRIOR_PREFORMAL_DIST;
const priorPreProvider=process.env.CUSTOMER_PROVIDER_PRIOR_PREPROVIDER_DIST;
const captures=process.env.CUSTOMER_PROVIDER_CAPTURE_DIR;
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
const price=12345,offer='test-provider-context.30.INR.12345',appOrder='shv_'+'b'.repeat(32);
const label='Razorpay · Test mode (no real charge)';
const blobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const baseMigrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const asSql=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const optionalSql=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);

test('native checked Razorpay TEST order label and formal private-only controls coexist across exact current and cached compiled shells',{timeout:240000},async t=>{
 assert.ok(priorFormal&&priorPreFormal&&priorPreProvider,'exact prior compiled shell artifact paths are required');
 const binding={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_FORMAL_NAADU_RELEASE:JSON.stringify({version:8,approvalRef:'fictional-provider-display-only',effectiveAt:1,templates:['naadu']}),
  PAYMENT_PRICE_PAISA:String(price),TEST_HOSTING_OFFER:JSON.stringify({version:'test-provider-context',days:30}),
  PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:offer,
  RAZORPAY_TEST_MERCHANT_REF:'fictional-context-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_FictionalContext01',
  RAZORPAY_TEST_KEY_SECRET:'fictional-display-fixture-not-real',
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',PUBLIC_ASSET_ORIGIN:'https://assets.example.invalid'};
 const compiled=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'display-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings:binding,
   outboundService:'deny-egress',d1Databases:{DB:'display-fixture-db'},
   r2Buckets:{DRAFTS:'unused-drafts',PUBLISHED_HTML:'unused-live',PUBLIC_ASSETS:'unused-assets'}},
  {name:'deny-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',
   serviceBindings:{DENY(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(outgoing,[])});
 const db=await mf.getD1Database('DB','display-app'),worker=await mf.getWorker('display-app');
 for(const path of baseMigrations)await db.batch(asSql(await readFile(resolve(root,'workers/application/migrations',path),'utf8')).map(x=>db.prepare(x)));
 for(const name of ['formal-invitation-review','razorpay-test'])await db.batch(optionalSql(await readFile(resolve(root,'workers/application/optional-migrations',name,'0001.sql'),'utf8')).map(x=>db.prepare(x)));
 const first=(q,...a)=>db.prepare(q).bind(...a).first();
 const run=(q,...a)=>db.prepare(q).bind(...a).run();
 let cookies=[];
 const direct=(path,{method='GET',data}={})=>worker.fetch(origin+path,{method,redirect:'manual',
  headers:{...(cookies.length?{Cookie:cookies.join('; ')}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(p,status=200)=>{const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json()};
 const email='fictional-provider-context@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(direct('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional context owner',email,password}}));
 const mail=await readAuthEmail(binding,await first("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([200,302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await direct('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
 cookies=signed.headers.getSetCookie().map(x=>x.split(';')[0]);assert.ok(cookies.length);await json(signed);
 const user=(await json(direct('/api/auth/get-session'))).user;assert.equal(user.emailVerified,true);
 const create=async templateId=>json(direct('/api/invitations',{method:'POST',data:{templateId}}),201);
 const save=async(item,draft)=>json(direct('/api/invitations/'+item.id,{method:'PUT',data:{version:item.version,draft}}));
 const legacyCreated=await create('classic-ivory');
 const legacy=await save(legacyCreated,{...legacyCreated.draft,title:'Fictional ordinary TEST invitation'});
 const formalCreated=await create('naadu');assert.deepEqual(formalCreated.draft,emptyNaaduFormalV8Draft());
 const formal=await save(formalCreated,{...formalCreated.draft,title:'Fictional formal private invitation',
  sections:[{id:'formal-one',type:'text',title:'Fictional formal wording',text:'Fictional private-only words',enabled:true}],
  formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:'Fictional host'}],functionIds:[]}]});
 const revisionId='11111111-1111-4111-8111-111111111111',now=Date.now();
 const snapshot={...legacy.draft,_versions:{schema:1,template:1,renderer:1}};
 await run('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)',revisionId,legacy.id,legacy.version,JSON.stringify(snapshot),now);
 // Known synthetic stored order -> actual native paid-order read. No payment
 // create call, provider-side object, capture, entitlement or publication.
 await run(`INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,
  provider_order_id,created_at,expires_at,hosting_offer,hosting_days,provider_mode,merchant_ref,provider_receipt,payer_subject)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,appOrder,legacy.id,revisionId,price,'INR','razorpay','fictional-context-idempotency',
  'active','order_FictionalContextDisplay',now,now+600000,offer,30,'test','fictional-context-merchant',appOrder,user.id);
 const savedOrder=await first('SELECT * FROM payment_orders WHERE id=?',appOrder);
 const actualSummary=(await json(direct('/api/invitations/'+legacy.id+'/orders'))).order;
 assert.deepEqual(actualSummary,{orderId:appOrder,invitationId:legacy.id,revisionId,status:'active',amountPaisa:price,currency:'INR',
  expiresAt:now+600000,entitled:false,entitlementOrderId:null,duplicateCapture:false,paymentProvider:'razorpay',paymentMode:'test'});
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());if(captures)await mkdir(resolve(captures),{recursive:true});
 // Cache mix is exact old HTML and its hashed text assets plus new unversioned
 // studio JS. Current shell is the actual current build. No synthesized HTML.
 const cases=[
  {name:'current',shellDist:dist,provider:true,formalShell:true},
  {name:'formal-pre-provider',shellDist:resolve(priorFormal),provider:false,formalShell:true,htmlBlob:'779188cc6a8b2b831ad9bbbcd61aabd3f1bfb276'},
  {name:'pre-formal-provider',shellDist:resolve(priorPreFormal),provider:true,formalShell:false,htmlBlob:'75c40bbf927ea263f1b5b23c402eb2a822c43ccb'},
  {name:'pre-formal-pre-provider',shellDist:resolve(priorPreProvider),provider:false,formalShell:false,htmlBlob:'324bd2d1642a8e2a63742e5a89b81c020aab107b'}
 ];
 assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),blobHash(await readFile(resolve(root,'public/app/studio.js'))),'actual current unversioned app JS matches exact combined source');
 for(const scenario of cases){
  const htmlBytes=await readFile(resolve(scenario.shellDist,'app/index.html'));
  if(scenario.htmlBlob)assert.equal(blobHash(htmlBytes),scenario.htmlBlob,scenario.name+' exact cached HTML');
  const html=htmlBytes.toString('utf8');
  assert.equal(html.includes('id="checkout-provider"'),scenario.provider,scenario.name);
  assert.equal(html.includes('id="formal-permanent-controls"'),scenario.formalShell,scenario.name);
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  try{
   await ctx.addCookies(cookies.map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}}));
   const requests=[],unexpected=[],errors=[],cachedPaths=[];
   await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),method=req.method();
    if(url.origin!==origin){unexpected.push('outside '+url.origin);return route.abort();}
    if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(url.pathname)||url.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
    if(!['GET','HEAD'].includes(method)){unexpected.push(method+' '+url.pathname);return route.abort();}
    if(url.pathname.startsWith('/api/')){
     const headers=await req.allHeaders();delete headers['content-length'];
     const response=await worker.fetch(req.url(),{method,headers,redirect:'manual'});
     const raw=Buffer.from(await response.arrayBuffer());
     requests.push({method,path:url.pathname,status:response.status,order:url.pathname==='/api/invitations/'+legacy.id+'/orders'?JSON.parse(raw.toString('utf8')).order:undefined});
     const outgoingHeaders=Object.fromEntries(response.headers);delete outgoingHeaders['content-length'];delete outgoingHeaders['content-encoding'];
     return route.fulfill({status:response.status,headers:outgoingHeaders,body:raw});
    }
    if(url.pathname==='/app/')return route.fulfill({status:200,contentType:'text/html',body:html});
    // Exact previous hashed text resources belong to the old cached HTML.
    // New unversioned app/studio.js and other application modules always
    // come from the current combined build; do not fetch a remote fallback.
    const cacheable=url.pathname.startsWith('/_astro/');
    const roots=cacheable&&scenario.shellDist!==dist?[scenario.shellDist,dist]:[dist];
    for(const dir of roots)try{
     let file=resolve(dir,'.'+decodeURIComponent(url.pathname));assert.ok(file.startsWith(dir+sep));
     if((await stat(file)).isDirectory())file=resolve(file,'index.html');
     const type=mime[extname(file)];if(!type)return route.abort();
     const bytes=await readFile(file);if(dir!==dist)cachedPaths.push(url.pathname);
     return route.fulfill({status:200,contentType:type,body:bytes});
    }catch{}
    return route.fulfill({status:404,body:''});
   });
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
   const orderRead=()=>page.waitForResponse(r=>r.url()===origin+'/api/invitations/'+legacy.id+'/orders'&&r.request().method()==='GET');
   const firstRead=orderRead();
   await page.goto(origin+'/app/?invitation='+legacy.id,{waitUntil:'domcontentloaded',timeout:30000});
   const title=page.locator('#draft-form [name="title"]'),provider=page.locator('#checkout-provider');
   const check=page.getByRole('button',{name:'Check payment status'});
   await expect(title).toHaveValue(legacy.draft.title);
   const observed=await firstRead;assert.equal(observed.status(),200,scenario.name);
   assert.deepEqual((await observed.json()).order,actualSummary,scenario.name);
   await expect(check).toBeVisible();await expect(page.locator('#checkout')).toBeHidden();
   if(scenario.provider){
    await expect(provider).toBeVisible();await expect(provider).toHaveText(label);
    await expect(check).toHaveAccessibleDescription(label);
   }else await expect(provider).toHaveCount(0);
   if(captures)await page.locator('#editor').screenshot({path:resolve(captures,scenario.name+'-ordinary.png')});
   const formalButton=page.getByRole('button',{name:formal.draft.title,exact:true});
   await formalButton.click();
   await expect(formalButton).toHaveAttribute('aria-current','true');
   if(scenario.formalShell)await expect(title).toHaveValue(formal.draft.title);
   // First capture actual rendered state before assertions so a cache-skew
   // failure has visual evidence; never invoke external controls.
   if(captures)await page.locator('#editor').screenshot({path:resolve(captures,scenario.name+'-formal.png')});
   if(scenario.provider){await expect(provider).toBeHidden();await expect(provider).toHaveText('');}
   for(const control of ['#share-preview','#checkout','#refresh-payment','#publish','#refresh-publication','#publication-correction','#review-publication-correction']){
    await expect(page.locator(control),scenario.name+' external '+control).toBeHidden();
   }
   if(scenario.formalShell){
    await expect(page.locator('#formal-share-controls')).toBeHidden();await expect(page.locator('#formal-permanent-controls')).toBeHidden();
    await expect(page.locator('#formal-release-note')).toBeVisible();
    await expect(page.locator('#private-preview')).toHaveAttribute('href','/preview/'+formal.id+'/');
   }else{
    await expect(page.locator('#draft-form')).toBeHidden();
    await expect(page.locator('#private-preview')).not.toHaveAttribute('href',/./);
    await expect(page.getByText(/formal invitation is unavailable/i)).toBeVisible();
   }
   assert.ok(!requests.some(x=>new RegExp('^/api/invitations/'+formal.id+'/(orders|previews|publication|publish)(?:/|$)').test(x.path)),scenario.name+' external formal read');
   // Navigation back to the ordinary exact order restores normal controls.
   const restoredRead=orderRead();
   await page.getByRole('button',{name:legacy.draft.title,exact:true}).click();
   await expect(title).toHaveValue(legacy.draft.title);
   const restored=await restoredRead;assert.equal(restored.status(),200,scenario.name);
   assert.deepEqual((await restored.json()).order,actualSummary,scenario.name);
   await expect(check).toBeVisible();await expect(page.locator('#checkout')).toBeHidden();
   if(scenario.provider){await expect(provider).toBeVisible();await expect(provider).toHaveText(label);}
   else await expect(provider).toHaveCount(0);
   assert.deepEqual(unexpected,[],scenario.name);assert.deepEqual(errors,[],scenario.name);
   t.diagnostic(scenario.name+' completed actual native GET/UI checks; exact old cached text assets served '+cachedPaths.length);
  }finally{await ctx.close();}
 }
 assert.deepEqual(await first('SELECT * FROM payment_orders WHERE id=?',appOrder),savedOrder);
 assert.equal((await first('SELECT count(*) n FROM payment_orders')).n,1);
 assert.equal((await first('SELECT count(*) n FROM revisions')).n,1);
 for(const table of ['payment_captures','entitlements','preview_grants','publication_jobs','publication_live','formal_invitation_reviews','reconciliation_cooldowns']){
  assert.equal((await first('SELECT count(*) n FROM '+table)).n,0,table);
 }
 assert.deepEqual(outgoing,[]);
});
