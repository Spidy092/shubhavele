import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import {
  submitSupportRequest, getOwnSupportRequest, transitionSupportRequest,
} from '../workers/application/support-intake.mjs';

async function fixture(t) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'support-intake', modules: true, compatibilityDate: '2026-12-10',
      script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'support-intake');
  const sql = await fs.readFile(new URL('../workers/application/optional-migrations/support-intake/0001.sql', import.meta.url), 'utf8');
  let statement = '', trigger = false;
  for (const line of sql.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('--')) continue;
    statement += line + '\n';
    if (/^CREATE TRIGGER\b/i.test(s)) trigger = true;
    if (s.endsWith(';') && (!trigger || /\bEND;$/i.test(s))) {
      await db.prepare(statement).run();
      statement = '';
      trigger = false;
    }
  }
  assert.equal(statement, '');
  return db;
}

const input = (overrides = {}) => ({
  requesterId: 'fixture-customer', clientRequestId: 'fixture-operation',
  category: 'custom_build_inquiry', subject: 'Custom invitation inquiry',
  message: 'A fictional support request.', relatedSiteId: 'fixture-site',
  relatedStudioId: 'fixture-studio', ...overrides,
});
const events = async (db, id) => (await db.prepare(
  'SELECT actor_id, action, previous_state, next_state, note FROM support_intake_events WHERE request_id = ? ORDER BY recorded_at, id',
).bind(id).all()).results;

test('malformed receipt clocks are denied before writing',async t=>{
 const db=await fixture(t);
 for(const now of [-1,NaN,Infinity,0.5,'3000',8640000000000001]){
   assert.equal((await submitSupportRequest(db,input(),now)).status,400);
 }
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM support_intake_requests').first()).n,0);
 const result=await submitSupportRequest(db,input(),3000);
 for(const now of [-1,NaN,Infinity,0.5,'3000',8640000000000001]){
   assert.equal((await transitionSupportRequest(db,{requestId:result.request.id,actorId:'fixture-staff',nextState:'routed'},now)).status,400);
 }
 assert.equal((await events(db,result.request.id)).length,1);
});
test('receipt chronology preserves pending and acknowledged state on clock rollback',async t=>{
 const db=await fixture(t);
 const result=await submitSupportRequest(db,input(),3000), id=result.request.id;
 const transition=(nextState,now)=>transitionSupportRequest(db,{requestId:id,actorId:'fixture-staff',nextState},now);
 const read=()=>getOwnSupportRequest(db,{requesterId:'fixture-customer',requestId:id});
 assert.equal((await transition('closed',2999)).status,409);
 assert.deepEqual((await read()).request,result.request);
 assert.equal((await events(db,id)).length,1);
 const acknowledged=await transition('acknowledged',3000);
 assert.equal(acknowledged.status,200);
 assert.equal(acknowledged.request.updatedAt,3000);
 const routed=await transition('routed',3005);
 assert.equal(routed.status,200);
 assert.equal((await transition('closed',3004)).status,409);
 assert.deepEqual((await read()).request,routed.request);
 assert.equal((await events(db,id)).length,3);
 const closed=await transition('closed',3005);
 assert.equal(closed.status,200);
 assert.equal(closed.request.closedAt,3005);
 assert.equal(closed.request.updatedAt,3005);
 const replay=await submitSupportRequest(db,input(),3010);
 assert.equal(replay.status,200);
 assert.equal(replay.replayed,true);
 assert.deepEqual(replay.request,closed.request);
 assert.equal((await events(db,id)).length,4);
});
test('four approved intake categories remain distinct, receipts never promise charges or deadlines',async t=>{
 const db=await fixture(t);
 for(const [category,routingQueue] of [['self_service_help','self_service'],['studio_assistance','studio_team'],['platform_technical','platform_engineering'],['custom_build_inquiry','custom_builds']]){
  const created=await submitSupportRequest(db,input({category,clientRequestId:'fixture-'+category}),3000);
  assert.equal(created.status,201);
  assert.equal(created.request.routingQueue,routingQueue);
  assert.equal(created.request.state,'submitted');
  assert.equal(created.request.closedAt,null);
  assert.equal(created.request.authorizesCharge,false);
  assert.equal(created.request.guaranteesDeadline,false);
  assert.match(created.request.notice,/does not authorize charges or guarantee a deadline/);
 }
});
test('malformed historical receipt timestamps never render as valid status or get silently repaired',async t=>{
 const db=await fixture(t);
 const result=await submitSupportRequest(db,input(),3000), id=result.request.id;
 await db.prepare('UPDATE support_intake_requests SET updated_at=? WHERE id=?').bind(2999,id).run();
 const unavailable={ok:false,status:503,error:'support_intake_receipt_unavailable'};
 assert.deepEqual(await getOwnSupportRequest(db,{requesterId:'fixture-customer',requestId:id}),unavailable);
 assert.deepEqual(await submitSupportRequest(db,input(),3001),unavailable);
 assert.deepEqual(await transitionSupportRequest(db,{requestId:id,actorId:'fixture-staff',nextState:'closed'},3001),unavailable);
 assert.equal((await db.prepare('SELECT updated_at FROM support_intake_requests WHERE id=?').bind(id).first()).updated_at,2999);
 assert.equal((await events(db,id)).length,1);
});
