// Presentation of the offline, fictional #375 result contract only.
// No CSV, guest values, snapshot records, file access, routes or writes here.
const title = 'Guest-list preview (fictional sample)';
const notice = 'Preview only. Nothing is imported or saved.';
const unavailable = 'The preview is unavailable. No record results can be shown.';
const snapshotUnavailable = 'The prior fictional snapshot is unavailable or invalid. A reliable comparison cannot be shown.';
const fileMessages = Object.freeze({
  invalid_file: 'This sample is missing or too large for the preview.',
  too_many_records: 'The sample exceeds the preview record limit.',
  invalid_quotes: 'Check the CSV quotation marks; record boundaries could not be read.',
  invalid_mapping: 'Choose four distinct matching columns for household, event, member ID and name.',
  empty_file: 'There are no records after the header.',
});
const rowLabels = Object.freeze({
  new: 'New to this sample snapshot',
  duplicate: 'Already present or repeated',
  conflict: 'Conflicting entry — review the sample',
  grant_limit: 'Household/event group exceeds the sample member limit',
  invalid: 'Invalid record',
});
const fields = Object.freeze({
  columns: 'Columns',
  householdId: 'Household',
  eventId: 'Event',
  id: 'Member ID',
  name: 'Name',
});
const shape = (value, keys) => Boolean(value && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key)));
const whole = (state, message) => ({title, notice, state, message, counts:null, rows:[]});

/**
 * Accept only an explicit fictional presentation outcome, not preview inputs.
 * The caller labels the supplied sample snapshot as available; this is not
 * authorization or proof of a real same-revision snapshot.
 */
export function presentRsvpImportPreview(outcome) {
  if (shape(outcome, ['state']) && outcome.state === 'not-run')
    return whole('not-run', 'No sample preview has been run.');
  if (shape(outcome, ['state','code']) && outcome.state === 'failed') {
    if (outcome.code === 'invalid_snapshot')
      return whole('unavailable', snapshotUnavailable);
    if (typeof outcome.code === 'string' && Object.hasOwn(fileMessages, outcome.code))
      return whole('file-needs-correction', fileMessages[outcome.code]);
    return whole('unavailable', unavailable);
  }
  if (shape(outcome, ['state','rows']) && outcome.state === 'ready')
    return whole('unavailable', snapshotUnavailable);
  if (!shape(outcome, ['state','snapshot','rows']) || outcome.state !== 'ready')
    return whole('unavailable', unavailable);
  if (outcome.snapshot !== 'available')
    return whole('unavailable', snapshotUnavailable);
  if (!Array.isArray(outcome.rows) || outcome.rows.length === 0)
    return whole('unavailable', unavailable);
  const counts = {new:0,duplicate:0,conflict:0,grant_limit:0,invalid:0};
  const rows = [];
  for (const [index, source] of outcome.rows.entries()) {
    if (!source || typeof source.status !== 'string' ||
        !Object.hasOwn(rowLabels, source.status) ||
        !shape(source, source.status === 'invalid' ? ['row','status','field'] : ['row','status']) ||
        source.row !== index + 2 || !Number.isSafeInteger(source.row))
      return whole('unavailable', unavailable);
    if (source.status === 'invalid' &&
        (typeof source.field !== 'string' || !Object.hasOwn(fields, source.field)))
      return whole('unavailable', unavailable);
    counts[source.status]++;
    rows.push({record:source.row, status:source.status,
      label:source.status === 'invalid' ? 'Invalid: ' + fields[source.field] : rowLabels[source.status]});
  }
  return {title, notice, state:'ready', message:'Record numbers refer to logical CSV records, including the header, not physical lines.',
    counts, rows};
}
