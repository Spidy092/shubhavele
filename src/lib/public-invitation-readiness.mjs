// Ordinary fictional sample field guidance only. No publication or owner state.
import { validatePublicSample } from './public-invitation-sample-preview.mjs';

/** @typedef {'title'|'date'|'venue'} Key */
/** @typedef {{title:string,date:string,venue:string}} SampleFields */
/** @typedef {'unknown'|'error'|'optional-empty'|'same-as-example'|'checked-value'} State */
/** @typedef {{key:Key,state:State,message:string}} Field */
/** @type {readonly Key[]} */
const keys = Object.freeze(['title', 'date', 'venue']);

/** @param {unknown} value @returns {value is Record<string,unknown>} */
function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** @param {unknown} value @returns {value is SampleFields} */
function completeFields(value) {
  return record(value) && keys.every(key => Object.hasOwn(value, key) && typeof value[key] === 'string');
}
/** @returns {{status:'unknown',fields:Field[]}} */
function unknown() {
  return { status: 'unknown', fields: keys.map(key => ({
    key, state: 'unknown', message: 'Sample field guidance is unavailable.',
  })) };
}

/**
 * Assess the supplied sample fields against the existing ordinary sample
 * validation. Checked means a field assessment was possible, not readiness
 * to publish. The original must be a complete valid fictional sample.
 * @param {unknown} input
 * @returns {{status:'checked'|'unknown',fields:Field[]}}
 */
export function projectPublicSampleReadiness(input) {
  if (!record(input) || !Object.hasOwn(input, 'original') || !Object.hasOwn(input, 'current') ||
      !completeFields(input.original) || !completeFields(input.current)) return unknown();
  const original = validatePublicSample(input.original);
  if (!original.ok) return unknown();
  const current = validatePublicSample(input.current);
  // The original validator returns no normalized value if any current field
  // is invalid; preserve its exact per-field normalization for comparison.
  const originalValues = { title: original.value.title, date: original.value.localDateTime, venue: original.value.venue };
  const currentValues = { title: input.current.title.trim(), date: input.current.date, venue: input.current.venue.trim() };
  /** @type {Field[]} */
  const fields = keys.map(key => {
    if (current.errors[key]) return { key, state: 'error', message: current.errors[key] };
    if (key === 'venue' && currentValues.venue === '') return { key, state: 'optional-empty', message: 'Venue is optional for this sample.' };
    if (currentValues[key] === originalValues[key]) return { key, state: 'same-as-example', message: 'Same as the original fictional sample. Review this detail.' };
    return { key, state: 'checked-value', message: 'This field passes the sample check.' };
  });
  return { status: 'checked', fields };
}
