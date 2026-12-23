import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {openSyntheticIntake} from '../tools/marketing/synthetic-intake.mjs';
import {summarizeSynthetic} from '../scripts/qa/funnel-report.mjs';
const N='fixture-notice-v1';
const purposes={analytics_storage:false,ad_storage:false,ad_user_data:false,ad_personalization:false};
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'sv-consent-ledger-')),file=join(dir,'telemetry.sqlite');
 const tenant=randomUUID(),other=randomUUID(),consents=new Map(),receipts=new Map(),contexts=new WeakSet(),instances=[];
 let metaChoice=()=>null,metaMilestone=()=>null,beforeVerify=null,unavailable=false,stamp=1798012800000;
 const ctx=(surface,owner=tenant)=>{const c={tenant:owner,surface};contexts.add(c);return c;};
 function grant(overrides={}){const c={tenant,consentRef:randomUUID(),noticeVersion:N,consentRevision:1,withdrawn:false,...purposes,...overrides};consents.set(c.consentRef,c);return c;}
 function body(c,name='catalogue_view',extras={}){return {eventKey:randomUUID(),name,consentRef:c.consentRef,noticeVersion:c.noticeVersion,consentRevision:c.consentRevision,...extras};}
 function proof(c,name='purchase_confirmed',state='captured',extras={}){
  const conversionRef=randomUUID(),eventKey=randomUUID();const r={tenant:c.tenant,eventKey,conversionRef,consentRef:c.consentRef,consentRevision:c.consentRevision,noticeVersion:c.noticeVersion,
   name,state,independentlyVerified:true,channel:'direct',environment:'synthetic',...extras};receipts.set(conversionRef,r);
  return body(c,name,{conversionRef,eventKey});
 }
 function open(){const q=openSyntheticIntake({file,allowedTenants:[tenant,other],now:()=>stamp,readMetaChoiceAtCollection:(...a)=>metaChoice(...a),readMetaChoiceAtMilestone:(...a)=>metaMilestone(...a),authorizeContext:c=>contexts.has(c),
  readConsent:(owner,ref)=>{if(unavailable)throw Error('temporarily unavailable');return consents.get(ref);},
  readReceipt:(owner,ref)=>{beforeVerify?.();return receipts.get(ref);},noticeVersion:N});instances.push(q);return q;}
 function count(table){const db=new DatabaseSync(file,{readOnly:true});try{return db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;}finally{db.close();}}
 t.after(async()=>{for(const q of instances)try{q.close();}catch{};await rm(dir,{recursive:true,force:true});});
 return {file,tenant,other,ctx,grant,body,proof,consents,receipts,open,q:open(),count,
  hook:fn=>beforeVerify=fn,offline:b=>unavailable=b,tick:ms=>stamp+=ms,meta:f=>metaChoice=f,historicalMeta:f=>metaMilestone=f};
}
test('anonymous or all-denied visits persist no optional events or receipt; protected surfaces never collect',async t=>{
 const r=await setup(t),g=r.grant(),b=r.body(g);
 assert.equal(r.q.observe(r.ctx('public_landing'),b),'held');
 assert.equal(r.count('fixture_mkt_event'),0);assert.equal(r.count('fixture_mkt_consent'),0);
 g.analytics_storage=true;
 for(const surface of ['guest_invitation','private_studio','token_preview','proof','live-photo','admin','signin','public_template?token=x','server_billing'])
  assert.equal(r.q.observe(r.ctx(surface),b),'held');
 assert.equal(r.q.observe({tenant:r.tenant,surface:'public_landing'},b),'held');
 for(const extra of [{url:'fixture'},{email:'fixture'},{amount:10},{ip:'fixture'},{campaign:'freeform'},{referrer:'fixture'}])
  assert.equal(r.q.observe(r.ctx('public_landing'),{...b,...extra}),'held');
 assert.equal(r.count('fixture_mkt_consent'),0);assert.equal(r.count('fixture_mkt_event'),0);
});
test('exact UUID/idempotency and surface matching across handles, restart, scope and conflicting reuse',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true}),b=r.body(g),l=r.ctx('public_catalogue');
 assert.equal(r.q.observe(l,b),'recorded');assert.equal(r.open().observe(l,b),'duplicate');
 r.q.close();const q=r.open();assert.equal(q.observe(l,b),'duplicate');
 assert.equal(q.observe(r.ctx('public_template'),{...b,name:'template_view'}),'held');
 assert.equal(q.observe(r.ctx('public_landing',r.other),b),'held');
 assert.equal(q.observe(r.ctx('public_template'),r.body(g,'checkout_started')),'recorded');
 assert.equal(q.observe(r.ctx('public_catalogue'),r.body(g,'checkout_started')),'held');
 assert.equal(q.observe(l,{...b,eventKey:'nonrandom-device-identifier'}),'held');
 const report=q.report(r.ctx('internal_report'));assert.equal(report.counts.catalogue_view,1);assert.equal(report.counts.checkout_started,1);
 assert.equal(report.deniedVisits,null);assert.equal(q.report(r.ctx('public_landing')),null);
 assert.ok(Object.values(q.report(r.ctx('internal_report',r.other)).counts).every(n=>n===0));
});
test('measurement and advertising are independent; marketing-only records never enter first-party measurement or the QA report',async t=>{
 const r=await setup(t),ctx=r.ctx('public_landing');
 const incomplete=r.grant({ad_storage:true,ad_personalization:true});assert.equal(r.q.observe(ctx,r.body(incomplete)),'held');
 const marketing=r.grant({ad_storage:true,ad_user_data:true});assert.equal(r.q.observe(ctx,r.body(marketing)),'recorded');
 const analytics=r.grant({analytics_storage:true});assert.equal(r.q.observe(ctx,r.body(analytics)),'recorded');
 const both=r.grant({analytics_storage:true,ad_storage:true,ad_user_data:true});assert.equal(r.q.observe(ctx,r.body(both)),'recorded');
 assert.equal(r.count('fixture_mkt_event'),3);assert.equal(r.q.report(r.ctx('internal_report')).counts.catalogue_view,2);
 assert.deepEqual(r.q.reportFixture(r.ctx('internal_report')).subjects,[]);
});
test('only actual independent synthetic milestones count: pending, failed, private, cross-tenant, wrong-generation and browser conversions never count',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true}),bill=r.ctx('server_billing'),pub=r.ctx('public_template');
 for(const [state,props] of [['pending',{}],['failed',{}],['captured',{independentlyVerified:false}],['captured',{channel:'studio'}],
 ['captured',{environment:'production'}],['captured',{tenant:r.other}],['captured',{consentRevision:2}]]){
  assert.equal(r.q.confirm(bill,r.proof(g,'purchase_confirmed',state,props)),'held');
 }assert.equal(r.count('fixture_mkt_event'),0);assert.equal(r.count('fixture_mkt_consent'),0);
 const p=r.proof(g);
 assert.equal(r.q.confirm(pub,p),'held');assert.equal(r.q.observe(pub,r.body(g,'purchase_confirmed')),'held');
 assert.equal(r.q.confirm(bill,p),'recorded');assert.equal(r.q.confirm(bill,p),'duplicate');
 assert.equal(r.q.confirm(bill,{...p,eventKey:randomUUID()}),'held');
 const sign=r.proof(g,'signup_confirmed','account_created'),publication=r.proof(g,'publish_confirmed','invitation_published');
 assert.equal(r.q.confirm(r.ctx('server_identity'),sign),'recorded');
 assert.equal(r.q.confirm(r.ctx('server_publication'),publication),'recorded');
 assert.equal(r.q.report(r.ctx('internal_report')).counts.purchase_confirmed,1);
 const fixture=r.q.reportFixture(r.ctx('internal_report'));const report=summarizeSynthetic(fixture);
 assert.ok(report);assert.deepEqual(fixture.facts.map(f=>f.code).sort(),['payment_confirmed','published','signup']);
 assert.ok(!JSON.stringify(fixture).includes(g.consentRef));assert.ok(!JSON.stringify(fixture).includes(p.conversionRef));
});
test('withdrawal erases previously attributed facts; denial remains durable, delayed receipt cannot resurrect under a regrant',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true}),e=r.body(g),p=r.proof(g);
 assert.equal(r.q.observe(r.ctx('public_catalogue'),e),'recorded');assert.equal(r.q.confirm(r.ctx('server_billing'),p),'recorded');
 g.withdrawn=true;g.consentRevision++;g.analytics_storage=false;
 assert.equal(r.q.syncConsent(r.ctx('consent_service'),g.consentRef),'checked');assert.equal(r.count('fixture_mkt_event'),0);
 const resumed=r.open();g.withdrawn=false;g.consentRevision++;g.analytics_storage=true;
 assert.equal(resumed.observe(r.ctx('public_landing'),r.body(g)),'held');
 const next=r.grant({analytics_storage:true});
 assert.equal(resumed.confirm(r.ctx('server_billing'),{...p,consentRef:next.consentRef,consentRevision:next.consentRevision}),'held');
 assert.equal(resumed.observe(r.ctx('public_catalogue'),r.body(next)),'recorded');
});
test('a consent change during confirmation or policy replacement is fenced; offline authority does not report zero as fact',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true}),p=r.proof(g);
 r.hook(()=>{g.withdrawn=true;g.consentRevision++;g.analytics_storage=false;});
 assert.equal(r.q.confirm(r.ctx('server_billing'),p),'held');assert.equal(r.count('fixture_mkt_event'),0);r.hook(null);
 const a=r.grant({analytics_storage:true}),l=r.ctx('public_landing'),i=r.ctx('internal_report');
 assert.equal(r.q.observe(l,r.body(a)),'recorded');r.offline(true);assert.equal(r.q.report(i),null);
 r.offline(false);a.consentRevision++;a.noticeVersion='fixture-notice-v2';assert.equal(r.q.report(i).counts.catalogue_view,0);
 assert.equal(r.count('fixture_mkt_event'),0);assert.equal(r.q.observe(l,r.body(a)),'held');
});
test('same-generation purpose drift fails closed; withdrawal with no event creates only a fence, never a counted visitor',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true}),l=r.ctx('public_landing');
 assert.equal(r.q.observe(l,r.body(g)),'recorded');g.ad_storage=true;
 assert.equal(r.q.observe(l,r.body(g)),'held');assert.equal(r.count('fixture_mkt_event'),0);
 const a=r.grant({withdrawn:true});r.q.syncConsent(r.ctx('consent_service'),a.consentRef);
 a.consentRevision++;a.withdrawn=false;a.analytics_storage=true;assert.equal(r.q.observe(l,r.body(a)),'held');
 assert.equal(r.q.report(r.ctx('internal_report')).deniedVisits,null);
});
test('trusted original event time and separate internal purpose projection survive idempotent retry but not revocation',async t=>{
 const r=await setup(t),g=r.grant({ad_storage:true,ad_user_data:true}),b=r.body(g,'template_view'),pub=r.ctx('public_template'),sink=r.ctx('internal_destination');
 assert.equal(r.q.observe(pub,b),'recorded');const out=r.q.eventFor(sink,b.eventKey,'ads');
 assert.deepEqual(out,{tenant:r.tenant,eventKey:b.eventKey,consentRef:g.consentRef,noticeVersion:N,consentRevision:1,name:'template_view',surface:'public_template',eventTime:1798012800000});
 assert.equal(r.q.eventFor(pub,b.eventKey,'ads'),null);assert.equal(r.q.eventFor(r.ctx('internal_destination',r.other),b.eventKey,'ads'),null);
 assert.equal(r.q.eventFor(sink,b.eventKey,'analytics'),null);r.tick(90000);
 assert.equal(r.q.observe(pub,b),'duplicate');assert.deepEqual(r.open().eventFor(sink,b.eventKey,'ads'),out);
 g.consentRevision++;g.ad_storage=false;assert.equal(r.q.eventFor(sink,b.eventKey,'ads'),null);
 assert.equal(r.count('fixture_mkt_event'),0);
});
test('first-party verified conversion and provider-eligible event expose no receipt or amount, no private signup/publish handoff to advertising',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true,ad_storage:true,ad_user_data:true}),s=r.ctx('internal_destination');
 for(const [name,surface,state] of [['signup_confirmed','server_identity','account_created'],['publish_confirmed','server_publication','invitation_published'],
  ['purchase_confirmed','server_billing','captured']]){
  const b=r.proof(g,name,state);assert.equal(r.q.confirm(r.ctx(surface),b),'recorded');
  const projected=r.q.eventFor(s,b.eventKey,'analytics');assert.equal(projected.name,name);
  assert.ok(!JSON.stringify(projected).includes(b.conversionRef));assert.equal(Object.keys(projected).length,8);
  assert.equal(r.q.eventFor(s,b.eventKey,'ads')?.name??null,name==='purchase_confirmed'?name:null);
 }
});
test('historical four-axis grant is frozen; enabling Meta later cannot backfill an earlier event',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true,ad_storage:true,ad_user_data:true}),p=r.ctx('public_template'),sink=r.ctx('internal_destination');
 const b=r.body(g,'template_view');assert.equal(r.q.observe(p,b),'recorded');
 const base={tenant:r.tenant,consentRef:g.consentRef,noticeVersion:N,consentRevision:1,withdrawn:false,analytics_storage:true,
   ad_storage:true,ad_user_data:true,ad_personalization:false,meta_ads:false};
 assert.deepEqual(r.q.consentAtEvent(sink,b.eventKey,'ads'),base);
 r.meta(()=>({tenant:r.tenant,consentRef:g.consentRef,consentRevision:1,noticeVersion:N,meta_ads:true}));
 assert.equal(r.q.observe(p,b),'duplicate');assert.deepEqual(r.open().consentAtEvent(sink,b.eventKey,'ads'),base);
 const next=r.body(g,'template_view');assert.equal(r.q.observe(p,next),'recorded');
 assert.deepEqual(r.q.consentAtEvent(sink,next.eventKey,'ads'),{...base,meta_ads:true});
 assert.equal(r.q.consentAtEvent(r.ctx('internal_destination',r.other),next.eventKey,'ads'),null);
});
test('no historical scope/notice or missing provider-specific authority = no optional Meta grant; withdrawal erases historical evidence',async t=>{
 const r=await setup(t),g=r.grant({ad_storage:true,ad_user_data:true}),sink=r.ctx('internal_destination'),pub=r.ctx('public_landing');
 for(const value of [()=>{throw Error('offline');},()=>({meta_ads:true}),()=>({tenant:r.other,consentRef:g.consentRef,consentRevision:1,noticeVersion:N,meta_ads:true})]){
  r.meta(value);const b=r.body(g);assert.equal(r.q.observe(pub,b),'recorded');assert.equal(r.q.consentAtEvent(sink,b.eventKey,'ads').meta_ads,false);
 }
 assert.equal(r.count('fixture_mkt_choice_at_event'),3);g.consentRevision++;g.withdrawn=true;
 r.q.syncConsent(r.ctx('consent_service'),g.consentRef);assert.equal(r.count('fixture_mkt_choice_at_event'),0);
});
test('event from earlier collector with no historical receipt is never reconstructed from today’s consent',async t=>{
 const r=await setup(t),g=r.grant({analytics_storage:true,ad_storage:true,ad_user_data:true}),pub=r.ctx('public_catalogue'),sink=r.ctx('internal_destination'),b=r.body(g);
 r.q.observe(pub,b);const db=new DatabaseSync(r.file);try{db.prepare('DELETE FROM fixture_mkt_choice_at_event WHERE eventKey=?').run(b.eventKey);}finally{db.close();}
 assert.ok(r.q.eventFor(sink,b.eventKey,'analytics'));assert.equal(r.q.consentAtEvent(sink,b.eventKey,'analytics'),null);
 assert.equal(r.q.consentAtEvent(sink,b.eventKey,'ads'),null);assert.equal(r.q.observe(pub,b),'duplicate');
 assert.equal(r.q.consentAtEvent(sink,b.eventKey,'ads'),null);
});

test('delayed purchase never borrows a later Meta opt-in; historical original receipt and collection both must affirm the same event',async t=>{
 const r=await setup(t),g=r.grant({ad_storage:true,ad_user_data:true}),bill=r.ctx('server_billing'),sink=r.ctx('internal_destination');
 const now={tenant:r.tenant,consentRef:g.consentRef,consentRevision:1,noticeVersion:N,meta_ads:true};r.meta(()=>now);
 let original=null;r.historicalMeta(()=>original);
 const first=r.proof(g);assert.equal(r.q.confirm(bill,first),'recorded');
 assert.equal(r.q.consentAtEvent(sink,first.eventKey,'ads').meta_ads,false);assert.equal(r.q.consentAtEvent(sink,first.eventKey,'ads').ad_storage,true);
 const second=r.proof(g);original={...now,conversionRef:first.conversionRef,eventKey:first.eventKey,name:first.name};
 assert.equal(r.q.confirm(bill,second),'recorded');assert.equal(r.q.consentAtEvent(sink,second.eventKey,'ads').meta_ads,false);
 const third=r.proof(g);original={...now,conversionRef:third.conversionRef,eventKey:third.eventKey,name:third.name};
 assert.equal(r.q.confirm(bill,third),'recorded');assert.equal(r.q.consentAtEvent(sink,third.eventKey,'ads').meta_ads,true);
 // No retroactive permission when an original proof appears later.
 original={...now,conversionRef:first.conversionRef,eventKey:first.eventKey,name:first.name};
 assert.equal(r.q.confirm(bill,first),'duplicate');assert.equal(r.q.consentAtEvent(sink,first.eventKey,'ads').meta_ads,false);
});

test('bounded first-party reconciliation resumes after restart, removes withdrawn ads-only events, and does not touch another tenant or sell the withdrawal as a visit',async t=>{
 const r=await setup(t),first=r.grant({ad_storage:true,ad_user_data:true}),second=r.grant({ad_storage:true,ad_user_data:true});
 const other=r.grant({tenant:r.other,analytics_storage:true});
 const a=r.body(first),b=r.body(second),c=r.body(other),rctx=r.ctx('internal_consent_recovery');
 assert.equal(r.q.observe(r.ctx('public_catalogue'),a),'recorded');assert.equal(r.q.observe(r.ctx('public_catalogue'),b),'recorded');
 assert.equal(r.q.observe(r.ctx('public_catalogue',r.other),c),'recorded');
 first.withdrawn=true;first.consentRevision++;second.withdrawn=true;second.consentRevision++;
 const unauthorized={tenant:r.tenant,surface:'internal_consent_recovery'};
 assert.equal(r.q.reconcile(unauthorized,{limit:1}),null);
 for(const args of [{},{limit:0},{limit:65},{limit:'1'},{limit:1,ref:'undisclosed'}])assert.equal(r.q.reconcile(rctx,args),null);
 assert.equal(r.q.reconcile(r.ctx('private_studio'),{limit:1}),null);
 assert.equal(r.count('fixture_mkt_event'),3);
 assert.deepEqual(r.q.reconcile(rctx,{limit:1}),{inspected:1,unavailable:0,erased:1,cycleComplete:false});
 r.q.close();const q=r.open();
 assert.deepEqual(q.reconcile(rctx,{limit:1}),{inspected:1,unavailable:0,erased:1,cycleComplete:true});
 assert.equal(r.count('fixture_mkt_event'),1);assert.equal(r.count('fixture_mkt_choice_at_event'),1);
 assert.equal(q.report(r.ctx('internal_report',r.other)).counts.catalogue_view,1);
 assert.equal(q.observe(r.ctx('public_catalogue'),b),'held');
 assert.deepEqual(q.reconcile(rctx,{limit:1}),{inspected:0,unavailable:0,erased:0,cycleComplete:true});
});

test('unavailable consent never fabricates withdrawal or blocks subsequent erasure; next cycle revisits the original without leaking a subject identifier',async t=>{
 const r=await setup(t),a=r.grant({ad_storage:true,ad_user_data:true}),b=r.grant({analytics_storage:true});
 assert.equal(r.q.observe(r.ctx('public_landing'),r.body(a)),'recorded');assert.equal(r.q.observe(r.ctx('public_landing'),r.body(b)),'recorded');
 const scope=r.ctx('internal_consent_recovery');r.consents.delete(a.consentRef);
 b.withdrawn=true;b.consentRevision++;
 assert.deepEqual(r.q.reconcile(scope,{limit:1}),{inspected:1,unavailable:1,erased:0,cycleComplete:false});
 assert.deepEqual(r.q.reconcile(scope,{limit:1}),{inspected:1,unavailable:0,erased:1,cycleComplete:true});
 assert.equal(r.count('fixture_mkt_event'),1);
 a.withdrawn=true;a.consentRevision++;r.consents.set(a.consentRef,a);
 assert.deepEqual(r.q.reconcile(scope,{limit:1}),{inspected:1,unavailable:0,erased:1,cycleComplete:true});
 assert.equal(r.count('fixture_mkt_event'),0);assert.equal(r.count('fixture_mkt_choice_at_event'),0);
});
