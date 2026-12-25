import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import * as api from '../workers/application/handover-approval.mjs';
import { readHandoverReview, renderHandoverReviewPanel } from '../workers/application/handover-review-view.mjs';

const now=1766600000000, studio={studioId:'studio-fiction',projectId:'project-fiction',designatedCustomerId:'customer-fiction',actorId:'staff-fiction'};
const customer={actorId:studio.designatedCustomerId};
const v1='1'.repeat(64),v2='2'.repeat(64),v3='3'.repeat(64);
async function applySql(db,file){
  let buf='',trigger=false;
  for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
    const l=line.trim();if(!l||l.startsWith('--'))continue;
    buf+=line+'\n';if(/^CREATE TRIGGER\b/i.test(l))trigger=true;
    if(l.endsWith(';')&&(!trigger||/\bEND;$/i.test(l))){await db.prepare(buf).run();buf='';trigger=false;}
  }
  assert.equal(buf,'');
}
async function fixture(t){
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'handover-connected',modules:true,compatibilityDate:'2026-12-10',
    script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
  t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','handover-connected');
  await applySql(DB,'workers/application/optional-migrations/handover-approval/0001.sql');
  const create=(note='Internal preparation note')=>api.submitDeliverableRevision(DB,{...studio,contentDigest:v1,note},now);
  const read=id=>DB.prepare('SELECT * FROM handover_deliverables WHERE id=?').bind(id).first();
  const history=async id=>(await DB.prepare('SELECT action,actor_role,work_version,content_digest,note FROM handover_history WHERE deliverable_id=? ORDER BY recorded_at,id').bind(id).all()).results;
  return {DB,create,read,history};
}
// Ordinary simultaneous tabs: wait for both initial product-state reads before
// either writes. Native D1 still performs every actual SQL statement/batch.
function simultaneousReads(db){
  let arrivals=0, release;const barrier=new Promise(r=>{release=r;});
  return {prepare(sql){
    const stmt=db.prepare(sql);
    if(!sql.startsWith('SELECT * FROM handover_deliverables'))return stmt;
    return {bind(...args){const bound=stmt.bind(...args);return {async first(){
      const row=await bound.first();arrivals++;if(arrivals===2)release();await barrier;return row;
    }}}};
  },batch:db.batch.bind(db)};
}

test('D13 native connected state: competing Studio revisions keep one history row',async t=>{
  const {DB,create,read,history}=await fixture(t),p=await create();
  const db=simultaneousReads(DB);
  const revision=d=>api.submitDeliverableRevision(db,{...studio,deliverableId:p.id,expectedVersion:1,expectedDigest:v1,contentDigest:d},now+1);
  const writes=await Promise.all([revision(v2),revision(v3)]);
  assert.deepEqual(writes.map(x=>x.status).sort(),[200,409]);
  const saved=await read(p.id),events=await history(p.id);
  assert.equal(saved.current_version,2);
  assert.equal(events.filter(x=>x.action==='submitted_revision').length,2);
  assert.equal(events.find(x=>x.work_version===2).content_digest,saved.current_digest);
});

test('D13 native connected state: competing approval and delivery each have one history row',async t=>{
  const {DB,create,read,history}=await fixture(t),p=await create();
  const approve=db=>api.recordCustomerApproval(db,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+1);
  let db=simultaneousReads(DB);
  const approvals=await Promise.all([approve(db),approve(db)]);
  assert.deepEqual(approvals.map(x=>x.status).sort(),[200,409]);
  assert.equal((await history(p.id)).filter(x=>x.action==='approved').length,1);
  db=simultaneousReads(DB);
  const deliver=db=>api.deliverApprovedWork(db,{...studio,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+2);
  const deliveries=await Promise.all([deliver(db),deliver(db)]);
  assert.deepEqual(deliveries.map(x=>x.status).sort(),[200,409]);
  assert.equal((await history(p.id)).filter(x=>x.action==='delivered').length,1);
  assert.equal((await read(p.id)).state,'delivered');
});

test('D13 native connected state: stale Studio response cannot revise a newer candidate',async t=>{
  const {DB,create,read,history}=await fixture(t),p=await create();
  assert.equal((await api.submitDeliverableRevision(DB,{...studio,deliverableId:p.id,
    expectedVersion:1,expectedDigest:v1,contentDigest:v2},now+1)).ok,true);
  const old=await api.submitDeliverableRevision(DB,{...studio,deliverableId:p.id,
    expectedVersion:1,expectedDigest:v1,contentDigest:v3},now+2);
  assert.equal(old.status,409);
  assert.equal((await read(p.id)).current_digest,v2);
  assert.equal((await history(p.id)).length,2);
});

test('D13 native connected state: a supplied blank correction reason is invalid, omission remains optional',async t=>{
  const {DB,create,read,history}=await fixture(t),p=await create();
  const request=note=>api.requestCustomerChanges(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1,note},now+1);
  assert.equal((await request('  \n ')).status,400);
  assert.equal((await read(p.id)).state,'draft_in_review');
  assert.equal((await history(p.id)).length,1);
  assert.equal((await request(null)).ok,true);
});

test('D13 native connected state: a new revision does not present a prior delivery receipt as current',async t=>{
  const {DB,create,read,history}=await fixture(t),p=await create();
  assert.equal((await api.recordCustomerApproval(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+1)).ok,true);
  assert.equal((await api.deliverApprovedWork(DB,{...studio,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+2)).ok,true);
  assert.equal((await api.submitDeliverableRevision(DB,{...studio,deliverableId:p.id,expectedVersion:1,expectedDigest:v1,contentDigest:v2},now+3)).ok,true);
  const saved=await read(p.id);
  assert.equal(saved.state,'draft_in_review');
  assert.equal(saved.approved_version,null);
  assert.equal(saved.delivered_at,null);
  assert.equal((await history(p.id)).filter(x=>x.action==='delivered').length,1);
});

test('D13 connected invitation review readback: correction, revised review, current approval and handover',async t=>{
  const {DB,create,history}=await fixture(t),p=await create('Studio-only preparation detail');
  const context=audience=>({deliverableId:p.id,studioId:studio.studioId,projectId:studio.projectId,
    designatedCustomerId:studio.designatedCustomerId,actorId:audience==='studio'?studio.actorId:customer.actorId,audience,
    invitationLabel:'ವಿವಾಹ · विवाह · Wedding',reviewerLabel:'Asha Fictional Reviewer'});
  const view=audience=>readHandoverReview(DB,context(audience));
  let customerView=await view('customer');
  assert.equal(customerView.state,'draft_in_review');
  assert.equal(customerView.digest,v1);
  assert.deepEqual(customerView.actions,{approve:true,requestChanges:true,revise:false,recordDelivery:false});
  assert.equal(customerView.history[0].note,null);
  assert.equal((await view('studio')).history[0].note,'Studio-only preparation detail');
  assert.doesNotMatch(renderHandoverReviewPanel(customerView),/Studio-only preparation detail/);
  assert.doesNotMatch(renderHandoverReviewPanel(customerView),/<button/,'no unmounted action URL invented');
  const requested=await api.requestCustomerChanges(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1,
    note:'Please update the event date · ಕನ್ನಡ · हिन्दी'},now+1);
  assert.equal(requested.ok,true);
  const studioReview=await view('studio');
  assert.equal(studioReview.state,'changes_requested');
  assert.equal(studioReview.actions.revise,true);
  assert.equal(studioReview.deliveryReady,false);
  assert.equal(studioReview.history[1].version,1);
  assert.equal(studioReview.history[1].note,'Please update the event date · ಕನ್ನಡ · हिन्दी');

  const revised=await api.submitStudioReviewResponse(DB,{...studio,deliverableId:p.id,
    expectedVersion:studioReview.version,expectedDigest:studioReview.digest,contentDigest:v2,note:'Private Studio revision note'},now+2);
  assert.equal(revised.ok,true);
  customerView=await view('customer');
  assert.equal(customerView.state,'draft_in_review');
  assert.equal(customerView.version,2);
  assert.equal(customerView.approval,null);
  assert.equal(customerView.history.find(h=>h.action==='changes_requested').version,1);
  assert.equal(customerView.history.find(h=>h.action==='submitted_revision'&&h.version===2).note,null);
  assert.equal((await api.recordCustomerApproval(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+3)).status,409);

  // An ordinary non-designated fictional customer receives the existing denial.
  assert.equal((await api.recordCustomerApproval(DB,{actorId:'another-fictional-customer',deliverableId:p.id,expectedVersion:2,expectedDigest:v2},now+4)).status,403);
  assert.equal((await view('customer')).history.some(h=>h.action==='override_denied'),false);
  assert.equal((await api.recordCustomerApproval(DB,{...customer,deliverableId:p.id,expectedVersion:2,expectedDigest:v2},now+5)).ok,true);
  assert.equal((await view('studio')).deliveryReady,true);
  assert.equal((await view('studio')).actions.recordDelivery,true);
  assert.equal((await view('customer')).actions.approve,false);
  assert.equal((await api.deliverApprovedWork(DB,{...studio,deliverableId:p.id,expectedVersion:2,expectedDigest:v2},now+6)).ok,true);
  customerView=await view('customer');
  assert.equal(customerView.state,'delivered');
  assert.equal(customerView.approval.version,2);
  assert.equal(customerView.deliveryRecordedAt,now+6);
  assert.equal(customerView.deliveryReady,false);
  assert.deepEqual(customerView.history.map(h=>[h.action,h.version]),[
    ['submitted_revision',1],['changes_requested',1],['submitted_revision',2],['approved',2],['delivered',2],
  ]);
  assert.equal((await history(p.id)).length,6,'internal existing denial retained only in audit');

  // A route that has lost its resolved context cannot ask this projection for
  // private records. Actual reviewer revocation belongs to that future route.
  assert.deepEqual(await readHandoverReview(DB,null),{ok:false,state:'unavailable'});
  assert.doesNotMatch(renderHandoverReviewPanel(await readHandoverReview(DB,null)),/Wedding|Asha Fictional Reviewer/);
});

test('D13 native connected state: a response to a resolved changes request cannot replace the newer decision',async t=>{
  const {DB,create,read,history}=await fixture(t),p=await create();
  assert.equal((await api.requestCustomerChanges(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1,note:'Please adjust the wording.'},now+1)).ok,true);
  const pending=await read(p.id);
  assert.equal(pending.state,'changes_requested');
  // Existing contract permits the designated reviewer to approve the exact
  // unchanged candidate if those changes are no longer necessary.
  assert.equal((await api.recordCustomerApproval(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+2)).ok,true);
  const response={...studio,deliverableId:p.id,expectedVersion:pending.current_version,expectedDigest:pending.current_digest,contentDigest:v2};
  const result=await api.submitStudioReviewResponse(DB,response,now+3);
  assert.equal(result.status,409);
  assert.equal((await read(p.id)).state,'approved');
  assert.equal((await history(p.id)).length,3);
});

test('D13 same-clock history uses existing transition order, not lexical receipt identity',async t=>{
  const {DB,create}=await fixture(t),p=await create();
  const first=t.mock.method(crypto,'randomUUID',()=> 'ffffffff-ffff-4fff-8fff-ffffffffffff');
  try{assert.equal((await api.requestCustomerChanges(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1,note:'Review request.'},now+1)).ok,true);}
  finally{first.mock.restore();}
  const second=t.mock.method(crypto,'randomUUID',()=> '00000000-0000-4000-8000-000000000000');
  try{assert.equal((await api.recordCustomerApproval(DB,{...customer,deliverableId:p.id,expectedVersion:1,expectedDigest:v1},now+1)).ok,true);}
  finally{second.mock.restore();}
  const current=await readHandoverReview(DB,{deliverableId:p.id,studioId:studio.studioId,projectId:studio.projectId,
    designatedCustomerId:studio.designatedCustomerId,actorId:customer.actorId,audience:'customer',
    invitationLabel:'Fictional invitation',reviewerLabel:'Fictional reviewer'});
  assert.deepEqual(current.history.map(h=>h.action),['submitted_revision','changes_requested','approved']);
});
