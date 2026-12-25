// Disposable native D1; actual source Worker under explicit local ordinary-booking manager gate.
// Test-only credential decoder, mode override and one deterministic revision-read barrier.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('DEV-09 explicit booking manager API is narrowly gated, current-designation scoped and revocable', {timeout:90000}, async()=>{
 const origin='https://studio.fixture.test';
 const entry=`import {createPhotoStudioWorker} from './worker.mjs';
 const identities=new Set(['owner-a','owner-b','manager-a','staff-a','staff-b']);
 const worker=createPhotoStudioWorker({resolveIdentity:async request=>{
 const subject=request.headers.get('x-test-session');return identities.has(subject)?{subject,teamAdmin:false}:null;
 }});
 export default {fetch(request,env){
 let local=env;
 if(request.headers.get('x-fixture-mode')==='evaluation')local={...env,STUDIO_EVALUATION_BOOKINGS_SCOPE:'enabled'};
 if(request.headers.get('x-fixture-mode')==='off')local={...env,STUDIO_BOOKING_MANAGERS:undefined};
 if(request.headers.get('x-fixture-hold')==='designation'){
 const native=env.DB;
 local={...local,DB:{prepare(sql){return {bind(...args){const stmt=native.prepare(sql).bind(...args);return {
 async first(...params){const result=await stmt.first(...params);
 if(sql.startsWith('SELECT d.revision FROM photo_current_booking_manager_designations'))await env.BARRIER.fetch('https://barrier.fixture.test/');
 return result;},all(...args){return stmt.all(...args)},run(...args){return stmt.run(...args)}
 }}}}}};
 }
 return worker.fetch(request,local);
 }};`;
 const modules=[{type:'ESModule',path:'fixture.mjs',contents:entry},...await Promise.all(
 ['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs','booking-manager-contract.mjs','booking-manager-api.mjs'].map(async path=>({
 type:'ESModule',path,contents:await readFile(new URL('../'+path,import.meta.url),'utf8')})))];
 let enterBarrier,releaseBarrier;
 const reached=new Promise(resolve=>enterBarrier=resolve),released=new Promise(resolve=>releaseBarrier=resolve);
 const outbound=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'manager-api-fixture',compatibilityDate:'2026-12-01',
 modules,d1Databases:['DB'],bindings:{STUDIO_REQUESTS:'enabled',STUDIO_OPERATIONS:'enabled',STUDIO_BOOKINGS:'enabled',STUDIO_BOOKING_MANAGERS:'enabled'},
 serviceBindings:{BARRIER:async()=>{enterBarrier();await released;return new Response(null);}},outboundService:'offline'},
 {name:'offline',compatibilityDate:'2026-12-01',modules:true,
 script:'export default {fetch(request,env){return env.CAPTURE.fetch(request)}}',serviceBindings:{CAPTURE(request){
 outbound.push(new URL(request.url).host);return new Response('offline',{status:502});
 }}}]}));
 try{
  const db=await mf.getD1Database('DB','manager-api-fixture');
  for(const path of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql','migrations/0003_owner_activation.sql','proposed/0004_studio_requests.sql','proposed/0005_booking_history.sql','proposed/0006_studio_operations.sql','proposed/0012_booking_manager_events.sql']){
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
   await run('INSERT INTO photo_clients VALUES(?,?,?,?)','client-'+studio,studio,'Private fictional client '+studio,stamp);
   await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)','project-'+studio,studio,'client-'+studio,'Fictional project '+studio,stamp);
  }
  for(const [studio,subject] of [['a','manager-a'],['a','staff-a'],['b','staff-b']])
   await run('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',studio,subject,1,'fixture-team',stamp);
  const membership=()=>all('SELECT studio_id,subject,active FROM photo_studio_memberships ORDER BY studio_id,subject');
  const initial=await membership();
  async function req(who,path,method='GET',body,expected=200,headers={}){
   const res=await mf.dispatchFetch(origin+path,{method,headers:{...(who?{'x-test-session':who}:{}),
    ...(method!=='GET'?{Origin:origin}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
   const text=await res.text();assert.equal(res.status,expected,`${method} ${path} for ${who}: ${res.status} ${text}`);
   return text?JSON.parse(text):null;
  }
  const designation='/api/studios/a/booking-manager-designations',context='/api/studios/a/booking-context';
  const body=(subject,state='approved',expectedRevision=0)=>({subject,state,expectedRevision});
  await req(null,designation,'GET',undefined,401);
  await req('staff-a',designation,'POST',body('manager-a'),404);
  await req('owner-b',designation,'POST',body('manager-a'),404);
  await req('owner-a',designation,'POST',body('owner-a'),409);
  await req('owner-a',designation,'POST',body('staff-b'),409);
  await req('owner-a',designation,'POST',body('manager-a'),403,{Origin:'https://other.fixture.test'});
  await req('owner-a',designation,'POST',body('manager-a'),403,{'x-studio-context':'other'});
  await req('owner-a',designation,'GET',undefined,404,{'x-fixture-mode':'off'});
  await req('owner-a',designation,'GET',undefined,404,{'x-fixture-mode':'evaluation'});
  await req('manager-a',context,'GET',undefined,404);
  const approved=await req('owner-a',designation,'POST',body('manager-a'),201);
  assert.equal(approved.revision,1);assert.equal(approved.recordedState,'approved');
  assert.deepEqual(await membership(),initial);
  await req('owner-a',designation,'POST',body('manager-a','revoked',0),409);
  await req('manager-a',designation,'POST',body('staff-a'),404);
  await req('manager-a',designation,'GET',undefined,404);
  await req('staff-a',context,'GET',undefined,404);
  await req('manager-a','/api/studios/b/booking-context','GET',undefined,404);
  await req('manager-a',context,'GET',undefined,404,{'x-fixture-mode':'off'});
  await req('manager-a',context,'GET',undefined,404,{'x-fixture-mode':'evaluation'});
  assert.deepEqual(await req('manager-a',context),{role:'booking-manager',projects:[{id:'project-a',name:'Fictional project a'}],
   members:[{subject:'manager-a'},{subject:'owner-a'},{subject:'staff-a'}]});
  assert.equal((await req('owner-a',context)).role,'owner');
  // New designation never becomes owner access or changes ordinary project assignment role.
  assert.deepEqual(await req('manager-a','/api/assignments/a'),{access:'staff'});
  await req('manager-a','/api/assignments/a','POST',{recipient:'staff-a',projectId:'project-a'},404);
  await req('manager-a','/api/studios/a/clients/client-a','PUT',{name:'Changed',previous:'Private fictional client a'},404);
  await req('manager-a','/api/team/studios/a/members','POST',{subject:'staff-b'},403);

  const from=Date.parse('2031-02-01T06:30:00Z'),to=from+3600000;
  const booking='/api/studios/a/bookings/fixture-ceremony';
  const content={expectedRevision:0,projectId:'project-a',state:'confirmed',starts:from,ends:to,crew:['staff-a'],
   ceremony:'Fictional ceremony',timeZone:'Asia/Kolkata',depositReference:'External fixture reference'};
  await req('manager-a',booking,'POST',content,404,{'x-fixture-mode':'off'});
  await req('manager-a',booking,'POST',content,404,{'x-fixture-mode':'evaluation'});
  await req('staff-a',booking,'POST',content,404);
  await req('owner-b',booking,'POST',content,404);
  await req('manager-a','/api/studios/b/bookings/fixture-cross','POST',{...content,projectId:'project-b',crew:['staff-b']},404);
  await req('manager-a',booking,'POST',{...content,crew:['staff-b']},409);
  const first=await req('manager-a',booking,'POST',content,201);
  assert.equal(first.actor,'manager-a');assert.equal(first.revision,1);
  const calendar='/api/studios/a/bookings?from='+(from-1000)+'&to='+(to+3*3600000)+'&q=';
  assert.equal((await req('manager-a',calendar+encodeURIComponent('Fictional project a'))).length,1);
  assert.equal((await req('manager-a',calendar+encodeURIComponent('Private fictional client a'))).length,0);
  assert.equal((await req('owner-a',calendar+encodeURIComponent('Private fictional client a'))).length,1);
  await req('manager-a','/api/studios/a/bookings/fixture-conflict','POST',{...content,ceremony:'Conflicting ceremony'},409);
  const moved=await req('manager-a',booking,'POST',{...content,expectedRevision:1,starts:from+3600000,ends:to+3600000,crew:['manager-a','staff-a']});
  assert.equal(moved.revision,2);
  await req('manager-a',booking,'POST',{expectedRevision:2,state:'delivered'},403);
  await req('manager-a',booking,'POST',{expectedRevision:2,state:'cancelled'},400);
  const cancelled=await req('manager-a',booking,'POST',{expectedRevision:2,state:'cancelled',reason:'Fictional cancellation reason'});
  assert.equal(cancelled.revision,3);assert.equal(cancelled.details.depositReference,content.depositReference);
  assert.equal(cancelled.actor,'manager-a');assert.equal(cancelled.reason,'Fictional cancellation reason');
  assert.equal(cancelled.starts,moved.starts);assert.deepEqual(cancelled.crew,moved.crew);
  const history=await req('manager-a',booking);
  assert.deepEqual(history.map(x=>x.revision),[3,2,1]);assert.equal(history[2].starts,from);
  // Reuse only released recorded availability, no charge/refund; existing owner delivery still works.
  const replacement='/api/studios/a/bookings/fixture-replacement';
  await req('manager-a',replacement,'POST',{...content,starts:from+3600000,ends:to+3600000},201);
  await req('owner-a',replacement,'POST',{expectedRevision:1,state:'delivered'});

  // Hold after current designation revision read. Owner revoke/reapprove must never revive the old request.
  const pending=req('manager-a','/api/studios/a/bookings/fixture-old-request','POST',content,404,{'x-fixture-hold':'designation'});
  try{
   await reached;
   await req('owner-a',designation,'POST',body('manager-a','revoked',1),201);
   await req('manager-a',booking,'GET',undefined,404);
   await req('owner-a',designation,'POST',body('manager-a','approved',2),201);
  }finally{releaseBarrier();}
  await pending;
  assert.equal((await all("SELECT booking_id FROM photo_booking_history WHERE booking_id='fixture-old-request'")).length,0);
  await req('manager-a',booking);
  // Membership loss invalidates, restoring active membership requires fresh approval.
  await run("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='a' AND subject='manager-a'");
  await req('manager-a',booking,'GET',undefined,404);
  await run("UPDATE photo_studio_memberships SET active=1 WHERE studio_id='a' AND subject='manager-a'");
  await req('manager-a',booking,'GET',undefined,404);
  await req('owner-a',designation,'POST',body('manager-a','approved',4),201);
  await req('manager-a',booking);
  assert.deepEqual(await membership(),initial);
  assert.deepEqual(outbound,[],'no payment, refund, communication or provider calls');
 }finally{releaseBarrier();await mf.dispose();}
});
