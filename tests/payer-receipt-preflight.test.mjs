import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPayerReceiptPreflight} from '../tools/rehearsal/payer-receipt-preflight.mjs';

const p={kind:'synthetic-verified-purchase-attribution',purchase:'fixture-order-a',payer:'fixture-payer-a',offer:'fixture-offer-a',amountPaisa:13579,currency:'INR'};
const q={...p,purchase:'fixture-order-b',payer:'fixture-payer-b'};
const c={kind:'synthetic-verified-capture',receipt:'fixture-receipt-a',capture:'fixture-provider-a',purchase:p.purchase,amountPaisa:p.amountPaisa,currency:p.currency,verifiedAt:1000,verified:true};
const direct={kind:'synthetic-authoritative-billing-session',payer:p.payer,permission:'own-receipts:read',active:true,validUntil:2000};
const studio={...direct,payer:q.payer};
const now=1500;
const invisible={status:'unavailable'},notRecorded={status:'not-recorded'},recorded={status:'recorded'};
function dbCount(db){return {...db.prepare('SELECT (SELECT count(*) FROM payer_fixture_purchase) AS purchases,(SELECT count(*) FROM payer_fixture_receipt) AS receipts').get()};}
function fresh(t){const db=new DatabaseSync(':memory:');t.after(()=>db.close());return [db,createPayerReceiptPreflight(db)];}
const expected=x=>({kind:'synthetic-confirmed-receipt-facts',receipt:x.receipt,purchase:x.purchase,offer:p.offer,amountPaisa:x.amountPaisa,currency:x.currency,verifiedAt:x.verifiedAt});
if(!isMainThread){
 const db=new DatabaseSync(workerData.path),book=createPayerReceiptPreflight(db);parentPort.postMessage('ready');
 parentPort.once('message',()=>{const r=book.pin(workerData.pin);db.close();parentPort.postMessage(r);});
}else{
 test('unrelated database is refused with zero data or schema changes',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec("CREATE TABLE invitations(owner TEXT); INSERT INTO invitations VALUES('untouched')");
  assert.throws(()=>createPayerReceiptPreflight(db),/not-an-isolated-payer-rehearsal/);
  assert.equal(db.prepare('SELECT owner FROM invitations').get().owner,'untouched');
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE type='table'").get().n,1);
  assert.equal(db.prepare('PRAGMA application_id').get().application_id,0);
 });
 test('purchase attribution pins an exact synthetic payer and quote; unrelated data or uncertain capture cannot create receipt',t=>{
  const [db,b]=fresh(t);
  for(const quote of [{...p,payer:'actual-person'},{...p,payer:p.payer+'\n'},{...p,currency:'USD'},{...p,amountPaisa:0},{...p,amountPaisa:1.25},{...p,custodyOwner:'fixture-editor'},{...p,kind:'browser-quote'}])assert.deepEqual(b.pin(quote),notRecorded);
  assert.deepEqual(b.confirm(c,now),notRecorded);
  assert.deepEqual(b.pin(p),recorded);assert.deepEqual(b.pin(p),recorded);
  for(const mutation of [{payer:q.payer},{amountPaisa:p.amountPaisa+1},{offer:'fixture-other-offer'}])assert.deepEqual(b.pin({...p,...mutation}),notRecorded);
  for(const capture of [{...c,verified:false},{...c,amountPaisa:p.amountPaisa+1},{...c,currency:'USD'},{...c,purchase:'fixture-unknown'},{...c,verifiedAt:-1},{...c,kind:'browser-return'},{...c,rawProviderToken:'fixture-secret'}])assert.deepEqual(b.confirm(capture,now),notRecorded);
  assert.deepEqual(dbCount(db),{purchases:1,receipts:0});
  assert.deepEqual(b.confirm(c,c.verifiedAt-1),notRecorded);
  assert.deepEqual(b.read(direct,c.receipt,now),invisible);
  assert.deepEqual(b.list(direct,p.purchase,now,{limit:10}),{status:'available',facts:[],next:null});
 });
 test('payer-only read projection denies client/new custodian/team roles, inactive or expired session, and absent explicit financial scope',t=>{
  const [db,b]=fresh(t);b.pin(p);b.confirm(c,now);
  const receipt=b.read(direct,c.receipt,now);assert.deepEqual(receipt,{status:'available',facts:expected(c)});
  // Independently moving fictional editor, purchaser, and approver roles
  // cannot widen access. These claims cannot replace the trusted payer binding.
  for(const actor of [studio,{...studio,role:'studio-admin'},{...studio,role:'finance'},{...studio,siteOwner:true},{...studio,clientApprover:true},{...direct,active:false},{...direct,validUntil:now},{...direct,permission:'edit-invitation'},{...direct,payer:'unknown'},{...direct,kind:'browser-session'}]){
   assert.deepEqual(b.read(actor,c.receipt,now),invisible);assert.deepEqual(b.read(actor,'fixture-missing',now),invisible);
   assert.deepEqual(b.list(actor,p.purchase,now,{limit:1}),invisible);
   assert.deepEqual(b.list(actor,'fixture-missing',now,{limit:1}),invisible);
  }
  assert.deepEqual(b.read(direct,c.receipt,now),receipt);
  assert.equal(JSON.stringify(receipt).includes(c.capture),false);
  for(const field of ['payer','providerId','workspaceId','margin','wholesale','paymentSessionId','invoiceNumber','receiptUrl','taxAmount'])assert.equal(Object.hasOwn(receipt.facts,field),false);
  assert.deepEqual(dbCount(db),{purchases:1,receipts:1});
 });
 test('exact retry idempotent; conflicting receipt/capture, other purchase and two-key collision cannot alter stored facts',t=>{
  const [db,b]=fresh(t);b.pin(p);b.pin(q);
  assert.deepEqual(b.confirm(c,now),recorded);assert.deepEqual(b.confirm(c,now),recorded);
  const two={...c,capture:'fixture-provider-b',receipt:'fixture-receipt-b',purchase:q.purchase};b.confirm(two,now);
  for(const x of [{...c,receipt:'fixture-new-receipt'},{...c,capture:'fixture-new-capture'},{...c,purchase:q.purchase},{...c,verifiedAt:c.verifiedAt+1},{...c,receipt:two.receipt},{...c,capture:two.capture}])assert.deepEqual(b.confirm(x,now),notRecorded);
  assert.deepEqual(b.read(direct,c.receipt,now).facts,expected(c));
  assert.deepEqual(b.read(direct,c.receipt,c.verifiedAt-1),invisible);
  assert.deepEqual(b.read(studio,c.receipt,now),invisible);assert.deepEqual(b.read(direct,two.receipt,now),invisible);
  assert.deepEqual(dbCount(db),{purchases:2,receipts:2});
 });
 test('multiple confirmed captures are retained separately and sorted bounded purchase paging cannot disclose associated client/other payer cost',t=>{
  const [db,b]=fresh(t);b.pin(p);b.pin(q);
  const two={...c,receipt:'fixture-receipt-z',capture:'fixture-provider-z',verifiedAt:1200};
  const other={...c,receipt:'fixture-receipt-h',capture:'fixture-provider-h',purchase:q.purchase};
  b.confirm(two,now);b.confirm(other,now);b.confirm(c,now);
  assert.deepEqual(b.list(direct,p.purchase,now,{limit:1}),{status:'available',facts:[expected(c)],next:c.receipt});
  assert.deepEqual(b.list(direct,p.purchase,now,{limit:1,after:c.receipt}),{status:'available',facts:[expected(two)],next:null});
  assert.deepEqual(b.list(studio,p.purchase,now,{limit:1}),invisible);
  assert.deepEqual(b.list(direct,q.purchase,now,{limit:1}),invisible);
  for(const options of [null,[],{},{limit:1,metadata:true},{limit:Infinity},{limit:0},{limit:101},{limit:1,after:'<bad>'}])assert.deepEqual(b.list(direct,p.purchase,now,options),invisible);
  assert.deepEqual(dbCount(db),{purchases:2,receipts:3});
 });
 test('durable original payer survives process reopen and future editor/custodian access cannot change purchase attribution',t=>{
  const directory=mkdtempSync(join(tmpdir(),'payer-receipt-fixture-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));const path=join(directory,'fixture.sqlite');
  const first=new DatabaseSync(path);const b=createPayerReceiptPreflight(first);b.pin(p);b.confirm(c,now);first.close();
  const second=new DatabaseSync(path);t.after(()=>second.close());const reopened=createPayerReceiptPreflight(second);
  assert.deepEqual(reopened.pin({...p,payer:q.payer}),notRecorded);
  assert.deepEqual(reopened.read(studio,c.receipt,now),invisible);
  assert.deepEqual(reopened.read(direct,c.receipt,now).facts,expected(c));
  assert.deepEqual(dbCount(second),{purchases:1,receipts:1});
 });
 test('independent parallel writers cannot both pin the same purchase to different billing principals',{timeout:10000},async t=>{
  const directory=mkdtempSync(join(tmpdir(),'payer-receipt-race-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));const path=join(directory,'fixture.sqlite');
  const db=new DatabaseSync(path);t.after(()=>db.close());const b=createPayerReceiptPreflight(db);
  const opts=[p,{...p,payer:q.payer}].map(pin=>{
   const w=new Worker(new URL(import.meta.url),{workerData:{path,pin}});t.after(()=>w.terminate());
   let start,finish,fail;const ready=new Promise(r=>{start=r}),result=new Promise((r,j)=>{finish=r;fail=j;});
   w.on('error',fail);w.on('message',data=>data==='ready'?start():finish(data));return {w,ready,result};
  });
  await Promise.all(opts.map(x=>x.ready));opts.forEach(x=>x.w.postMessage('go'));
  const res=await Promise.all(opts.map(x=>x.result));assert.deepEqual(res.map(x=>x.status).sort(),['not-recorded','recorded']);
  b.confirm(c,now);const observed=[b.read(direct,c.receipt,now),b.read(studio,c.receipt,now)];
  assert.equal(observed.filter(x=>x.status==='available').length,1);
  assert.equal(observed.findIndex(x=>x.status==='available'),res.findIndex(x=>x.status==='recorded'));
  assert.deepEqual(dbCount(db),{purchases:1,receipts:1});
 });
}
