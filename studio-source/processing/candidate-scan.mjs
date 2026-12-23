// Private local orchestration. No route, image decoder, model or production processor.
// Adapter inputs and outputs are fictional opaque IDs; the caller owns manual access.
import { examineCandidateFence } from './processor-evidence.mjs';

const fixture = x => typeof x === 'string' && /^fixture-[a-z0-9-]+$/.test(x);
const list = x => Array.isArray(x) && Array.from(x).every(fixture) && new Set(x).size === x.length;
export const isSyntheticStamp = g => exactKeys(g,['purpose','permittedAdult','syntheticOnly','subject','notice','consentRevision','indexRevision','profile','scope','mode','generation']) &&
  exactKeys(g.scope,['workspace','project','event']) && g.purpose === 'event-private-discovery' && g.permittedAdult === true &&
  g.syntheticOnly === true && [g.subject, g.notice, g.consentRevision, g.indexRevision, g.profile,
    g.scope?.workspace, g.scope?.project, g.scope?.event].every(fixture) &&
  examineCandidateFence(g,g) === 'eligible-for-current-generation-check';
const same = (g, stamp) => examineCandidateFence(g,stamp) === 'eligible-for-current-generation-check' &&
  ['indexRevision','subject','notice','consentRevision','purpose','permittedAdult','syntheticOnly'].every(k => g[k] === stamp[k]);
const held = reason => ({state:'manual-only',reason});
const exactKeys = (o,keys) => o !== null && typeof o === 'object' && Object.keys(o).length===keys.length && keys.every(k => Object.hasOwn(o,k));

export const isSyntheticManifest = m => exactKeys(m,['assetIds','stamp']) && list(m.assetIds) && isSyntheticStamp(m.stamp);

/**
 * The trusted manifest is EXHAUSTIVE for the approved event snapshot. A missing
 * manifest, partial provider results, empty terminal page, or an ingest ack
 * alone cannot certify a search. Re-read authoritative rights and revision at
 * every asynchronous boundary. This returns internal candidates, NEVER rights.
 *
 * Data source contract: readGate() returns current committed scoped metadata;
 * readPage(cursor) enumerates every approved asset in the SAME immutable index
 * including non-candidates, and echoes its snapshot stamp. No raw input here.
 */
export async function collectSyntheticCandidates({ enabled=false, manifest, readGate, readPage }={}) {
  if (enabled !== true) return held('disabled'); // don't even inspect an index
  if (!isSyntheticManifest(manifest)) return held('unknown-manifest');
  const stamp=structuredClone(manifest.stamp), expected=new Set(manifest.assetIds);
  const current=async()=>{const value=await readGate();return isSyntheticStamp(value) && same(value,stamp);};
  const seen=new Set(), candidates=[], usedCursors=new Set();
  let cursor=null;
  try {
    while (true) {
      if (!(await current())) return held('consent-or-route-changed');
      const page=await readPage(cursor);
      if (!(await current())) return held('consent-or-route-changed');
      if (!exactKeys(page,['stamp','rows','next']) || !isSyntheticStamp(page.stamp) || !same(page.stamp,stamp) ||
          !Array.isArray(page.rows) || !(page.next === null || fixture(page.next))) return held('invalid-page');
      for (const row of page.rows) {
        if (!exactKeys(row,['asset','candidate']) || !expected.has(row.asset) || seen.has(row.asset) ||
            typeof row.candidate !== 'boolean') return held('invalid-coverage');
        seen.add(row.asset);
        if (row.candidate) candidates.push(row.asset);
      }
      if (page.next === null) break;
      // Every additional page must contribute unique authorized work; reject cycles.
      if (!page.rows.length || usedCursors.has(page.next) || seen.size === expected.size) return held('invalid-pagination');
      usedCursors.add(page.next); cursor=page.next;
    }
    if (seen.size !== expected.size) return held('incomplete-coverage');
    return {state:'candidate-review-only',stamp,examined:seen.size,candidateIds:candidates};
  } catch { return held('processor-unavailable'); } // includes gate-read error; expose no partial IDs
}
