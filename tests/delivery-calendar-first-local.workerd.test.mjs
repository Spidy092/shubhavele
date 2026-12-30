import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {freeze} from '../ops/cloudflare/guest-delivery-cd/freeze.mjs';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
import {prepareFirstCalendarArtifact} from './fixtures/hosting-calendar-first-live-rehearsal.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
const key=id=>'live/'+id+'/index.html';
const now=Date.now();
const fixtureSold={contract:'hosting-sold-term/v1',kind:'calendar-months',invitationId:'fixture-private-invitation',
 orderId:'fixture-private-order',offerRevision:'fixture-private-offer',paidRevisionId:'fixture-private-paid-revision',
 purchasedAtMs:now-2000,calendar:'Asia/Kolkata',months:12};
const prepare=publicId=>prepareFirstCalendarArtifact({soldTerm:fixtureSold,publicId,revisionId:'fixture-public-revision',
 rendered:'<!doctype html><html lang="en"><title>Fictional local calendar guest</title><p>ಒಂದು</p></html>'});
const metadata=a=>({publicId:a.publicId,generation:'1',kind:a.kind,revisionId:a.revisionId,months:'12',calendar:'Asia/Kolkata',sha256:a.sha256});
// Test-only named export and clock seam: the actual index is otherwise
// byte-identical. No production route accepts this clock or parity request.
const wrapper=`
 import delivery,{calendarFirstCutoff} from './delivery.mjs';
 export default {async fetch(request,env){
  if(new URL(request.url).pathname==='/__fixture/cutoff')return Response.json(calendarFirstCutoff(Number(request.headers.get('x-fixture-clock'))));
  const previous=Date.now,clock=request.headers.get('x-fixture-clock');
  if(clock!==null)Date.now=()=>Number(clock);
  try{return await delivery.fetch(request,env);}finally{Date.now=previous;}
 }};
`;
async function fixture(t){
 const r2Buckets={PUBLISHED_HTML:'delivery-calendar-local'};
 const mode={DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'};
 const raw={name:'default-standalone',compatibilityDate:'2026-12-01',r2Buckets,modules:[{type:'ESModule',path:'delivery.mjs',contents:source}]};
 const wrapped=(name,bindings)=>({name,compatibilityDate:'2026-12-01',r2Buckets,bindings,modules:[{type:'ESModule',path:'fixture.mjs',contents:wrapper},
  {type:'ESModule',path:'delivery.mjs',contents:source+'\nexport {calendarFirstCutoff};\n'}]});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[raw,wrapped('local-gate',mode),wrapped('wrong-environment',{...mode,DELIVERY_ENV:'production'}),
  wrapped('wrong-version',{...mode,CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v2'}),wrapped('missing-version',{DELIVERY_ENV:'local-test'})]}));
 t.after(()=>runtime.dispose());
 return {bucket:await runtime.getR2Bucket('PUBLISHED_HTML','default-standalone'),raw:await runtime.getWorker('default-standalone'),enabled:await runtime.getWorker('local-gate'),
  wrongEnv:await runtime.getWorker('wrong-environment'),wrongVersion:await runtime.getWorker('wrong-version'),missingVersion:await runtime.getWorker('missing-version')};
}
const request=(worker,id,clock,{host='localhost',headers={},method='GET'}={})=>worker.fetch('https://'+host+'/i/'+id+'/',{method,headers:{'x-fixture-clock':String(clock),...headers}});
async function denial(r){
 assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);await r.body?.cancel();
}

test('standalone current Delivery Worker keeps default-off new carrier and exact gated local native expiry GET/HEAD/ETag/CSP',async t=>{
 const f=await fixture(t),id='fictional-delivery-calendar-first',a=await prepare(id);
 const saved=await f.bucket.put(key(id),a.html,{customMetadata:metadata(a)});
 assert.ok(saved);const uploaded=saved.uploaded.getTime(),cutoff=addHostingCalendarMonthsIst(uploaded,12),tag=saved.httpEtag;
 // Old standalone raw shape and any incorrect/local-only configuration
 // deny exactly the new carrier, including a public host under test flags.
 await denial(await request(f.raw,id,uploaded+1));
 for(const worker of [f.wrongEnv,f.wrongVersion,f.missingVersion])await denial(await request(worker,id,uploaded+1));
 await denial(await request(f.enabled,id,uploaded+1,{host:'shubhavele.life'}));
 await denial(await request(f.enabled,id,uploaded-1));
 let r=await request(f.enabled,id,cutoff-1);assert.equal(r.status,200);assert.equal(r.headers.get('ETag'),tag);
 assert.match(r.headers.get('Content-Security-Policy'),/default-src 'none'/);assert.equal(r.headers.get('Referrer-Policy'),'no-referrer');
 assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');assert.match(r.headers.get('Cache-Control'),/must-revalidate/);
 assert.equal(await r.text(),a.html);
 for(const host of ['127.0.0.1','[::1]']){
  r=await request(f.enabled,id,cutoff-1,{host,method:'HEAD'});
  assert.equal(r.status,200);assert.equal(await r.text(),'');assert.equal(r.headers.get('ETag'),tag);
 }
 r=await request(f.enabled,id,cutoff-1,{headers:{'If-None-Match':tag}});
 assert.equal(r.status,304);assert.equal(await r.text(),'');
 await denial(await request(f.enabled,id,cutoff,{headers:{'If-None-Match':tag}}));
 await denial(await request(f.enabled,id,cutoff+1,{method:'HEAD'}));
 r=await request(f.enabled,id,uploaded+1,{method:'POST'});assert.equal(r.status,405);assert.equal(r.headers.get('Allow'),'GET, HEAD');await r.body?.cancel();

 // Native Workerd executes the exact standalone specialization; compare to
 // approved shared pure calendar across year/month-end and IST leap boundary.
 for(const stamp of ['1970-01-01T00:00:00.001Z','2027-12-31T20:00:00.000Z','2028-02-28T18:29:59.999Z',
  '2028-02-28T18:30:00.000Z','2028-02-28T20:00:00.000Z','2028-02-29T18:29:59.999Z',
  '2028-02-29T18:30:00.000Z','2029-01-31T20:00:00.000Z','2030-03-31T13:00:00.000Z']){
  const epoch=Date.parse(stamp);
  r=await f.enabled.fetch('https://localhost/__fixture/cutoff',{headers:{'x-fixture-clock':String(epoch)}});
  assert.equal(await r.json(),addHostingCalendarMonthsIst(epoch,12),stamp);
 }
});

test('gated current Delivery Worker rejects malformed new marker and preserves ordinary finite, null, expired and cached delivery',async t=>{
 const f=await fixture(t);
 for(const [name,change] of [
  ['marker',a=>{const html=a.html.replace(':12:Asia/Kolkata -->',':13:Asia/Kolkata -->');return {html,metadata:{...metadata(a),sha256:sha(html)}}}],
  ['sha',a=>({html:a.html,metadata:{...metadata(a),sha256:'0'.repeat(64)}})],
  ['calendar',a=>({html:a.html,metadata:{...metadata(a),calendar:'UTC'}})],
  ['months',a=>({html:a.html,metadata:{...metadata(a),months:'13'}})],
  ['generation',a=>({html:a.html,metadata:{...metadata(a),generation:'2'}})],
  ['identity',a=>({html:a.html,metadata:{...metadata(a),publicId:'fictional-wrong-identity'}})],
  ['expiry',a=>({html:a.html,metadata:{...metadata(a),expiresAt:String(Date.now()+100000)}})]
 ]){
  const id='fictional-delivery-invalid-'+name,a=await prepare(id),bad=change(a);
  const saved=await f.bucket.put(key(id),bad.html,{customMetadata:bad.metadata});
  await denial(await request(f.enabled,id,saved.uploaded.getTime()+1));
 }
 for(const [name,expiresAt] of [['finite',Date.now()+60000],['null',null],['expired',Date.now()-60000]]){
  const id='fictional-delivery-legacy-'+name,html='<html><p>Existing ordinary legacy fixture '+name+'</p></html>';
  const meta={publicId:id,generation:'1',kind:'live',revisionId:'legacy-fixture-revision',sha256:sha(html)};
  if(expiresAt!==null)meta.expiresAt=String(expiresAt);
  const saved=await f.bucket.put(key(id),html,{customMetadata:meta}),clock=Date.now();
  for(const worker of [f.raw,f.enabled]){
   const r=await request(worker,id,clock);
   if(name==='expired'){await denial(r);continue}
   assert.equal(r.status,200);assert.equal(r.headers.get('ETag'),saved.httpEtag);assert.equal(await r.text(),html);
   const cached=await request(worker,id,clock,{headers:{'If-None-Match':saved.httpEtag}});
   assert.equal(cached.status,304);assert.equal(await cached.text(),'');
   const head=await request(worker,id,clock,{method:'HEAD'});
   assert.equal(head.status,200);assert.equal(await head.text(),'');
  }
 }
});

test('actual offline guest release freeze still produces one standalone artifact with unchanged locked config',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'delivery-calendar-freeze-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const manifest=await freeze({root,out:join(directory,'artifact'),revision:'0'.repeat(40)});
 assert.equal(manifest.productionVerified,false);assert.equal(manifest.releaseEligible,false);
 assert.equal(manifest.scope.binding,'PUBLISHED_HTML');
 assert.equal(manifest.sourceSha256,sha(source));
 const bundle=await readFile(join(directory,'artifact','index.mjs'),'utf8');
 assert.equal(manifest.artifactSha256,sha(bundle));
});
