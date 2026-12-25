import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import {
  addRsvpGuest,
  getRsvpSettings,
  listRsvpResponses,
  revokeRsvpGuest,
  submitGuestRsvp,
  updateRsvpSettings,
  withdrawGuestRsvp,
} from '../workers/application/rsvp.mjs';

async function setup(t) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'rsvp-test',
          modules: true,
          compatibilityDate: '2026-12-01',
          script: 'export default { fetch() { return new Response(); } }',
          d1Databases: ['DB'],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'rsvp-test');
  for (const name of (await fs.readdir('workers/application/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = (await fs.readFile('workers/application/migrations/' + name, 'utf8')).replace(/^\s*--.*$/gm, '');
    await DB.batch(sql.split(';').filter((s) => s.trim()).map((s) => DB.prepare(s)));
  }
  await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES('owner-a','Owner A','a@example.test',1,0,0),('owner-b','Owner B','b@example.test',1,0,0)").run();
  await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES('inv-a','owner-a','pub-a','naadu','{}',0,0),('inv-b','owner-b','pub-b','naadu','{}',0,0)").run();
  return { DB };
}

test('D07/D10 RSVP defaults off, enforces explicit enable/disable, consent, deadline, revocation, replay, concurrent capacity, and withdrawal', async (t) => {
  const { DB } = await setup(t);
  const T = 1_800_000_000_000;

  // Legacy invitation defaults to disabled (zero row required)
  const initial = await (await getRsvpSettings(DB, 'inv-a', 'owner-a')).json();
  assert.equal(initial.enabled, false);
  assert.equal(initial.version, 0);

  // Cross-owner isolation
  assert.equal((await getRsvpSettings(DB, 'inv-a', 'owner-b')).status, 404);
  assert.equal((await listRsvpResponses(DB, 'inv-a', 'owner-b')).status, 404);

  // Enabling without consentVersion is rejected (D10)
  assert.equal((await updateRsvpSettings(DB, 'inv-a', 'owner-a', { enabled: true, expectedVersion: 0 }, T)).status, 400);

  // Guest created while disabled cannot submit
  const g1 = await (await addRsvpGuest(DB, 'inv-a', 'owner-a', { displayName: 'Asha', maxPartySize: 2 }, T)).json();
  const g2 = await (await addRsvpGuest(DB, 'inv-a', 'owner-a', { displayName: 'Dev', maxPartySize: 2 }, T)).json();
  const g3 = await (await addRsvpGuest(DB, 'inv-a', 'owner-a', { displayName: 'Meera', maxPartySize: 2 }, T)).json();
  // Plaintext token must NOT exist in D1
  const storedDigest = await DB.prepare('SELECT token_digest FROM invitation_rsvp_guests WHERE id = ?').bind(g1.id).first();
  assert.notEqual(storedDigest.token_digest, g1.token);
  assert.equal(storedDigest.token_digest.length, 64);

  assert.equal((await submitGuestRsvp(DB, g1.token, { status: 'attending', partySize: 1, idempotencyKey: 'idem-disabled', consentVersion: 'rsvp-v1' }, T)).status, 409);

  // Enable RSVP with capacity = 3 and deadline = T + 10_000
  const enabled = await updateRsvpSettings(DB, 'inv-a', 'owner-a', {
    enabled: true,
    expectedVersion: 0,
    maxGuestsTotal: 3,
    deadlineAt: T + 10_000,
    consentVersion: 'rsvp-v1',
  }, T);
  assert.equal(enabled.status, 200);
  assert.equal((await enabled.json()).version, 1);

  // Wrong consent version rejected
  assert.equal((await submitGuestRsvp(DB, g1.token, { status: 'attending', partySize: 2, idempotencyKey: 'idem-bad-c', consentVersion: 'old-v0' }, T)).status, 409);

  // g1 attends with party 2 + idempotent duplicate replay does NOT double-count
  const r1 = await submitGuestRsvp(DB, g1.token, { status: 'attending', partySize: 2, idempotencyKey: 'idem-g1-01', consentVersion: 'rsvp-v1' }, T);
  assert.equal(r1.status, 201);
  const r1Dup = await submitGuestRsvp(DB, g1.token, { status: 'attending', partySize: 2, idempotencyKey: 'idem-g1-01', consentVersion: 'rsvp-v1' }, T);
  assert.equal(r1Dup.status, 200);
  assert.equal((await r1Dup.json()).replayed, true);

  // Concurrent race for the single remaining seat (g2 and g3 both request 1 seat): EXACTLY ONE wins!
  const [raceA, raceB] = await Promise.all([
    submitGuestRsvp(DB, g2.token, { status: 'attending', partySize: 1, idempotencyKey: 'idem-g2-01', consentVersion: 'rsvp-v1' }, T),
    submitGuestRsvp(DB, g3.token, { status: 'attending', partySize: 1, idempotencyKey: 'idem-g3-01', consentVersion: 'rsvp-v1' }, T),
  ]);
  assert.deepEqual([raceA.status, raceB.status].sort(), [201, 409]);

  // Owner sees private list with totalAttending = 3
  const list = await (await listRsvpResponses(DB, 'inv-a', 'owner-a')).json();
  assert.equal(list.totalAttending, 3);

  // D10 withdrawal frees the seat immediately
  const winnerToken = raceA.status === 201 ? g2.token : g3.token;
  const loserToken = raceA.status === 201 ? g3.token : g2.token;
  assert.equal((await withdrawGuestRsvp(DB, winnerToken, T + 100)).status, 200);
  assert.equal((await (await listRsvpResponses(DB, 'inv-a', 'owner-a')).json()).totalAttending, 2);

  // Deadline passed rejects submission
  assert.equal((await submitGuestRsvp(DB, loserToken, { status: 'attending', partySize: 1, idempotencyKey: 'idem-late-01', consentVersion: 'rsvp-v1' }, T + 10_001)).status, 409);

  // Before deadline, loser can take freed seat; then revoke stops further writes
  assert.equal((await submitGuestRsvp(DB, loserToken, { status: 'attending', partySize: 1, idempotencyKey: 'idem-ok-01', consentVersion: 'rsvp-v1' }, T + 500)).status, 201);
  assert.equal((await revokeRsvpGuest(DB, 'inv-a', 'owner-a', g3.id, T + 600)).status, 200);
  assert.equal((await submitGuestRsvp(DB, g3.token, { status: 'declined', partySize: 0, idempotencyKey: 'idem-rev-01', consentVersion: 'rsvp-v1' }, T + 700)).status, 403);

  // Owner disables RSVP -> stale submission rejected immediately
  assert.equal((await updateRsvpSettings(DB, 'inv-a', 'owner-a', { enabled: false, expectedVersion: 1 }, T + 800)).status, 200);
  assert.equal((await submitGuestRsvp(DB, g1.token, { status: 'declined', partySize: 0, idempotencyKey: 'idem-stale-01', consentVersion: 'rsvp-v1' }, T + 900)).status, 409);
});
