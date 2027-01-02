// Ordinary public sample-card preview only. No invitation state, network or links.
const INDIA = 'Asia/Kolkata';
const wallTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: INDIA, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const keys = ['title', 'date', 'venue'];
const maxText = 160;
const wired = new WeakSet();

/** @typedef {{title:string, date:string, venue:string}} SampleFields */
/** @typedef {{title:string, localDateTime:string, timestamp:string, venue:string}} SamplePreview */
/** @typedef {{ok:true,value:SamplePreview,errors:Record<string,string>}|{ok:false,errors:Record<string,string>}} SampleResult */

/** @param {string} timestamp */
export function indiaWallTime(timestamp) {
  if (typeof timestamp !== 'string' || !timestamp) return '';
  const instant = new Date(timestamp);
  if (!Number.isFinite(instant.getTime())) return '';
  const parts = Object.fromEntries(wallTime.formatToParts(instant).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** @param {{title:string,date:string,venue?:string}} template @returns {SampleFields} */
export function publicSampleDefaults(template) {
  return {
    title: template.title,
    date: indiaWallTime(template.date),
    venue: template.venue ?? '',
  };
}

/** @param {SampleFields} fields @returns {SampleResult} */
export function validatePublicSample(fields) {
  const title = typeof fields.title === 'string' ? fields.title.trim() : '';
  const date = typeof fields.date === 'string' ? fields.date : '';
  const venue = typeof fields.venue === 'string' ? fields.venue.trim() : '';
  const timestamp = `${date}:00+05:30`;
  const validDate = /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(date) &&
    indiaWallTime(timestamp) === date;
  const errors = {
    title: !title ? 'Enter names or an event title.' : title.length > maxText ? 'Use no more than 160 characters.' : '',
    date: validDate ? '' : 'Enter a valid date and time in India.',
    venue: venue.length > maxText ? 'Use no more than 160 characters.' : '',
  };
  if (Object.values(errors).some(Boolean)) return { ok: false, errors };
  return { ok: true, errors, value: { title, localDateTime: date, timestamp, venue } };
}

/**
 * @param {SamplePreview} value
 * @param {(date:string)=>string} formatDate
 * @param {(time:string)=>string} formatTime
 */
export function formatPublicSampleDate(value, formatDate, formatTime) {
  return `${formatDate(value.timestamp)} · ${formatTime(value.localDateTime.slice(11, 16))} IST`;
}

/**
 * Only an explicitly passed sample component is touched. The surrounding demo
 * never receives these edit markers or handlers.
 * @param {HTMLElement} root
 * @param {(date:string)=>string} formatDate
 * @param {(time:string)=>string} formatTime
 * @param {(input:{original:SampleFields,current:SampleFields})=>unknown} [projectReadiness]
 */
export function wirePublicInvitationSamplePreview(root, formatDate, formatTime, projectReadiness) {
  if (wired.has(root)) return true;
  const form = root.querySelector('[data-pis-form]');
  const reset = root.querySelector('[data-pis-reset]');
  const status = root.querySelector('[data-pis-status]');
  const previewTitle = root.querySelector('[data-pis-preview-title]');
  const previewDate = /** @type {HTMLTimeElement|null} */ (root.querySelector('[data-pis-preview-date]'));
  const previewVenue = root.querySelector('[data-pis-preview-venue]');
  const inputs = Object.fromEntries(keys.map(key => [key, root.querySelector(`[data-pis-input="${key}"]`)]));
  const errors = Object.fromEntries(keys.map(key => [key, root.querySelector(`[data-pis-error="${key}"]`)]));
  if (!form || !reset || !status || !previewTitle || !previewDate || !previewVenue ||
      keys.some(key => !inputs[key] || !errors[key])) return false;

  const read = () => ({ title: inputs.title.value, date: inputs.date.value, venue: inputs.venue.value });
  const original = read();
  const initial = validatePublicSample(original);
  if (!initial.ok) return false;

  // Advisory only. An absent or malformed projection cannot change validation,
  // the card, or the explicit Update/Restore operations.
  const readiness = root.querySelector('[data-pis-readiness]');
  const advice = Object.fromEntries(keys.map(key => [key, root.querySelector(`[data-pis-readiness-field="${key}"]`)]));
  const adviceStates = new Set(['unknown', 'error', 'optional-empty', 'same-as-example', 'checked-value']);
  const updateReadiness = () => {
    if (!readiness || keys.some(key => !advice[key])) return;
    let projection;
    try { projection = typeof projectReadiness === 'function' ? projectReadiness({ original: { ...original }, current: read() }) : null; }
    catch { projection = null; }
    const fields = projection?.fields;
    const valid = ['checked', 'unknown'].includes(projection?.status) && Array.isArray(fields) &&
      fields.length === keys.length && keys.every((key, index) => {
        const field = fields[index];
        return field?.key === key && adviceStates.has(field.state) &&
          typeof field.message === 'string' && field.message.length > 0 &&
          (projection.status === 'unknown' ? field.state === 'unknown' : field.state !== 'unknown');
      });
    readiness.setAttribute('data-state', valid ? projection.status : 'unknown');
    keys.forEach((key, index) => {
      const field = valid ? fields[index] : { state: 'unknown', message: 'Sample field guidance is unavailable.' };
      advice[key].setAttribute('data-state', field.state);
      if (advice[key].textContent !== field.message) advice[key].textContent = field.message;
    });
    readiness.hidden = false;
  };

  /** @param {Record<string,string>} messages */
  const clearOrShowErrors = messages => {
    for (const key of keys) {
      const message = messages[key] || '';
      if (errors[key].textContent !== message) errors[key].textContent = message;
      errors[key].hidden = !message;
      if (message) inputs[key].setAttribute('aria-invalid', 'true');
      else inputs[key].removeAttribute('aria-invalid');
    }
  };
  /** @param {SamplePreview} value */
  const render = value => {
    const label = formatPublicSampleDate(value, formatDate, formatTime);
    previewTitle.textContent = value.title;
    previewDate.dateTime = value.timestamp;
    previewDate.textContent = label;
    previewVenue.textContent = value.venue || 'Venue to be announced';
  };
  // After a rejected Update, keep field feedback current while the visitor
  // corrects inputs. Never apply the temporary card until an explicit Update.
  let validationAttempted = false;
  let applied = initial.value;
  let appliedStatus = status.textContent ?? '';
  const correctionStatus = message => {
    if (status.textContent !== message) status.textContent = message;
  };
  const handleEdit = () => {
    updateReadiness();
    const candidate = validatePublicSample(read());
    if (!validationAttempted) {
      // Status describes the card's last explicit Update/Restore, not edits
      // that have not been applied. Use the same normalized field values.
      const matchesApplied = candidate.ok && candidate.value.title === applied.title &&
        candidate.value.localDateTime === applied.localDateTime && candidate.value.venue === applied.venue;
      correctionStatus(matchesApplied ? appliedStatus : 'Changes not applied. Update preview to apply them.');
      return;
    }
    clearOrShowErrors(candidate.errors);
    correctionStatus(candidate.ok
      ? 'Fields corrected. Update preview to apply changes.'
      : 'Correct the highlighted fields. The preview has not changed.');
  };
  form.addEventListener('input', handleEdit);
  form.addEventListener('change', handleEdit);
  form.addEventListener('submit', event => {
    event.preventDefault();
    updateReadiness();
    const candidate = validatePublicSample(read());
    clearOrShowErrors(candidate.errors);
    if (!candidate.ok) {
      validationAttempted = true;
      correctionStatus('Correct the highlighted fields. The preview has not changed.');
      const firstInvalid = keys.find(key => candidate.errors[key]);
      if (firstInvalid) inputs[firstInvalid].focus();
      return;
    }
    validationAttempted = false;
    render(candidate.value);
    applied = candidate.value;
    appliedStatus = 'Preview updated · not saved';
    correctionStatus(appliedStatus);
  });
  reset.addEventListener('click', () => {
    validationAttempted = false;
    for (const key of keys) inputs[key].value = original[key];
    clearOrShowErrors(initial.errors);
    render(initial.value);
    updateReadiness();
    applied = initial.value;
    appliedStatus = 'Original sample restored · not saved';
    correctionStatus(appliedStatus);
  });
  render(initial.value);
  updateReadiness();
  wired.add(root);
  root.hidden = false;
  return true;
}
