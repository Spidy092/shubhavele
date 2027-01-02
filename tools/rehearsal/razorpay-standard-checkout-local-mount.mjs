import {annualTest} from '../../workers/application/annual-razorpay-test.mjs';
// Explicit owner-local TEST mount. Never imported by production or deployed.
import fs from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../../workers/application/auth-email.mjs';
import {razorpayTestCheckoutQuote} from '../../workers/application/payments.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
export const origin='https://127.0.0.1:8788';
export const fixtureEmail='razorpay-local-owner@example.test';
const secret=()=>randomBytes(32).toString('base64url');
const names=['RAZORPAY_TEST_MERCHANT_REF','RAZORPAY_TEST_KEY_ID','RAZORPAY_TEST_KEY_SECRET',
 'PAYMENT_PRICE_PAISA','TEST_HOSTING_OFFER','RAZORPAY_TEST_OFFER_KEY'];
const unavailable=()=>new Response(null,{status:502});
const noNetwork=()=>{throw Error('Network not configured')};
const id=/^[A-Za-z0-9]+$/;
const receipt=/^[A-Za-z0-9_-]{1,40}$/;
const baseMigrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];

export const loopbackOrigin='http://127.0.0.1:8789';
export function localBindings(inputs,appOrigin=origin){
 if(![origin,loopbackOrigin].includes(appOrigin))throw Error('Invalid local origin');
 const bindings={APP_ORIGIN:appOrigin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  LOCAL_TEST_MOUNT:'true',LOCAL_FIXTURE_EMAIL:fixtureEmail,LOCAL_FIXTURE_BOOTSTRAP:secret(),
  BETTER_AUTH_SECRET:secret(),AUTH_EMAIL_OUTBOX_KEY:secret(),
  PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',
  MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',
  PUBLIC_ASSET_ORIGIN:origin};
 for(const key of names){if(typeof inputs?.[key]!=='string'||!inputs[key])throw Error('TEST input missing');bindings[key]=inputs[key]}
 if(bindings.RAZORPAY_TEST_OFFER_KEY===annualTest.key)Object.assign(bindings,{
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',
  TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1'});
 if(!razorpayTestCheckoutQuote(bindings,{fetcher:noNetwork}))throw Error('TEST inputs invalid');
 return bindings;
}

// The only external server boundary. Existing app transport creates the
// authenticated request; accept only its exact known operations and same
// TEST key pair. No arbitrary endpoints, headers, redirects, or client price.
export function createProviderService(bindings,fetchImpl=noNetwork){
 const expected='Basic '+Buffer.from(bindings.RAZORPAY_TEST_KEY_ID+':'+bindings.RAZORPAY_TEST_KEY_SECRET).toString('base64');
 const amount=Number(bindings.PAYMENT_PRICE_PAISA);
 return async request=>{
  try{
   if(!/^rzp_test_[A-Za-z0-9]+$/.test(bindings.RAZORPAY_TEST_KEY_ID)||request.headers.get('authorization')!==expected)return unavailable();
   const u=new URL(request.url),method=request.method;
   if(u.origin!=='https://api.razorpay.com'||u.username||u.password||u.hash)return unavailable();
   const parts=u.pathname.split('/');
   let body;
   if(method==='POST'&&u.pathname==='/v1/orders'&&!u.search){
    const raw=await request.text();
    if(raw.length>1024)return unavailable();
    const x=JSON.parse(raw);
    if(!x||Object.keys(x).sort().join(',')!=='amount,currency,partial_payment,receipt'||
      x.amount!==amount||x.currency!=='INR'||x.partial_payment!==false||typeof x.receipt!=='string'||!receipt.test(x.receipt))return unavailable();
    body=JSON.stringify(x);
   }else if(method==='GET'&&u.pathname==='/v1/orders'){
    if(u.searchParams.size!==3||!receipt.test(u.searchParams.get('receipt')||'')||
      u.searchParams.get('count')!=='100'||u.searchParams.get('skip')!=='0'||
      [...u.searchParams.keys()].sort().join(',')!=='count,receipt,skip')return unavailable();
   }else if(method==='GET'&&!u.search&&parts[1]==='v1'){
    const o=parts[3]||'';
    const order=parts[2]==='orders'&&o.startsWith('order_')&&id.test(o.slice(6))&&
      (parts.length===4||(parts.length===5&&parts[4]==='payments'));
    const pay=parts.length===4&&parts[2]==='payments'&&o.startsWith('pay_')&&id.test(o.slice(4));
    if(!order&&!pay)return unavailable();
   }else return unavailable();
   // Reconstruct only the approved outgoing headers; never forward cookies,
   // local auth, request IDs or browser headers.
   return await fetchImpl(u.href,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
    headers:{Accept:'application/json',Authorization:expected,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body}:{})});
  }catch{return unavailable()}
 };
}

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml',
 '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp',
 '.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.avif':'image/avif'};
async function staticService(dist,appOrigin){
 const base=await fs.realpath(dist);
 // Public app code must be copied from this same reviewed source checkout.
 for(const name of ['studio.js','razorpay-test-checkout.js']){
  const actual=await fs.readFile(resolve(base,'app',name));
  const current=await fs.readFile(resolve(root,'public/app',name));
  if(!actual.equals(current)){
   if(name!=='studio.js')throw Error('Build does not match reviewed source');
   const {verifyCustomerWorkspaceArtifact}=await import('../../src/lib/customer-workspace-static-build.mjs');
   await verifyCustomerWorkspaceArtifact(pathToFileURL(base));
  }
 }
 await fs.access(resolve(base,'app/index.html'));
 return async req=>{
  try{
   const path=decodeURIComponent(new URL(req.url).pathname);
   if(path==='/')return Response.redirect(appOrigin+'/app/',302);
   if(path.split('/').some(x=>x.startsWith('.'))||path.includes('\\')||path.includes('\0'))return new Response(null,{status:404});
   const candidate=await fs.realpath(resolve(base,'.'+(path.endsWith('/')?path+'index.html':path)));
   const type=mime[extname(candidate)];
   if(!candidate.startsWith(base+sep)||!type)return new Response(null,{status:404});
   return new Response(req.method==='HEAD'?null:await fs.readFile(candidate),{headers:{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
  }catch{return new Response(null,{status:404})}
 };
}
async function migrate(db,annual){
 for(const file of baseMigrations){
  const sql=(await fs.readFile(resolve(root,'workers/application/migrations',file),'utf8')).replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
  await db.batch(sql.map(x=>db.prepare(x)));
 }
 const optional=(await fs.readFile(resolve(root,'workers/application/optional-migrations/razorpay-test/0001.sql'),'utf8')).split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
 await db.batch(optional.map(x=>db.prepare(x)));
 if(annual){
  const receipts=await fs.readFile(resolve(root,'tests/fixtures/hosting-calendar-first-live-rehearsal.sql'),'utf8');
  // Razorpay already makes the offer key, price and revision immutable.
  await db.batch([db.prepare(`CREATE VIEW local_hosting_calendar_order_pin AS
   SELECT id order_id,invitation_id,revision_id paid_revision_id,'standard-invitation' offer_id,
     1 offer_version,amount_paisa,currency,12 months,'Asia/Kolkata' calendar,created_at order_created_at
   FROM payment_orders WHERE provider='razorpay' AND provider_mode='test' AND hosting_days IS NULL
     AND currency='INR' AND amount_paisa=${annualTest.amountPaisa} AND hosting_offer='${annualTest.key}'`),
   ...receipts.split('-- statement').map(sql=>db.prepare(sql.trim()))]);
 }
}
async function bootstrap(worker,db,bindings,password){
 const origin=bindings.APP_ORIGIN;
 if(typeof password!=='string'||password.length<12||password.length>128)throw Error('Local fixture password invalid');
 const header={'X-Local-Fixture-Bootstrap':bindings.LOCAL_FIXTURE_BOOTSTRAP};
 const r=await worker.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{...header,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:fixtureEmail,password,name:'Fictional local checkout owner'})});
 if(r.status!==200)throw Error('Local fixture sign-up unavailable');
 const row=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
 if(!row)throw Error('Local fixture verification unavailable');
 const mail=await readAuthEmail(bindings,row);
 if(mail.email!==fixtureEmail||new URL(mail.url).origin!==origin)throw Error('Local fixture verification invalid');
 const verified=await worker.fetch(mail.url,{headers:header,redirect:'manual'});
 if(![200,302,303].includes(verified.status))throw Error('Local fixture verification failed');
}

// Test callers must supply local synthetic fetcher explicitly. No persistence
// flags, no remote bindings, no application scheduler or guest delivery Worker.
export async function createLocalMount({inputs,password,dist,fetchImpl,listen=false,tls,loopback=false}){
 const appOrigin=loopback?loopbackOrigin:origin;
 const bindings=localBindings(inputs,appOrigin),statics=await staticService(dist,appOrigin);
 const provider=createProviderService(bindings,fetchImpl);
 if(listen&&!loopback&&(!tls?.keyPath||!tls?.certPath))throw Error('Local trusted TLS files required');
 const compiled=await build({entryPoints:[resolve(root,'tools/rehearsal/razorpay-standard-checkout-local-worker.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,host:'127.0.0.1',port:listen?Number(new URL(appOrigin).port):0,https:!loopback,
  // Miniflare v5 accepts PEM strings; its v4 conversion drops path options.
  // Read only the owner's explicit local files, never log or persist PEM values.
  ...(listen&&!loopback?{httpsKey:await fs.readFile(tls.keyPath,'utf8'),httpsCert:await fs.readFile(tls.certPath,'utf8')}:{}),workers:[
  {name:'local-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat','fetch_redirect_error'],
   modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings,
   d1Databases:{DB:'local-db'},r2Buckets:{DRAFTS:'local-drafts',PUBLISHED_HTML:'local-published',PUBLIC_ASSETS:'local-assets'},
   outboundService:'deny-all',serviceBindings:{...(loopback?{LOCAL_GUEST:"local-delivery"}:{}),LOCAL_TEST_PROVIDER:provider,LOCAL_STATIC:statics}},
  ...(loopback?[{name:'local-delivery',bindings:{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'},compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await fs.readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'local-published'},outboundService:'deny-all'}]:[]),
  {name:'deny-all',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response(null,{status:502})}}'}
 ]}));
 try{
  const db=await mf.getD1Database('DB','local-app'),worker=await mf.getWorker('local-app');
  await migrate(db,bindings.RAZORPAY_TEST_OFFER_KEY===annualTest.key);await bootstrap(worker,db,bindings,password);
  return {worker,db,dispose:()=>mf.dispose()};
 }catch{await mf.dispose();throw Error('Local TEST mount setup failed')}
}

export async function cli(args,env=process.env){
 if(args.length!==1||args[0]!=='--owner-test-provider'){
  process.stderr.write('No server started. Explicit owner-only TEST mode required; see rehearsal guide.\n');return 2;
 }
 let mounted;
 try{
  // The only network-capable invocation. Operator enters newly rotated TEST
  // credentials privately; automation never invokes this mode.
  mounted=await createLocalMount({inputs:env,password:env.LOCAL_TEST_OWNER_PASSWORD,
   dist:env.RAZORPAY_STATIC_DIST,fetchImpl:globalThis.fetch,listen:true,
   tls:{keyPath:env.LOCAL_TEST_TLS_KEY_PATH,certPath:env.LOCAL_TEST_TLS_CERT_PATH}});
 }catch{process.stderr.write('Local TEST mount not ready. Check private inputs, current build and trusted localhost TLS.\n');return 1}
 process.stdout.write('Local disposable TEST studio ready: '+origin+'/app/ (fictional owner only; exit to discard all local records).\n');
 await new Promise(done=>{
  const stop=()=>done();process.once('SIGINT',stop);process.once('SIGTERM',stop);
 });
 await mounted.dispose();return 0;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 process.exitCode=await cli(process.argv.slice(2));
}
