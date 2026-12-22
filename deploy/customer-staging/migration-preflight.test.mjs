import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkMigrationPreflight } from './migration-preflight.mjs';

const source = fileURLToPath(new URL('../../', import.meta.url));
const migrations = 'workers/application/migrations';
const files = ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql'];

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'shubhavele-migration-preflight-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(source, 'wrangler.jsonc'), join(root, 'wrangler.jsonc'));
  cpSync(join(source, migrations), join(root, migrations), { recursive: true });
  return root;
}

function editConfig(root, edit) {
  const path = join(root, 'wrangler.jsonc');
  const config = JSON.parse(readFileSync(path, 'utf8'));
  edit(config);
  writeFileSync(path, JSON.stringify(config));
}

test('checks the exact TEST config and all four numbered migration bytes', () => {
  const receipt = checkMigrationPreflight(source);
  assert.equal(receipt.worker, 'shubhavele-customer-staging');
  assert.equal(receipt.database, 'shubhavele-customer-staging');
  assert.equal(receipt.uuidSuffix, '05cf0f9c');
  assert.deepEqual(receipt.migrations, files);
});

test('rejects a different Worker name and a different database UUID independently', (t) => {
  const wrongWorker = fixture(t);
  editConfig(wrongWorker, (config) => { config.name = 'shubhavele-other-worker'; });
  assert.throws(() => checkMigrationPreflight(wrongWorker), /Worker name/);
  const wrongDB = fixture(t);
  editConfig(wrongDB, (config) => { config.d1_databases[0].database_id = '00000000-0000-0000-0000-000000000001'; });
  assert.throws(() => checkMigrationPreflight(wrongDB), /reviewed TEST D1/);
});

test('rejects alternate DB bindings and alternate bookkeeping', (t) => {
  for (const edit of [
    (db) => db.push({ ...db[0], binding: 'ADDITIONAL' }),
    (db) => { db[0].migrations_table = 'other_ledger'; },
    (db) => { db[0].migrations_dir = 'studio-source/service/migrations'; },
  ]) {
    const root = fixture(t);
    editConfig(root, (config) => edit(config.d1_databases));
    assert.throws(() => checkMigrationPreflight(root), /reviewed TEST D1/);
  }
});

test('rejects route, domain, trigger, account and environment overrides', (t) => {
  for (const patch of [
    { route: 'example.invalid/*' },
    { routes: [{ pattern: 'example.invalid', custom_domain: true }] },
    { triggers: { crons: ['*/5 * * * *'] } },
    { account_id: 'synthetic-account-id' },
    { env: { other: {} } },
  ]) {
    const root = fixture(t);
    editConfig(root, (config) => Object.assign(config, patch));
    assert.throws(() => checkMigrationPreflight(root), /overrides are not allowed/);
  }
});

test('rejects production origin, live payments, credentials, or enabling previews', (t) => {
  for (const patch of [
    { APP_ENV: 'production' },
    { APP_ORIGIN: 'https://example.invalid' },
    { CASHFREE_MODE: 'production' },
    { CASHFREE_CLIENT_SECRET: 'synthetic-not-a-real-credential' },
    { PAYMENT_PRICE_PAISA: '100' },
  ]) {
    const root = fixture(t);
    editConfig(root, (config) => Object.assign(config.vars, patch));
    assert.throws(() => checkMigrationPreflight(root), (error) =>
      /sandbox mode/.test(error.message) && !error.message.includes('synthetic-not-a-real-credential'));
  }
  const preview = fixture(t);
  editConfig(preview, (config) => { config.preview_urls = true; });
  assert.throws(() => checkMigrationPreflight(preview), /preview URLs disabled/);
});

test('rejects even non-semantic changes to the pinned Wrangler file', (t) => {
  const root = fixture(t);
  appendFileSync(join(root, 'wrangler.jsonc'), '\n');
  assert.throws(() => checkMigrationPreflight(root), /config bytes differ/);
});

test('rejects missing, renamed, newly added, or edited migration files', (t) => {
  for (const edit of [
    (dir) => rmSync(join(dir, files[0])),
    (dir) => renameSync(join(dir, files[2]), join(dir, '0003_renamed.sql')),
    (dir) => writeFileSync(join(dir, '0005_unreviewed.sql'), '-- synthetic'),
  ]) {
    const root = fixture(t);
    edit(join(root, migrations));
    assert.throws(() => checkMigrationPreflight(root), /migration filenames/);
  }
  const root = fixture(t);
  appendFileSync(join(root, migrations, files[3]), '\n-- synthetic drift\n');
  assert.throws(() => checkMigrationPreflight(root), /checksum mismatch: 0004_publication.sql/);
});

test('rejects links instead of actual reviewed migration files', (t) => {
  const root = fixture(t);
  const target = join(root, migrations, files[1]);
  rmSync(target);
  symlinkSync(join(source, migrations, files[1]), target);
  assert.throws(() => checkMigrationPreflight(root), /must be a regular file, not a link/);
});
