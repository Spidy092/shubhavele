import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const NOW = 1766600000000;
const base = new URL('../workers/application/optional-migrations/studio-trials/0001.sql', import.meta.url);
const addition = new URL('../workers/application/optional-migrations/studio-trials/0002_trial_policy_snapshot.sql', import.meta.url);

async function fixture(t) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'trial-policy-persistence', modules: true, compatibilityDate: '2026-12-10',
      script: 'export default { fetch() { return new Response(); } }', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'trial-policy-persistence');
  const original = await fs.readFile(base, 'utf8');
  for (const statement of original.replace(/^\s*--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
  // Fictional historical rows only. No request submission, approval, activation,
  // role, identity, settings write or payment operation is called.
  await db.prepare(`INSERT INTO studio_trial_requests
      (id, applicant_id, studio_name, email_verified_at_request, state,
       trial_duration_days,trial_storage_limit_mb,trial_seat_limit,created_at,updated_at)
      VALUES ('legacy','fixture','Fictional',1,'pending_review',7,1000,1,?,?)`).bind(NOW,NOW).run();
  await db.prepare(`INSERT INTO studio_trial_requests
      (id,applicant_id,studio_name,email_verified_at_request,state,created_at,updated_at)
      VALUES ('new','fixture','Fictional',1,'pending_review',?,?)`).bind(NOW,NOW).run();
  await db.prepare(`INSERT INTO studio_trial_requests
      (id,applicant_id,studio_name,email_verified_at_request,state,created_at,updated_at,reviewed_at,
       trial_duration_days,trial_storage_limit_mb,trial_seat_limit,trial_started_at,trial_expires_at)
      VALUES ('historical','fixture','Fictional',1,'trial_expired',?,?,?,7,1000,1,?,?)`)
    .bind(NOW,NOW+1,NOW+1,NOW+1,NOW+1+7*86400000).run();
  const before = (await db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results;
  const extra = await fs.readFile(addition, 'utf8');
  // Each blank-line delimited migration block is one SQL statement, including trigger bodies.
  for (const statement of extra.replace(/^--.*$/gm, '').split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
  return {db,before};
}

const fields = ['enabled','duration','storage','photo','seat','project'];
function row(overrides={}) {
  return {
    request_id:'new',observed_at:NOW+1,enabled:1,duration_days:7,
    storage_bytes:1000000001,photo_limit:100,seat_limit:1,project_limit:1,
    ...Object.fromEntries(fields.flatMap((field,i)=>[
      [field+'_revision',i+2],[field+'_recorded_at',NOW-i]
    ])), ...overrides,
  };
}
const insert = (db, value, mode='') => {
  const keys = Object.keys(value);
  return db.prepare(`INSERT ${mode} INTO studio_trial_policy_snapshots (${keys.join(',')})
    VALUES (${keys.map(()=>'?').join(',')})`).bind(...Object.values(value)).run();
};
const snapshots = async db => (await db.prepare('SELECT * FROM studio_trial_policy_snapshots ORDER BY request_id').all()).results;
const requests = async db => (await db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results;

test('additive snapshot retains exact bytes and six independent revisions without changing legacy requests', async t => {
  const {db,before}=await fixture(t);
  assert.deepEqual(await snapshots(db),[]);
  assert.deepEqual(await requests(db),before);
  const pinned=row();
  await insert(db,pinned);
  assert.deepEqual(await snapshots(db),[pinned]);
  assert.deepEqual(await requests(db),before);
  assert.equal((await db.prepare("SELECT * FROM studio_trial_policy_snapshots WHERE request_id='legacy'").first()),null);
  assert.equal((await db.prepare("SELECT * FROM studio_trial_policy_snapshots WHERE request_id='historical'").first()),null);
});

test('disabled, incomplete, nonrepresentable, out-of-limit and malformed versions cannot be pinned', async t => {
  const {db,before}=await fixture(t);
  for (const override of [
    {enabled:0},{duration_days:91},{duration_days:1.5},{duration_days:null},
    {storage_bytes:107374182401},{storage_bytes:0},{storage_bytes:null},
    {photo_limit:null},{seat_limit:0},{project_limit:1.25},
    {observed_at:8640000000000001},{enabled_revision:0},{storage_revision:9007199254740992},
    {photo_revision:null},{seat_recorded_at:NOW+2},{project_recorded_at:-1},
  ]) {
    await assert.rejects(insert(db,row(override)), /constraint/i, JSON.stringify(override));
  }
  assert.deepEqual(await snapshots(db),[]);
  assert.deepEqual(await requests(db),before);
});

test('request chronology and exact request association are required; snapshot cannot overwrite prior pinned values', async t => {
  const {db,before}=await fixture(t);
  await assert.rejects(insert(db,row({request_id:'unknown'})),/chronology mismatch/);
  await assert.rejects(insert(db,row({observed_at:NOW-1})),/chronology mismatch/);
  await assert.rejects(insert(db,row({request_id:'historical',observed_at:NOW+2})),/chronology mismatch/);
  const pinned=row();
  await insert(db,pinned);
  await assert.rejects(insert(db,row({storage_bytes:1000000002})),/already recorded/);
  await assert.rejects(insert(db,row({storage_bytes:1000000002}),'OR REPLACE'),/already recorded/);
  await assert.rejects(db.prepare("UPDATE studio_trial_policy_snapshots SET storage_bytes=42 WHERE request_id='new'").run(),/immutable/);
  assert.deepEqual(await snapshots(db),[pinned]);
  assert.deepEqual(await requests(db),before);
});
