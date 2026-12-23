import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioAllowancePreflight} from '../tools/rehearsal/studio-allowance-preflight.mjs';

const at=1000,end=1100;
const invitation='fixture-invitation-unit',album='fixture-album-unit',gallery='fixture-gallery-unit';
const policy={kind:'synthetic-reviewed-studio-policy',version:'fixture-plan-v1',enabled:true,cadence:'per-event',units:[invitation,album,gallery],
 expiry:'deny-new-and-consume-at-term-end',renewal:'separate-explicit-grant',release:'reserved-only-including-expired',retry:'one-live-debit-per-logical-operation',reversal:'deny'};
const quote={kind:'synthetic-reviewed-studio-quote',quote:'fixture-order-a',policy:policy.version,studio:'fixture-studio-a',payer:'fixture-payer-a',amountPaisa:13579,currency:'INR',
 startsAt:at,endsAt:end,validUntil:at+10,allowances:[{unit:invitation,quantity:1},{unit:album,quantity:2},{unit:gallery,quantity:3}]};
const proof=q=>({kind:'synthetic-confirmed-platform-payment',receipt:'fixture-receipt-'+q.quote,quote:q.quote,payer:q.payer,amountPaisa:q.amountPaisa,currency:q.currency,verifiedAt:at,verified:true});
const a={kind:'synthetic-authoritative-studio-allowance-session',studio:quote.studio,principal:'fixture-manager-a',permission:'allowance:manage',active:true,validUntil:3000};
const foreign={...a,studio:'fixture-studio-b',principal:'fixture-manager-b'};
const q={verb:'reserve',request:'fixture-reserve-1',quote:quote.quote,reservation:'fixture-reservation-a',unit:invitation,target:'fixture-site-a',quantity:1,expectedRevision:0};
const authorize=(op,actor=a,n=at+1)=>({kind:op.verb==='reverse'?'synthetic-reviewed-allowance-reversal':'synthetic-approved-target-operation',
 request:op.request,quote:op.quote,studio:actor.studio,reservation:op.reservation,unit:op.unit,target:op.target,quantity:op.quantity,approved:true,validUntil:n+10});
const no={status:'not-applied'},ok={status:'recorded'},unavailable={status:'unavailable'};
const rec=(verb,revision)=>({status:'recorded',verb,revision});
const count=db=>({...db.prepare('SELECT (SELECT count(*) FROM allowance_fixture_grant) AS grants,(SELECT count(*) FROM allowance_fixture_reservation) AS reservations,(SELECT count(*) FROM allowance_fixture_journal) AS audit').get()});
function memory(t){const db=new DatabaseSync(':memory:');t.after(()=>db.close());return {db,book:createStudioAllowancePreflight(db)};}
function configured(t,profile=policy){const {db,book}=memory(t);assert.deepEqual(book.configure(profile),ok);assert.deepEqual(book.grant(quote,proof(quote),at),ok);return {db,book};}
const unit=(b,which,when=at+1,grant=quote.quote)=>b.inspect(a,grant,when).units.find(r=>r.unit===which);

if(!isMainThread){
 const {path,op,actor,now,approval}=workerData,db=new DatabaseSync(path),book=createStudioAllowancePreflight(db);
 parentPort.postMessage('ready');parentPort.once('message',()=>{const value=book.change(actor,op,now,approval);db.close();parentPort.postMessage(value);});
}else{
 test('default has no grants; policy/quote/term/unit/price gates fail closed; refuse other databases',t=>{
  const {db,book}=memory(t);assert.deepEqual(book.grant(quote,proof(quote),at),no);assert.deepEqual(book.change(a,q,at),no);
  assert.deepEqual(book.inspect(a,quote.quote,at),unavailable);
  for(const x of [{...policy,enabled:undefined},{...policy,cadence:'unknown'},{...policy,units:['anything']},{...policy,expiry:'unlimited'},{...policy,renewal:'automatic'},{...policy,reversal:'money-refund'},{...policy,units:[invitation,invitation]}])assert.deepEqual(book.configure(x),no);
  assert.deepEqual(book.configure({...policy,enabled:false}),ok);assert.deepEqual(book.grant(quote,proof(quote),at),no);
  assert.deepEqual(book.configure(policy),no); // immutable disabled version
  const newPolicy={...policy,version:'fixture-plan-v2'};
  assert.deepEqual(book.configure(newPolicy),ok);
  const allowed={...quote,policy:newPolicy.version};
  for(const x of [{...allowed,amountPaisa:undefined},{...allowed,amountPaisa:0},{...allowed,amountPaisa:1.5},{...allowed,currency:'USD'},{...allowed,endsAt:at},{...allowed,validUntil:at},{...allowed,allowances:[]},{...allowed,allowances:[{unit:'fixture-unknown',quantity:999}]},{...allowed,allowances:[{unit:album,quantity:0}]},{...allowed,allowances:[{unit:album,quantity:1},{unit:album,quantity:1}]}])assert.deepEqual(book.grant(x,proof(x),at),no);
  for(const c of [{...proof(allowed),verified:false},{...proof(allowed),payer:'fixture-guest'},{...proof(allowed),amountPaisa:1},{...proof(allowed),verifiedAt:at+1},{...proof(allowed),kind:'browser-payment-return'}])assert.deepEqual(book.grant(allowed,c,at),no);
  assert.deepEqual(count(db),{grants:0,reservations:0,audit:0});
  const other=new DatabaseSync(':memory:');t.after(()=>other.close());other.exec("CREATE TABLE invoices(value TEXT); INSERT INTO invoices VALUES('untouched')");
  assert.throws(()=>createStudioAllowancePreflight(other),/not-an-isolated-allowance-rehearsal/);
  assert.equal(other.prepare('SELECT value FROM invoices').get().value,'untouched');
  assert.equal(other.prepare('PRAGMA application_id').get().application_id,0);
 });
 test('explicit quote pin is immutable, receipt unique, reordered exact input replays; renewal is a separate authorized term',t=>{
  const {db,book}=configured(t);
  assert.deepEqual(book.grant({...quote,allowances:[...quote.allowances].reverse()},proof(quote),at),ok);
  for(const x of [{...quote,payer:'fixture-other-payer'},{...quote,endsAt:end+1},{...quote,allowances:[{unit:invitation,quantity:2}]}])assert.deepEqual(book.grant(x,proof(x),at),no);
  const next={...quote,quote:'fixture-next-term',startsAt:end,endsAt:end+100,validUntil:end+10,allowances:[{unit:invitation,quantity:1}]};
  assert.deepEqual(book.grant(next,{...proof(next),receipt:proof(quote).receipt},at),no);
  assert.deepEqual(book.grant(next,proof(next),at),ok);
  assert.equal(book.inspect(a,next.quote,at).status,'not-started');assert.equal(unit(book,invitation,at,next.quote).available,0);
  const op={...q,quote:next.quote,request:'fixture-future-reserve'};
  assert.deepEqual(book.change(a,op,at),no);assert.deepEqual(book.change(a,{...q},at),rec('reserve',1));
  assert.deepEqual(book.change(a,op,end),rec('reserve',1));assert.equal(book.inspect(a,quote.quote,end).status,'expired');
  assert.deepEqual(count(db),{grants:2,reservations:2,audit:2});
 });
 test('event/monthly/annual labels never infer duration, seat count or unused unit capacity; each grant has explicit endpoints and allowed units',t=>{
  const {db,book}=memory(t);
  for(const [i,cadence] of ['per-event','monthly','annual'].entries()){
   const profile={...policy,version:'fixture-plan-'+cadence,cadence};assert.deepEqual(book.configure(profile),ok);
   const approved={...quote,quote:'fixture-quote-'+cadence,policy:profile.version,startsAt:at+i,endsAt:at+i+8,allowances:[{unit:gallery,quantity:i+1}]};
   assert.deepEqual(book.grant(approved,proof(approved),at),ok);
   const result=book.inspect(a,approved.quote,at+i);
   assert.deepEqual(result,{status:'active',units:[{unit:gallery,limit:i+1,reserved:0,consumed:0,available:i+1}]});
   assert.equal(book.inspect(a,approved.quote,approved.endsAt).status,'expired');
   assert.equal(book.inspect(a,approved.quote,approved.endsAt).units[0].available,0);
  }
  assert.deepEqual(count(db),{grants:3,reservations:0,audit:0});
 });
 test('units are isolated and finite; reservation retry is historical acknowledgment and failed reserve cannot mutate ledger',t=>{
  const {db,book}=configured(t);
  assert.deepEqual(book.change(a,q,at),rec('reserve',1));assert.deepEqual(book.change(a,q,at+1),rec('reserve',1));
  assert.equal(unit(book,invitation).available,0);assert.equal(unit(book,album).available,2);assert.equal(unit(book,gallery).available,3);
  for(const command of [{...q,target:'fixture-different-site'},{...q,request:'fixture-r2',reservation:'fixture-other-reservation'},{...q,request:'fixture-extra',unit:'fixture-other-unit'},{...q,request:'fixture-extra',quantity:Number.MAX_SAFE_INTEGER+1}])assert.deepEqual(book.change(a,command,at+1),no);
  for(const viewer of [foreign,{...a,validUntil:at},{...a,active:false},{...a,permission:'guest'},{...a,role:'studio-admin'}]){
   assert.deepEqual(book.change(viewer,{...q,request:'fixture-album-op',unit:album,reservation:'fixture-album-res'},at+1),no);
   assert.deepEqual(book.inspect(viewer,quote.quote,at+1),unavailable);
  }
  assert.deepEqual(count(db),{grants:1,reservations:1,audit:1});
 });
 test('consume requires separately approved exact target-operation, release restores reserved units only and stale retries cannot double spend',t=>{
  const {db,book}=configured(t);
  book.change(a,q,at);const consume={...q,verb:'consume',request:'fixture-use-a',expectedRevision:1};
  for(const p of [undefined,{...authorize(consume),approved:false},{...authorize(consume),request:'fixture-other'},{...authorize(consume),target:'fixture-site-b'},{...authorize(consume),quantity:2},{...authorize(consume),validUntil:at+1}])assert.deepEqual(book.change(a,consume,at+1,p),no);
  assert.deepEqual(book.change(a,consume,at+1,authorize(consume)),rec('consume',2));
  assert.deepEqual(book.change(a,consume,at+2),rec('consume',2));assert.equal(unit(book,invitation).consumed,1);
  const release={...consume,verb:'release',expectedRevision:2,request:'fixture-release-consumed'};assert.deepEqual(book.change(a,release,at+2),no);
  const albumReq={...q,unit:album,request:'fixture-album-reserve',reservation:'fixture-album-one',quantity:2};
  assert.deepEqual(book.change(a,albumReq,at+2),rec('reserve',1));assert.equal(unit(book,album,at+2).available,0);
  const albumRelease={...albumReq,verb:'release',request:'fixture-album-release',expectedRevision:1};
  assert.deepEqual(book.change(a,albumRelease,at+3),rec('release',2));assert.equal(unit(book,album,at+3).available,2);
  assert.deepEqual(book.change(a,{...albumReq,verb:'consume',request:'fixture-stale-consume',expectedRevision:1},at+4,authorize(albumReq)),no);
  assert.deepEqual(count(db),{grants:1,reservations:2,audit:4});
 });
 test('logical operation retries cannot reserve twice with fresh keys; released operation may explicitly reserve again; regression of clock fails closed',t=>{
  const {db,book}=configured(t);
  const one={...q,unit:album};
  assert.deepEqual(book.change(a,one,at),rec('reserve',1));assert.equal(unit(book,album).available,1);
  const retry={...one,reservation:'fixture-new-attempt',request:'fixture-new-reserve'};
  assert.deepEqual(book.change(a,retry,at+1),no);
  const release={...one,verb:'release',request:'fixture-release-a',expectedRevision:1};
  assert.deepEqual(book.change(a,release,at+2),rec('release',2));
  assert.deepEqual(book.inspect(a,quote.quote,at+1),unavailable);
  assert.deepEqual(book.change(a,retry,at+1),no);
  assert.deepEqual(book.change(a,retry,at+3),rec('reserve',1));
  assert.equal(unit(book,album,at+3).reserved,1);
  assert.deepEqual(count(db),{grants:1,reservations:2,audit:3});
 });
 test('end boundary freezes new spend and consumption, but existing reserve can be safely released after expiry',t=>{
  const {db,book}=configured(t);book.change(a,q,at);
  const consume={...q,verb:'consume',request:'fixture-late-use',expectedRevision:1};
  assert.deepEqual(book.change(a,consume,end,authorize(consume,a,end)),no);
  assert.deepEqual(book.change(a,{...q,request:'fixture-late-new',unit:album,reservation:'fixture-new'},end),no);
  assert.equal(unit(book,invitation,end).reserved,1);assert.equal(unit(book,invitation,end).available,0);
  const release={...q,verb:'release',request:'fixture-late-release',expectedRevision:1};assert.deepEqual(book.change(a,release,end),rec('release',2));
  assert.equal(unit(book,invitation,end+1).reserved,0);assert.equal(unit(book,invitation,end+1).available,0);
  assert.deepEqual(count(db),{grants:1,reservations:1,audit:2});
 });
 test('explicit reversal profile only restores active-term unit balance after a reviewed exact reversal decision; default profile denies',t=>{
  const consume={...q,verb:'consume',request:'fixture-use-a',expectedRevision:1};
  const reverse={...q,verb:'reverse',request:'fixture-reverse-a',expectedRevision:2};
  const deny=configured(t);deny.book.change(a,q,at);deny.book.change(a,consume,at+1,authorize(consume));
  assert.deepEqual(deny.book.change(a,reverse,at+2,authorize(reverse,a,at+2)),no);
  const allow=configured(t,{...policy,reversal:'restore-active-term'});allow.book.change(a,q,at);allow.book.change(a,consume,at+1,authorize(consume));
  assert.deepEqual(allow.book.change(a,reverse,at+2),no);
  assert.deepEqual(allow.book.change(a,reverse,end,authorize(reverse,a,end)),no);
  assert.deepEqual(allow.book.change(a,reverse,at+2,{...authorize(reverse),kind:'synthetic-approved-target-operation'}),no);
  assert.deepEqual(allow.book.change(a,reverse,at+2,authorize(reverse,a,at+2)),rec('reverse',3));assert.equal(unit(allow.book,invitation,at+2).available,1);
  assert.deepEqual(allow.book.change(a,reverse,at+3),rec('reverse',3));assert.equal(unit(allow.book,invitation,at+3).available,1);
  assert.deepEqual(count(allow.db),{grants:1,reservations:1,audit:3});
 });
 test('durable reopening retains audit, unknown operations fail, and renewal does not clear previous reservation',t=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-allowance-fixture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'fixture.sqlite');
  const first=new DatabaseSync(path);const before=createStudioAllowancePreflight(first);before.configure(policy);before.grant(quote,proof(quote),at);before.change(a,q,at);first.close();
  const db=new DatabaseSync(path);t.after(()=>db.close());const book=createStudioAllowancePreflight(db);
  assert.equal(unit(book,invitation).reserved,1);assert.deepEqual(book.change(a,q,at+1),rec('reserve',1));
  assert.deepEqual(book.change(a,{...q,verb:'grant-money',request:'fixture-unknown'},at+1),no);
  assert.deepEqual(book.configure({...policy,units:[album]}),no);
  assert.deepEqual(count(db),{grants:1,reservations:1,audit:1});
 });
 test('real concurrent independent SQLite writers cannot reserve the final unit twice or commit both consume and release',{timeout:10000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-allowance-race-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'fixture.sqlite');
  const db=new DatabaseSync(path);t.after(()=>db.close());const book=createStudioAllowancePreflight(db);book.configure(policy);book.grant(quote,proof(quote),at);
  async function race(ops,n){
   const actors=ops.map((op,i)=>({op,actor:{...a,principal:'fixture-writer-'+i}}));
   const jobs=actors.map(({op,actor})=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{path,op,actor,now:n,approval:authorize(op,actor,n)}});t.after(()=>w.terminate());
    let ready,done,fail;const r=new Promise(x=>{ready=x}),v=new Promise((x,j)=>{done=x;fail=j;});w.on('message',x=>x==='ready'?ready():done(x));w.on('error',fail);return {w,r,v};
   });
   await Promise.all(jobs.map(j=>j.r));jobs.forEach(j=>j.w.postMessage('go'));return Promise.all(jobs.map(j=>j.v));
  }
  const first=[q,{...q,request:'fixture-race-other',reservation:'fixture-other-res',target:'fixture-other-site'}];
  const result=await race(first,at);assert.deepEqual(result.map(x=>x.status).sort(),['not-applied','recorded']);assert.equal(unit(book,invitation).reserved,1);
  const winner=first[result.findIndex(x=>x.status==='recorded')];
  const transitions=[{...winner,verb:'consume',request:'fixture-race-consume',expectedRevision:1},{...winner,verb:'release',request:'fixture-race-release',expectedRevision:1}];
  const finals=await race(transitions,at+1);assert.deepEqual(finals.map(x=>x.status).sort(),['not-applied','recorded']);
  const used=unit(book,invitation);assert.equal(used.reserved,0);assert.equal(used.consumed+used.available,1);
  assert.deepEqual(count(db),{grants:1,reservations:1,audit:2});
 });
}
