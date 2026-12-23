import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {spawn} from 'node:child_process';
import {openFixtureEventEntry} from '../fixture-event-entry.mjs';import {openManualPhotoDesk} from '../manual-photo-desk.mjs';import {fixtures,id} from './fixtures/guest-entry-authority.mjs';
const held={state:'not_available'},ask='guest:request-manual';
function rig(t){const dir=mkdtempSync(join(tmpdir(),'event-qr-fixture-')),file=join(dir,'sessions.db'),v=fixtures(file),handles=[];
 const open=(o={})=>{const h=openFixtureEventEntry({...v.rt,...o});handles.push(h);return h};const h=open();
 t.after(()=>{for(const x of handles)x.close();rmSync(dir,{recursive:true,force:true})});return {...v,h,open,dir,file}}
test('public print never reveals event/guest/photos; a separate current independently bound pass or studio decision is required',t=>{
 const r=rig(t),h=r.h;
 const blank=h.landing('unknown');for(const p of ['fixture-print','fixture-revoked','fixture-forwarded'])assert.deepEqual(h.landing(p),blank);
 for(const [p,token,who='a'] of [['fixture-print',undefined],['fixture-print','fixture-print'],['fixture-print','fixture-pass','b'],['fixture-second-print','fixture-pass'],['fixture-print','fixture-second'],['fixture-unknown','fixture-approved']])assert.deepEqual(h.admit(who,p,token),held);
 for(const kind of ['album-proof','biometric-consent','qr','invitation-link']){r.add('fixture-invalid',0,{kind});assert.deepEqual(h.admit('a','fixture-print','fixture-invalid'),held)}
 assert.equal(h.admit('a','fixture-print','fixture-approved').state,'private_session');
});
test('one-time exchange survives process restart; session is bound to independent browser context, not an authentication or photo grant',t=>{
 const r=rig(t),{session}=r.h.admit('a','fixture-print','fixture-pass');assert.ok(session);
 const peer=r.open();assert.deepEqual(peer.admit('a','fixture-print','fixture-pass'),held);
 for(const purpose of ['biometric:consent','guest:download','guest:gallery','guest:search','studio:ack-manual'])assert.equal(peer.manualScope('a',session,purpose),null);
 assert.equal(peer.manualScope('b',session,ask),null);assert.equal(peer.manualScope('a','fixture-print',ask),null);assert.equal(peer.manualScope('a',session,ask).subject,id(21));
 const disk=readFileSync(r.file);for(const secret of [session,'fixture-pass','fixture-print'])assert.equal(disk.includes(Buffer.from(secret)),false);
 peer.end('b',session);assert.ok(peer.manualScope('a',session,ask));peer.end('a',session);assert.equal(r.h.manualScope('a',session,ask),null);
});
test('venue and date corrections need no new print; revoked/reissued print epochs reject the old session and old print',t=>{
 const r=rig(t),{session}=r.h.admit('a','fixture-print','fixture-pass');
 Object.assign(r.entries[0],{date:'fixture-corrected',location:'fixture-moved'});assert.ok(r.h.manualScope('a',session,ask));
 r.entries[0].active=false;assert.equal(r.h.manualScope('a',session,ask),null);assert.deepEqual(r.h.admit('a','fixture-print','fixture-approved'),held);
 const stale={...r.entries[0],active:true},fresh={...stale,id:id(55),epoch:2};
 const v=r.open({lookupPrint:code=>code==='fixture-replacement'?fresh:stale,currentPrint:(_s,ref)=>ref===fresh.id?fresh:null});assert.equal(v.manualScope('a',session,ask),null);
 assert.deepEqual(v.admit('a','fixture-print','fixture-approved'),held);assert.ok(v.admit('a','fixture-replacement','fixture-approved').session);
});
test('missing upstream decisions never choose a TTL; exact deadlines, issuer errors and revoked access deny',t=>{
 const r=rig(t);
 for(const until of [0,null,1000,1801,1.5]){r.state.until=until;assert.deepEqual(r.h.admit('a','fixture-print','fixture-pass'),held)}
 r.state.until=1100;r.state.at=1080;assert.deepEqual(r.h.admit('a','fixture-print','fixture-pass'),held);
 r.state.at=1050;const {session}=r.h.admit('a','fixture-print','fixture-pass');r.state.at=1099;assert.ok(r.h.manualScope('a',session,ask));r.state.at=1100;assert.equal(r.h.manualScope('a',session,ask),null);
 for(const key of ['browserBinding','currentGrant','readAdmission','lookupPrint','currentPrint','sessionDeadline','now']){const bad=r.open({[key]:()=>{throw Error('fixture unavailable')}});assert.deepEqual(bad.admit('a','fixture-print','fixture-approved'),held)}
});
test('DEV-22 integration: real private SQLite requests are isolated across same event label/guest in separate projects and across grant re-issue',t=>{
 const r=rig(t),one=r.h.admit('a','fixture-print','fixture-pass').session,two=r.h.admit('a','fixture-second-print','fixture-second').session;
 const desk=openManualPhotoDesk(join(r.dir,'requests.db'),{authorize:(session,action)=>r.h.manualScope('a',session,action),guestGrantActive:r.h.manualGrantActive});
 try{assert.deepEqual(desk.request(one),{state:'queued'});assert.deepEqual(desk.status(two),{state:'not_requested'});
 const old=r.h.manualScope('a',one,ask);r.grants[0].active=false;assert.throws(()=>desk.status(one),{code:'not_available'});
 r.grants[0].active=true;r.grants[0].epoch++;r.add('fixture-reissued');const fresh=r.h.admit('a','fixture-print','fixture-reissued').session;
 assert.deepEqual(desk.status(fresh),{state:'not_requested'});assert.equal(r.h.manualGrantActive({tenant:old.tenant,event:old.event,guest:old.subject,grantId:old.grantId}),false);
 assert.throws(()=>desk.status(one),{code:'not_available'});
 }finally{desk.close()}
});
test('four simultaneous local processes redeeming one pass can create exactly one session',async t=>{
 const r=rig(t);const cmd=fileURLToPath(new URL('./fixtures/guest-entry-authority.mjs',import.meta.url));
 function run(){return new Promise((ok,no)=>{const p=spawn(process.execPath,[cmd,r.file],{stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',no);p.on('exit',code=>code===0?ok(out):no(Error(err)))})}
 const values=await Promise.all([run(),run(),run(),run()]);assert.deepEqual(values.sort(),['not_available','not_available','not_available','private_session']);assert.deepEqual(r.h.admit('a','fixture-print','fixture-pass'),held);
});
