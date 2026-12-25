// Standalone engineering-draft presentation. No runtime configuration or data writes.
// Owner instruction: issue #111 comment 8064058520 (25 December 2026).
export const ownerPilotDraft = Object.freeze({
  durationDays: 7, storageBytes: 1_000_000_000, photos: 100, seats: 1, projects: 1,
});
const fields = Object.keys(ownerPilotDraft);
const positiveSafeInteger = value => Number.isSafeInteger(value) && value > 0;

export function validatePilotDraft(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== fields.length ||
      !fields.every(key => Object.hasOwn(input, key) && positiveSafeInteger(input[key]))) {
    throw new TypeError('Supply explicit positive safe-integer days, bytes, photographs, seats and projects.');
  }
  return Object.fromEntries(fields.map(key => [key, input[key]]));
}

const decimalGB = bytes => {
  const n = BigInt(bytes), units = 1_000_000_000n;
  const remainder = String(n % units).padStart(9, '0').replace(/0+$/, '');
  return String(n / units) + (remainder ? '.' + remainder : '') + ' GB';
};

export function projectPilotDraft(input) {
  const draft = validatePilotDraft(input);
  return {
    state: 'engineering-draft-only',
    quantities: [
      { label: 'Duration', value: draft.durationDays, unit: 'days' },
      { label: 'Storage', value: draft.storageBytes, unit: 'bytes', display: decimalGB(draft.storageBytes) },
      { label: 'Photographs', value: draft.photos, unit: 'photos' },
      { label: 'Seats', value: draft.seats, unit: 'seats' },
      { label: 'Projects', value: draft.projects, unit: 'projects' },
    ],
    // This is a candidate projection, not a settings operation. Never include trial_enabled.
    existingSettingsCandidate: {
      'studio.trial_duration_days': draft.durationDays,
      'studio.trial_storage_bytes': draft.storageBytes,
      'studio.trial_photo_limit': draft.photos,
      'studio.trial_seat_limit': draft.seats,
      'studio.trial_project_limit': draft.projects,
    },
    integrationPending: [
      'Controller-approved versioned configuration integration',
      'Actual trial entitlement and usage integration (not mounted)',
    ],
  };
}

// Historical planning assumptions only, from market-offer-drafts-2026-12-24.md.
// INR millionths per decimal GB-month, at the explicitly dated ₹93/USD planning rate.
export const datedStorageScenarios = Object.freeze([
  Object.freeze({ label: '24 Dec 2026 snapshot: Standard USD 0.015', inrMillionthsPerGBMonth: 1_395_000 }),
  Object.freeze({ label: '24 Dec 2026 snapshot: announced USD 0.0185', inrMillionthsPerGBMonth: 1_720_500 }),
]);
const denominator = 1_000_000_000n * 30n * 1_000_000n;

export function storageOnlyPlanningDraft(input) {
  const draft = validatePilotDraft(input);
  const estimates = datedStorageScenarios.map(scenario => {
    const numerator = BigInt(draft.storageBytes) * BigInt(draft.durationDays) *
      BigInt(scenario.inrMillionthsPerGBMonth);
    // Rounded to nearest paise for display only. Preserve exact rational INR basis.
    const roundedPaise = (numerator * 100n + denominator / 2n) / denominator;
    const whole = roundedPaise / 100n, fraction = String(roundedPaise % 100n).padStart(2, '0');
    return {
      ...scenario,
      exactINR: { numerator: String(numerator), denominator: String(denominator) },
      displayINR: '₹' + new Intl.NumberFormat('en-IN',{maximumFractionDigits:0}).format(whole) + '.' + fraction,
    };
  });
  return {
    state: 'storage-only-dated-planning',
    basis: { snapshot: '2026-12-24', planningINRPerUSD: 93, bytesPerGB: 1_000_000_000, daysPerMonth: 30, assumedFreeAllowance: 0 },
    estimates,
    totalINR: null,
    unknownCostComponents: ['requests', 'connected-service transfer', 'compute/AI', 'messaging', 'database', 'backups', 'taxes', 'support', 'payment fees', 'temporary versions and exports'],
    caveat: 'Marginal storage estimate only; not an account invoice, current supplier quote or approved spend.',
  };
}
