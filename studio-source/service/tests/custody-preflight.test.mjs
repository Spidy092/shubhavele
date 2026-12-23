import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createCustodyPreflight} from '../custody-preflight.mjs';
const gateCodes=['source-review','destination-review','hosting-continuity','device-access','review-authority','private-links','retention'];
const enrolled={subject:7,source:11,project:101,destination:22,operation:'custody.preflight.read'};
function context(t) {
 const folder=mkdtempSync(join(tmpdir(),'preflight-')),name=join(folder,'fixture.sqlite');const w=new DatabaseSync(name);w.exec('PRAGMA foreign_keys=ON');w.exec(readFileSync(new URL('../review-schema/custody-preflight.sql',import.meta.url),'utf8'));
 w.exec("INSERT INTO cp_project VALUES(101,11,1,'provider',1),(202,33,1,'provider',1);INSERT INTO cp_context VALUES(101,22,7,10,90,0);");
 // Unrelated, stand-in custodial/ledger/site rows are not queried or updated by this service.
 w.exec("CREATE TABLE demo_continuity(project INTEGER PRIMARY KEY, current_custodian INTEGER, original_payer INTEGER, observed_live_revision INTEGER, private_ref TEXT); INSERT INTO demo_continuity VALUES(101,11,404,8,'example-source-object-never-deliver');");
 const db=new DatabaseSync(name,{readOnly:true});db.exec('PRAGMA query_only=ON');t.after(()=>{db.close();w.close();rmSync(folder,{recursive:true,force:true})});
 // Scope/attestor policy exists only in tests. No default domain or rights certifier exists.
 for(const gate of [...gateCodes,'custom-domain']) w.prepare('INSERT INTO cp_attestor VALUES(101,22,?,?,1,100,0)').run(gate,gate==='destination-review'?22:11);
 const setup={...enrolled};const at={v:50}; const clock=()=>at.v;
 const preview=createCustodyPreflight({db,resolveScope:async session=>session==='session-fixture'?setup:null,now:clock});
 function call(args={}){return preview({session:'session-fixture',destination:22,project:101,...args})}
 const rev=(p=101)=>w.prepare('SELECT revision FROM cp_project WHERE project=?').get(p).revision;
 const scope=(slot,category,req=0,version=1,p=101)=>w.prepare('INSERT INTO cp_inventory VALUES(?,?,?,?,?)').run(p,slot,version,category,req);
 const right=(slot,{version=1,destination=22,mode='custody-candidate',start=1,end=100,project=101}={})=>w.prepare('INSERT INTO cp_right VALUES(?,?,?,?,?,?,?,0)').run(project,slot,version,destination,mode,start,end);
 const ack=(gate,{revision=rev(),destination=22,party=gate==='destination-review'?22:11,start=1,end=100}={})=>w.prepare('INSERT INTO cp_review VALUES(?,?,?,?,?,?,?,0)').run(101,destination,revision,gate,party,start,end);
 return {w,db,setup,at,call,rev,scope,right,ack};
}
test('scope and live assignment both required; an observer, payer, unrelated source/project or guest receives identical denial',async t=>{
 const {setup,call,at}=context(t);for(const input of [{session:'payer'},{session:'review-pass'},{project:202},{destination:44},{project:'101'},{project:101,expectedRevision:0}]){
 assert.deepEqual(await call(input),{status:404,body:{error:'Not available'}});}
 for(const [key,wrong] of [['subject',404],['source',33],['operation','gallery.review']]){const prev=setup[key];setup[key]=wrong;assert.equal((await call()).status,404);setup[key]=prev;}
 at.v=90;assert.equal((await call()).status,404);
});
test('preview returns only allowed numeric version placeholders; deny sensitive categories regardless of apparent rights',async t=>{
 const {scope,right,call,w}=context(t);scope(1,'invitation-content',1,3);right(1,{version:3});
 for(const [i,cat] of ['unrelated-clients','studio-only-notes','wholesale-invoices','private-originals','facial-records-and-selfies','guest-identities','device-credentials','review-links-and-authority','domain-ownership','unknown-secret-example'].entries()){
  scope(401+i,cat);right(401+i);}
 scope(390,'licensed-finished-art');right(390,{mode:'delivery-only'});scope(606,'ceremony-content',0,1,202);right(606,{project:202});
 const before=w.prepare('SELECT * FROM demo_continuity').get(),r=await call();assert.equal(r.status,200);
 assert.deepEqual(r.body.candidates,[{slot:1,version:3,category:'invitation-content'}]);
 assert(!/unknown-secret|example-source-object|401|606|390/.test(JSON.stringify(r.body)));assert.deepEqual(w.prepare('SELECT * FROM demo_continuity').get(),before);
 assert.equal(r.body.currentSite,'unchanged');assert.equal(r.body.financialAttribution,'retained-at-source');assert.equal(r.body.grantsTransferred,false);
});
test('both source and destination must review exact version independently; domain control and retention are distinct',async t=>{
 const {scope,right,ack,call,w,rev}=context(t);scope(1,'invitation-content',1);right(1);
 w.exec("UPDATE cp_project SET domain_mode='custom' WHERE project=101");const v=rev();
 for(const gate of gateCodes.filter(x=>x!=='destination-review'&&x!=='retention'))ack(gate);
 ack('destination-review',{party:11});ack('destination-review',{destination:99,party:99});ack('retention',{revision:v-1});ack('custom-domain',{party:66});
 const b=(await call({expectedRevision:v})).body;assert.equal(b.state,'on-hold');assert.deepEqual(b.issues.map(i=>i.code).sort(),['custom-domain','destination-review','retention']);assert(b.issues.every(i=>i.remedy.length>18));
 ack('destination-review');ack('retention');ack('custom-domain');const ready=(await call()).body;assert.equal(ready.state,'ready-for-separate-review');assert.equal(ready.action,'preview-only');assert.equal(ready.domainTransferred,false);
});
test('revision change invalidates all older reviews; exact destination, right/version and current expiry are rechecked',async t=>{
 const {scope,right,ack,call,w,rev,at}=context(t);scope(4,'licensed-finished-art',1);right(4,{end:60});for(const g of gateCodes)ack(g);
 const v=rev();assert.equal((await call({expectedRevision:v})).body.state,'ready-for-separate-review');
 at.v=60;const expired=(await call({expectedRevision:v})).body;assert.equal(expired.state,'on-hold');assert.deepEqual(expired.candidates,[]);at.v=50;
 w.exec('UPDATE cp_inventory SET version=2 WHERE slot=4');assert.equal((await call({expectedRevision:v})).status,409);
 right(4,{version:2,destination:77});const x=(await call()).body;assert.equal(x.state,'on-hold');assert.deepEqual(x.candidates,[]);assert(x.issues.some(i=>i.code==='source-review'));
 right(4,{version:2});assert.equal((await call()).body.candidates[0].version,2);
 w.exec('UPDATE cp_right SET revoked=1 WHERE project=101 AND slot=4 AND asset_version=2 AND destination=22');assert.deepEqual((await call()).body.candidates,[]);
});
test('revocation or expired review cannot replay cached readiness, and an unclassified required item gives a non-identifying remedy',async t=>{
 const {scope,right,ack,call,w}=context(t);scope(1,'ceremony-content',1);right(1);scope(995,'sample-protected-record',1);for(const g of gateCodes)ack(g);
 const b=(await call()).body;assert.equal(b.state,'on-hold');assert(b.issues.some(i=>i.code==='required-exclusion'));assert(!/995|sample-protected-record/.test(JSON.stringify(b)));
 w.exec("UPDATE cp_review SET revoked=1 WHERE gate='source-review'");assert((await call()).body.issues.some(i=>i.code==='source-review'));
 w.exec('UPDATE cp_context SET revoked=1');assert.equal((await call({expectedRevision:b.revision})).status,404);
});
test('incomplete or empty inventory cannot become ready; no writes during inspection even on failure',async t=>{
 const {call,w,db,ack}=context(t);w.exec("UPDATE cp_project SET domain_mode='unreviewed',inventory_complete=0 WHERE project=101");
 for(const g of gateCodes)ack(g);const changes=()=>db.prepare('SELECT total_changes() AS n').get().n;
 const before=changes();const result=await call();assert.equal(result.body.state,'on-hold');assert.deepEqual(result.body.issues.map(i=>i.code).sort(),['domain-mode-undetermined','inventory-incomplete','no-eligible-content']);assert.equal(changes(),before);
 assert.throws(()=>createCustodyPreflight({db:w,resolveScope:()=>enrolled}),/query-only/);
 assert.throws(()=>w.exec('UPDATE cp_project SET source=99 WHERE project=101'),/does not change custody/);
});

test('workspace labels alone never certify hosting/domain terms; a separate scoped external certifier may be configured explicitly',async t=>{
 const {w,scope,right,ack,call}=context(t);scope(1,'invitation-content',1);right(1);w.exec("UPDATE cp_project SET domain_mode='custom' WHERE project=101");
 for(const g of gateCodes)ack(g);ack('custom-domain');w.exec("DELETE FROM cp_attestor WHERE gate IN ('hosting-continuity','custom-domain')");
 const first=(await call()).body;assert.deepEqual(first.issues.map(i=>i.code).sort(),['custom-domain','hosting-continuity']);
 for(const g of ['hosting-continuity','custom-domain']){w.prepare('INSERT INTO cp_attestor VALUES(101,22,?,77,1,100,0)').run(g);ack(g,{party:77});}
 assert.equal((await call()).body.state,'ready-for-separate-review');w.exec("UPDATE cp_attestor SET revoked=1 WHERE gate='custom-domain'");assert((await call()).body.issues.some(i=>i.code==='custom-domain'));
});

test('renewing a certifier does not resurrect evidence accepted before its new authority window',async t=>{
 const {w,scope,right,ack,call}=context(t);scope(1,'invitation-content',1);right(1);for(const g of gateCodes)ack(g);
 assert.equal((await call()).body.state,'ready-for-separate-review');w.exec("UPDATE cp_attestor SET start=40 WHERE gate='source-review'");
 assert((await call()).body.issues.some(x=>x.code==='source-review'));w.exec("UPDATE cp_review SET start=45 WHERE gate='source-review'");
 assert.equal((await call()).body.state,'ready-for-separate-review');
});
