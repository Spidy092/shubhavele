// Unmounted UI policy: capability and owner choice are explicit inputs.
// Only an absent (undefined) choice defaults to ON on a supported design.
/** @param {unknown} capability @param {unknown} [ownerChoice] */
export function resolveOpeningMusicPreference(capability, ownerChoice) {
  if (capability === false) return { available: false, enabled: null, source: null, reason: 'unsupported' };
  if (capability !== true) return { available: false, enabled: null, source: null, reason: 'unknown-capability' };
  if (ownerChoice === undefined) return { available: true, enabled: true, source: 'default', reason: null };
  if (typeof ownerChoice !== 'boolean') return { available: false, enabled: null, source: null, reason: 'invalid-preference' };
  return { available: true, enabled: ownerChoice, source: 'explicit', reason: null };
}

// An eligibility decision only; it neither performs nor guarantees playback.
// Caller owns ephemeral attempt state and maps only a deliberate Open action.
// The boolean activation input is not proof of an actual trusted gesture.
// A qualifying intent consumes the single automatic opportunity even on failure.
// Null nextAttempted indicates invalid state, not a reset or permission to retry.
/** @param {unknown} capability @param {unknown} ownerChoice @param {unknown} intent @param {unknown} userActivated @param {unknown} attempted */
export function evaluateOpeningMusicIntent(capability, ownerChoice, intent, userActivated, attempted) {
  const preference = resolveOpeningMusicPreference(capability, ownerChoice);
  /** @param {boolean} requestOnOpen @param {boolean|null} nextAttempted @param {string} reason */
  const outcome = (requestOnOpen, nextAttempted, reason) => ({ preference, requestOnOpen, nextAttempted, reason });
  if (typeof attempted !== 'boolean') return outcome(false, null, 'invalid-attempt-state');
  if (!preference.available) return outcome(false, attempted, preference.reason ?? 'unavailable');
  if (!preference.enabled) return outcome(false, attempted, 'owner-off');
  if (attempted) return outcome(false, true, 'already-attempted');
  if (intent !== 'open') return outcome(false, false, 'not-deliberate-open');
  if (userActivated !== true) return outcome(false, false, 'activation-unverified');
  return outcome(true, true, 'eligible-open');
}
