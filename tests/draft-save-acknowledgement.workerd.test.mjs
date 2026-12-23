import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createApp } from '../workers/application/index.mjs';

const origin = 'http://127.0.0.1:8787';
const fixtureOwner = { id: 'same-owner-fixture', email: 'owner@example.test', emailVerified: true };
const otherOwner = { id: 'different-owner-fixture', email: 'other@example.test', emailVerified: true };
const subjects = new Map([['tab=one', fixtureOwner], ['tab=two', fixtureOwner], ['tab=other', otherOwner]]);
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('each accepted save acknowledges its own committed draft even when another authorized save arrives first', { timeout: 30_000 }, async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: 'draft-ack-db', modules: true, compatibilityDate: '2026-12-01',
    script: 'export default { fetch() { throw new Error("No fetch in this fixture"); } }',
    d1Databases: ['DB'],
  }] }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'draft-ack-db');
  const migration = (await fs.readFile(new URL('../workers/application/migrations/0002_invitations.sql', import.meta.url), 'utf8')).replace(/^\s*--.*$/gm, '');
  await DB.batch(migration.split(';').map(sql => sql.trim()).filter(Boolean).map(sql => DB.prepare(sql)));
  const env = { DB, APP_ORIGIN: origin, APP_ENV: 'development' };
  const app = createApp({ getIdentity: async request => subjects.get(request.headers.get('Cookie')) });
  const call = (path, cookie, options = {}) => app.fetch(new Request(origin + path, {
    method: options.method ?? 'GET',
    headers: { Cookie: cookie, ...(options.body ? { Origin: origin, 'Content-Type': 'application/json' } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  }), env);
  const created = await call('/api/invitations', 'tab=one', { method: 'POST', body: { templateId: 'classic-ivory' } });
  assert.equal(created.status, 201, await created.clone().text());
  const draft = await created.json();
  const path = '/api/invitations/' + draft.id;
  const save = (tab, version, title) => call(path, tab, { method: 'PUT', body: { version, draft: { ...draft.draft, title, ignoredFixtureField: 'not in the normalized schema' } } });

  // Keep native D1 writes unchanged. Delay delivery of the first committed result
  // until the same owner's other tab has saved the next version.
  const committed = deferred(), continueFirst = deferred();
  const pause = perform => async () => {
    const result = await perform();
    committed.resolve();
    await continueFirst.promise;
    return result;
  };
  env.DB = {
    prepare(sql) {
      const statement = DB.prepare(sql);
      if (!/^UPDATE invitations SET draft=/.test(sql)) return statement;
      return { bind(...args) {
        const bound = statement.bind(...args);
        if (args.at(-1) !== draft.version || JSON.parse(args[0]).title !== 'Saved by the first tab') return bound;
        return { run: pause(() => bound.run()), first: pause(() => bound.first()) };
      } };
    },
  };

  const first = save('tab=one', draft.version, 'Saved by the first tab');
  let firstCommittedRow, secondRow;
  try {
    await Promise.race([committed.promise, first.then(async response => {
      assert.fail('First write returned before the interleave: ' + response.status + ' ' + await response.clone().text());
    })]);
    const visible = await (await call(path, 'tab=two')).json();
    assert.equal(visible.version, draft.version + 1);
    assert.equal(visible.draft.title, 'Saved by the first tab');
    assert.equal(Object.hasOwn(visible.draft, 'ignoredFixtureField'), false);
    firstCommittedRow = visible;
    const second = await save('tab=two', visible.version, 'Saved by the second tab');
    assert.equal(second.status, 200, await second.clone().text());
    secondRow = await second.json();
    assert.equal(secondRow.version, draft.version + 2);
    assert.equal(secondRow.draft.title, 'Saved by the second tab');
  } finally { continueFirst.resolve(); }

  const firstResponse = await first;
  assert.equal(firstResponse.status, 200, await firstResponse.clone().text());
  const firstRow = await firstResponse.json();
  assert.deepEqual(firstRow, firstCommittedRow, 'acknowledge the committed normalized D1 row for this save, not the next save');
  assert.deepEqual(await (await call(path, 'tab=one')).json(), secondRow);
  const stale = await save('tab=one', firstRow.version, 'Unmerged stale edit');
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { error: 'version_conflict', ...secondRow });
  const wrongOwner = await save('tab=other', secondRow.version, 'Unrelated owner');
  assert.equal(wrongOwner.status, 404);
  assert.deepEqual(await (await call(path, 'tab=two')).json(), secondRow);
});
