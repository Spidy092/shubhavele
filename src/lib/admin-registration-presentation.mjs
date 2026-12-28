// Display only. The caller retains all existing values and validation results.
export const registrationPresentationHeading = Object.freeze({
  text: 'Registration drafts',
  style: Object.freeze({ wordBreak: 'normal', overflowWrap: 'normal', hyphens: 'none' }),
});

const minorUnitHelp = 'Enter the amount in the selected currency’s minor units.';
const millisecondsHelp = 'Enter the duration in milliseconds (1,000 ms = 1 second).';
const fields = new Map([
  ['enabled', { label: 'Registration drafts enabled' }],
  ['currency', { label: 'Currency' }],
  ['precision', { label: 'Currency precision', help: 'Precision for the selected currency.' }],
  ['min ticket minor', { label: 'Minimum ticket price (minor currency units)', help: minorUnitHelp }],
  ['max ticket minor', { label: 'Maximum ticket price (minor currency units)', help: minorUnitHelp }],
  ['max capacity', { label: 'Maximum capacity' }],
  ['quantity limit', { label: 'Quantity limit' }],
  ['fee minor', { label: 'Fee amount (minor currency units)', help: minorUnitHelp }],
  ['fee payer', { label: 'Who pays the fee' }],
  ['fee basis', { label: 'Fee calculation basis' }],
  ['reservation ttl ms', { label: 'Reservation time limit (milliseconds)', help: millisecondsHelp }],
  ['max deadline horizon ms', { label: 'Maximum deadline window (milliseconds)', help: millisecondsHelp }],
  ['name limit', { label: 'Name limit' }],
  ['max events', { label: 'Maximum events' }],
  ['allow duplicate names', { label: 'Allow duplicate names' }],
]);

const choices = new Map([
  ['organizer', 'Organizer'],
  ['per_ticket', 'Per ticket'],
]);

export function registrationFieldPresentation(existingCaption) {
  return { ...(fields.get(existingCaption) ?? { label: existingCaption }) };
}

export function registrationChoiceCaption(existingValue) {
  return choices.get(existingValue) ?? existingValue;
}

// Only named, already-verified messages supplied by the caller can add guidance.
// Render the result as text, not HTML; this helper does not validate fields.
export function registrationValidationGuidance(verifiedIssues) {
  const fallback = 'Check the values and try again.';
  if (!Array.isArray(verifiedIssues)) return fallback;
  const messages = verifiedIssues.flatMap((issue) => {
    if (typeof issue?.label !== 'string' || !issue.label.trim()
        || typeof issue.message !== 'string' || !issue.message.trim()) return [];
    const { label } = registrationFieldPresentation(issue.label.trim());
    return [`${label}: ${issue.message.trim()}`];
  });
  return messages.length ? messages.join('\n') : fallback;
}
