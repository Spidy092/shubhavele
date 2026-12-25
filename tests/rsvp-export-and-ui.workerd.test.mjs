import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import {
  csvCell,
  buildRsvpSummary,
  buildRsvpCsv,
  exportRsvpCsvResponse,
  renderRsvpOwnerDashboard,
} from '../workers/application/rsvp-export-and-ui.mjs';

async function applySql(db, filePath) {
  let buf = '';
  let inTrigger = false;
  for (const line of (await fs.readFile(filePath, 'utf8')).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line + '\n';
    if (/^CREATE TRIGGER\b/i.test(trimmed)) inTrigger = true;
    if (trimmed.endsWith(';') && (!inTrigger || /\bEND;$/i.test(trimmed))) {
      await db.prepare(buf).run();
      buf = '';
      inTrigger = false;
    }
  }
  assert.equal(buf, '');
}

test('D07 csvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(csvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(csvCell('+cmd|calc'), `"'+cmd|calc"`);
  assert.equal(csvCell('-10+20'), `"'-10+20"`);
  assert.equal(csvCell('@IMPORTXML'), `"'@IMPORTXML"`);
  assert.equal(csvCell('Normal "quoted" text'), `"Normal ""quoted"" text"`);
});

test('D07 summary, owner-only CSV export, and accessible dashboard on native D1', async (t) => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'rsvp-ui', modules: true, compatibilityDate: '2026-12-10', script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'rsvp-ui');
  for (const p of ['0001_auth', '0002_invitations', '0003_payments', '0004_publication']) {
    await applySql(DB, `workers/application/migrations/${p}.sql`);
  }
  await applySql(DB, 'workers/application/optional-migrations/rsvp/0001.sql');

  const now = 1_766_600_000_000;
  const siteId = crypto.randomUUID();
  const publicId = crypto.randomUUID();
  const revId = crypto.randomUUID();
  const ownerId = 'owner-1';
  const otherId = 'other-2';
  const sessionId = 'sess-owner-1';

  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind(ownerId, 'Owner One', 'owner1@example.invalid', now, now).run();
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind(otherId, 'Other Two', 'other2@example.invalid', now, now).run();
  await DB.prepare('INSERT INTO session(id,token,userId,expiresAt,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind(sessionId, 'tok-owner-1', ownerId, now + 3_600_000, now, now).run();
  await DB.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)')
    .bind(siteId, ownerId, publicId, 'naadu', '{}', now, now).run();
  await DB.prepare('INSERT INTO revisions VALUES(?,?,1,?,?)')
    .bind(revId, siteId, '{}', now).run();
  await DB.prepare('INSERT INTO rsvp_site_scopes VALUES(?,1,?,?)')
    .bind(siteId, revId, ownerId).run();

  // Default-off empty summary renders clean accessible disclosure
  const emptySummary = await buildRsvpSummary(DB, siteId, 1, now);
  assert.equal(emptySummary.anyEnabled, false);
  const emptyHtml = renderRsvpOwnerDashboard(emptySummary);
  assert.ok(emptyHtml.includes('Disabled by default'));
  assert.ok(emptyHtml.includes('Skip to main content'));
  assert.ok(emptyHtml.includes('Retention duration is currently unset'));

  // Seed one event, two households (one attending with formula-like answer, one pending)
  await DB.prepare(
    'INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,capacity,details_json,questions_json,recorded_ms) VALUES(?,1,?,?,?,?,?,?,?,?,?)'
  ).bind(
    siteId, revId, 'muhurtha', 1, 1, now + 86_400_000, 10, '{}',
    JSON.stringify([{ id: 'meal', label: 'Meal', type: 'choice', options: ['Veg', 'Other'] }]),
    now
  ).run();
  const digestA = 'a'.repeat(64);
  const digestB = 'b'.repeat(64);
  await DB.prepare(
    'INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,1,?,?,1,?)'
  ).bind(siteId, revId, 'hh-a', 'Rao Family', digestA, now + 86_400_000).run();
  await DB.prepare(
    'INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,1,?,?,1,?)'
  ).bind(siteId, revId, 'hh-b', 'Desai Family', digestB, now + 86_400_000).run();
  await DB.prepare(
    'INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,2,?)'
  ).bind(siteId, 'hh-a', 'muhurtha', JSON.stringify([{ id: 'm1', name: 'Asha' }]), now).run();
  await DB.prepare(
    'INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,1,?)'
  ).bind(siteId, 'hh-b', 'muhurtha', JSON.stringify([{ id: 'm2', name: 'Kiran' }]), now).run();
  await DB.prepare(
    'INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount,recorded_ms) VALUES(?,1,?,?,1,1,1,?,?,?,?,?,?,2,?)'
  ).bind(
    siteId, 'hh-a', 'muhurtha', 'req-1', 'c'.repeat(64), 'attending',
    JSON.stringify(['Asha']), JSON.stringify(['=HYPERLINK("http://bad")']),
    JSON.stringify({ meal: 'Veg' }), now
  ).run();

  const summary = await buildRsvpSummary(DB, siteId, 1, now);
  assert.equal(summary.anyEnabled, true);
  assert.equal(summary.events[0].counts.attendingHouseholds, 1);
  assert.equal(summary.events[0].counts.pendingHouseholds, 1);
  assert.equal(summary.events[0].counts.confirmedHeadcount, 2);
  assert.equal(summary.events[0].remainingCapacity, 8);
  assert.ok(!JSON.stringify(summary).includes(digestA), 'must never expose capability token digest');

  const csv = buildRsvpCsv(summary);
  assert.ok(csv.includes('Rao Family'));
  assert.ok(csv.includes('Desai Family'));
  assert.ok(csv.includes('=HYPERLINK') && csv.includes(`"'=HYPERLINK`), 'formula prefix must be neutralized');

  // Cross-account export denied
  const denied = await exportRsvpCsvResponse({ DB }, { siteId, generation: 1, ownerId: otherId, sessionId, now });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

  // Owner export succeeds with private no-store headers
  const okResp = await exportRsvpCsvResponse({ DB }, { siteId, generation: 1, ownerId, sessionId, now });
  assert.equal(okResp.status, 200);
  assert.equal(okResp.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.ok(okResp.headers.get('cache-control').includes('private, no-store'));
  assert.equal(okResp.headers.get('x-content-type-options'), 'nosniff');
  assert.ok((await okResp.text()).includes('Rao Family'));

  const html = renderRsvpOwnerDashboard(summary, { exportHref: '/api/rsvp/owner/export' });
  assert.ok(html.includes('Enabled (opt-in)'));
  assert.ok(html.includes('Download private CSV export'));
  assert.ok(html.includes('prefers-reduced-motion'));
  assert.ok(!html.includes(digestA));
});
