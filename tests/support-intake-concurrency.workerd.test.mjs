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

// Hold the two real D1 read results before either can submit its transaction.
// This exposes the pre-read race deterministically without faking writes.
function simultaneousReads(db, predicate) {
  let seen = 0;
  let wrapped = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  return {
    prepare(sql) {
      const prepared = db.prepare(sql);
      if (!predicate(sql) || wrapped >= 2) return prepared;
      wrapped += 1;
      return {
        bind(...args) {
          const bound = prepared.bind(...args);
          return {
            async first() {
              const row = await bound.first();
              if (++seen === 2) release();
              await gate;
              return row;
            },
          };
        },
      };
    },
    batch: (stmts) => db.batch(stmts),
  };
}

test('exact support receipt replay, conflicting payload, scope and no commercial authority', async t => {
  const db = await fixture(t);
  const created = await submitSupportRequest(db, input(), 1000);
  assert.equal(created.status, 201);
  assert.equal(created.request.routingQueue, 'custom_builds');
  assert.equal(created.request.authorizesCharge, false);
  assert.equal(created.request.guaranteesDeadline, false);
  const retry = await submitSupportRequest(db, input({
    message: '  A fictional support request.  ', subject: ' Custom invitation inquiry ',
  }), 1001);
  assert.equal(retry.status, 200);
  assert.equal(retry.replayed, true);
  assert.deepEqual(retry.request, created.request);

  for (const override of [
    { category: 'platform_technical' }, { subject: 'Different subject' },
    { message: 'Different request text.' }, { relatedSiteId: 'another-site' },
    { relatedStudioId: null },
  ]) {
    const conflict = await submitSupportRequest(db, input(override), 1002);
    assert.deepEqual(conflict, { ok: false, status: 409, error: 'request_key_conflict' });
  }
  const separate = await submitSupportRequest(db, input({ requesterId: 'another-customer' }), 1003);
  assert.equal(separate.status, 201);
  assert.notEqual(separate.request.id, created.request.id);
  assert.equal((await getOwnSupportRequest(db, {
    requesterId: 'another-customer', requestId: created.request.id,
  })).status, 404);
  assert.equal((await events(db, created.request.id)).length, 1);
  assert.equal((await events(db, separate.request.id)).length, 1);

  for (const override of [
    { category: '__proto__' }, { category: 'toString' },
    { requesterId: 123 }, { relatedSiteId: ['fixture-site'] },
  ]) {
    assert.equal((await submitSupportRequest(db, input({ clientRequestId: 'bad', ...override }), 1004)).status, 400);
  }
});

test('concurrent intake retries produce one request and one submitted event', async t => {
  const db = await fixture(t);
  // Both real D1 transactions contend for the same composite key.
  const pair = await Promise.all([submitSupportRequest(db, input(), 2000),
    submitSupportRequest(db, input(), 2001)]);
  assert.deepEqual(pair.map(x => x.status).sort(), [200, 201]);
  assert.equal(pair[0].request.id, pair[1].request.id);
  assert.equal((await events(db, pair[0].request.id)).length, 1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM support_intake_requests').first()).n, 1);

  const conflicts = await Promise.all([
    submitSupportRequest(db, input({ clientRequestId: 'competing', subject: 'First inquiry' }), 2002),
    submitSupportRequest(db, input({ clientRequestId: 'competing', subject: 'Second inquiry' }), 2002),
  ]);
  assert.deepEqual(conflicts.map(x => x.status).sort(), [201, 409]);
  const winner = conflicts.find(x => x.ok).request;
  assert.equal((await events(db, winner.id)).length, 1);
});

test('competing transitions on one predecessor cannot create false audit events', async t => {
  const db = await fixture(t);
  const { request } = await submitSupportRequest(db, input(), 3000);
  const id = request.id;
  const racingDb = simultaneousReads(db, sql => sql === 'SELECT * FROM support_intake_requests WHERE id = ?');
  const pair = await Promise.all([
    transitionSupportRequest(racingDb, {
      requestId: id, actorId: 'ops-1', nextState: 'acknowledged', note: 'first',
    }, 3001),
    transitionSupportRequest(racingDb, {
      requestId: id, actorId: 'ops-2', nextState: 'routed', note: 'second',
    }, 3001),
  ]);
  assert.deepEqual(pair.map(x => x.status).sort(), [200, 409]);
  const audit = await events(db, id);
  assert.equal(audit.length, 2);
  const winner = pair.find(x => x.ok).request;
  assert.equal(audit[1].previous_state, 'submitted');
  assert.equal(audit[1].next_state, winner.state);
  assert.equal(audit[1].actor_id, winner.state === 'acknowledged' ? 'ops-1' : 'ops-2');
  assert.equal((await getOwnSupportRequest(db, { requesterId: 'fixture-customer', requestId: id })).request.state, winner.state);

  assert.equal((await transitionSupportRequest(db, {
    requestId: id, actorId: 'ops-3', nextState: 'closed', note: 'Resolved',
  }, 3002)).status, 200);
  const closed = (await getOwnSupportRequest(db, { requesterId: 'fixture-customer', requestId: id })).request;
  assert.equal(closed.state, 'closed');
  assert.equal(closed.closedAt, 3002);
  assert.equal(closed.resolutionNote, 'Resolved');
  assert.equal((await transitionSupportRequest(db, { requestId: id, actorId: 'ops-3', nextState: 'routed' }, 3003)).status, 409);
  assert.equal((await events(db, id)).length, 3);
  await assert.rejects(() => db.prepare('DELETE FROM support_intake_events').run(), /append-only/);
});

test('failed audit insert or failed state write rolls back the entire batch', async t => {
  const db = await fixture(t);
  await db.prepare(`CREATE TRIGGER fixture_event_failure BEFORE INSERT ON support_intake_events
    BEGIN SELECT RAISE(ABORT, 'fixture audit outage'); END;`).run();
  await assert.rejects(() => submitSupportRequest(db, input(), 4000), /fixture audit outage/);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM support_intake_requests').first()).n, 0);
  await db.prepare('DROP TRIGGER fixture_event_failure').run();
  const { request } = await submitSupportRequest(db, input(), 4001);
  const transition = {requestId: request.id, actorId: 'fixture-operator', nextState: 'routed'};
  await db.prepare(`CREATE TRIGGER fixture_state_failure BEFORE UPDATE ON support_intake_requests
    BEGIN SELECT RAISE(ABORT, 'fixture state outage'); END;`).run();
  await assert.rejects(() => transitionSupportRequest(db, transition, 4002), /fixture state outage/);
  assert.equal((await events(db, request.id)).length, 1);
  assert.equal((await getOwnSupportRequest(db, {
    requesterId: 'fixture-customer', requestId: request.id,
  })).request.state, 'submitted');
  await db.prepare('DROP TRIGGER fixture_state_failure').run();
  await db.prepare(`CREATE TRIGGER fixture_event_failure BEFORE INSERT ON support_intake_events
    BEGIN SELECT RAISE(ABORT, 'fixture audit outage'); END;`).run();
  await assert.rejects(() => transitionSupportRequest(db, transition, 4003), /fixture audit outage/);
  assert.equal((await events(db, request.id)).length, 1);
  assert.equal((await getOwnSupportRequest(db, {
    requesterId: 'fixture-customer', requestId: request.id,
  })).request.state, 'submitted');
  await db.prepare('DROP TRIGGER fixture_event_failure').run();
  assert.equal((await transitionSupportRequest(db, transition, 4004)).status, 200);
  assert.equal((await events(db, request.id)).length, 2);
});

