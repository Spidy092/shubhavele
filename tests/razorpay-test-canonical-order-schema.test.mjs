import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

// Schema preservation only. No app Worker, identity, commerce route, provider,
// payment or authorization. Every record is invented in a fresh in-memory DB.
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const basePaths=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql'];
const base=await Promise.all(basePaths.map(p=>load('workers/application/migrations/'+p)));
const migration=await load('workers/application/optional-migrations/razorpay-test/0001.sql');
const legacyColumns='id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,provider_order_id,payment_session_id,created_at,expires_at,last_checked_at,paid_at,hosting_offer,hosting_days';
const captureColumns='provider_payment_id,order_id,amount_paisa,currency,verified_at';
const norm=x=>JSON.parse(JSON.stringify(x));
const one=(db,q,...a)=>db.prepare(q).get(...a);
const all=(db,q,...a)=>norm(db.prepare(q).all(...a));
const run=(db,q,...a)=>db.prepare(q).run(...a);
const fail=(fn)=>assert.throws(fn);
const baseStatements=base.flatMap(s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean));
const migrationStatements=migration.split(/^-- @statement\s*$/m).slice(1).map(x=>x.trim()).filter(Boolean);
const seedStatements=[
 ...Array.from({length:10},(_,i)=>{const n=i+1;return [
  "INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES ('inv-"+n+"','fictional-owner-"+n+"','public-"+n+"','naadu','{}',1000,1000)",
  "INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES ('rev-"+n+"','inv-"+n+"',1,'{}',1000)"
 ];}).flat(),
 "INSERT INTO payment_orders("+legacyColumns+") VALUES ('legacy-paid','inv-1','rev-1',12345,'INR','cashfree_sandbox','legacy-k1','paid','1001',NULL,1000,9000,1500,1500,'old-offer',30)",
 "INSERT INTO payment_orders("+legacyColumns+") VALUES ('legacy-active','inv-2','rev-2',23456,'INR','cashfree_sandbox','legacy-k2','active','1002','fictional-session',1000,9000,1200,NULL,'old-offer',15)",
 "INSERT INTO payment_orders("+legacyColumns+") VALUES ('legacy-old','inv-2','rev-2',999,'INR','cashfree_sandbox','legacy-k3','expired','1003',NULL,500,900,901,NULL,NULL,NULL)",
 "INSERT INTO payment_captures("+captureColumns+") VALUES ('2001','legacy-paid',12345,'INR',1500),('2002','legacy-paid',12345,'INR',1600)",
 "INSERT INTO entitlements VALUES ('inv-1','legacy-paid',1500)",
 "INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at) VALUES ('inv-1',1,'purchase:legacy-paid','rev-1','live',2592001500,'done',1500,1500)",
 "INSERT INTO publication_live VALUES ('inv-1','public-1',1,'rev-1','live',2592001500,1600)",
 "INSERT INTO reconciliation_cooldowns VALUES ('legacy-active',1600)"
];
const snapQueries=[
 'SELECT '+legacyColumns+' FROM payment_orders ORDER BY id',
 'SELECT '+captureColumns+' FROM payment_captures ORDER BY provider_payment_id',
 'SELECT * FROM entitlements ORDER BY invitation_id',
 'SELECT * FROM publication_jobs ORDER BY invitation_id,generation',
 'SELECT * FROM publication_live ORDER BY invitation_id',
 'SELECT * FROM reconciliation_cooldowns ORDER BY order_id',
 'SELECT * FROM invitations ORDER BY id',
 'SELECT * FROM revisions ORDER BY id'
];
const snapshot=db=>snapQueries.map(q=>all(db,q));
const schema=db=>all(db,"SELECT name,type,tbl_name,sql FROM sqlite_schema ORDER BY name");
function fresh(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const s of [...baseStatements,...seedStatements])db.exec(s);
 return db;
}
function migrate(db){
 db.exec('BEGIN IMMEDIATE');
 try {db.exec(migration);db.exec('COMMIT');}
 catch(e){db.exec('ROLLBACK');throw e;}
}
const orderSQL=`INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,
 idempotency_key,state,provider_order_id,created_at,expires_at,hosting_offer,hosting_days,provider_mode,merchant_ref,provider_receipt,payer_subject)
 VALUES (?,?,?,12345,'INR',?,?,?, ?,2000,9000,'fixture-term',30,?,?,?,?)`;
const orderArgs=(id,n,{provider='razorpay',mode='test',merchant='merchant-A',receipt='receipt-'+id,providerId=null,state='creating',payer='fictional-owner-'+n}={})=>[id,'inv-'+n,'rev-'+n,provider,'key-'+id,state,providerId,mode,merchant,receipt,payer];
const rz=(db,id,n,o)=>run(db,orderSQL,...orderArgs(id,n,o));
const captureSQL=`INSERT INTO payment_captures(provider_payment_id,order_id,amount_paisa,currency,verified_at,provider,provider_mode,merchant_ref,external_payment_id)
 VALUES (?,?,?,'INR',3000,'razorpay','test',?,?)`;
const capArgs=(id,merchant,payment='pay_fixture01',amount=12345)=>['razorpay:test:'+merchant+':'+payment,id,amount,merchant,payment];
const capt=(db,id,merchant,payment,amount)=>run(db,captureSQL,...capArgs(id,merchant,payment,amount));

test('exact canonical legacy rows, old SQL and all references survive review-only schema copy',()=>{
 const db=fresh();try{
  const prior=snapshot(db);
  // Existing actual CHECK cannot honestly store a Razorpay order.
  fail(()=>run(db,"INSERT INTO payment_orders("+legacyColumns+") VALUES ('new','inv-3','rev-3',12345,'INR','razorpay','k','creating',NULL,NULL,2000,9000,0,NULL,NULL,NULL)"));
  migrate(db);
  assert.deepEqual(snapshot(db),prior);assert.deepEqual(all(db,'PRAGMA foreign_key_check'),[]);
  assert.deepEqual(all(db,'SELECT DISTINCT provider,provider_mode,merchant_ref,provider_receipt,payer_subject FROM payment_orders'),[
   {provider:'cashfree_sandbox',provider_mode:'sandbox',merchant_ref:null,provider_receipt:null,payer_subject:null}
  ]);
  assert.deepEqual(all(db,'SELECT DISTINCT provider,provider_mode,merchant_ref,external_payment_id FROM payment_captures'),[
   {provider:'cashfree_sandbox',provider_mode:'sandbox',merchant_ref:null,external_payment_id:null}
  ]);
  assert.equal(one(db,"SELECT count(*) AS n FROM sqlite_schema WHERE name LIKE '_razorpay_legacy_%'").n,0);
  // Original existing legacy active order and capture SQL remain compatible.
  run(db,"INSERT INTO payment_orders("+legacyColumns+") VALUES ('legacy-new','inv-3','rev-3',12345,'INR','cashfree_sandbox','legacy-k4','creating',NULL,NULL,2000,9000,0,NULL,NULL,NULL)");
  run(db,"UPDATE payment_orders SET state='active',provider_order_id=?,payment_session_id=? WHERE id=?", '1004','fictional-second-session','legacy-new');
  run(db,"INSERT INTO payment_captures("+captureColumns+") VALUES (?,?,?,?,?) ON CONFLICT(provider_payment_id) DO NOTHING",'2001','legacy-paid',12345,'INR',1500);
  assert.equal(one(db,"SELECT count(*) AS n FROM payment_captures").n,2);
  assert.equal(one(db,"SELECT provider_order_id FROM payment_orders WHERE id='legacy-new'").provider_order_id,'1004');
 }finally{db.close()}
});
test('one canonical open order across both providers, explicit TEST binding and receipt scope, immutable facts',()=>{
 const db=fresh();try{migrate(db);
  fail(()=>rz(db,'cannot-overlap',2)); // existing Cashfree active
  rz(db,'rz-a',3,{receipt:'same-receipt'});
  fail(()=>rz(db,'cf-overlap',3,{provider:'cashfree_sandbox',mode:'sandbox',merchant:null,receipt:null,payer:null}));
  fail(()=>rz(db,'live',4,{mode:'live'}));
  fail(()=>rz(db,'unknown-merchant',4,{merchant:null}));
  fail(()=>rz(db,'missing-payer',4,{payer:null}));
  fail(()=>rz(db,'bad-receipt',4,{receipt:'x'.repeat(41)}));
  fail(()=>rz(db,'same-receipt',4,{receipt:'same-receipt'}));
  rz(db,'rz-b',4,{merchant:'merchant-B',receipt:'same-receipt'});
  run(db,"UPDATE payment_orders SET provider_order_id='order_fixture01',state='active' WHERE id='rz-a'");
  run(db,"UPDATE payment_orders SET provider_order_id='order_fixture01',state='active' WHERE id='rz-b'");
  fail(()=>rz(db,'duplicate-order',5,{providerId:'order_fixture01'}));
  for(const update of ["merchant_ref='merchant-X'","provider_receipt='new-receipt'","payer_subject='other'","amount_paisa=12346","revision_id='rev-5'","hosting_days=31","provider_order_id='order_other'","provider_order_id=NULL","payment_session_id='foreign-session'"])
   fail(()=>run(db,"UPDATE payment_orders SET "+update+" WHERE id='rz-a'"));
  assert.equal(one(db,"SELECT state FROM payment_orders WHERE id='rz-a'").state,'active');
  assert.equal(one(db,"SELECT count(*) AS n FROM entitlements").n,1);
 }finally{db.close()}
});
test('bound capture tuple, amount and scoped IDs; old compatibility cannot write an unbound capture to a bound order',()=>{
 const db=fresh();try{migrate(db);
  rz(db,'rz-a',3,{providerId:'order_fixture01'});rz(db,'rz-b',4,{merchant:'merchant-B',providerId:'order_fixture01'});rz(db,'rz-c',5,{providerId:'order_fixture02'});
  capt(db,'rz-a','merchant-A');capt(db,'rz-b','merchant-B');
  fail(()=>capt(db,'rz-c','merchant-A')); // same external ID, same scoped merchant
  fail(()=>capt(db,'rz-c','merchant-B','pay_other'));
  fail(()=>capt(db,'rz-c','merchant-A','pay_other',12346));
  fail(()=>run(db,'INSERT INTO payment_captures('+captureColumns+') VALUES (?,?,?,?,?)','legacy-shaped','rz-c',12345,'INR',3000));
  fail(()=>run(db,captureSQL,'unscoped-key','rz-c',12345,'merchant-A','pay_other'));
  capt(db,'rz-c','merchant-A','pay_other');
  fail(()=>run(db,"UPDATE payment_captures SET amount_paisa=12346 WHERE provider_payment_id='razorpay:test:merchant-A:pay_other'"));
  assert.equal(one(db,"SELECT count(*) AS n FROM payment_captures").n,5);
  assert.equal(one(db,"SELECT count(*) AS n FROM entitlements").n,1); // capture record alone has no effect
  // Existing one-entitlement/unique-order primary constraints remain; no
  // new entitlement, publication intent or actual settlement is performed.
  fail(()=>run(db,"INSERT INTO entitlements VALUES ('inv-1','rz-a',3000)"));
  fail(()=>run(db,"INSERT INTO entitlements VALUES ('inv-3','legacy-paid',3000)"));
  assert.deepEqual(all(db,'PRAGMA foreign_key_check'),[]);
 }finally{db.close()}
});
test('known optional consumer presence aborts atomically before any rename or data loss',async()=>{
 for(const lane of ['hosting-reminders','site-continuity','rsvp']){
  const db=fresh();try{
   db.exec(await load('workers/application/optional-migrations/'+lane+'/0001.sql'));
   if(lane==='hosting-reminders') db.exec("INSERT INTO hosting_reminder_intents VALUES ('inv-1','legacy-paid',2592001500,'grace-entered','fictional-owner-1',1,1600)");
   const prior=snapshot(db),before=schema(db);
   const reminderBefore=lane==='hosting-reminders'?all(db,'SELECT * FROM hosting_reminder_intents'):null;
   fail(()=>migrate(db));assert.deepEqual(schema(db),before);assert.deepEqual(snapshot(db),prior);
   if(reminderBefore)assert.deepEqual(all(db,'SELECT * FROM hosting_reminder_intents'),reminderBefore);
   assert.deepEqual(all(db,'PRAGMA foreign_key_check'),[]);
  }finally{db.close()}
 }
});
test('native disposable D1 batch migration preserves canonical rows and enforces shared schema', {timeout:60000},async t=>{
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[{name:"schema-fixture",modules:true,script:"export default {fetch(){return new Response('schema fixture only')}}" ,compatibilityDate:'2026-12-10',d1Databases:['DB','BLOCK']}]}));
 t.after(()=>runtime.dispose());
 const db=await runtime.getD1Database('DB','schema-fixture');
 const batch=sql=>db.batch(sql.map(x=>db.prepare(x)));
 const rows=async(q,...a)=>norm((await db.prepare(q).bind(...a).all()).results);
 await batch([...baseStatements,...seedStatements]);const before=await Promise.all(snapQueries.map(q=>rows(q)));
 await batch(migrationStatements);assert.deepEqual(await Promise.all(snapQueries.map(q=>rows(q))),before);
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[]);
 await assert.rejects(db.prepare(orderSQL).bind(...orderArgs('blocked',2)).run());
 await db.prepare(orderSQL).bind(...orderArgs('rz-a',3,{providerId:'order_fixture01'})).run();
 await db.prepare(captureSQL).bind(...capArgs('rz-a','merchant-A')).run();
 assert.equal((await rows('SELECT count(*) AS n FROM entitlements'))[0].n,1);
 await assert.rejects(db.prepare("UPDATE payment_orders SET merchant_ref='other' WHERE id='rz-a'").run());
 assert.deepEqual(await rows('PRAGMA foreign_key_check'),[]);
 // Native atomic rejection when an actual optional consumer is installed.
 const blocked=await runtime.getD1Database('BLOCK','schema-fixture');
 const bbatch=sql=>blocked.batch(sql.map(x=>blocked.prepare(x)));
 const brows=async(q)=>norm((await blocked.prepare(q).all()).results);
 await bbatch([...baseStatements,...seedStatements]);
 const optional=await load('workers/application/optional-migrations/hosting-reminders/0001.sql');
 await bbatch(optional.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean));
 await blocked.prepare("INSERT INTO hosting_reminder_intents VALUES ('inv-1','legacy-paid',2592001500,'grace-entered','fictional-owner-1',1,1600)").run();
 const qschema='SELECT name,type,tbl_name,sql FROM sqlite_schema ORDER BY name';
 const qreminder='SELECT * FROM hosting_reminder_intents';
 const pre=[await brows(qschema),await brows(qreminder),...await Promise.all(snapQueries.map(q=>brows(q)))];
 await assert.rejects(bbatch(migrationStatements));
 assert.deepEqual([await brows(qschema),await brows(qreminder),...await Promise.all(snapQueries.map(q=>brows(q)))],pre);
 assert.deepEqual(await brows('PRAGMA foreign_key_check'),[]);
});
