import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const local='https://localhost:8788',host='https://team-checkout.fictional.test',issuer='https://fictional-team.cloudflareaccess.com',aud='fictional-access-audience';
const secret='fictional_team_test_only',merchant='fictional-team-binding',price=12345,offer='test-team-pilot.30.INR.12345';
const bindings={APP_ORIGIN:host,APP_ENV:'staging',TEAM_TEST_ONLY:'true',TEAM_TEST_NAMESPACE:'team-test-fictional',
 TEAM_TEST_AUTH_SECRET:'fictional-team-auth-secret-more-than-thirty-two',TEST_BOOT_OUTBOX:'fictional-team-outbox-more-than-thirty-two',
 PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_MERCHANT_REF:merchant,
 RAZORPAY_TEST_KEY_ID:'rzp_test_FictionalTeamOnly',RAZORPAY_TEST_KEY_SECRET:secret,PAYMENT_PRICE_PAISA:String(price),
 TEST_HOSTING_OFFER:'{"version":"test-team-pilot","days":30}',RAZORPAY_TEST_OFFER_KEY:offer};
const code=`
import {createApp} from './workers/application/index.mjs';
import {createTeamTestCheckoutPilot} from './deploy/team-test-checkout/pilot.mjs';
import {createLocalJWKSet} from 'jose';
const local='https://localhost:8788',host='https://team-checkout.fictional.test';
const ordinary=createApp();let team=null,mode='',order=null,captured=false;const calls=[];
function mapped(env){return {DB:env.TEAM_TEST_DB,DRAFTS:env.TEAM_TEST_DRAFTS,PUBLISHED_HTML:env.TEAM_TEST_PUBLISHED_HTML,PUBLIC_ASSETS:env.TEAM_TEST_PUBLIC_ASSETS,BETTER_AUTH_SECRET:env.TEAM_TEST_AUTH_SECRET,APP_ORIGIN:local,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',AUTH_EMAIL_OUTBOX_KEY:env.TEST_BOOT_OUTBOX,PUBLIC_ASSET_ORIGIN:'https://assets.fictional.test'}}
const collection=items=>({entity:'collection',count:items.length,items});
const fetcher=async(url,options)=>{
 const u=new URL(url);if(u.origin!=='https://api.razorpay.com'||options.redirect!=='error')throw Error('fixture denied');
 calls.push([options.method,u.pathname]);
 if(u.pathname==='/v1/orders'&&options.method==='POST'){
  const x=JSON.parse(options.body);if(x.amount!==12345||x.currency!=='INR'||x.partial_payment!==false)throw Error('fixture quote mismatch');
  order={entity:'order',id:'order_FictionalTeam1',receipt:x.receipt,amount:x.amount,currency:'INR',amount_paid:0,amount_due:x.amount,status:'created'};return Response.json(order);
 }
 if(!order)throw Error('fixture order missing');
 const payment={entity:'payment',id:'pay_FictionalTeam1',order_id:order.id,amount:order.amount,currency:'INR',status:'captured',captured:true,amount_refunded:0,refund_status:null};
 if(u.pathname==='/v1/orders/'+order.id)return Response.json(captured?{...order,status:'paid',amount_paid:order.amount,amount_due:0}:order);
 if(u.pathname==='/v1/orders/'+order.id+'/payments')return Response.json(collection(captured?[payment]:[]));
 if(u.pathname==='/v1/payments/'+payment.id)return Response.json(payment);
 if(u.pathname==='/v1/orders')return Response.json(collection([order]));
 throw Error('unexpected fixture path');
};
export default {fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.origin===local){
  if(u.pathname==='/__fixture/config'&&req.method==='POST')return(async()=>{
   const x=await req.json();
   if(x.members)team=createTeamTestCheckoutPilot({origin:host,namespace:'team-test-fictional',issuer:'https://fictional-team.cloudflareaccess.com',audience:'fictional-access-audience',merchantRef:'fictional-team-binding',pricePaisa:12345,offerVersion:'test-team-pilot',days:30,members:x.members},{providerFetcher:fetcher,keySource:createLocalJWKSet(x.jwks)});
   if(typeof x.mode==='string')mode=x.mode;
   if(x.capture)captured=true;
   return Response.json({ok:true});
  })();
  if(u.pathname==='/__fixture/calls')return Response.json(calls);
  return ordinary.fetch(req,mapped(env),ctx);
 }
 if(mode==='default')return ordinary.fetch(req,{...env,...mapped(env),APP_ORIGIN:host,APP_ENV:'staging',AUTH_LOCAL_DEV:undefined,AUTH_EMAIL_MODE:undefined,TEAM_TEST_ONLY:'true'},ctx);
 if(mode==='production')env={...env,APP_ENV:'production'};
 if(mode==='live-key')env={...env,RAZORPAY_TEST_KEY_ID:'rzp_live_FictionalNeverReal'};
 if(mode==='missing')env={...env,TEAM_TEST_NAMESPACE:undefined};
 if(mode==='shared')env={...env,DB:env.TEAM_TEST_DB};
 if(mode==='unconfigured')return Response.json({}, {status:404});
 return team?team.fetch(req,env,ctx):Response.json({}, {status:404});
}};
`;
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const sql=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
test('actual isolated hosted team TEST application binds both identities and captures only evidence, no grant/job or public delivery',{timeout:180000},async t=>{
 const keys=await generateKeyPair('RS256',{extractable:true}),jwk=await exportJWK(keys.publicKey);jwk.kid='fictional-team-key';jwk.alg='RS256';
 const jwt=(sub,email,opts={})=>new SignJWT({type:'app',email}).setProtectedHeader({alg:'RS256',kid:jwk.kid}).setIssuer(opts.issuer??issuer).setAudience(opts.aud??aud).setSubject(sub).setIssuedAt().setExpirationTime(opts.exp??'5m').sign(keys.privateKey);
 const compiled=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'team',routes:[host+'/*'],compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings,outboundService:'deny-egress',
   d1Databases:{TEAM_TEST_DB:'team-db'},r2Buckets:{TEAM_TEST_DRAFTS:'team-drafts',TEAM_TEST_PUBLISHED_HTML:'team-live',TEAM_TEST_PUBLIC_ASSETS:'team-assets'},
   serviceBindings:{TEAM_TEST_STATIC(){return new Response('fictional isolated static shell')}}},
  {name:'deny-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',serviceBindings:{DENY(){outbound.push(1);return new Response(null,{status:502})}}}
 ]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('TEAM_TEST_DB','team'),worker=await mf.getWorker('team');
 for(const name of migrations)await db.batch(sql(await fs.readFile('workers/application/migrations/'+name,'utf8')).map(x=>db.prepare(x)));
 const optional=(await fs.readFile('workers/application/optional-migrations/razorpay-test/0001.sql','utf8')).split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
 await db.batch(optional.map(x=>db.prepare(x)));
 const call=(origin,path,data,cookie,token,method=data===undefined?'GET':'POST')=>worker.fetch(origin+path,{method,redirect:'manual',headers:{...(cookie?{Cookie:cookie}:{}),...(token?{'CF-Access-Jwt-Assertion':token}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,status=200)=>{const x=await r;assert.equal(x.status,status,await x.clone().text());return x.json()};
 const config=x=>json(call(local,'/__fixture/config',x));
 const counts=async table=>(await db.prepare('SELECT count(*) AS n FROM '+table).first()).n;
 const calls=()=>json(call(local,'/__fixture/calls'));
 const account=async tag=>{
  const email='fictional-'+tag+'@example.test',password='Fictional team password '+tag;
  await json(call(local,'/api/auth/sign-up/email',{name:'Fictional '+tag,email,password}));
  const row=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const mail=await readAuthEmail({AUTH_EMAIL_OUTBOX_KEY:bindings.TEST_BOOT_OUTBOX},row);
  assert.equal(mail.email,email);assert.ok([200,302,303].includes((await worker.fetch(mail.url,{redirect:'manual'})).status));
  const login=await call(local,'/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
  const user=(await json(call(local,'/api/auth/get-session',undefined,cookie))).user;
  assert.equal(user.emailVerified,true);return {email,id:user.id,cookie};
 };
 const member=await account('member'),outside=await account('outside');
 await config({members:[{accessSubject:'fictional-access-member',appSubject:member.id,email:member.email}],jwks:{keys:[jwk]}});
 const token=await jwt('fictional-access-member',member.email);
 const req=(path,data,cookie=member.cookie,j=token,origin=host,method)=>call(origin,path,data,cookie,j,method);
 const badTokens=[await jwt('fictional-access-outsider',member.email),await jwt('fictional-access-member',outside.email),await jwt('fictional-access-member',member.email,{aud:'wrong-audience'}),await jwt('fictional-access-member',member.email,{issuer:'https://other.cloudflareaccess.com'}),await jwt('fictional-access-member',member.email,{exp:1})];
 for(const bad of badTokens)assert.equal((await req('/api/templates',undefined,member.cookie,bad)).status,404);
 assert.equal((await call(host,'/app/',undefined,member.cookie)).status,404);
 assert.equal((await req('/app/')).status,200);
 assert.equal((await req('/app/',undefined,member.cookie,token,'https://wrong.fictional.test')).status,404);
 const prelogin=await json(call(host,'/api/templates',undefined,null,token));assert.equal(prelogin.checkoutEnabled,false);assert.equal(Object.hasOwn(prelogin,'teamTestCheckoutOnly'),false);
 const mismatched=await json(req('/api/templates',undefined,outside.cookie));assert.equal(mismatched.checkoutEnabled,false);assert.equal(Object.hasOwn(mismatched,'teamTestCheckoutOnly'),false);
 assert.equal((await req('/api/invitations',undefined,outside.cookie)).status,404);
 for(const mode of ['default','production','live-key','missing','shared','unconfigured']){
  await config({mode});assert.equal((await req('/api/templates')).status,404);
 }
 await config({mode:''});const catalogue=await json(req('/api/templates'));assert.equal(catalogue.teamTestCheckoutOnly,true);assert.equal(catalogue.checkoutEnabled,true);
 assert.equal(await counts('payment_orders'),0);assert.deepEqual(await calls(),[]);
 const inv=await json(req('/api/invitations/claim-local',{templateId:'naadu',localDraftId:'9ccc4a33-1285-46d7-b5d6-cc1ccc501971',expectedOwnerId:member.id,draft:{templateId:'naadu',title:'Fictional team TEST',celebrants:'Fictional family',sections:[{id:'note',type:'text',enabled:true,title:'Fictional note',text:'Fictional text'}]}}),201);
 const path='/api/invitations/'+inv.id;
 const inert={state:'not-published',entitled:false,url:null,publicPath:null,pending:null,hostingExpiresAt:null,liveGeneration:null};
 assert.deepEqual(await json(req(path+'/publication')),inert);
 assert.equal((await req(path+'/publication',undefined,outside.cookie)).status,404);
 assert.equal((await req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:offer},outside.cookie)).status,404);
 assert.equal((await req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:offer,amountPaisa:1})).status,400);
 assert.equal((await req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:'wrong'})).status,409);
 assert.deepEqual(await calls(),[]);
 const order=await json(req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:offer}));assert.equal(order.amountPaisa,price);assert.equal(order.checkout.providerOrderId,'order_FictionalTeam1');
 const verify='/api/orders/'+order.orderId+'/verify-razorpay',proof={razorpay_order_id:'order_FictionalTeam1',razorpay_payment_id:'pay_FictionalTeam1'};
 const before=await calls();assert.equal((await req(verify,proof)).status,400);
 assert.equal((await req(verify,{...proof,razorpay_signature:'0'.repeat(64)})).status,400);assert.deepEqual(await calls(),before);
 assert.equal(await counts('payment_captures'),0);assert.equal(await counts('entitlements'),0);
 await config({capture:true});const signed={...proof,razorpay_signature:createHmac('sha256',secret).update(proof.razorpay_order_id+'|'+proof.razorpay_payment_id).digest('hex')};
 const paid=await json(req(verify,signed));assert.equal(paid.status,'paid');assert.equal(paid.paymentMode,'test');assert.equal(paid.entitled,false);assert.equal(paid.entitlementOrderId,null);
 assert.equal(await counts('payment_captures'),1);assert.equal(await counts('entitlements'),0);assert.equal(await counts('publication_jobs'),0);assert.equal(await counts('publication_live'),0);
 assert.deepEqual(await json(req(path+'/publication')),inert);
 assert.equal((await req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:offer})).status,409);
 for(const q of [path+'/publish',path+'/unpublish',path+'/publication',path+'/previews','/api/webhooks/cashfree','/api/auth/sign-up/email'])assert.equal((await req(q,{})).status,404);
 assert.equal((await req('/i/fictional/')).status,404);assert.equal((await req('/share-preview/fictional/')).status,404);
 assert.equal((await req(path+'/qr')).status,404);assert.equal((await calls()).filter(c=>c[0]==='POST').length,1);assert.deepEqual(outbound,[]);
});
