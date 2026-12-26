// Read-only candidate duplication eligibility for normalized section metadata.
// This projection neither duplicates content nor establishes authorization.
import { projectSectionCompatibility } from './invitation-section-compatibility.mjs';

// The four observed existing copy controls, not a universal singleton or
// per-design cardinality rule. Additional real design limits are unverified.
const copyable = new Set(['text', 'image', 'text-image', 'gallery']);

export function projectSectionDuplicationEligibility(input) {
  const compatibility = projectSectionCompatibility(input);
  const { status, retainedIndices, remainingGlobalSlots } = compatibility;
  const rows = compatibility.rows.map(row => {
    let reason = null;
    if (status !== 'ready') reason = 'compatibility-unknown';
    else if (row.support !== 'supported') reason = 'incompatible';
    else if (!copyable.has(row.type)) reason = 'copy-control-not-observed';
    else if (remainingGlobalSlots === null || remainingGlobalSlots <= 0) reason = 'global-capacity';
    // Hidden compatible rows still count toward capacity and can be candidates.
    // No visibility change, clone identity or additional type limit is inferred.
    return { index: row.index, id: row.id, type: row.type, enabled: row.enabled,
      support: row.support, eligible: reason === null, reason };
  });
  return {
    status, retainedIndices: [...retainedIndices], remainingGlobalSlots,
    eligibleIndices: rows.filter(row => row.eligible).map(row => row.index), rows,
  };
}
