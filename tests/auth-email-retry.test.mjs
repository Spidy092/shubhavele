// Local-only regression: use the actual outbox, native SQLite, and a fake transport.
// No account credentials, external mail, or Cloudflare deployment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { enqueueAuthEmail, processAuthEmail } from '../workers/application/auth-email.mjs';

const schema = readFileSync(new URL('../workers/application/migrations/0001_auth.sql', import.meta.url), 'utf8');
const start = Date.UTC(2030, 0, 1, 10);
const second = 1000;

async function withOutbox(run) {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(schema);
    const env = {
      APP_ORIGIN: 'https://example.invalid', AUTH_FROM: 'fictional@example.invalid',
      AUTH_EMAIL_OUTBOX_KEY: 'fictional-local-only-outbox-key-not-for-production',
      RESEND_API_KEY: 'test-only',
      DB: {prepare(sql) { const statement = sqlite.prepare(sql);
        return {bind(...values) {return {
          run: () => statement.run(...values), first: () => statement.get(...values) ?? null,
        };}};
      }},
    };
    const id = await enqueueAuthEmail(env, 'verify', {user:{email:'guest@example.invalid'},url:env.APP_ORIGIN+'/api/auth/verify-email?token=fictional'}, start);
    const row = () => sqlite.prepare('SELECT * FROM auth_email_outbox WHERE id=?').get(id);
    await run({env,id,row});
  } finally { sqlite.close(); }
}

for (const [name, header, wait] of [
  ['delay-seconds', '120', 120],
  ['HTTP-date', new Date(start+120*second).toUTCString(), 120],
  ['RFC 850 date', 'Tuesday, 01-Jan-30 10:02:00 GMT', 120],
  ['asctime UTC', 'Tue Jan  1 10:02:00 2030', 120],
  ['elapsed HTTP-date', new Date(start-60*second).toUTCString(), 30],
  ['invalid header', 'not-a-date', 30],
  ['negative decimal is invalid', '-120', 30],
]) {
  test('verification mail respects '+name+' without retrying early', () => withOutbox(async ({env,id,row}) => {
    let calls = 0;
    const fetcher = async (_url, init) => {calls++;
      assert.equal(init.headers['idempotency-key'], 'shubhavele-auth/'+id);
      return calls === 1 ? new Response(null,{status:429,headers:{'Retry-After':header}}) : new Response(null,{status:200});
    };
    assert.equal(await processAuthEmail(env,id,{now:start,fetcher}), 'queued');
    assert.equal(row().next_attempt_at, start+wait*second);
    assert.equal(await processAuthEmail(env,id,{now:start+wait*second-1,fetcher}), 'not_claimed');
    assert.equal(calls, 1);
    assert.equal(await processAuthEmail(env,id,{now:start+wait*second,fetcher}), 'sent');
    assert.equal(calls,2); assert.equal(row().attempts,2); assert.equal(row().ciphertext,null);
  }));
}

for (const header of [new Date(start+3600*second).toUTCString(), 'Thursday, 01-Jan-60 10:02:00 GMT', '9'.repeat(320)]) {
  test('a provider wait beyond the token lifetime does not requeue ('+(header.startsWith('9')?'seconds':header.includes('-60')?'two-digit year':'date')+')', () => withOutbox(async ({env,id,row}) => {
    const fetcher = async () => new Response(null,{status:503,headers:{'Retry-After':header}});
    assert.equal(await processAuthEmail(env,id,{now:start,fetcher}), 'dead');
    assert.equal(row().state, 'dead'); assert.equal(row().attempts,1);
    assert.equal(row().ciphertext,null); assert.equal(row().iv,null);
    assert.equal(await processAuthEmail(env,id,{now:start+30*second,fetcher}), 'not_claimed');
  }));
}
