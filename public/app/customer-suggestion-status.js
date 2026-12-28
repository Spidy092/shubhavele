// Read-only Customer presentation of the current saved-draft status DTO.
// This is not an eligibility decision or a suggestion request.
const ownRecord = (value, keys) => {
  if (!value || typeof value !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && keys.every(key => {
    const field = Object.getOwnPropertyDescriptor(value, key);
    return field && field.enumerable && Object.hasOwn(field, 'value');
  });
};

const purposes = Object.freeze([
  ['wording', 'Wording'],
  ['translation', 'Translation'],
  ['design', 'Design'],
]);
const descriptions = Object.freeze({
  disabled: 'Turned off',
  'settings-unavailable': 'Availability couldn’t be checked',
  'policy-unavailable': 'Not available',
});

export function projectCustomerSuggestionStatus(marker, savedVersion) {
  if (!Number.isSafeInteger(savedVersion) || savedVersion < 1 ||
      !ownRecord(marker, ['draftVersion', 'purposes']) ||
      marker.draftVersion !== savedVersion ||
      !ownRecord(marker.purposes, purposes.map(([key]) => key))) return null;

  const rows = [];
  for (const [key, label] of purposes) {
    const entry = marker.purposes[key];
    if (!ownRecord(entry, ['available', 'reason']) || entry.available !== false ||
        typeof entry.reason !== 'string' || !Object.hasOwn(descriptions, entry.reason)) return null;
    rows.push({label, status: descriptions[entry.reason]});
  }
  return {heading: 'Optional suggestions', rows};
}
