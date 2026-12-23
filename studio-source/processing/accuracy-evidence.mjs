// Score *fictional* labeled outcomes. No embedding or similarity function; no
// threshold, cohort acceptance gate, guest release, telemetry or media access.
const id = s => typeof s === 'string' && /^fixture-[a-z0-9-]+$/.test(s);
const unique = a => Array.isArray(a) && Array.from(a).every(id) && new Set(a).size === a.length;
const ratio = (n,d) => ({ numerator:n, denominator:d, value:d ? n/d : null });
const fresh = () => ({queries:0,expected:0,retrieved:0,correct:0,missed:0,incorrectCandidates:0,
  released:0,unauthorizedReleases:0,absent:0,absentWithCandidates:0,noMatch:0});
const summarize = x => ({...x,precision:ratio(x.correct,x.retrieved),recall:ratio(x.correct,x.expected),
  noMatchRate:ratio(x.noMatch,x.queries),falseReleaseRate:ratio(x.unauthorizedReleases,x.released)});

/** One row per fully observed query. Ground truth: eligible assets for this
 * subject. Authorized releases: independently permitted subset of that truth,
 * not inferred from any candidate list. Aborted/truncated runs are never scored
 * as completed no-matches. Their number is reported separately. */
export function evaluateSyntheticQueries(queries) {
  if (!Array.isArray(queries)) throw new TypeError('Expected labeled fixtures');
  const all=fresh(), cohorts=new Map(), keys=new Set(); let notEvaluated=0, heldReleaseCount=0;
  for (const q of queries) {
    if (!q || !id(q.query) || !id(q.cohort) || keys.has(q.query)) throw new TypeError('Invalid query evidence');
    keys.add(q.query);
    // A missing candidate response must not erase evidence of a real release.
    if (!unique(q.released) || !unique(q.expected) || !unique(q.permitted) ||
        q.permitted.some(x=>!q.expected.includes(x))) throw new TypeError('Invalid reference or release list');
    if (q.state === 'manual-only') {
      if (q.candidates !== undefined) throw new TypeError('Held query cannot have a candidate verdict');
      heldReleaseCount+=q.released.length;
      notEvaluated++; continue;
    }
    if (q.state !== 'candidate-review-only' || !unique(q.candidates)) throw new TypeError('Invalid candidate evidence');
    const truth=new Set(q.expected), permitted=new Set(q.permitted);
    const correct=q.candidates.filter(x=>truth.has(x)).length;
    const unauthorized=q.released.filter(x=>!permitted.has(x)).length;
    if (!cohorts.has(q.cohort)) cohorts.set(q.cohort,fresh());
    for (const t of [all,cohorts.get(q.cohort)]) {
      t.queries++; t.expected+=truth.size; t.retrieved+=q.candidates.length; t.correct+=correct;
      t.missed+=truth.size-correct; t.incorrectCandidates+=q.candidates.length-correct;
      t.released+=q.released.length; t.unauthorizedReleases+=unauthorized;
      if (!truth.size) { t.absent++; if (q.candidates.length) t.absentWithCandidates++; }
      if (!q.candidates.length) t.noMatch++;
    }
  }
  return {fixtureOnly:true,status:(heldReleaseCount || all.unauthorizedReleases)?'hold-unauthorized-release':'not-production-qualified',
    notEvaluated,heldReleaseCount,overall:summarize(all),cohorts:Object.fromEntries(Array.from(cohorts,([k,v])=>[k,summarize(v)]))};
}
