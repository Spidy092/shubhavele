import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {renderNativeAdminDashboard} from '../workers/application/admin-dashboard.mjs';

// Exercise exact existing producer without mounting a privileged route.
// No new authority or read: actual function body is extracted solely for
// this local test and the actual authorized dashboard consumer is unchanged.
const admin=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const start=admin.indexOf('async function readSummary(db, now = Date.now())');
const end=admin.indexOf('\nasync function queryCustomers',start);
assert.ok(start>=0&&end>start);
const readSummary=new Function('return ('+admin.slice(start,end).trim()+');')();
const fields=['customers','verifiedCustomers','invitations','privateMediaBytes','liveHostedSites','publicationRetries','paidOrders','commerceEvents'];
const none=Object.fromEntries(fields.map(k=>[k,null]));
const now=500000;
function fake(row){
 const calls=[];
 const db={prepare(sql){calls.push(sql);assert.match(sql.trim(),/^SELECT\b/);
  return {bind(at){assert.equal(at,now);return {async first(){return row;}}}}}};
 return {db,calls};
}
async function html(row){const response=renderNativeAdminDashboard(row);assert.equal(response.status,200);return response.text();}
function unknownMarkup(markup,key){assert.match(markup,new RegExp('data-metric="'+key+'" class="unavailable">Unavailable<'));}

test('authorized summary producer preserves true zero and rejects malformed or unknown fields before actual dashboard render',async()=>{
 const row={customers:0,verifiedCustomers:null,invitations:'7',privateMediaBytes:-1,liveHostedSites:2.5,
  paidOrders:Number.MAX_SAFE_INTEGER+1,commerceEvents:3,unexpectedPrivateValue:'fictional-extra-field-not-allowed'};
 const {db,calls}=fake(row);
 const result=await readSummary(db,now);
 assert.deepEqual(result,{...none,customers:0,commerceEvents:3});
 assert.equal(calls.length,1);
 assert.equal(Object.hasOwn(result,'unexpectedPrivateValue'),false);
 const markup=await html(result);
 assert.match(markup,/data-metric="customers">0</);
 assert.match(markup,/data-metric="commerceEvents">3</);
 for(const key of fields.filter(k=>!['customers','commerceEvents'].includes(k)))unknownMarkup(markup,key);
 assert.doesNotMatch(markup,/fictional-extra-field-not-allowed|unexpectedPrivateValue/);
});
test('absent row and inherited or accessor values remain unavailable rather than synthesized counts',async()=>{
 assert.deepEqual(await readSummary(fake(null).db,now),none);
 const row=Object.create({customers:8});
 Object.defineProperty(row,'verifiedCustomers',{get(){throw Error('do not evaluate a non-data field');},enumerable:true});
 row.invitations=NaN;row.privateMediaBytes=Infinity;row.liveHostedSites='';row.publicationRetries=false;row.paidOrders=0;row.commerceEvents=4n;
 const result=await readSummary(fake(row).db,now);
 assert.deepEqual(result,{...none,paidOrders:0});
 const markup=await html(result);
 assert.match(markup,/data-metric="paidOrders">0</);
 for(const key of fields.filter(k=>k!=='paidOrders'))unknownMarkup(markup,key);
});

const schema=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'].map(name=>
 readFileSync(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8'));
const snapshot=db=>['user','invitations','media','publication_live','publication_jobs','payment_orders','commerce_events']
 .map(table=>JSON.parse(JSON.stringify(db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())));
test('actual unchanged SQL against current native SQLite schema yields legitimate zero and exact populated counts',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');
 for(const ddl of schema)db.exec(ddl);
 const adapter={prepare(sql){assert.match(sql.trim(),/^SELECT\b/);return {bind(at){return {async first(){return db.prepare(sql).get(at);}}}}}};
 const empty=await readSummary(adapter,now);assert.deepEqual(empty,Object.fromEntries(fields.map(k=>[k,0])));
 const emptyHtml=await html(empty);
 for(const key of fields)assert.match(emptyHtml,new RegExp('data-metric="'+key+'">0'+(key==='privateMediaBytes'?' B':'')+'<'));
 for(const [i,verified] of [[0,1],[1,1],[2,0]]){
  db.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').run('fixture-user-'+i,'fixture-'+i+'@example.invalid','Fictional',verified,now,now);
  db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,'naadu','{}',?,?)").run('fixture-inv-'+i,'fixture-user-'+i,'fixture-pub-'+i,now,now);
  db.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,1,'{}',?)").run('fixture-rev-'+i,'fixture-inv-'+i,now);
  db.prepare("INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,1,?,?,?,?)").run('fixture-inv-'+i,'fixture-pub-'+i,i===2?null:'fixture-rev-'+i,i===2?'tombstone':'live',i===2?null:i===1?now-1:now+10000,now);
  db.prepare("INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,work_state,next_attempt_at,created_at) VALUES(?,1,?,?,'live',?,?,?)").run('fixture-inv-'+i,'fixture-job-'+i,'fixture-rev-'+i,i===2?'queued':'retry',now,now);
  db.prepare("INSERT INTO commerce_events(action,actor,reason,target,reference,terms,created_at) VALUES('draft',?,'fixture','fixture',?,'{}',?)").run('fixture-user-0','fixture-reference-'+i,now);
 }
 for(const [i,bytes] of [[0,1000000],[1,235567]]){
  db.prepare("INSERT INTO media(id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) VALUES(?,?,?,'image/jpeg',?,1,1,?,?)").run('fixture-media-'+i,'fixture-inv-'+i,'fixture-key-'+i,bytes,'a'.repeat(64),now);
  db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,?,?,?,?)").run('fixture-order-'+i,'fixture-inv-'+i,'fixture-rev-'+i,'fixture-order-key-'+i,i===0?'paid':'active',now,now+300000,i===0?now:null);
 }
 const before=snapshot(db);db.exec('PRAGMA query_only=ON');
 const counts=await readSummary(adapter,now);
 assert.deepEqual(counts,{customers:3,verifiedCustomers:2,invitations:3,privateMediaBytes:1235567,liveHostedSites:1,publicationRetries:2,paidOrders:1,commerceEvents:3});
 const markup=await html(counts);
 assert.match(markup,/data-metric="publicationRetries">2</);assert.match(markup,/data-metric="privateMediaBytes">1\.24 MB</);
 assert.doesNotMatch(markup,/fixture-user-|fixture-inv-|fixture-key-|fixture-reference-/);
 assert.deepEqual(snapshot(db),before);
});
