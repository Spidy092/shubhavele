import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {customerPrimaryOrigin,resolvePublicBuild} from '../src/lib/public-site-target.mjs';
import {publicStudioEntry} from '../src/studio/guest-entry.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const apex='https://shubhavele.life',live='https://live.shubhavele.life';
const known={CF_PAGES:'1',CF_PAGES_BRANCH:'main',CF_PAGES_URL:'https://shubhavele.pages.dev'};
test('owner-selected root main is distinct from local and review apex; explicit rollback/live choice and safe new-draft links',()=>{
 assert.equal(customerPrimaryOrigin(resolvePublicBuild(known).target),apex);
 assert.deepEqual(resolvePublicBuild({...known,CF_PAGES_BRANCH:'review/shubhavele-foundation'}),{target:'apex',origin:apex+'/',includeResearch:false});
 assert.equal(resolvePublicBuild({}).includeResearch,true);
 assert.throws(()=>resolvePublicBuild({...known,CF_PAGES_BRANCH:'review',SHUBHAVELE_PAGES_SITE_TARGET:'apex-primary'}),/requires the known Pages main/);
 assert.throws(()=>resolvePublicBuild({...known,CF_PAGES_URL:'https://foreign.pages.dev',SHUBHAVELE_PAGES_SITE_TARGET:'apex-primary'}));
 assert.equal(publicStudioEntry(new URL(apex),{target:'apex-primary',customize:true}),apex+'/app/?template=naadu');
 assert.equal(publicStudioEntry(new URL(apex),{target:'apex',customize:true}),'/app/?template=naadu');
 assert.equal(publicStudioEntry(new URL(live),{target:'live',customize:true}),live+'/app/?template=naadu');
 assert.equal(publicStudioEntry(new URL('https://shubhavele.life.foreign.test'),{target:'apex-primary',customize:true}),'/app/?template=naadu');
 assert.equal(resolvePublicBuild({...known,SHUBHAVELE_PAGES_SITE_TARGET:'live'}).origin,live+'/');
});

test('actual local Workers: both host orientations, strict alternate mutation fence, locked root config and same stable guest bytes',{timeout:30000},async()=>{
 const reviewed=process.env.SHUBHAVELE_PRIMARY_BUNDLE_DIR;
 const bundle=reviewed?await fs.readFile(resolve(reviewed,'app/index.js'),'utf8'):(await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,format:'esm',platform:'browser',conditions:['workerd','worker','browser'],external:['node:*']})).outputFiles[0].text;
 const delivery=reviewed?await fs.readFile(resolve(reviewed,'delivery/index.js'),'utf8'):await fs.readFile(resolve(root,'workers/delivery/index.mjs'),'utf8');
 const config=JSON.parse(await fs.readFile(resolve(root,'ops/cloudflare/apex-primary-locked/wrangler.app.json'),'utf8'));
 const names=['locked-root','synthetic-root','synthetic-live','misconfigured-root','no-root-fence'];const outgoing=[];
 const make=(name,vars)=>({name,compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:bundle}],bindings:vars,
  d1Databases:{DB:'disposable-primary-orientation-'+name},r2Buckets:{DRAFTS:'draft-'+name,PUBLISHED_HTML:'fictional-shared-guest',PUBLIC_ASSETS:'asset-'+name},outboundService:'no-egress'});
 // Miniflare's external HTTP entrypoint itself refuses a mismatched Origin
 // header before Worker execution. A private in-process service fixture
 // exercises the actual application fence with those hostile request bytes.
 const relay=name=>({name:'relay-'+name,compatibilityDate:'2026-12-01',modules:true,script:`export default {async fetch(r,e){
  const q=await r.json();return e.APP.fetch(new Request(q.url,{method:'POST',headers:{Origin:q.origin,'Content-Type':'application/json',Cookie:'synthetic-untrusted=1'},body:'{}',redirect:'manual'}));
 }}`,serviceBindings:{APP:name},outboundService:'no-egress'});
 const synthetic={...config.vars,AUTH_PRODUCTION_APPROVED:'true',BETTER_AUTH_SECRET:'fictional-test-secret-longer-than-thirty-two',GOOGLE_CLIENT_ID:'fixture-google-id',GOOGLE_CLIENT_SECRET:'fixture-google-secret'};
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  make(names[0],config.vars),make(names[1],synthetic),make(names[2],{...synthetic,APP_ORIGIN:live,APP_PRIMARY_HOST_TARGET:'live'}),
  make(names[3],{...synthetic,APP_ORIGIN:live}),make(names[4],{APP_ORIGIN:apex,APP_ENV:'production',AUTH_PRODUCTION_APPROVED:'false'}),relay(names[1]),relay(names[2]),
  {name:'delivery-fixture',compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'delivery.mjs',contents:delivery}],r2Buckets:{PUBLISHED_HTML:'fictional-shared-guest'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(r,e){return e.DENY.fetch(r)}}',serviceBindings:{DENY(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 try{
  for(const name of names){
   const db=await mf.getD1Database('DB',name);
   for(const path of (await fs.readdir(resolve(root,'workers/application/migrations'))).sort()){
    const sql=(await fs.readFile(resolve(root,'workers/application/migrations',path),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
   }
  }
  const locked=await mf.getWorker(names[0]);const cap='/api/auth/capabilities';
  const assertCap=async(w,url,expected)=>{const r=await w.fetch(url+cap);assert.equal(r.status,200);assert.deepEqual(await r.json(),expected);assert.match(r.headers.get('Cache-Control'),/no-store/);};
  await assertCap(locked,apex,{google:false,password:false});await assertCap(locked,live,{google:false,password:false});
  const catalogue=await locked.fetch(apex+'/api/templates');assert.equal(catalogue.status,200);const info=await catalogue.json();assert.ok(info.templates.length>0);assert.equal(info.checkoutEnabled,false);
  assert.equal((await locked.fetch(apex+'/api/invitations')).status,401);
  for(const [name,primary,alias] of [[names[1],apex,live],[names[2],live,apex]]){
   const w=await mf.getWorker(name);await assertCap(w,primary,{google:true,password:false});await assertCap(w,alias,{google:false,password:false});
   for(const [h,flag] of [[primary,true],[alias,false]]){const result=await w.fetch(h+cap+'?fixture=1');assert.equal(result.status,200);assert.deepEqual(await result.json(),{google:flag,password:false});}
   const gateway=await mf.getWorker('relay-'+name);
   const send=(url,origin)=>gateway.fetch('https://fixture-dispatch.invalid/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,origin})});
   for(const path of ['/api/templates','/api/invitations','/api/auth/get-session','/api/auth/callback/google?code=fixture','/preview/fictional-invite-001','/share-preview/fictional-preview-1','/api/invitations/fictional-site/preview']){
    const r=await w.fetch(alias+path,{headers:{Cookie:'synthetic-untrusted=1'},redirect:'manual'});
    assert.equal(r.status,404,path);assert.equal(r.headers.get('Location'),null);assert.deepEqual(await r.json(),{error:'not_available_on_this_host'});
   }
   for(const path of ['/api/invitations','/api/auth/sign-in/social','/api/invitations/claim-local','/api/webhooks/cashfree','/api/invitations/fictional-invite-001/publish']){
    const r=await send(alias+path,primary);
    assert.equal(r.status,404,path+': '+await r.clone().text());assert.equal(r.headers.get('Location'),null);
   }
   const bad=await send(primary+'/api/invitations',alias);
   assert.equal(bad.status,403);
   const other=await w.fetch('https://www.shubhavele.life'+cap);assert.equal(other.status,404);
   const db=await mf.getD1Database('DB',name);for(const table of ['user','invitations','payment_orders'])assert.equal((await db.prepare('SELECT count(*) n from '+table).first()).n,0);
  }
  for(const name of names.slice(3)){const w=await mf.getWorker(name);assert.equal((await w.fetch(apex+cap)).status,503);}
  const guest=await mf.getWorker('delivery-fixture'),b=await mf.getR2Bucket('PUBLISHED_HTML','delivery-fixture'),id='fixture-public-id-001',path='/i/'+id+'/';
  const html='<!doctype html><h1>Fictional stable invitation</h1>';await b.put('live/'+id+'/index.html',html,{customMetadata:{kind:'live',publicId:id,generation:'1'}});
  for(const host of [apex,live]){let r=await guest.fetch(host+path);assert.equal(r.status,200);assert.equal(await r.text(),html);r=await guest.fetch(host+'/i/fixture-missing-link-01/');assert.equal(r.status,404);assert.match(r.headers.get('Cache-Control'),/no-store/);}
  assert.deepEqual(outgoing,[]);
 }finally{await mf.dispose();}
});
