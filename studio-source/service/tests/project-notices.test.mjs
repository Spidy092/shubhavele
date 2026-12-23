import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createNoticeRehearsal} from '../project-notices.mjs';
function fixture(t) {
 const dir=mkdtempSync(join(tmpdir(),'notice-test-')),path=join(dir,'test.sqlite'),db=new DatabaseSync(path),other=new DatabaseSync(path);
 t.after(()=>{db.close();other.close();rmSync(dir,{recursive:true,force:true})});for(const c of [db,other])c.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=0');
 db.exec(readFileSync(new URL('../review-schema/project-notices.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO pn_event VALUES(11,100,1,1,'proof',1),(11,100,2,1,'wrong-match',1),(11,100,3,1,'removal',1),(11,100,4,1,'proof',1),(22,200,1,1,'proof',1)");
 // No real records used. Even fictional private content is not part of the notice schema.
 db.exec("CREATE TABLE source_private(id INTEGER,data TEXT);INSERT INTO source_private VALUES(99,'secret-wholesale-price;client-note;photo-URL;token;face-example')");
 const clock={at:10};
 const resolveIdentity=async session=>session==='initiator'?{subject:5,verified:true}:session==='worker'?{subject:7,verified:true}:session==='worker2'?{subject:8,verified:true}:{subject:5,verified:false};
 const options={resolveIdentity,now:()=>clock.at,reservationMs:5},api=createNoticeRehearsal({db,...options}),api2=createNoticeRehearsal({db:other,...options});
 const call=(name,params={},client=api)=>client[name]({session: ['queue','status'].includes(name)?'initiator':'worker',studio:11,project:100,topic:'proof',...params});
 const grant=(operation,subject,topic='proof',{studio=11,project=100,start=1,end=500}={})=>db.prepare('INSERT INTO pn_actor VALUES(?,?,?,?,?,?,?,0)').run(studio,project,subject,operation,topic,start,end);
 const recipient=(topic='proof',target=9,channel='email-test',{studio=11,project=100,start=1,end=500}={})=>db.prepare('INSERT INTO pn_recipient VALUES(?,?,?,?,?,?,?,0)').run(studio,project,target,topic,channel,start,end);
 const route=(event,topic,who=9,channel='email-test',revision=1)=>db.prepare('INSERT INTO pn_case_route VALUES(11,100,?,?,?,?,?,1,500,0)').run(event,revision,who,topic,channel);
 const seed=(topic='proof')=>{grant('notice.queue',5,topic);grant('notice.status',5,topic);grant('notice.dispatch',7,topic);grant('notice.reconcile',7,topic);recipient(topic)};
 const queue=(opts={},client=api)=>call('queue',{event:1,revision:1,recipient:9,channel:'email-test',...opts},client);
 const begin=(row,params={},client=api)=>call('beginSyntheticAttempt',{id:row.id,attempt:row.attempt,reservation:row.reservation,...params},client);
 const evidence=(id,attempt,outcome,retryAt=null,observed=clock.at)=>db.prepare('INSERT INTO pn_evidence VALUES(?,?,?,?,?)').run(id,attempt,outcome,observed,retryAt);
 async function started(){seed();const intent=(await queue()).body,res=(await call('reserveDue')).body;assert.equal(res.id,intent.id);const b=(await begin(res)).body;assert.equal(b.state,'uncertain');return b;}
 return {db,other,clock,call,grant,recipient,route,seed,queue,begin,evidence,started,api2};
}
test('explicit actor/recipient/channel/project/topic grants; request cannot add metadata or claim success from private records',async t=>{
 const {queue,seed,grant,recipient,db}=fixture(t);assert.equal((await queue()).status,404);seed();
 for(const input of [{session:'guest-token'},{studio:22},{project:200},{recipient:10},{channel:'message-test'},{topic:'payment'},{revision:2}]){
  assert([404,422].includes((await queue(input)).status));}
 for(const input of [{notes:'private'},{amount:999},{photo:'secret'},{token:'private'},{selfie:'private'}])assert.equal((await queue(input)).status,422);
 grant('notice.queue',5,'proof',{studio:22,project:200});recipient('proof',9,'email-test',{studio:22,project:200});
 const x=await queue();assert.equal(x.status,201);assert.equal(x.body.providerDelivery,'not-tested');assert.equal(x.body.guestInvitationDelivery,'not-a-guest-invitation');
 assert(!JSON.stringify(x).includes('secret-wholesale-price'));
 assert.equal(db.prepare('SELECT count(*) AS n FROM pn_intent').get().n,1);
});
test('simultaneous queue retries deduplicate exact event revision, recipient and channel; new due notices are independent',async t=>{
 const {seed,queue,api2,call,db}=fixture(t);seed();
 const [a,b]=await Promise.all([queue(),queue({},api2)]);assert.deepEqual([a.status,b.status].sort(),[200,201]);assert.equal(a.body.id,b.body.id);
 const another=await queue({event:4});assert.equal(another.status,201);
 assert.equal(db.prepare('SELECT count(*) AS n FROM pn_audit').get().n,2);
 const first=await call('reserveDue');const rest=await call('reserveDue');assert.equal(first.body.id,a.body.id);assert.equal(rest.body.id,another.body.id);
});
test('reservation revocation or stale source revision suppresses before begin; initiator revocation is also fail-closed',async t=>{
 const {seed,queue,call,begin,db}=fixture(t);seed();let n=(await queue()).body;let r=(await call('reserveDue')).body;
 db.exec("UPDATE pn_recipient SET revoked=1 WHERE recipient=9");assert.equal((await begin(r)).body.state,'suppressed');
 assert.equal(db.prepare('SELECT attempt FROM pn_intent WHERE id=?').get(n.id).attempt,0);
 db.exec("UPDATE pn_recipient SET revoked=0; UPDATE pn_event SET revision=2 WHERE studio=11 AND event=1");
 n=(await queue({revision:2})).body;r=(await call('reserveDue')).body;
 db.exec("UPDATE pn_event SET revision=3 WHERE studio=11 AND event=1");assert.equal((await begin(r)).body.state,'suppressed');
 n=(await queue({revision:3})).body;r=(await call('reserveDue')).body;
 db.exec("UPDATE pn_actor SET revoked=1 WHERE operation='notice.queue' AND subject=5");assert.equal((await begin(r)).body.state,'suppressed');
 assert.deepEqual(db.prepare("SELECT reason FROM pn_audit WHERE to_state='suppressed' ORDER BY sequence").all().map(x=>x.reason),['assignment-removed','source-changed','initiator-removed']);
});
test('wrong match/removal only route to the exact approved case destination; no private metadata even after suppression',async t=>{
 const {db,seed,queue,route,call,begin}=fixture(t);seed('wrong-match');seed('removal');
 const input={event:2,topic:'wrong-match'};assert.equal((await queue(input)).status,404);route(2,'wrong-match');
 assert.equal((await queue(input)).status,201);assert.equal((await queue({event:3,topic:'removal'})).status,404);route(3,'removal');
 assert.equal((await queue({event:3,topic:'removal'})).status,201);
 const r=(await call('reserveDue',{topic:'wrong-match'})).body;
 db.exec("UPDATE pn_case_route SET revoked=1 WHERE topic='wrong-match'");
 assert.equal((await begin(r,{topic:'wrong-match'})).body.state,'suppressed');
 assert(!JSON.stringify(db.prepare("SELECT * FROM pn_intent").all()).includes('face-example'));
 assert.equal((await call('reserveDue',{topic:'removal'})).body.state,'reserved');
});
test('expired unstarted lease can recover; stale same-worker reservation and second worker cannot begin someone else’s reservation',async t=>{
 const {seed,grant,queue,call,begin,clock,api2}=fixture(t);seed();grant('notice.dispatch',8);await queue();
 const old=(await call('reserveDue')).body;assert.equal((await begin(old,{session:'worker2'},api2)).status,409);
 clock.at=15;const current=(await call('reserveDue')).body;assert.equal(current.id,old.id);assert.notEqual(current.reservation,old.reservation);
 assert.equal((await begin(old)).status,409);assert.equal((await begin(current)).body.state,'uncertain');assert.equal((await begin(current)).status,409);
});
test('an uncertain attempt never automatically resubmits; only current durable synthetic outcome settles it once, not a guest delivery',async t=>{
 const {started,call,clock,evidence,db}=fixture(t);const x=await started();clock.at=30;
 const req={id:x.id,attempt:x.attempt};assert.equal((await call('reserveDue')).body.state,'nothing-due');assert.equal((await call('reconcile',req)).body.state,'uncertain');
 assert.throws(()=>evidence(x.id,9,'recorded'),/started synthetic attempt/);assert.throws(()=>evidence(x.id,x.attempt,'recorded',null,9),/started synthetic attempt/);
 evidence(x.id,x.attempt,'recorded');const a=await call('reconcile',req),b=await call('reconcile',req);assert.deepEqual(a,b);assert.equal(a.body.state,'receipt-recorded');assert.equal(a.body.providerDelivery,'not-tested');
 assert.equal(db.prepare("SELECT count(*) AS n FROM pn_audit WHERE to_state='receipt-recorded'").get().n,1);
 assert.equal((await call('reserveDue')).body.state,'nothing-due');
});
test('trusted not-recorded outcome defers next attempt; uncertain attempt with withdrawn assignment never requeues even on reconciliation',async t=>{
 const {started,call,clock,evidence,begin,queue,db}=fixture(t);const x=await started();
 evidence(x.id,x.attempt,'not-recorded',40);assert.equal((await call('reconcile',{id:x.id,attempt:x.attempt})).body.state,'queued');
 const newIntent=(await queue({event:4})).body;
 let reserved=(await call('reserveDue')).body;assert.equal(reserved.id,newIntent.id);await begin(reserved);clock.at=39;assert.equal((await call('reserveDue')).body.state,'nothing-due');
 clock.at=40;reserved=(await call('reserveDue')).body;assert.equal(reserved.id,x.id);const retry=(await begin(reserved)).body;assert.equal(retry.attempt,2);
 db.exec("UPDATE pn_recipient SET revoked=1 WHERE recipient=9");evidence(retry.id,retry.attempt,'not-recorded',50);
 assert.equal((await call('reconcile',{id:retry.id,attempt:retry.attempt})).body.state,'suppressed');clock.at=60;assert.equal((await call('reserveDue')).body.state,'nothing-due');
});
test('lock contention or failed audit insertion does not lose state or create duplicate intents; explicit status scope',async t=>{
 const {seed,queue,db,other,call,started}=fixture(t);seed();other.exec('BEGIN IMMEDIATE');
 assert.equal((await queue()).status,503);other.exec('ROLLBACK');db.exec("CREATE TRIGGER abort_audit BEFORE INSERT ON pn_audit BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 assert.equal((await queue()).status,503);assert.equal(db.prepare('SELECT count(*) AS n FROM pn_intent').get().n,0);db.exec('DROP TRIGGER abort_audit');
 const x=(await queue()).body;assert.equal((await call('status',{id:x.id,session:'worker'})).status,404);assert.equal((await call('status',{id:x.id})).body.id,x.id);
 const r=(await call('reserveDue')).body;db.exec("CREATE TRIGGER abort_audit BEFORE INSERT ON pn_audit BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 assert.equal((await call('beginSyntheticAttempt',{id:x.id,attempt:r.attempt,reservation:r.reservation})).status,503);
 db.exec('DROP TRIGGER abort_audit');assert.equal((await call('beginSyntheticAttempt',{id:x.id,attempt:r.attempt,reservation:r.reservation})).body.state,'uncertain');
});
test('a recorded outcome after access removal closes the uncertain historical receipt without reissuing; concurrent reconcilers cannot duplicate it',async t=>{
 const {started,call,evidence,api2,db}=fixture(t);const x=await started();
 db.exec('UPDATE pn_recipient SET revoked=1');evidence(x.id,x.attempt,'recorded');
 const args={id:x.id,attempt:x.attempt},both=await Promise.all([call('reconcile',args),call('reconcile',args,api2)]);
 assert(both.every(r=>r.body.state==='receipt-recorded'&&r.body.providerDelivery==='not-tested'));
 assert.equal(db.prepare("SELECT count(*) AS n FROM pn_audit WHERE to_state='receipt-recorded'").get().n,1);
 assert.equal((await call('reserveDue')).body.state,'nothing-due');
});
