import test from 'node:test';
import assert from 'node:assert/strict';
import {customerHostingPresentation as project} from '../public/app/customer-hosting-presentation.js';

const origin='https://localhost:8787',now=Date.parse('2030-01-01T00:00:00Z'),day=86400000;
const paid=now+day,cutoff=paid+15*day;
const id='00000000-0000-4000-8000-000000000001',path='/i/'+id+'/';
const timing=(phase='active',observedAtMs=now)=>({contract:'hosting-guest-access/v1',paidTermEndsAtMs:paid,guestAccessEndsAtMs:cutoff,graceDays:15,phase,observedAtMs});
const live={state:'live',publicId:id,publicPath:path,url:path,liveGeneration:1,pending:null,hostingExpiresAt:paid,qrAvailable:true,entitled:true};
const opts={origin,now};
const unavailable={state:'unavailable',link:null,canCopy:false,canDownloadQr:false,hostingExpiresAt:null};

test('explicit active receipt keeps final guest cutoff separate from paid end; local paid boundary does not invent a grace phase',()=>{
 const status={...live,hostingGuestAccess:timing()};
 for(const at of [now,paid,paid+1,cutoff-1]){
  const view=project(status,{origin,now:at});
  assert.equal(view.state,'live');assert.equal(view.link,origin+path);assert.equal(view.canCopy,true);assert.equal(view.canDownloadQr,true);
  assert.equal(view.hostingExpiresAt,paid);assert.equal(view.actionCutoffMs,cutoff);
  assert.deepEqual(view.hostingGuestAccess,timing());assert.ok(Object.isFrozen(view.hostingGuestAccess));
 }
 for(const at of [cutoff,cutoff+1])assert.deepEqual(project(status,{origin,now:at}),unavailable);
 // No explicit versioned receipt: never infer default grace from another field.
 assert.deepEqual(project({...live,graceDays:15,paidTermEndsAtMs:paid,guestAccessEndsAtMs:cutoff},{origin,now:paid}),unavailable);
});

test('fresh server-observed grace and expired phases remain distinct; no link with expiry or withdrawal contradiction',()=>{
 const status={...live,hostingGuestAccess:timing('grace',paid)};
 const current=project(status,{origin,now:paid});
 assert.equal(current.hostingGuestAccess.phase,'grace');assert.equal(current.actionCutoffMs,cutoff);assert.equal(current.link,origin+path);
 const known=project(status,{origin,now:paid,uncertain:true});
 assert.deepEqual(known,{state:'last-known',link:origin+path,canCopy:false,canDownloadQr:false,hostingExpiresAt:null,actionCutoffMs:cutoff});
 const pending=project({...status,pending:{kind:'tombstone',generation:2}},{origin,now:paid});
 assert.equal(pending.state,'withdrawal-pending');assert.equal(pending.link,origin+path);assert.equal(pending.canCopy,false);assert.equal(pending.canDownloadQr,false);
 for(const candidate of [status,{...status,pending:{kind:'tombstone',generation:2}}])assert.deepEqual(project(candidate,{origin,now:cutoff}),unavailable);
 const expired={...live,state:'expired',publicPath:null,publicId:null,url:null,hostingGuestAccess:timing('expired',cutoff)};
 const done=project(expired,{origin,now:cutoff});
 assert.equal(done.state,'expired');assert.equal(done.link,null);assert.equal(done.canCopy,false);assert.equal(done.canDownloadQr,false);
 assert.equal(done.hostingGuestAccess.phase,'expired');assert.equal(done.hostingExpiresAt,paid);
 assert.deepEqual(project({...live,hostingGuestAccess:timing('expired',cutoff)},opts),unavailable);
 assert.deepEqual(project({...expired,hostingGuestAccess:timing('active',now)},opts),unavailable);
 assert.deepEqual(project({...expired,state:'unpublished'},opts),unavailable);
});

test('partial, malformed or contradictory explicit contract never falls back to legacy availability',()=>{
 const valid=timing();
 for(const item of [undefined,null,[],{}, {...valid,contract:'hosting-guest-access/v2'}, {...valid,extra:'unapproved'},
  {...valid,graceDays:'15'},{...valid,graceDays:-1},{...valid,graceDays:366},
  {...valid,paidTermEndsAtMs:0},{...valid,guestAccessEndsAtMs:'literal'}, {...valid,guestAccessEndsAtMs:paid-1},
  {...valid,guestAccessEndsAtMs:cutoff+1},{...valid,phase:'grace'}, {...valid,observedAtMs:paid},
  {...valid,observedAtMs:NaN},{...valid,observedAtMs:8640000000000001}]){
  assert.deepEqual(project({...live,hostingGuestAccess:item},opts),unavailable);
  assert.deepEqual(project({...live,hostingGuestAccess:item},{...opts,uncertain:true}),unavailable);
 }
 for(const key of Object.keys(valid)){const missing={...valid};delete missing[key];assert.deepEqual(project({...live,hostingGuestAccess:missing},opts),unavailable);}
 assert.deepEqual(project({...live,hostingExpiresAt:cutoff,hostingGuestAccess:valid},opts),unavailable);
 assert.deepEqual(project({...live,hostingExpiresAt:null,hostingGuestAccess:valid},opts),unavailable);
});
