import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {generateKeyPair,exportJWK,createLocalJWKSet,SignJWT} from 'jose';
import {createHostedTeamTestEntry,createHostedTestProviderFetcher} from '../deploy/team-test-checkout/entry.mjs';
import {renderInactiveConfig} from '../deploy/team-test-checkout/render-inactive-config.mjs';
import {eligible,packagePilotAssets} from '../deploy/team-test-checkout/prepare-assets.mjs';
const origin='https://package.fictional.test',merchant='fictional-package',price=12345;
const config={origin,namespace:'team-test-fictional-package',issuer:'https://fictional-package.cloudflareaccess.com',audience:'fictional-audience',merchantRef:merchant,pricePaisa:price,offerVersion:'test-package',days:30,members:[{accessSubject:'fictional-access',appSubject:'fictional-app',email:'fictional@example.test'}]};
const env={APP_ORIGIN:origin,APP_ENV:'staging',TEAM_TEST_ONLY:'true',TEAM_TEST_NAMESPACE:config.namespace,TEAM_TEST_PILOT_APPROVED:'true',
 TEAM_TEST_AUTHORITY_JSON:JSON.stringify(config),PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_MERCHANT_REF:merchant,
 RAZORPAY_TEST_KEY_ID:'rzp_test_FictionalPackage',RAZORPAY_TEST_KEY_SECRET:'fictional_package_only',PAYMENT_PRICE_PAISA:String(price),
 TEST_HOSTING_OFFER:'{"version":"test-package","days":30}',RAZORPAY_TEST_OFFER_KEY:'test-package.30.INR.12345',
 TEAM_TEST_DB:{},TEAM_TEST_DRAFTS:{},TEAM_TEST_PUBLISHED_HTML:{},TEAM_TEST_PUBLIC_ASSETS:{},TEAM_TEST_AUTH_SECRET:'fictional-only-private-app-secret-32chars'};
test('explicit deployment entry gates static assets by authentic Access token and exact isolated config; no provider calls',async()=>{
 const keys=await generateKeyPair('RS256',{extractable:true}),jwk=await exportJWK(keys.publicKey);jwk.kid='fictional-package';jwk.alg='RS256';
 const token=await new SignJWT({type:'app',email:'fictional@example.test'}).setProtectedHeader({alg:'RS256',kid:jwk.kid}).setIssuer(config.issuer).setAudience(config.audience).setSubject('fictional-access').setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);
 let providerCalls=0,staticCalls=0;
 const scoped={...env,TEAM_TEST_STATIC:{fetch(req){staticCalls++;assert.equal(req.headers.has('Cookie'),false);assert.equal(req.headers.has('Authorization'),false);assert.equal(req.headers.has('CF-Access-Jwt-Assertion'),false);return new Response('fictional app')}}};
 const entry=createHostedTeamTestEntry({keySource:createLocalJWKSet({keys:[jwk]}),fetchImpl:()=>{providerCalls++;throw Error('no provider')}});
 const req=(path='/app/',auth=token,host=origin)=>new Request(host+path,{headers:{...(auth?{'CF-Access-Jwt-Assertion':auth}:{}),Cookie:'fictional',Authorization:'fictional'}});
 assert.equal((await entry.fetch(req(),{})).status,404);
 for(const bad of [{TEAM_TEST_PILOT_APPROVED:'false'},{APP_ENV:'production'},{RAZORPAY_TEST_ENABLED:'false'},{RAZORPAY_TEST_KEY_ID:'rzp_live_Fictional'},{TEAM_TEST_AUTHORITY_JSON:'{}'},{DB:{}},{TEAM_TEST_STATIC:undefined}]){
  assert.equal((await entry.fetch(req(),{...scoped,...bad})).status,404);
 }
 assert.equal((await entry.fetch(req('/app/',null),scoped)).status,404);
 assert.equal((await entry.fetch(req('/app/','invalid'),scoped)).status,404);
 assert.equal((await entry.fetch(req('/app/',token,'https://shubhavele.life'),scoped)).status,404);
 assert.equal((await entry.fetch(req('/i/fictional/'),scoped)).status,404);
 const result=await entry.fetch(req(),scoped);assert.equal(result.status,200);assert.equal(await result.text(),'fictional app');
 assert.equal(result.headers.get('Cache-Control'),'private, no-store');assert.equal(staticCalls,1);assert.equal(providerCalls,0);
});
test('explicit TEST provider boundary only allows exact operations, pinned amount and TEST authorization',async()=>{
 const seen=[],adapter=createHostedTestProviderFetcher(env,config,async(url,options)=>{seen.push({url,options});return Response.json({ok:true})});
 const auth='Basic '+btoa(env.RAZORPAY_TEST_KEY_ID+':'+env.RAZORPAY_TEST_KEY_SECRET),base='https://api.razorpay.com/v1/';
 const opts={method:'POST',redirect:'error',headers:{Authorization:auth,Cookie:'fictional'},body:JSON.stringify({amount:price,currency:'INR',receipt:'fictional',partial_payment:false})};
 assert.equal((await adapter(base+'orders',opts)).status,200);
 for(const path of ['orders?receipt=fictional&count=100&skip=0','orders/order_Fictional','orders/order_Fictional/payments','payments/pay_Fictional'])
   assert.equal((await adapter(base+path,{method:'GET',redirect:'error',headers:{Authorization:auth}})).status,200);
 assert.equal(seen.length,5);assert.equal(seen[0].options.redirect,'error');assert.equal(Object.hasOwn(seen[0].options.headers,'Cookie'),false);
 for(const [url,input] of [[base+'orders',{...opts,redirect:'follow'}],[base+'orders',{...opts,body:opts.body.replace('12345','100')}],
  ['https://other.fictional.test/v1/orders',opts],[base+'orders',{...opts,headers:{Authorization:'wrong'}}],
  [base+'payments/pay_Fictional/refund',opts],[base+'orders/order_Fictional',{...opts,method:'DELETE'}],
  [base+'orders?receipt=fictional&count=100&skip=0&extra=x',{method:'GET',redirect:'error',headers:{Authorization:auth}}]])
  assert.equal((await adapter(url,input)).status,502);
 assert.equal(seen.length,5);
 assert.equal(createHostedTestProviderFetcher({...env,RAZORPAY_TEST_KEY_ID:'rzp_live_Fictional'},config,()=>{}),null);
});
test('config rendering is always inactive and isolated; no route or production binding names',async()=>{
 const sample=JSON.parse(await fs.readFile(new URL('../deploy/team-test-checkout/wrangler.example.jsonc',import.meta.url),'utf8'));
 const worker='shubhavele-team-test-fictional',spec={slug:'fictional',origin:'https://team-test-fictional.shubhavele.life',databaseName:worker+'-db',
  databaseId:'12345678-1234-4234-8234-123456789abc',buckets:{drafts:worker+'-drafts',publicationHold:worker+'-publication-hold',assets:worker+'-assets'}};
 const c=renderInactiveConfig(spec,sample);assert.equal(c.workers_dev,false);assert.equal(c.preview_urls,false);assert.deepEqual(c.routes,[]);
 assert.equal(c.assets.run_worker_first,true);assert.equal(c.assets.binding,'TEAM_TEST_STATIC');assert.equal(c.vars.TEAM_TEST_PILOT_APPROVED,'false');assert.equal(c.vars.RAZORPAY_TEST_ENABLED,'false');
 assert.deepEqual(c.d1_databases.map(x=>x.binding),['TEAM_TEST_DB']);
 assert.deepEqual(c.r2_buckets.map(x=>x.binding),['TEAM_TEST_DRAFTS','TEAM_TEST_PUBLISHED_HTML','TEAM_TEST_PUBLIC_ASSETS']);
 assert.throws(()=>renderInactiveConfig({...spec,origin:'https://shubhavele.life'},sample));
 assert.throws(()=>renderInactiveConfig({...spec,buckets:{...spec.buckets,drafts:'shubhavele-live-drafts'}},sample));
 assert.throws(()=>renderInactiveConfig(spec,{...sample,workers_dev:true}));
});
test('production Studio bytes are copied exactly into a new narrow static package; stale or private assets cannot silently pass',async t=>{
 const temp=await fs.mkdtemp(resolve(tmpdir(),'team-pilot-package-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 const dist=resolve(temp,'dist'),output=resolve(temp,'output'),manifest=resolve(temp,'manifest.json');
 const studio=Buffer.from('fictional studio'),checkout=Buffer.from('fictional checkout');
 for(const [path,data] of Object.entries({'app/index.html':'<meta name="robots" content="noindex"><script src="/app/studio.js"></script>','app/studio.js':studio,'app/studio.css':'fictional css','app/razorpay-test-checkout.js':checkout,'_astro/test.js':'bundle','brand/logo.svg':'logo','research/index.html':'private','app/operator-mfa/index.html':'other','media/song.mp3':'fictional bytes'})){
   await fs.mkdir(resolve(dist,path,'..'),{recursive:true});await fs.writeFile(resolve(dist,path),data);
 }
 const record=await packagePilotAssets({dist,output,manifest,sourceHead:'a'.repeat(40),sourceStudio:studio,sourceCheckout:checkout});
 assert.deepEqual(record.files.map(x=>x.path),['_astro/test.js','app/index.html','app/razorpay-test-checkout.js','app/studio.css','app/studio.js','brand/logo.svg']);
 assert.ok((await fs.readFile(resolve(output,'app/studio.js'))).equals(studio));
 assert.deepEqual(JSON.parse(await fs.readFile(manifest,'utf8')),record);
 assert.equal(eligible('art/naadu-small.webp'),true);assert.equal(eligible('art/private.json'),false);
 assert.equal(eligible('research/index.html'),false);assert.equal(eligible('app/operator-mfa/index.html'),false);assert.equal(eligible('media/song.mp3'),false);assert.equal(eligible('assets/.env'),false);
 await assert.rejects(packagePilotAssets({dist,output:resolve(temp,'stale'),manifest:resolve(temp,'stale.json'),sourceHead:'a'.repeat(40),sourceStudio:Buffer.from('stale'),sourceCheckout:checkout}));
 await assert.rejects(packagePilotAssets({dist,output,manifest:resolve(temp,'again.json'),sourceHead:'a'.repeat(40),sourceStudio:studio,sourceCheckout:checkout}));
});
