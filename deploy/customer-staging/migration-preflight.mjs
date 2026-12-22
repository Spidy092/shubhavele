// Local prerequisite only. Before any numbered migration, an authorized operator
// must still match the full database UUID and inspect the remote ledger/schema.
// Run: node deploy/customer-staging/migration-preflight.mjs
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const NAME = 'shubhavele-customer-staging';
const DATABASE_ID = 'f6a095a4-8893-42f4-9729-595305cf0f9c';
const MIGRATIONS = 'workers/application/migrations';
const REVIEWED_CONFIG_SHA256 = '828fe4a6771edeed6fc0f44c3c9f2c2c0c18c11b637ee4c9a9e9b5a48c56ce9e';
const EXPECTED_SQL = [
  ['0001_auth.sql', 'b69a7c33ee9887330fd5752b1ebf75fdb2a492b991a4d33bbb39246b6d0ddb57'],
  ['0002_invitations.sql', 'ccb50813ebcbcccb4a9a115df61d9160256fd846b0b553156b7fff70ececc213'],
  ['0003_payments.sql', '7678964f28fab804b094206acb993dae5cb5b90c9e4a4b8e7b911667014e6d70'],
  ['0004_publication.sql', 'b6310d6598637f16d0b5ddbdf7db7a03a6f4475cfb9e9e189b489f69f9df7530'],
];

function must(condition, publicMessage) {
  if (!condition) throw new Error(publicMessage);
}

function regularFile(root, relative) {
  const path = join(root, relative);
  must(lstatSync(path).isFile(), `${relative} must be a regular file, not a link.`);
  return readFileSync(path);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function checkMigrationPreflight(root) {
  const configBytes = regularFile(root, 'wrangler.jsonc');
  let config;
  try {
    config = JSON.parse(configBytes.toString('utf8'));
  } catch {
    // JSON parser messages may contain values from unintended fields.
    throw new Error('wrangler.jsonc must match the reviewed strict JSON file.');
  }
  must(config?.name === NAME, 'Worker name does not match the isolated TEST Worker.');
  must(isDeepStrictEqual(config.d1_databases, [{
    binding: 'DB',
    database_name: NAME,
    database_id: DATABASE_ID,
    migrations_dir: MIGRATIONS,
  }]), 'Expected exactly the reviewed TEST D1 binding, UUID, and migration directory.');
  must(!['account_id', 'route', 'routes', 'triggers', 'env'].some((key) => Object.hasOwn(config, key)),
    'Account, route/domain, trigger, or alternate-environment overrides are not allowed.');
  must(config.workers_dev === true && config.preview_urls === false,
    'The reviewed workers.dev-only configuration must keep preview URLs disabled.');
  must(isDeepStrictEqual(config.vars, {
    APP_ENV: 'staging',
    APP_ORIGIN: `https://${NAME}.bhaivatech.workers.dev`,
    CASHFREE_MODE: 'sandbox',
  }), 'Expected only the reviewed staging origin and sandbox mode; live, auth, provider, and price settings are not allowed.');
  must(sha256(configBytes) === REVIEWED_CONFIG_SHA256, 'Wrangler config bytes differ from the reviewed staging config.');

  let dir = root;
  for (const component of MIGRATIONS.split('/')) {
    dir = join(dir, component);
    must(lstatSync(dir).isDirectory(), 'The migration directory must not contain symlinks.');
  }
  const names = EXPECTED_SQL.map(([name]) => name);
  must(isDeepStrictEqual(readdirSync(dir).sort(), names), 'Expected exactly the four reviewed numbered migration filenames.');
  for (const [name, hash] of EXPECTED_SQL) {
    must(sha256(regularFile(dir, name)) === hash, `Migration checksum mismatch: ${name}.`);
  }
  return { worker: NAME, database: NAME, uuidSuffix: DATABASE_ID.slice(-8), migrations: names };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    must(process.argv.length === 2, 'This local preflight does not accept flags or remote targets.');
    const result = checkMigrationPreflight(fileURLToPath(new URL('../../', import.meta.url)));
    console.log(`PASS local TEST config: ${result.worker}; D1 ${result.database} (UUID ending ${result.uuidSuffix}).`);
    console.log(`Reviewed migrations: ${result.migrations.join(', ')}.`);
    console.log('No deployment or D1 connection. Verify the full UUID and remote migration ledger before any apply.');
  } catch (error) {
    console.error(`STOP: ${error.message}`);
    process.exitCode = 1;
  }
}
