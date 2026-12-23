import assert from 'node:assert/strict';import {test} from 'node:test';
import {tmpdir} from 'node:os';import {mkdtemp,rm} from 'node:fs/promises';import {join} from 'node:path';
import {randomUUID} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {openMockAdsOutbox} from '../outbox.mjs';import {sweepMissedWithdrawals as sweep} from '../withdrawal-recovery.mjs';
const exec=promisify(execFile),now=1850000000000,noticeVersion='fixture-notice-v1',policy={leaseMs:5000,retryMs:100,maxAttempts:2};
const fixture=tenant=>{const consentRef=randomUUID(),eventKey=randomUUID(),c={tenant,consentRef,noticeVersion,consentRevision:1,withdrawn:false,
  analytics_storage:false,ad_storage:true,ad_user_data:true,meta_ads:true,ad_personalization:false};
  return {e:{tenant,eventKey,consentRef,noticeVersion,consentRevision:1,name:'purchase_confirmed',surface:'server_billing',eventTime:now},c,receipt:randomUUID()};};
async function rig(t){const dir=await mkdtemp(join(tmpdir(),'shv-ads-ops-'));t.after(()=>rm(dir,{recursive:true,force:true}));return join(dir,'ledger.sqlite')}
function dbFor(t,file,tenant,rows){
 const find=(k,v)=>rows.find(x=>x.e[k]===v);
 const db=openMockAdsOutbox(file,{enabled:true,tenant,noticeVersion,policy,now:()=>now,readConsent:(_,r)=>find('consentRef',r)?.c,
   readConsentAtEvent:(_,r)=>find('eventKey',r)?.c,readPublicEvent:(_,r)=>find('eventKey',r)?.e,
   readVerifiedPurchase:(_,r)=>rows.find(x=>x.receipt===r)?.e});t.after(()=>db.close());return db;}
test('lost withdrawal callback after restart erases outstanding jobs, fences claimed workers and leaves another tenant untouched',async t=>{
 const path=await rig(t),tenant=randomUUID(),r=fixture(tenant),oth=fixture(randomUUID());
 const a=dbFor(t,path,tenant,[r]),b=dbFor(t,path,oth.e.tenant,[oth]);a.enqueueVerifiedPurchase(r.receipt);b.enqueueVerifiedPurchase(oth.receipt);
 const flight=a.claim();r.c.withdrawn=true;
 const report=sweep({file:path,tenant,readConsent:()=>r.c,limit:1});assert.equal(report.erasedJobs,3);assert.equal(report.erasedEvents,1);
 assert.equal(a.deliver(flight),'superseded');assert.deepEqual(a.readMockNetwork(),[]);assert.deepEqual(b.counts(),{ready:3});
 r.c.withdrawn=false;assert.equal(a.enqueueVerifiedPurchase(r.receipt),'suppressed');
});
test('keyset sweeps continue following an unavailable record and remove only Meta when Google purchase permission remains',async t=>{
 const path=await rig(t),tenant=randomUUID(),s=[fixture(tenant),fixture(tenant)].sort((a,b)=>a.e.consentRef.localeCompare(b.e.consentRef));
 const a=dbFor(t,path,tenant,s);for(const r of s)a.enqueueVerifiedPurchase(r.receipt);
 s[1].c.meta_ads=false;const opts={file:path,tenant,limit:1,readConsent:(_,r)=>{if(r===s[0].e.consentRef)throw Error('unavailable');return s[1].c;}};
 const first=sweep(opts);assert.equal(first.unavailable,1);assert.ok(first.next);const next=sweep({...opts,after:first.next});
 assert.equal(next.erasedJobs,2);assert.equal(next.erasedEvents,0);assert.equal(next.next,null);assert.deepEqual(a.counts(),{ready:4});
});
test('independent processes racing one confirmed order create one fan-out; each vendor claimed once',async t=>{
 const path=await rig(t),tenant=randomUUID(),r=fixture(tenant),init=dbFor(t,path,tenant,[r]);const url=new URL('../outbox.mjs',import.meta.url).href;
 const script=`import {openMockAdsOutbox} from ${JSON.stringify(url)};
 const [path,raw,task]=process.argv.slice(1), r=JSON.parse(raw);
 const db=openMockAdsOutbox(path,{enabled:true,tenant:r.e.tenant,noticeVersion:r.e.noticeVersion,now:()=>${now},policy:${JSON.stringify(policy)},
   readConsent:()=>r.c,readConsentAtEvent:()=>r.c,readPublicEvent:()=>r.e,readVerifiedPurchase:()=>r.e});
 try{if(task==='enqueue')console.log(JSON.stringify(db.enqueueVerifiedPurchase(r.receipt)));else{let g;while(g=db.claim())db.deliver(g);console.log(JSON.stringify(db.readMockNetwork()));}}
 finally{db.close()}`;
 const child=async task=>JSON.parse((await exec(process.execPath,['--input-type=module','-e',script,path,JSON.stringify(r),task],{timeout:20000})).stdout);
 const enqueued=await Promise.all([child('enqueue'),child('enqueue'),child('enqueue')]);assert.equal(enqueued.filter(r=>r==='queued').length,1);
 assert.equal(enqueued.filter(r=>r==='existing').length,2);const sent=(await Promise.all([child('deliver'),child('deliver'),child('deliver')])).flat();
 assert.deepEqual(sent.map(r=>r.provider).sort(),['google_ads','meta_capi','meta_pixel']);assert.deepEqual(init.counts(),{sent:3});
});

test('selective opt out cannot resurrect Meta on a stale consent version even when all event rows were erased, while another provider retains its own permission',async t=>{
 const path=await rig(t),tenant=randomUUID(),r=fixture(tenant),order=fixture(tenant);
 order.c={...r.c};order.e.consentRef=r.e.consentRef;
 r.e.name='catalogue_view';r.e.surface='public_catalogue';
 const a=dbFor(t,path,tenant,[r,order]);assert.equal(a.enqueuePublic(r.e.eventKey),'queued');
 r.c.meta_ads=false;sweep({file:path,tenant,limit:1,readConsent:()=>r.c});
 assert.deepEqual(a.counts(),{});r.c.meta_ads=true;assert.equal(a.enqueuePublic(r.e.eventKey),'suppressed');
 assert.equal(a.enqueueVerifiedPurchase(order.receipt),'queued');assert.deepEqual(a.counts(),{ready:1});
 assert.equal(a.claim().provider,'google_ads');
});
