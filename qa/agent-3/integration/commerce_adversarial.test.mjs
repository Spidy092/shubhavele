#!/usr/bin/env node
/**
 * Agent 3: Independent adversarial verification of workers/application/commerce.mjs
 * and public/app/commerce.js against the integration worktree.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const commerce = await import(`${INT_ROOT}/workers/application/commerce.mjs`);

function makeD1(db) {
  const wrap = (sql, params = []) => ({
    bind(...next) { return wrap(sql, next); },
    async first() { return db.prepare(sql).get(...params) ?? null; },
    async all() { return { results: db.prepare(sql).all(...params) }; },
    async run() {
      const info = db.prepare(sql).run(...params);
      return { meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  return {
    prepare: (sql) => wrap(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) {
        if (s.all && /SELECT/i.test(s._sql ?? '')) out.push(await s.all());
        else out.push(await s.run());
      }
      return out;
    },
  };
}

function makeSimpleD1(db) {
  function stmt(sql, params = []) {
    return {
      _sql: sql,
      bind(...next) { return stmt(sql, next); },
      async first() { return db.prepare(sql).get(...params) ?? null; },
      async all() { return { results: db.prepare(sql).all(...params) }; },
      async run() {
        const info = db.prepare(sql).run(...params);
        return { meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }
  return {
    prepare: (sql) => stmt(sql),
    async batch(stmts) {
      const out = [];
      db.exec('BEGIN');
      try {
        for (const s of stmts) {
          if (/^\s*(SELECT|WITH)/i.test(s._sql)) out.push(await s.all());
          else out.push(await s.run());
        }
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

function createAppDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const name of [
    '0001_auth.sql',
    '0002_invitations.sql',
    '0003_payments.sql',
    '0004_publication.sql',
    '0005_hosting.sql',
    '0006_commerce.sql',
  ]) {
    db.exec(readFileSync(resolve(INT_ROOT, 'workers/application/migrations', name), 'utf8'));
  }
  db.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,?,?,?)')
    .run('u-verified', 'Verified User', 'v@example.invalid', 1, 1000, 1000);
  db.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,?,?,?)')
    .run('u-unverified', 'Unverified User', 'u@example.invalid', 0, 1000, 1000);
  return { db, d1: makeSimpleD1(db) };
}

test('production origins strictly reject TEST_COMMERCE even when flag is enabled', () => {
  assert.equal(commerce.enabled({
    TEST_COMMERCE: 'enabled',
    APP_ENV: 'production',
    AUTH_LOCAL_DEV: 'true',
    APP_ORIGIN: 'https://shubhavele.life',
  }), false);
  assert.equal(commerce.enabled({
    TEST_COMMERCE: 'enabled',
    APP_ENV: 'development',
    AUTH_LOCAL_DEV: 'true',
    APP_ORIGIN: 'https://shubhavele.life',
  }), false);
  assert.equal(commerce.enabled({
    TEST_COMMERCE: 'enabled',
    APP_ENV: 'development',
    AUTH_LOCAL_DEV: 'true',
    APP_ORIGIN: 'https://shubhavele-customer-staging.bhaivatech.workers.dev',
  }), false);
  assert.equal(commerce.enabled({
    TEST_COMMERCE: 'enabled',
    APP_ENV: 'development',
    AUTH_LOCAL_DEV: 'true',
    APP_ORIGIN: 'http://127.0.0.1:8787',
  }), true);
});

test('maker-checker blocks both drafter and submitter from self-approving an offer', async () => {
  const { d1 } = createAppDb();
  const t0 = 1_700_000_000_000;
  await commerce.apply(d1, 'op-author', {
    action: 'draft', target: 'test-offer-v1', expected: 0, reason: 'initial test offer',
    amountPaisa: 49900, days: 180, subscriptionDays: 30,
  }, t0);
  await commerce.apply(d1, 'op-submitter', {
    action: 'submit', target: 'test-offer-v1', expected: 1, reason: 'submit for review',
  }, t0 + 10);

  await assert.rejects(
    () => commerce.apply(d1, 'op-author', { action: 'approve', target: 'test-offer-v1', expected: 2, reason: 'self approve author' }, t0 + 20),
    (err) => err.status === 403 && err.message === 'independent_review_required',
  );
  await assert.rejects(
    () => commerce.apply(d1, 'op-submitter', { action: 'approve', target: 'test-offer-v1', expected: 2, reason: 'self approve submitter' }, t0 + 20),
    (err) => err.status === 403 && err.message === 'independent_review_required',
  );
  const approved = await commerce.apply(d1, 'op-reviewer', {
    action: 'approve', target: 'test-offer-v1', expected: 2, reason: 'independent check passed',
  }, t0 + 30);
  assert.equal(approved.sequence, 3);
});

test('subscribe rejects unverified account, duplicate reference, and suspended extension; preserves deadline', async () => {
  const { d1 } = createAppDb();
  const t0 = 1_700_000_000_000;
  await commerce.apply(d1, 'op-a', {
    action: 'draft', target: 'test-sub-v1', expected: 0, reason: 'sub offer',
    amountPaisa: 99900, days: 365, subscriptionDays: 30,
  }, t0);
  await commerce.apply(d1, 'op-a', { action: 'submit', target: 'test-sub-v1', expected: 1, reason: 'ready' }, t0 + 1);
  await commerce.apply(d1, 'op-b', { action: 'approve', target: 'test-sub-v1', expected: 2, reason: 'approved ok' }, t0 + 2);
  await commerce.apply(d1, 'op-b', { action: 'activate', target: 'test-sub-v1', expected: 3, reason: 'live local' }, t0 + 3);

  await assert.rejects(
    () => commerce.apply(d1, 'op-b', {
      action: 'subscribe', target: 'u-unverified', offer: 'test-sub-v1', reference: 'test-ref-unv', expected: 4, reason: 'should fail',
    }, t0 + 4),
    (err) => err.status === 409,
  );

  const sub = await commerce.apply(d1, 'op-b', {
    action: 'subscribe', target: 'u-verified', offer: 'test-sub-v1', reference: 'test-ref-001', expected: 4, reason: 'valid grant',
  }, t0 + 5);
  assert.equal(sub.sequence, 5);
  const originalUntil = sub.terms.until;

  // Duplicate reference must return 409 conflict
  await assert.rejects(
    () => commerce.apply(d1, 'op-b', {
      action: 'subscribe', target: 'u-verified', offer: 'test-sub-v1', reference: 'test-ref-001', expected: 5, reason: 'dup ref',
    }, t0 + 6),
    (err) => err.status === 409,
  );

  // Suspend keeps exact deadline and blocks extension
  const susp = await commerce.apply(d1, 'op-b', {
    action: 'suspend', target: 'u-verified', expected: 5, reason: 'hold',
  }, t0 + 7);
  assert.equal(susp.terms.until, originalUntil);
  await assert.rejects(
    () => commerce.apply(d1, 'op-b', {
      action: 'subscribe', target: 'u-verified', offer: 'test-sub-v1', reference: 'test-ref-002', expected: 6, reason: 'extend while suspended',
    }, t0 + 8),
    (err) => err.status === 409,
  );
  // Restore after expiry fails with 409
  await assert.rejects(
    () => commerce.apply(d1, 'op-b', {
      action: 'restore', target: 'u-verified', expected: 6, reason: 'too late',
    }, originalUntil + 1),
    (err) => err.status === 409,
  );
  // Restore before expiry succeeds and preserves deadline
  const rest = await commerce.apply(d1, 'op-b', {
    action: 'restore', target: 'u-verified', expected: 6, reason: 'hold cleared',
  }, t0 + 100);
  assert.equal(rest.terms.until, originalUntil);
});

test('public/app/commerce.js target summary lookup fails for prefixed account/site events (DEFECT REPRO)', () => {
  const src = readFileSync(resolve(INT_ROOT, 'public/app/commerce.js'), 'utf8');
  // commerce.mjs stores target as 'account:'+id or 'site:'+id for non-plan actions,
  // while commerce.js looks up exact equality against raw input value.
  assert.match(src, /row\.target === field\('target'\)\.value/, 'Expected exact target equality check in commerce.js');
});
