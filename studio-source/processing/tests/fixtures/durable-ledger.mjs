// Synthetic SQLite reference only, not imported by the application or Workers.
// Callers stand in for authorized route control; no customer, model, provider,
// billing, search response, or release decision is implemented here.
import { DatabaseSync } from 'node:sqlite';
import { examineCandidateFence } from '../../processor-evidence.mjs';

const opaque = value => typeof value === 'string' && /^fixture-[a-z0-9-]+$/.test(value);
const modeOK = value => ['local','hybrid','cloud','disabled'].includes(value);
const count = n => Number.isSafeInteger(n) && n >= 0;
const gate = 'eligible-for-current-generation-check';
const scopeKey = scope => {
  const parts = [scope?.workspace,scope?.project,scope?.event];
  if (!parts.every(opaque)) throw new TypeError('Expected fixture scope IDs');
  return JSON.stringify(parts);
};
const keyFor = job => {
  const parts = [job?.sourceVersion,job?.operation,job?.profile];
  if (!parts.every(opaque)) throw new TypeError('Expected fixture job IDs');
  return [scopeKey(job.scope),JSON.stringify(parts)];
};

export function openFixtureLedger(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS routes(
      scope TEXT PRIMARY KEY, generation INTEGER NOT NULL, mode TEXT NOT NULL,
      profile TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS jobs(
      scope TEXT NOT NULL REFERENCES routes(scope), job_key TEXT NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 0, generation INTEGER, lease_until INTEGER,
      PRIMARY KEY (scope,job_key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS receipts(
      scope TEXT NOT NULL, job_key TEXT NOT NULL, generation INTEGER NOT NULL,
      attempt INTEGER NOT NULL, asset_ids TEXT NOT NULL,
      PRIMARY KEY(scope,job_key), FOREIGN KEY(scope,job_key) REFERENCES jobs(scope,job_key)
    ) STRICT;
  `);
  const row = (sql,...args) => db.prepare(sql).get(...args);
  const write = (sql,...args) => db.prepare(sql).run(...args).changes;
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const current = scope => {
    const route = row('SELECT mode,generation,profile FROM routes WHERE scope=?',scopeKey(scope));
    return route && { ...route,scope:{ ...scope } };
  };
  const receipt = (scope,jobKey) => row(
    'SELECT generation,attempt,asset_ids FROM receipts WHERE scope=? AND job_key=?',scope,jobKey
  );
  const view = value => value && ({
    generation:value.generation,attempt:value.attempt,assetIds:JSON.parse(value.asset_ids),
  });

  return {
    close: () => db.close(),
    current,
    // This is an already authorized fixture transition, not the production
    // proposal/rights/budget checks or a trigger to start work.
    initialize(scope,mode,profile) {
      if (!modeOK(mode) || !opaque(profile)) throw new TypeError('Expected fixture route');
      return write('INSERT INTO routes VALUES(?,0,?,?) ON CONFLICT DO NOTHING',scopeKey(scope),mode,profile)===1;
    },
    advance(scope,expectedGeneration,mode,profile) {
      if (!count(expectedGeneration) || !count(expectedGeneration+1) || !modeOK(mode) || !opaque(profile)) {
        throw new TypeError('Expected fixture route transition');
      }
      // Disabled is terminal in this fixture. No implicit re-enable or
      // rescheduling of suppressed work; that needs its own contract.
      return write("UPDATE routes SET generation=generation+1,mode=?,profile=? WHERE scope=? AND generation=? AND mode<>'disabled'",
        mode,profile,scopeKey(scope),expectedGeneration)===1;
    },
    enqueue(job,evidence) {
      const keys = keyFor(job);
      return atomic(() => {
        const state = examineCandidateFence(current(job.scope),evidence);
        if (state !== gate) return state;
        if (job.profile !== evidence.profile) return 'incompatible-profile';
        return write('INSERT INTO jobs(scope,job_key) VALUES(?,?) ON CONFLICT DO NOTHING',...keys)===1 ? 'queued' : 'existing';
      });
    },
    claim(job,evidence,now,ttl) {
      if (!count(now) || !count(ttl) || ttl===0 || !count(now+ttl)) throw new TypeError('Expected fixture lease clock');
      const keys = keyFor(job);
      return atomic(() => {
        const state = examineCandidateFence(current(job.scope),evidence);
        if (state !== gate || job.profile !== evidence.profile || receipt(...keys)) return undefined;
        return row(`UPDATE jobs SET attempt=attempt+1,generation=?,lease_until=?
          WHERE scope=? AND job_key=? AND (generation IS NULL OR generation<>? OR lease_until<=?)
          RETURNING attempt,generation,lease_until AS expiresAt`,
          evidence.generation,now+ttl,...keys,evidence.generation,now);
      });
    },
    complete(job,evidence,attempt,assetIds,now) {
      if (!Number.isSafeInteger(attempt) || attempt<1 || !count(now) ||
          !Array.isArray(assetIds) || !Array.from(assetIds).every(opaque) || new Set(assetIds).size!==assetIds.length) {
        throw new TypeError('Expected fixture completion');
      }
      const keys = keyFor(job);
      const encoded = JSON.stringify(assetIds);
      return atomic(() => {
        const state = examineCandidateFence(current(job.scope),evidence);
        if (state !== gate) return state;
        if (job.profile !== evidence.profile) return 'incompatible-profile';
        const prior = receipt(...keys);
        if (prior) return prior.generation===evidence.generation && prior.attempt===attempt &&
          prior.asset_ids===encoded ? 'replayed' : 'completion-conflict';
        const change = write(`INSERT INTO receipts(scope,job_key,generation,attempt,asset_ids)
          SELECT scope,job_key,generation,attempt,? FROM jobs WHERE scope=? AND job_key=?
          AND generation=? AND attempt=? AND lease_until>?`,
          encoded,...keys,evidence.generation,attempt,now);
        return change===1 ? 'recorded' : 'lease-lost';
      });
    },
    // Evidence only. An old durable receipt is never current after cutover;
    // neither a current receipt nor an audit receipt grants photo access.
    currentReceipt(job) {
      const [scope,jobKey] = keyFor(job);
      return view(row(`SELECT r.generation,r.attempt,r.asset_ids FROM receipts r
        JOIN routes active ON active.scope=r.scope AND active.generation=r.generation
        WHERE r.scope=? AND r.job_key=? AND active.mode<>'disabled' AND active.profile=?`,
        scope,jobKey,job.profile));
    },
    auditReceipt(job) { return view(receipt(...keyFor(job))); },
  };
}
