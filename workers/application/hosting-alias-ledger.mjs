/**
 * Private dependency, NOT mounted into a Worker or checkout. Actor authorization
 * and verified site ownership belong upstream. None of these results grant them.
 * Receipts mean a name claim, never a payment, entitlement or publication.
 */
const token = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(value) && !/\s/.test(value);
const siteId = value => token(value) && value.length >= 16; // existing /i/ identifier shape
const slug = value => typeof value === 'string' && value.length >= 1 && value.length <= 63 &&
  !/[^a-z0-9-]/.test(value) && !value.startsWith('-') && !value.endsWith('-');
const reply = status => ({ status });
const firstPrimary = db => db.withSession('first-primary');

const POLICY_FIELDS = new Set(['namespace','version','syntax','retirement','rename','minLength','maxLength','reserved']);
function registeredPolicy(input) {
  if (!input || Object.keys(input).length !== POLICY_FIELDS.size ||
      !Object.keys(input).every(key => POLICY_FIELDS.has(key)) || !token(input.namespace) || !token(input.version) ||
      input.syntax !== 'lowercase-ascii-label' || input.retirement !== 'hold-no-reuse' ||
      !['disabled','redirect-to-current'].includes(input.rename) ||
      !Number.isInteger(input.minLength) || !Number.isInteger(input.maxLength) ||
      input.minLength < 1 || input.maxLength > 63 || input.minLength > input.maxLength ||
      !Array.isArray(input.reserved) || input.reserved.length > 1024 || !Array.from(input.reserved).every(slug)) return null;
  return { version: input.version, syntax: input.syntax, retirement: input.retirement,
    rename: input.rename, minLength: input.minLength, maxLength: input.maxLength,
    reserved: [...new Set(input.reserved)].sort() };
}

// Control-plane rehearsal only. No auto-provisioning on first request. Config
// drift or a different policy under the same namespace cannot override grants.
export async function configureAliasNamespace(db, input) {
  const policy = registeredPolicy(input);
  if (!policy) return reply('invalid-policy');
  const serialized = JSON.stringify(policy), s = firstPrimary(db);
  const [, result] = await s.batch([
    s.prepare('INSERT INTO rehearsal_alias_policy(namespace,policy_json) VALUES(?,?) ON CONFLICT(namespace) DO NOTHING')
      .bind(input.namespace, serialized),
    s.prepare('SELECT policy_json FROM rehearsal_alias_policy WHERE namespace=?').bind(input.namespace),
  ]);
  return reply(result.results[0]?.policy_json === serialized ? 'configured' : 'policy-conflict');
}

// One conditional write enforces policy, serial order, name uniqueness, and
// terminal retirement. SQLite unique constraints arbitrate competing writers.
const APPEND = `
INSERT INTO rehearsal_alias_event(namespace,site_id,revision,request_id,verb,slug)
SELECT ?1,?2,?3+1,?4,?5,?6
FROM rehearsal_alias_policy AS p
WHERE p.namespace=?1 AND json_extract(p.policy_json,'$.version')=?7
AND ((?5='claim' AND ?3=0 AND NOT EXISTS (
      SELECT 1 FROM rehearsal_alias_event WHERE namespace=?1 AND site_id=?2
  )) OR (?5 IN ('rename','retire') AND ?3>0 AND EXISTS (
      SELECT 1 FROM rehearsal_alias_event WHERE namespace=?1 AND site_id=?2
      AND revision=?3 AND verb<>'retire'
  ) AND (?5='retire' OR json_extract(p.policy_json,'$.rename')='redirect-to-current')))
AND (?5='retire' OR (
  length(?6) BETWEEN json_extract(p.policy_json,'$.minLength') AND json_extract(p.policy_json,'$.maxLength')
  AND NOT EXISTS (SELECT 1 FROM json_each(p.policy_json,'$.reserved') WHERE value=?6)
))
ON CONFLICT DO NOTHING`;

export async function changeAlias(db, input) {
  const { namespace, site, version, request, expectedRevision, verb } = input ?? {};
  if (!token(namespace) || !siteId(site) || !token(version) || !token(request) ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= Number.MAX_SAFE_INTEGER ||
      !['claim','rename','retire'].includes(verb) ||
      (verb==='claim') !== (expectedRevision===0) ||
      (verb==='retire' ? input.slug !== undefined : !slug(input.slug))) return reply('invalid');
  const name = verb === 'retire' ? null : input.slug, s = firstPrimary(db);
  const [, receipt] = await s.batch([
    s.prepare(APPEND).bind(namespace,site,expectedRevision,request,verb,name,version),
    s.prepare(`SELECT e.site_id,e.revision,e.verb,e.slug FROM rehearsal_alias_event e
      JOIN rehearsal_alias_policy p ON p.namespace=e.namespace
      WHERE e.namespace=? AND e.request_id=? AND json_extract(p.policy_json,'$.version')=?`)
      .bind(namespace,request,version),
  ]);
  // An exact replay returns its original acknowledged revision. An old receipt
  // does not certify that name is still canonical; resolveAlias reads current state.
  const row = receipt.results[0];
  return row && row.site_id===site && row.revision===expectedRevision+1 && row.verb===verb && row.slug===name
    ? { status:'recorded', revision:row.revision } : reply('not-applied');
}

export async function resolveAlias(db, namespace, name) {
  if (!token(namespace) || !slug(name)) return reply('unavailable');
  const row = await firstPrimary(db).prepare(`SELECT current.site_id,current.verb,current.slug
    FROM rehearsal_alias_event claimed JOIN rehearsal_alias_event current
      ON current.namespace=claimed.namespace AND current.site_id=claimed.site_id
    WHERE claimed.namespace=? AND claimed.slug=?
    ORDER BY current.revision DESC LIMIT 1`).bind(namespace,name).first();
  if (!row || row.verb==='retire') return reply('unavailable');
  return row.slug===name ? { status:'canonical', site:row.site_id }
    : { status:'redirect', slug:row.slug }; // fixed-namespace label only; never an external Location
}
