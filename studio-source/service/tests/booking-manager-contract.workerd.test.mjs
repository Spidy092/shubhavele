// Disposable native D1 + actual unmodified worker. Designation data is NOT a mounted role.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import {recordBookingManagerDesignation,listBookingManagerDesignationRecords} from '../booking-manager-contract.mjs';

test('DEV-09 proposed manager designation data is audited, owner-scoped, invalidated on loss and unmounted', {timeout:90000}, async()=>{
 const origin='https://studio.fixture.test';
 const entry=`import {createPhotoStudioWorker} from './worker.mjs';
 const identities=new Set(['owner-a','owner-b','manager-a','staff-a','staff-b']);
 export default createPhotoStudioWorker({resolveIdentity:async request=>{
 const subject=request.headers.get('x-test-session');return identities.has(subject)?{subject,teamAdmin:false}:null;
 }});`;
 const modules=[{type:'ESModule',path:'fixture.mjs',contents:entry},...await Promise.all(
 ['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async path=>({
 type:'ESModule',path,contents:await readFile(new URL('../'+path,import.meta.url),'utf8')})))];
 const outbound=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'booking-manager-review-fixture',compatibilityDate:'2026-12-01',
 modules,d1Databases:['DB'],bindings:{STUDIO_REQUESTS:'enabled',STUDIO_OPERATIONS:'enabled',STUDIO_BOOKINGS:'enabled'},
 outboundService:'offline'},{name:'offline',compatibilityDate:'2026-12-01',modules:true,
 script:'export default {fetch(request,env){return env.CAPTURE.fetch(request)}}',serviceBindings:{CAPTURE(request){
 outbound.push(new URL(request.url).host);return new Response('offline',{status:502});
 }}}]}));
 try{
  const db=await mf.getD1Database('DB','booking-manager-review-fixture');
  const migrations=['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql','migrations/0003_owner_activation.sql','proposed/0004_studio_requests.sql','proposed/0005_booking_history.sql','proposed/0006_studio_operations.sql','proposed/0012_booking_manager_events.sql'];
  for(const path of migrations){
   const sql=await readFile(new URL('../'+path,import.meta.url),'utf8');
   await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
  const all=async(sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
  const stamp='2026-12-24T00:00:00Z';
  for(const [studio,owner] of [['a','owner-a'],['b','owner-b']]){
   await run('INSERT INTO photo_verified_purchases VALUES(?,?,1)','fixture-'+studio,owner);
   await run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',studio,'Fictional studio '+studio,'fixture-'+studio,owner,'fixture-team',stamp);
   await run('UPDATE photo_owner_activations SET generation=1,issued_by=?,issued_at=unixepoch()-2,expires_at=unixepoch()-2+86400 WHERE studio_id=?','fixture-team',studio);
   await run('UPDATE photo_owner_activations SET used_at=unixepoch()-1 WHERE studio_id=?',studio);
   await run('INSERT INTO photo_clients VALUES(?,?,?,?)','client-'+studio,studio,'Fictional client '+studio,stamp);
   await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)','project-'+studio,studio,'client-'+studio,'Fictional project '+studio,stamp);
  }
  for(const [studio,subject] of [['a','manager-a'],['a','staff-a'],['b','staff-b']])
   await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',studio,subject,1,'fixture-team',stamp);
  const members=()=>all('SELECT studio_id,subject,active FROM photo_studio_memberships ORDER BY studio_id,subject');
  const initialMembers=await members();
  const record=(verifiedOwnerActor,subject,state='approved',expectedRevision=0,studioId='a')=>
   recordBookingManagerDesignation(db,{studioId,verifiedOwnerActor,subject,state,expectedRevision});
  const list=(verifiedOwnerActor,studioId='a')=>listBookingManagerDesignationRecords(db,{studioId,verifiedOwnerActor});
  const assertState=async(subject,state,revision,loss=null)=>{
   const row=(await list('owner-a')).find(x=>x.subject===subject);
   assert.equal(row?.recordedState,state);assert.equal(row?.revision,revision);assert.equal(row?.membershipLossSubject,loss);
  };
  // Existing active membership is necessary, not sufficient; project invitations are not a manager designation.
  assert.deepEqual(await list('owner-a'),[]);
  assert.equal(await record('owner-a','owner-a'),null);
  assert.equal(await record('owner-a','staff-b'),null);
  assert.equal(await record('owner-b','manager-a'),null);
  assert.equal(await record('staff-a','manager-a'),null);
  assert.equal(await record('owner-a','nonmember'),null);
  assert.equal(await record('owner-a','manager-a','revoked'),null);
  await assert.rejects(()=>record('owner-a','manager-a','invalidated',0),/Invalid designation state/);

  const first=await record('owner-a','manager-a');assert.equal(first?.revision,1);assert.equal(first?.recordedState,'approved');
  assert.deepEqual(await members(),initialMembers,'designation does not create or change membership');
  assert.equal(await record('manager-a','staff-a'),null,'a recorded manager cannot designate another member');
  assert.equal(await record('owner-a','manager-a','approved',1),null,'duplicate approval');
  assert.equal(await record('owner-a','manager-a','revoked',0),null,'stale revocation');
  assert.deepEqual(await list('manager-a'),[]);assert.deepEqual(await list('owner-b'),[]);
  await assertState('manager-a','approved',1);
  await assert.rejects(()=>run("UPDATE photo_booking_manager_events SET state='revoked' WHERE studio_id='a'"),/immutable/);
  await assert.rejects(()=>run("DELETE FROM photo_booking_manager_events WHERE studio_id='a'"),/immutable/);
  await assert.rejects(()=>run("INSERT INTO photo_booking_manager_events(studio_id,subject,revision,state,owner_actor) VALUES(?,?,?,?,?)",'a','staff-a',1,'approved','manager-a'),/constraint/i);

  // Explicit owner revoke and re-approval remain append-only.
  assert.equal((await record('owner-a','manager-a','revoked',1))?.revision,2);
  await assertState('manager-a','revoked',2);
  assert.equal((await record('owner-a','manager-a','approved',2))?.revision,3);
  // Membership loss automatically invalidates the review record, not the pre-existing membership workflow.
  await run("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='a' AND subject='manager-a'");
  await assertState('manager-a','invalidated',4,'manager-a');
  assert.equal(await record('owner-a','manager-a','approved',4),null);
  await run("UPDATE photo_studio_memberships SET active=1 WHERE studio_id='a' AND subject='manager-a'");
  await assertState('manager-a','invalidated',4,'manager-a');
  assert.equal((await record('owner-a','manager-a','approved',4))?.revision,5);
  // Owner loss invalidates all current designations within that studio, no cross-tenant effect.
  assert.equal((await record('owner-a','staff-a'))?.revision,1);
  assert.equal((await record('owner-b','staff-b','approved',0,'b'))?.revision,1);
  await run("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='a' AND subject='owner-a'");
  assert.deepEqual(await list('owner-a'),[]);assert.equal(await record('owner-a','manager-a','approved',6),null);
  await run("UPDATE photo_studio_memberships SET active=1 WHERE studio_id='a' AND subject='owner-a'");
  await assertState('manager-a','invalidated',6,'owner-a');await assertState('staff-a','invalidated',2,'owner-a');
  assert.equal((await list('owner-b','b'))[0].recordedState,'approved');
  // Existing workspace pause/restore triggers still change memberships; designation does not revive.
  assert.equal((await record('owner-a','manager-a','approved',6))?.revision,7);
  await run('INSERT INTO photo_workspace_events(studio_id,revision,paused,actor) VALUES(?,?,?,?)','a',1,1,'fixture-team');
  assert.ok((await members()).filter(x=>x.studio_id==='a').every(x=>x.active===0));
  await run('INSERT INTO photo_workspace_events(studio_id,revision,paused,actor) VALUES(?,?,?,?)','a',2,0,'fixture-team');
  assert.deepEqual(await members(),initialMembers);
  const pausedRecord=(await list('owner-a')).find(x=>x.subject==='manager-a');
  assert.equal(pausedRecord.recordedState,'invalidated');assert.equal(pausedRecord.revision,8);
  assert.ok(['owner-a','manager-a'].includes(pausedRecord.membershipLossSubject));
  assert.equal((await record('owner-a','manager-a','approved',8))?.revision,9);

  // Actual current Worker still does NOT mount a manager role based on this record.
  async function request(who,path,method='GET',body,expected=200){
   const res=await mf.dispatchFetch(origin+path,{method,headers:{...(who?{'x-test-session':who}:{}),...(method!=='GET'?{Origin:origin}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   assert.equal(res.status,expected,`${method} ${path} for ${who}: ${res.status}`);return res.json();
  }
  const from=Date.parse('2031-02-01T06:30:00Z'),to=from+3600000;
  const path='/api/studios/a/bookings/fixture-ceremony';
  const booking={expectedRevision:0,projectId:'project-a',state:'confirmed',starts:from,ends:to,crew:['manager-a'],ceremony:'Fictional ceremony',timeZone:'Asia/Kolkata',depositReference:'External fixture reference'};
  await request('manager-a',path,'POST',booking,404);
  await request('staff-a',path,'POST',booking,404);
  await request('owner-b',path,'POST',booking,404);
  await request('owner-a',path,'POST',booking,201);
  await request('manager-a',path,'GET',undefined,404);
  await request('manager-a',path,'POST',{expectedRevision:1,state:'cancelled',reason:'Fictional reason'},404);
  await request('owner-a',path,'POST',{expectedRevision:1,state:'cancelled'},400);
  await request('owner-a',path,'POST',{expectedRevision:1,state:'cancelled',reason:'Fictional reason'},200);
  const history=await request('owner-a',path);
  assert.deepEqual(history.map(x=>x.revision),[2,1]);
  assert.equal(history[0].reason,'Fictional reason');assert.equal(history[0].details.depositReference,booking.depositReference);
  assert.deepEqual(history[0].crew,booking.crew);assert.equal(history[0].starts,from);assert.equal(history[0].ends,to);
  await request('owner-a','/api/studios/a/bookings/fixture-replacement','POST',{...booking,ceremony:'Fictional replacement'},201);
  assert.deepEqual(outbound,[],'no payment, refund, communication or provider egress');
 }finally{await mf.dispose();}
});
