import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import * as handover from '../workers/application/handover-approval.mjs';

async function applySql(db, filePath) {
  let buf = '', trigger = false;
  for (const line of (await fs.readFile(filePath, 'utf8')).split(/\r?\n/)) {
    const l = line.trim();
    if (!l || l.startsWith('--')) continue;
    buf += line + '\n';
    if (/^CREATE TRIGGER\b/i.test(l)) trigger = true;
    if (l.endsWith(';') && (!trigger || /\bEND;$/i.test(l))) {
      await db.prepare(buf).run(); buf = ''; trigger = false;
    }
  }
  assert.equal(buf, '');
}

test('D13: ordinary designated-client correction state and history on native D1', async t => {
  assert.equal(typeof handover.requestCustomerChanges, 'function',
    'the existing changes_requested state must have a client transition');
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'handover-corrections', modules: true, compatibilityDate: '2026-12-10',
      script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'handover-corrections');
  await applySql(DB, 'workers/application/optional-migrations/handover-approval/0001.sql');

  const now = 1_766_600_000_000;
  const studio = { studioId: 'studio-fixture', actorId: 'staff-fixture' };
  const customer = { actorId: 'client-fixture' };
  const v1 = '1'.repeat(64), v2 = '2'.repeat(64);
  const newProof = projectId => handover.submitDeliverableRevision(DB, {
    ...studio, projectId, designatedCustomerId: customer.actorId, contentDigest: v1,
  }, now);
  const request = (id, expectedVersion, expectedDigest, note, stamp) =>
    handover.requestCustomerChanges(DB, {
      deliverableId: id, ...customer, expectedVersion, expectedDigest, note,
    }, stamp);
  const row = id => DB.prepare('SELECT state,current_version,current_digest,approved_version,approved_digest,delivered_at FROM handover_deliverables WHERE id=?').bind(id).first();
  const history = async id => (await DB.prepare(
    'SELECT actor_id,actor_role,action,work_version,content_digest,note,recorded_at FROM handover_history WHERE deliverable_id=? ORDER BY recorded_at'
  ).bind(id).all()).results;

  await t.test('client requests a correction for the exact in-review version only once', async () => {
    const proof = await newProof('project-one');
    assert.equal(proof.ok, true);
    const result = await request(proof.id, 1, v1, 'Please correct the event title.', now + 1);
    assert.deepEqual(result, { ok: true, status: 200, id: proof.id, state: 'changes_requested',
      version: 1, digest: v1, requestedAt: now + 1 });
    assert.deepEqual(await row(proof.id), {
      state: 'changes_requested', current_version: 1, current_digest: v1,
      approved_version: null, approved_digest: null, delivered_at: null,
    });
    const events = await history(proof.id);
    assert.deepEqual(events.map(e => e.action), ['submitted_revision', 'changes_requested']);
    assert.deepEqual(events[1], { actor_id: customer.actorId, actor_role: 'customer', action: 'changes_requested',
      work_version: 1, content_digest: v1, note: 'Please correct the event title.', recorded_at: now + 1 });
    const duplicate = await request(proof.id, 1, v1, 'Repeat request.', now + 2);
    assert.equal(duplicate.status, 409);
    assert.equal((await history(proof.id)).length, 2);
  });

  await t.test('revised work returns to review; old request and direct delivery cannot substitute for approval', async () => {
    const proof = await newProof('project-two');
    assert.equal((await request(proof.id, 1, v1, 'Please update the date.', now + 1)).ok, true);
    const deliver = (version, digest, stamp) => handover.deliverApprovedWork(DB, {
      ...studio, deliverableId: proof.id, expectedVersion: version, expectedDigest: digest,
    }, stamp);
    assert.equal((await deliver(1, v1, now + 2)).status, 409);
    const rev = await handover.submitDeliverableRevision(DB, {
      ...studio, deliverableId: proof.id, projectId: 'project-two', designatedCustomerId: customer.actorId,
      contentDigest: v2,
    }, now + 3);
    assert.equal(rev.version, 2);
    assert.equal((await row(proof.id)).state, 'draft_in_review');
    assert.equal((await request(proof.id, 1, v1, 'Old version.', now + 4)).status, 409);
    assert.equal((await deliver(2, v2, now + 5)).status, 409);
    const approved = await handover.recordCustomerApproval(DB, {
      deliverableId: proof.id, ...customer, expectedVersion: 2, expectedDigest: v2,
    }, now + 6);
    assert.equal(approved.ok, true);
    // Once approved/delivered, do not silently reinterpret correction policy.
    assert.equal((await request(proof.id, 2, v2, 'Additional change after approval.', now + 7)).status, 409);
    assert.equal((await row(proof.id)).state, 'approved');
    assert.equal((await deliver(2, v2, now + 8)).ok, true);
    assert.equal((await request(proof.id, 2, v2, 'Additional change after delivery.', now + 9)).status, 409);
    assert.equal((await row(proof.id)).state, 'delivered');
    assert.deepEqual((await history(proof.id)).map(e => [e.action,e.work_version]), [
      ['submitted_revision',1], ['changes_requested',1], ['submitted_revision',2], ['approved',2], ['delivered',2],
    ]);
  });

  await t.test('a failed history write rolls back the requested state and allows retry', async () => {
    const proof = await newProof('project-interruption');
    await DB.prepare(`CREATE TRIGGER test_handover_history_unavailable BEFORE INSERT ON handover_history
      WHEN NEW.action='changes_requested' BEGIN SELECT RAISE(ABORT,'fixture history unavailable'); END`).run();
    await assert.rejects(() => request(proof.id,1,v1,'Please adjust the title.',now+1), /fixture history unavailable/);
    assert.equal((await row(proof.id)).state,'draft_in_review');
    assert.equal((await history(proof.id)).length,1);
    await DB.prepare('DROP TRIGGER test_handover_history_unavailable').run();
    assert.equal((await request(proof.id,1,v1,'Please adjust the title.',now+2)).ok,true);
    assert.deepEqual((await history(proof.id)).map(e=>e.action),['submitted_revision','changes_requested']);
  });

  await t.test('competing correction submissions produce one state transition and one history receipt', async () => {
    const proof = await newProof('project-three');
    const a = 'Please edit the text.', b = 'Please adjust the heading.';
    const results = await Promise.all([request(proof.id,1,v1,a,now+1), request(proof.id,1,v1,b,now+2)]);
    assert.deepEqual(results.map(x => x.status).sort(), [200,409]);
    assert.equal((await row(proof.id)).state, 'changes_requested');
    const corrections = (await history(proof.id)).filter(e=>e.action==='changes_requested');
    assert.equal(corrections.length,1);
    assert.equal(corrections[0].note,results[0].ok?a:b);
  });
});
