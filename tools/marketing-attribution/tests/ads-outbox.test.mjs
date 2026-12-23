import {test} from 'node:test';import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {openMockAdsOutbox} from '../outbox.mjs';import {openSandboxMarketingReceipts} from '../verified-payment-source.mjs';
const tenant=randomUUID(),ref=randomUUID(),noticeVersion='fixture-notice-v1',start=1_850_000_000_000;
const policy={leaseMs:10,retryMs:20,maxAttempts:3};
const record=(name='catalogue_view',surface='public_catalogue',eventKey=randomUUID())=>({tenant,eventKey,consentRef:ref,noticeVersion,consentRevision:1,name,surface,eventTime:start});
async function rig(t) {
  const dir=await mkdtemp(join(tmpdir(),'shv-ads-test-'));const file=join(dir,'queue.sqlite'),stores=[];
  const rows=new Map(),paid=new Map(),historical=new Map();let time=start+1,offline=false,billingOffline=false;
  let c={tenant,consentRef:ref,noticeVersion,consentRevision:1,withdrawn:false,analytics_storage:false,ad_storage:true,ad_user_data:true,ad_personalization:false,meta_ads:true};
  const make=(enabled=true,over={})=>{const x=openMockAdsOutbox(file,{enabled,tenant,noticeVersion,readConsent:()=>{if(offline)throw Error('down');return c;},
    readConsentAtEvent:(tenant,id)=>historical.get(id),readPublicEvent:(tenant,id)=>rows.get(id),readVerifiedPurchase:(tenant,id)=>{if(billingOffline)throw Error('down');return paid.get(id)},
    now:()=>time,policy,...over});stores.push(x);return x;};
  const a=make(),b=make();
  t.after(async()=>{for(const x of stores)x.close();await rm(dir,{recursive:true,force:true});});
  return {dir,file,a,b,make,rows,paid,historical,add(e){rows.set(e.eventKey,e);historical.set(e.eventKey,{...c});return e;},setConsent(v){c={...c,...v}},setTime(t){time=t},
    offline(v){offline=v},billingOffline(v){billingOffline=v},get now(){return time;},purchase(){const e=record('purchase_confirmed','server_billing'),r=randomUUID();
      rows.set(e.eventKey,e);historical.set(e.eventKey,{...c});paid.set(r,e);return {e,r};}};
}
function drain(db,limit=30){const results=[];for(let i=0;i<limit;i++){const j=db.claim();if(!j)return results;results.push(db.deliver(j))}
  throw Error('runaway');}
test('basic mode: denied/unset/analytics-only/off means no queued ad calls, no retroactive grant or raw identifiers',async t=>{
  const f=await rig(t),e=f.add(record());assert.equal(f.make(false).enqueuePublic(e.eventKey),'suppressed');
  f.setConsent({analytics_storage:true,ad_storage:false});assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed');assert.deepEqual(f.a.counts(),{});
  f.setConsent({ad_storage:true,ad_user_data:undefined});assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed');assert.equal(f.a.claim(),undefined);
  f.setConsent({ad_user_data:true,consentRevision:2});assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed');
  assert.deepEqual(f.a.readMockNetwork(),[]);
});
test('only sealed public surfaces/allowlisted fields, no client purchase, signup, publisher, guest or Studio emissions',async t=>{
  const f=await rig(t);
  for (const e of [record('purchase_confirmed','public_template'),record('purchase_confirmed','server_billing'),record('template_view','guest_invitation'),
    record('template_view','studio_private'),record('template_view','private_album'),record('checkout_started','checkout_form'),record('checkout_started','public_catalogue'),
    record('signup_confirmed','public_landing'),record('publish_confirmed','public_landing'),{...record(),url:'https://invalid.example/?fbclid=redacted'},
    {...record(),gclid:'private-test-click'},{...record(),tenant:randomUUID()},{...record(),email:'redacted'}]) {
    f.add(e);assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed');
  }
  assert.deepEqual(f.a.counts(),{});assert.equal(f.a.claim(),undefined);
});
test('verified purchase only: same browser/server Meta name and ID; Google independent transaction UUID; no financial or visitor identifiers',async t=>{
  const f=await rig(t),{e,r}=f.purchase();
  assert.equal(f.a.enqueueVerifiedPurchase(randomUUID()),'suppressed');assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed');
  assert.equal(f.a.enqueueVerifiedPurchase(r),'queued');assert.equal(f.b.enqueueVerifiedPurchase(r),'existing');
  assert.deepEqual(drain(f.a),['sent','sent','sent']);const x=f.a.readMockNetwork(),p=x.find(a=>a.provider==='meta_pixel'),s=x.find(a=>a.provider==='meta_capi'),g=x.find(a=>a.provider==='google_ads');
  assert.equal(p.event,'Purchase');assert.equal(s.event_name,p.event);assert.equal(s.event_id,p.options.eventID);
  assert.equal(g.transaction_id,s.event_id);assert.equal(g.transaction_id,e.eventKey);assert.notEqual(r,g.transaction_id);
  assert.equal(g.consent.ad_personalization,'denied');assert.equal(g.consent.analytics_storage,'denied');
  assert.equal(s.event_time,Math.floor(start/1000));assert.doesNotMatch(JSON.stringify(x),/value|currency|url|email|phone|ip_address|external_id|user_data":\{|fbclid|gclid|user_agent|order_id/);
  assert.ok(!JSON.stringify(x).includes(tenant) && !JSON.stringify(x).includes(ref));assert.deepEqual(drain(f.b),[]);
  const reopened=f.make();assert.equal(reopened.enqueueVerifiedPurchase(r),'existing');assert.deepEqual(drain(reopened),[]);
});
test('provider categories independent, no generic ads or checkout click treated as a Google purchase',async t=>{
  const f=await rig(t);f.setConsent({meta_ads:undefined,analytics_storage:false});const {r}=f.purchase();
  assert.equal(f.a.enqueueVerifiedPurchase(r),'queued');drain(f.a);assert.equal(f.a.readMockNetwork().length,1);assert.equal(f.a.readMockNetwork()[0].provider,'google_ads');
  const e=f.add(record('checkout_started','public_template'));assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed');
  f.setConsent({meta_ads:true});
  assert.equal(f.a.enqueuePublic(e.eventKey),'suppressed'); // cannot backfill older activity
  const recent=f.add(record('checkout_started','public_template'));
  assert.equal(f.a.enqueuePublic(recent.eventKey),'queued');drain(f.a);assert.deepEqual(f.a.readMockNetwork().slice(1).map(x=>x.event??x.event_name),['InitiateCheckout','InitiateCheckout']);
  assert.equal(f.a.readMockNetwork().filter(x=>x.provider==='google_ads').length,1);
});
test('current consent/notice must still match after claim; no retroactive delivery after withdrawal and regrant; safe across reopen',async t=>{
  const f=await rig(t),{r}=f.purchase();f.a.enqueueVerifiedPurchase(r);const lease=f.a.claim();
  f.b.withdraw(ref,1);assert.equal(f.a.deliver(lease),'superseded');assert.deepEqual(f.a.readMockNetwork(),[]);assert.deepEqual(f.a.counts(),{});
  assert.equal(f.make().enqueueVerifiedPurchase(r),'suppressed');f.setConsent({consentRevision:2});
  assert.equal(f.a.enqueueVerifiedPurchase(r),'suppressed');const fresh=f.add({...record('template_view','public_template'),consentRevision:2});
  assert.equal(f.a.enqueuePublic(fresh.eventKey),'queued');const j=f.a.claim();f.setConsent({noticeVersion:'fixture-notice-v2'});
  assert.equal(f.a.deliver(j),'suppressed');drain(f.a);assert.deepEqual(f.a.readMockNetwork(),[]);
});
test('withdrawal after an emitted mock is not advertised as a recall; pending counterpart receives nothing',async t=>{
  const f=await rig(t),e=f.add(record());f.a.enqueuePublic(e.eventKey);assert.equal(f.a.deliver(f.a.claim()),'sent');
  const j=f.a.claim();f.b.withdraw(ref,1);assert.equal(f.a.deliver(j),'superseded');assert.equal(f.a.readMockNetwork().length,1);
});
test('unknown delivery/retry retains original event ID and timestamp; expired leases fenced; delayed jobs do not stall peers',async t=>{
  const f=await rig(t),{r}=f.purchase();f.a.enqueueVerifiedPurchase(r);const first=f.a.claim();assert.equal(f.a.deliver(first,'unknown-after-send'),'ready');
  assert.equal(f.a.deliver(first),'superseded');const second=f.a.claim();assert.notEqual(second.provider,first.provider);
  f.setTime(f.now+10);assert.equal(f.a.deliver(second),'superseded');drain(f.b);f.setTime(f.now+11);
  const redelivery=f.b.claim();assert.equal(redelivery.eventKey,first.eventKey);assert.equal(redelivery.provider,first.provider);
  assert.equal(f.b.deliver(redelivery),'sent');const original=f.a.readMockNetwork()[0];
  assert.deepEqual(f.b.readMockNetwork().find(x=>x.provider===original.provider),original);
});
test('offline facts defer without egress; payment or first-party consent stamp mismatch suppresses without backfill',async t=>{
  const f=await rig(t),{e,r}=f.purchase();f.a.enqueueVerifiedPurchase(r);f.offline(true);
  assert.equal(f.a.deliver(f.a.claim()),'ready');assert.deepEqual(f.a.readMockNetwork(),[]);
  f.offline(false);f.billingOffline(true);assert.equal(f.a.deliver(f.a.claim()),'ready');
  f.billingOffline(false);f.rows.set(e.eventKey,{...e,consentRevision:7});f.setTime(f.now+21);drain(f.b);
  assert.deepEqual(f.b.readMockNetwork(),[]);
  const one=f.purchase();f.rows.delete(one.e.eventKey);assert.equal(f.a.enqueueVerifiedPurchase(one.r),'suppressed');
});
test('read-only payment proof from pinned schema: requires paid order AND same captured amount/currency AND exact granted entitlement',async t=>{
  const f=await rig(t),path=join(f.dir,'app.sqlite'),db=new DatabaseSync(path);
  db.exec('CREATE TABLE invitations(id TEXT PRIMARY KEY); CREATE TABLE revisions(id TEXT PRIMARY KEY); INSERT INTO invitations VALUES(\'inv\');INSERT INTO revisions VALUES(\'rev\');');
  db.exec(await readFile(new URL('../../../workers/application/migrations/0003_payments.sql',import.meta.url),'utf8'));
  db.prepare(`INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at)
    VALUES('internal-order','inv','rev',799900,'INR','cashfree_sandbox','idempotent','paid_pending',?,?,?)`).run(start-100,start+10,start);
  const {e,r}=f.purchase(),binding={tenant,receipt:r,eventKey:e.eventKey,consentRef:ref,consentRevision:1,noticeVersion,eventTime:start,orderId:'internal-order'};
  const src=openSandboxMarketingReceipts(path,(tn,id)=>tn===tenant&&id===r?binding:undefined);t.after(()=>{src.close();db.close()});
  const out=f.make(true,{readVerifiedPurchase:src.read});assert.equal(out.enqueueVerifiedPurchase(r),'suppressed');
  db.exec("UPDATE payment_orders SET state='paid'");assert.equal(src.read(tenant,r),undefined);
  db.prepare("INSERT INTO payment_captures VALUES('private-provider-id','internal-order',123,'INR',?)").run(start);
  db.prepare("INSERT INTO entitlements VALUES('inv','internal-order',?)").run(start);assert.equal(src.read(tenant,r),undefined);
  db.exec('UPDATE payment_captures SET amount_paisa=799900');assert.deepEqual(src.read(tenant,r),e);
  assert.equal(out.enqueueVerifiedPurchase(r),'queued');const j=out.claim();db.exec('DELETE FROM entitlements');
  assert.equal(out.deliver(j),'suppressed');assert.deepEqual(out.readMockNetwork(),[]);
});

test('missing historical consent or later-granted personalization never changes consent retrospectively or loads Meta',async t=>{
  const f=await rig(t),{e,r}=f.purchase();const snapshot=f.historical.get(e.eventKey);
  f.historical.delete(e.eventKey);assert.equal(f.a.enqueueVerifiedPurchase(r),'suppressed');
  f.historical.set(e.eventKey,{...snapshot,meta_ads:false,analytics_storage:false,ad_personalization:false});
  f.setConsent({meta_ads:true,analytics_storage:true,ad_personalization:true});assert.equal(f.a.enqueueVerifiedPurchase(r),'queued');
  drain(f.a);assert.deepEqual(f.a.readMockNetwork().map(p=>p.provider),['google_ads']);
  assert.equal(f.a.readMockNetwork()[0].consent.ad_personalization,'denied');assert.equal(f.a.readMockNetwork()[0].consent.analytics_storage,'denied');
});
test('a retry at the Meta dedup boundary is held, never sent with a new id',async t=>{
  const f=await rig(t),e=f.add(record());f.a.enqueuePublic(e.eventKey);
  assert.equal(f.a.deliver(f.a.claim(),'unknown-after-send'),'ready');assert.equal(f.a.readMockNetwork().length,1);
  f.setTime(e.eventTime+48*60*60*1000);const j=f.a.claim();assert.equal(f.a.deliver(j),'held');
  assert.equal(f.a.readMockNetwork().length,1);
});
test('same receipt cannot produce a second canonical conversion after bad binding refresh or secondary capture',async t=>{
  const f=await rig(t),{r,e}=f.purchase();assert.equal(f.a.enqueueVerifiedPurchase(r),'queued');
  const other={...e,eventKey:randomUUID()};f.paid.set(r,other);f.add(other);
  assert.equal(f.b.enqueueVerifiedPurchase(r),'conflict');assert.deepEqual(f.a.counts(),{ready:3});
});
