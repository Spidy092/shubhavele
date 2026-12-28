import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {readCanonicalTestPayerReceiptFacts as read} from '../tools/rehearsal/canonical-test-payer-receipt-read.mjs';

// Reuse exact canonical review-only schema, no migration execution beyond
// disposable native SQLite. No account/login, checkout, provider or handover.
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const base=await Promise.all(['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql'].map(p=>load('workers/application/migrations/'+p)));
const migration=await load('workers/application/optional-migrations/razorpay-test/0001.sql');
const original='fixture-payer-a',custodian='fixture-custodian-b',purchase='fixture-order-a';
const now=5000,viewer={kind:'synthetic-authoritative-billing-session',payer:original,permission:'own-receipts:read',active:true,validUntil:6000};
const unavailable={status:'unavailable'};
const money=13579; // Fictional sentinel only, not an approved product price.
const run=(db,q,...a)=>db.prepare(q).run(...a);
const norm=x=>JSON.parse(JSON.stringify(x));
const all=(db,q,...a)=>norm(db.prepare(q).all(...a));
function snapshot(db){
 return ['invitations','revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live']
  .map(t=>all(db,'SELECT * FROM '+t+' ORDER BY rowid'));
}
function fixture(t,{migrated=true,marked=true}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');
 for(const block of base)db.exec(block);
 // Seed a fictional post-custody snapshot; the current editor is already
 // distinct. There is no actual custody operation or owner UPDATE.
 for(const n of [1,2,3,4,5,6,7]){
  run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
   'fixture-inv-'+n,custodian,'fixture-public-'+n,'naadu','{}',1000,1000);
  run(db,'INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,?)','fixture-rev-'+n,'fixture-inv-'+n,1,'{}',1000);
 }
 run(db,`INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,
  provider_order_id,created_at,expires_at,last_checked_at,paid_at,hosting_offer,hosting_days)
  VALUES ('fixture-legacy','fixture-inv-1','fixture-rev-1',?,'INR','cashfree_sandbox','fixture-key-legacy','paid','legacy-provider',
   1000,9000,1500,1500,'legacy-term',30)`,money);
 run(db,"INSERT INTO payment_captures(provider_payment_id,order_id,amount_paisa,currency,verified_at) VALUES ('legacy-capture','fixture-legacy',?,'INR',1500)",money);
 if(migrated){db.exec('BEGIN IMMEDIATE');try{db.exec(migration);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}
 if(marked)db.exec('PRAGMA application_id=1398165571'); // 0x53565043, local fixture marker only.
 return db;
}
function order(db,id,n,payer=original,state='paid',paidAt=3000){
 run(db,`INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,
  provider_order_id,created_at,expires_at,last_checked_at,paid_at,hosting_offer,hosting_days,provider_mode,merchant_ref,provider_receipt,payer_subject)
  VALUES (?,?,?,?,'INR','razorpay',?,?,?,2000,9000,3000,?,'fixture-term',30,'test','fixture-merchant',?,?)`,
  id,'fixture-inv-'+n,'fixture-rev-'+n,money,'fixture-key-'+n,state,'order_fixture'+n,paidAt,'receipt-fixture-'+n,payer);
}
function capture(db,id,n,verifiedAt=3000){
 const external='pay_fixture'+n;
 run(db,`INSERT INTO payment_captures(provider_payment_id,order_id,amount_paisa,currency,verified_at,provider,provider_mode,merchant_ref,external_payment_id)
  VALUES (?,?,?,'INR',?,'razorpay','test','fixture-merchant',?)`,'razorpay:test:fixture-merchant:'+external,id,money,verifiedAt,external);
}
const expected={status:'available',facts:{kind:'synthetic-recorded-receipt-facts',purchase,amountPaisa:money,currency:'INR',recordedPaidAt:3000,
 captures:[{amountPaisa:money,currency:'INR',verifiedAt:3000},{amountPaisa:money,currency:'INR',verifiedAt:3100}]}};

test('known original payer retains exact recorded facts while distinct current custodian receives none',t=>{
 const db=fixture(t);order(db,purchase,2);capture(db,purchase,1);capture(db,purchase,2,3100);
 // Independent foreign purchase is deliberately in the same customer-owned
 // fixture set; neither current custody nor knowing a reference conveys billing rights.
 order(db,'fixture-order-other',3,custodian);capture(db,'fixture-order-other',3);
 const before=snapshot(db);
 assert.equal(db.prepare("SELECT owner_id FROM invitations WHERE id='fixture-inv-2'").get().owner_id,custodian);
 assert.notEqual(custodian,original);
 assert.deepEqual(read(db,viewer,purchase,now),expected);
 assert.deepEqual(read(db,{...viewer,payer:custodian},purchase,now),unavailable);
 assert.deepEqual(read(db,viewer,'fixture-order-other',now),unavailable);
 assert.deepEqual(read(db,viewer,'fixture-missing',now),unavailable);
 const dto=read(db,viewer,purchase,now);
 for(const secret of [original,custodian,'fixture-inv-2','fixture-rev-2','fixture-public-2','fixture-merchant','pay_fixture1','order_fixture2','receipt-fixture-2','fixture-term'])
  assert.equal(JSON.stringify(dto).includes(secret),false,secret);
 assert.deepEqual(snapshot(db),before);assert.deepEqual(all(db,'PRAGMA foreign_key_check'),[]);
});

test('unknown legacy payer, pending or incomplete confirmed facts remain unavailable without inference',t=>{
 const db=fixture(t);
 order(db,'fixture-order-pending',2,original,'paid_pending',null);capture(db,'fixture-order-pending',4);
 order(db,'fixture-order-no-capture',3,original);
 order(db,'fixture-order-future-capture',4,original);capture(db,'fixture-order-future-capture',5,now+1);
 order(db,'fixture-order-no-paid-time',5,original,'paid',null);capture(db,'fixture-order-no-paid-time',6);
 order(db,'fixture-order-future-paid',6,original,'paid',now+1);capture(db,'fixture-order-future-paid',7);
 const before=snapshot(db);
 for(const id of ['fixture-legacy','fixture-order-pending','fixture-order-no-capture','fixture-order-future-capture','fixture-order-no-paid-time','fixture-order-future-paid'])
  assert.deepEqual(read(db,viewer,id,now),unavailable,id);
 assert.deepEqual(read(db,{...viewer,payer:custodian},'fixture-legacy',now),unavailable);
 assert.equal(db.prepare("SELECT payer_subject FROM payment_orders WHERE id='fixture-legacy'").get().payer_subject,null);
 assert.deepEqual(snapshot(db),before);
});

test('strict fixture session, known ID and disposable marker; absent older schema fails closed',t=>{
 const db=fixture(t);order(db,purchase,2);capture(db,purchase,8);
 const before=snapshot(db);
 for(const v of [{...viewer,active:false},{...viewer,validUntil:now},{...viewer,permission:'edit-invitation'},{...viewer,payer:'not-fixture'},
  {...viewer,kind:'browser-session'},{...viewer,role:'admin'},{...viewer,payer:original+'\n'},null])assert.deepEqual(read(db,v,purchase,now),unavailable);
 for(const id of ['actual-order',purchase+'\n',null])assert.deepEqual(read(db,viewer,id,now),unavailable);
 const unmarked=fixture(t,{marked:false});order(unmarked,purchase,2);capture(unmarked,purchase,9);
 assert.deepEqual(read(unmarked,viewer,purchase,now),unavailable);
 const old=fixture(t,{migrated:false});assert.deepEqual(read(old,viewer,'fixture-legacy',now),unavailable);
 assert.deepEqual(snapshot(db),before);
});

test('existing canonical immutable payer pin prevents changing historical attribution',t=>{
 const db=fixture(t);order(db,purchase,2);capture(db,purchase,1);capture(db,purchase,2,3100);
 const before=snapshot(db);
 assert.throws(()=>run(db,'UPDATE payment_orders SET payer_subject=? WHERE id=?',custodian,purchase),/immutable payment order binding/);
 assert.deepEqual(read(db,viewer,purchase,now),expected);
 assert.deepEqual(read(db,{...viewer,payer:custodian},purchase,now),unavailable);
 assert.deepEqual(snapshot(db),before);
});

test('more than bounded complete capture facts is unavailable, not a misleading partial receipt',t=>{
 const db=fixture(t);order(db,purchase,2);
 for(let i=1;i<=101;i++)capture(db,purchase,i,3000);
 const before=snapshot(db);
 assert.deepEqual(read(db,viewer,purchase,now),unavailable);
 assert.equal(db.prepare('SELECT count(*) n FROM payment_captures WHERE order_id=?').get(purchase).n,101);
 assert.deepEqual(snapshot(db),before);
});
