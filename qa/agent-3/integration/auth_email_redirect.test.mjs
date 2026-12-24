#!/usr/bin/env node
/**
 * Agent 3: Regression test for commit 42bc685 (workers/application/auth-email.mjs).
 * Verifies redirect: 'manual' is sent and 3xx responses fail closed as 'dead'
 * without forwarding credentials or leaving encrypted payloads behind.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const { enqueueAuthEmail, processAuthEmail } = await import(`${INT_ROOT}/workers/application/auth-email.mjs`);
const schema = readFileSync(resolve(INT_ROOT, 'workers/application/migrations/0001_auth.sql'), 'utf8');

for (const status of [301, 302, 307, 308]) {
  test(`auth-email passes redirect:'manual' and treats HTTP ${status} as dead without retry`, async () => {
    const sqlite = new DatabaseSync(':memory:');
    try {
      sqlite.exec(schema);
      const start = Date.UTC(2030, 0, 1, 10);
      const env = {
        APP_ORIGIN: 'https://example.invalid',
        AUTH_FROM: 'noreply@example.invalid',
        AUTH_EMAIL_OUTBOX_KEY: 'synthetic-agent3-outbox-key-not-for-production',
        RESEND_API_KEY: 'synthetic-test-only',
        DB: {
          prepare(sql) {
            const st = sqlite.prepare(sql);
            return {
              bind(...vals) {
                return { run: () => st.run(...vals), first: () => st.get(...vals) ?? null };
              },
            };
          },
        },
      };
      const id = await enqueueAuthEmail(
        env,
        'verify',
        { user: { email: 'guest@example.invalid' }, url: env.APP_ORIGIN + '/api/auth/verify-email?token=synthetic' },
        start,
      );
      let calls = 0;
      const fetcher = async (_url, init) => {
        calls++;
        assert.equal(init.redirect, 'manual', 'Must never follow redirects with Resend Authorization header');
        return new Response(null, { status, headers: { Location: 'https://evil.example.invalid/steal' } });
      };
      const result = await processAuthEmail(env, id, { now: start, fetcher });
      const row = sqlite.prepare('SELECT state, attempts, ciphertext, iv, error_code FROM auth_email_outbox WHERE id=?').get(id);
      assert.equal(result, 'dead');
      assert.equal(calls, 1);
      assert.equal(row.state, 'dead');
      assert.equal(row.attempts, 1);
      assert.equal(row.ciphertext, null);
      assert.equal(row.iv, null);
      assert.equal(row.error_code, `provider_http_${status}`);
      assert.equal(await processAuthEmail(env, id, { now: start + 60_000, fetcher }), 'not_claimed');
      assert.equal(calls, 1);
    } finally {
      sqlite.close();
    }
  });
}
