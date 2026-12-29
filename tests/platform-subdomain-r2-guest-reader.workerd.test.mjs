import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {serveLocalPlatformSubdomainGuest as serve} from '../tools/rehearsal/platform-subdomain-r2-guest-reader.mjs';

const base='fictional-platform.test',policyVersion='fictional-reservation-policy',now=1800000000000;
const policy={namespace:'platform-host-fictional-platform-test',version:policyVersion,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',rename:'disabled',minLength:3,maxLength:63,reserved:['admin','app','www','api','live','send','rsend','studio-pilot','fixture-admin','fixture-app','fixture-www','fixture-api']};
const alpha={schema:1,hostname:'alpha.'+base,bindingId:'00000000-0000-4000-8000-000000000001',publicId:'fixture-public-0001'};
const beta={...alpha,hostname:'beta.'+base,bindingId:'00000000-0000-4000-8000-000000000002',publicId:'fixture-public-0002'};
const key=a=>'subdomain-routes/'+a.hostname+'/';
const liveKey=a=>'live/'+a.publicId+'/index.html';
const active=(a,v=1,g=2)=>({...a,policyVersion,reservationVersion:1,projectionVersion:v,state:'active',publicationGeneration:g,accessMode:'public',accessRevision:3,expiresAt:now+10000});
const html=a=>'<!doctype html><title>Fictional fixture '+a.publicId+'</title><p>Guest invitation</p>';
const json=(bucket,k,v)=>bucket.put(k,JSON.stringify(v),{httpMetadata:{contentType:'application/json'}});
const request=(a,options={})=>new Request('https://'+a.hostname+'/',options);
async function setup(t){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'reader',modules:true,script:'export default{fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',r2Buckets:{MAPS:'fixture-maps',PUBLIC:'fixture-public'},outboundService:'denied'},{name:'denied',modules:true,compatibilityDate:'2026-12-10',script:'export default{fetch(){throw Error("fixture egress denied")}}'}]}));
 t.after(()=>mf.dispose());
 const maps=await mf.getR2Bucket('MAPS','reader'),published=await mf.getR2Bucket('PUBLIC','reader'),trace=[];
 const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PLATFORM_SUBDOMAIN_R2_GUEST_READER:'enabled',
  TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:policyVersion,TEST_PLATFORM_SUBDOMAIN_POLICY:policy,SUBDOMAIN_MAPPINGS:{async get(k){trace.push('map:'+k);return maps.get(k)}},
  PUBLISHED_HTML:{async get(k){trace.push('get:'+k);return published.get(k)},async head(k){trace.push('head:'+k);return published.head(k)}}};
 Object.defineProperty(env,'DB',{get(){throw new Error('Guest reader must not use D1')}});
 const call=(r,overrides={},clock=()=>now)=>serve(Object.assign(Object.create(env),overrides),r,clock);
 async function putMapping(a,v=active(a)){
  await json(maps,key(a)+'binding.json',a);
  await json(maps,key(a)+'versions/'+v.projectionVersion+'.json',v);
  await json(maps,key(a)+'current.json',v);
 }
 async function putLive(a,v=active(a),changes={},bytes=html(a)){
  await published.put(liveKey(a),bytes,{httpMetadata:{contentType:'text/html; charset=utf-8'},customMetadata:{kind:'live',publicId:a.publicId,generation:String(v.publicationGeneration),accessMode:'public',accessRevision:String(v.accessRevision),expiresAt:String(v.expiresAt),...changes}});
 }
 await putMapping(alpha);await putMapping(beta);await putLive(alpha);await putLive(beta);
 return {maps,published,trace,env,call,putMapping,putLive};
}
async function denied(response,method='GET',status=404){
 assert.equal(response.status,status);assert.equal(response.headers.get('Cache-Control'),'no-store, max-age=0');
 assert.equal(response.headers.get('ETag'),null);assert.equal(response.headers.get('Location'),null);assert.equal(response.headers.get('Set-Cookie'),null);
 assert.equal(await response.text(),method==='HEAD'?'':status===503?'Invitation temporarily unavailable.':status===405?'Method not allowed.':'Invitation not found.');
}
test('actual isolated R2 exact active public host reads only its frozen current object; GET/HEAD/no cache/no D1',async t=>{
 const f=await setup(t),mapBefore=(await f.maps.list()).objects.map(o=>[o.key,o.etag]),liveBefore=(await f.published.list()).objects.map(o=>[o.key,o.etag]);
 for(const a of [alpha,beta]){
   f.trace.length=0;
   const r=await f.call(request(a,{headers:{'If-None-Match':'*'}}));
   assert.equal(r.status,200);assert.equal(await r.text(),html(a));assert.equal(r.headers.get('Cache-Control'),'no-store, max-age=0');
   assert.equal(r.headers.get('ETag'),null);assert.equal(r.headers.get('Set-Cookie'),null);
   assert.ok(r.headers.get('Content-Security-Policy').startsWith("default-src 'none'"));
   assert.ok(f.trace.filter(x=>x.startsWith('map:')).every(x=>x.startsWith('map:'+key(a))));
   assert.deepEqual(f.trace.filter(x=>!x.startsWith('map:')),['get:'+liveKey(a),'head:'+liveKey(a)]);
   const h=await f.call(request(a,{method:'HEAD'}));assert.equal(h.status,200);assert.equal(await h.text(),'');
   const q=await f.call(new Request('https://'+a.hostname+'/?share=untrusted'));assert.equal(q.status,200);assert.equal(await q.text(),html(a));
 }
 assert.deepEqual((await f.maps.list()).objects.map(o=>[o.key,o.etag]),mapBefore);
 assert.deepEqual((await f.published.list()).objects.map(o=>[o.key,o.etag]),liveBefore);
});
test('default off, explicit synthetic namespace, unknown/reserved host and path/Host denial precede guest object lookup',async t=>{
 const f=await setup(t);
 for(const [r,overrides,status] of [
  [request(alpha),{APP_ENV:'production'}],[request(alpha),{TEST_PLATFORM_SUBDOMAIN_R2_GUEST_READER:'disabled'}],
  [request(alpha),{TEST_PLATFORM_SUBDOMAIN_BASE_HOST:'shubhavele.life'}],
  [request(alpha),{TEST_PLATFORM_SUBDOMAIN_BASE_HOST:'a.b.test'}],[request(alpha),{TEST_PLATFORM_SUBDOMAIN_POLICY:null}],
  [request(alpha),{TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:'other-policy'}],[request(alpha),{TEST_PLATFORM_SUBDOMAIN_POLICY:{...policy,namespace:'other'}}],
  [request(alpha),{TEST_PLATFORM_SUBDOMAIN_POLICY:{...policy,reserved:[]}}],
  [new Request('https://'+base+'/'),{}],[new Request('https://admin.'+base+'/'),{}],[new Request('https://fixture-admin.'+base+'/'),{}],[new Request('https://live.'+base+'/'),{}],[new Request('https://send.'+base+'/'),{}],[new Request('https://rsend.'+base+'/'),{}],[new Request('https://studio-pilot.'+base+'/'),{}],[new Request('https://ab.'+base+'/'),{}],[new Request('https://deep.alpha.'+base+'/'),{}],
  [new Request('https://xn--maana-pta.'+base+'/'),{}],[new Request('http://'+alpha.hostname+'/'),{}],
  [new Request('https://'+alpha.hostname+':8443/'),{}],[new Request('https://'+alpha.hostname+'/app/'),{}],
  [new Request('https://'+alpha.hostname+'/i/'+beta.publicId+'/'),{}],
  [request(alpha,{headers:{Host:beta.hostname}}),{}],[request(alpha,{method:'POST'}),{},405]
 ]){f.trace.length=0;await denied(await f.call(r,overrides),r.method,status);assert.deepEqual(f.trace,[])}
 f.trace.length=0;
 await denied(await f.call(new Request('https://unknown.'+base+'/')));
 assert.deepEqual(f.trace,['map:subdomain-routes/unknown.'+base+'/binding.json']);
});
test('reservation, expired, controlled, stale/missing history, malformed data and attempted reassignment cannot select guest bytes',async t=>{
 const f=await setup(t),original=active(alpha),current=key(alpha)+'current.json',version=key(alpha)+'versions/1.json';
 for(const v of [
  {...original,state:'reserved'},{...original,state:'suspended'},{...original,state:'retired'},
  {...original,accessMode:'password'},{...original,expiresAt:now},{...original,publicationGeneration:0},
  {...original,accessRevision:0},{...original,projectionVersion:1.5},{...original,reservationVersion:2},{...original,policyVersion:'other-policy'},{...original,ownerId:'private-fixture'},
  {...original,bindingId:beta.bindingId,publicId:beta.publicId},{...original,hostname:beta.hostname}
 ]){
   await json(f.maps,current,v);await json(f.maps,version,v);f.trace.length=0;
   await denied(await f.call(request(alpha,{headers:{'If-None-Match':'*'}})));
   assert.ok(!f.trace.some(x=>x.startsWith('get:')));
 }
 // A coherent-looking new record pointing to another invitation still fails
 // the original immutable hostname binding. No previous revision fallback.
 const reassigned={...active(beta,2),hostname:alpha.hostname};
 await json(f.maps,current,reassigned);await json(f.maps,key(alpha)+'versions/2.json',reassigned);
 f.trace.length=0;await denied(await f.call(request(alpha)));assert.ok(!f.trace.some(x=>x.startsWith('get:')));
 await json(f.maps,current,original);await f.maps.delete(version);f.trace.length=0;
 await denied(await f.call(request(alpha)));assert.ok(!f.trace.some(x=>x.startsWith('get:')));
 await json(f.maps,version,{...original,accessRevision:4});f.trace.length=0;
 await denied(await f.call(request(alpha)));assert.ok(!f.trace.some(x=>x.startsWith('get:')));
 await json(f.maps,version,original);
 const duplicate=JSON.stringify(original).replace('"schema":1','"schema":7,"schema":1');
 await f.maps.put(current,duplicate,{httpMetadata:{contentType:'application/json'}});f.trace.length=0;
 await denied(await f.call(request(alpha)));assert.ok(!f.trace.some(x=>x.startsWith('get:')));
 await json(f.maps,current,original);await f.maps.delete(key(alpha)+'binding.json');
 f.trace.length=0;await denied(await f.call(request(alpha)));assert.ok(!f.trace.some(x=>x.startsWith('get:')));
 const unaffected=await f.call(request(beta));assert.equal(unaffected.status,200);assert.equal(await unaffected.text(),html(beta));
});
test('exact current live metadata generation, access revision, public mode, expiry and storage failures deny without fallback',async t=>{
 const f=await setup(t),v=active(alpha);
 for(const changes of [{kind:'tombstone'},{publicId:beta.publicId},{generation:'1'},{generation:'02'},
  {accessMode:'password'},{accessMode:''},{accessRevision:'4'},{accessRevision:''},{expiresAt:String(now)},{expiresAt:''}]){
   await f.putLive(alpha,v,changes);
   await denied(await f.call(request(alpha,{method:'HEAD'})),'HEAD');
 }
 await f.published.delete(liveKey(alpha));await denied(await f.call(request(alpha)));
 await f.putLive(alpha,v);
 await denied(await f.call(request(alpha),{PUBLISHED_HTML:{get(){throw new Error('private storage detail')},head(){throw new Error('unexpected')}}}),'GET',503);
 await denied(await f.call(request(alpha),{SUBDOMAIN_MAPPINGS:{get(){throw new Error('private mapping detail')}}}),'GET',503);
 const observed=await f.call(request(beta));assert.equal(observed.status,200);assert.equal(await observed.text(),html(beta));
});
test('reobserve binding, current, version, live and final expiry; observed mid-read changes deny, never return prior bytes',async t=>{
 const f=await setup(t),v=active(alpha),current=key(alpha)+'current.json',version=key(alpha)+'versions/1.json';
 const liveOriginal=f.env.PUBLISHED_HTML;
 let count=0;
 const race=async change=>{
   count=0;
   const override={PUBLISHED_HTML:{async get(k){const o=await liveOriginal.get(k);count++;await change();return o},head:liveOriginal.head}};
   const result=await f.call(request(alpha),override);await denied(result);assert.equal(count,1);
 };
 await race(()=>json(f.maps,current,{...v,state:'retired'}));
 await json(f.maps,current,v);
 await race(()=>json(f.maps,key(alpha)+'binding.json',{...alpha,bindingId:beta.bindingId,publicId:beta.publicId}));
 await json(f.maps,key(alpha)+'binding.json',alpha);
 await race(()=>json(f.maps,version,{...v,accessRevision:4}));
 await json(f.maps,version,v);
 await race(()=>f.putLive(alpha,active(alpha,1,3),{},'changed live fixture'));
 await f.putLive(alpha,v);
 // Final current read specifically fences changed mapping after live HEAD.
 const beforeHead=f.env.PUBLISHED_HTML;
 const changedActive=active(alpha,2,2);
 const afterHead={PUBLISHED_HTML:{get:beforeHead.get,async head(k){const o=await beforeHead.head(k);await json(f.maps,key(alpha)+'versions/2.json',changedActive);await json(f.maps,current,changedActive);return o}}};
 await denied(await f.call(request(alpha),afterHead));
 // Same immutable binding, new coherent explicitly materialized version later
 // is readable; this fixture is not an authority or a real publisher.
 const recovered=await f.call(request(alpha));assert.equal(recovered.status,200);assert.equal(await recovered.text(),html(alpha));
 let ticks=0;
 await denied(await f.call(request(alpha),{},()=>ticks++?v.expiresAt:now));
 const unaffected=await f.call(request(beta));assert.equal(unaffected.status,200);assert.equal(await unaffected.text(),html(beta));
});
