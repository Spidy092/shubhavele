import { formatTime } from '../shared/details';
import { pairedPublicCeremonyField, validatePublicCeremonyDateTime } from '../shared/public-ceremony-time';

type Ceremony = { day: string; time: string; venue: string; dress: string; instant: string };
type Edition = { first: string; second: string; events: Ceremony[] };
const zone = 'Asia/Kolkata';
const fullDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: zone });
const headlineDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : undefined;
const initial = (text: string) => (graphemes ? [...graphemes.segment(text)][0]?.segment : Array.from(text)[0])?.toLocaleUpperCase() ?? '';

/**
 * The existing v1 magazine is a fictional sample, not an owner/published draft.
 * Keep every edit in this tab's memory. No URL/query, storage, upload, checkout,
 * analytics, sharing or network requests are used by the editor.
 */
export function wireEditorialPreview(root: HTMLElement) {
  const form = root.querySelector<HTMLFormElement>('[data-iv-editor]');
  const dialog = root.querySelector<HTMLDialogElement>('[data-iv-dialog]');
  const bar = root.querySelector<HTMLElement>('[data-iv-editor-bar]');
  const opener = root.querySelector<HTMLButtonElement>('[data-iv-edit-open]');
  const status = root.querySelector<HTMLElement>('[data-iv-editor-status]');
  const error = root.querySelector<HTMLElement>('[data-iv-editor-error]');
  const corrections = root.querySelector<HTMLUListElement>('[data-iv-editor-corrections]');
  const schedule = [...root.querySelectorAll<HTMLElement>('[data-iv-event]')];
  const weddingIndex = Number(form?.dataset.weddingIndex ?? -1);
  const countdownNodes = ['days', 'hours', 'mins', 'secs'].map(unit => root.querySelector<HTMLElement>(`[data-iv-cd-${unit}]`));
  const timer = root.querySelector<HTMLElement>('.iv-count');
  // A live getter over the local edition replaces the shared client's fixed demo date.
  // Keep the original countdown tiles and one-second clock without a stale second writer.
  let countdownDate = root.dataset.date ?? '';
  const refreshCountdown = () => {
    const seconds = Math.max(0, Math.floor((Date.parse(countdownDate) - Date.now()) / 1000));
    if (!Number.isFinite(seconds)) return;
    const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
    countdownNodes.forEach((node, index) => { if (node) node.textContent = String(values[index]).padStart(2, '0'); });
    timer?.setAttribute('aria-label', seconds ? 'Countdown to wedding' : 'The wedding date has passed');
  };
  refreshCountdown();
  const interval = window.setInterval(refreshCountdown, 1000);
  window.addEventListener('pagehide', event => { if (!(event as PageTransitionEvent).persisted) window.clearInterval(interval); });

  if (!form || !dialog || !bar || !opener || !status || !error || !corrections || typeof dialog.showModal !== 'function' ||
      !Number.isInteger(weddingIndex) || weddingIndex < 0 || weddingIndex >= schedule.length) return;

  const field = (name: string) => {
    const element = form.elements.namedItem(name);
    if (!(element instanceof HTMLInputElement)) throw new Error('Invalid sample form');
    return element;
  };
  function normalize(input: HTMLInputElement, max: number, required: boolean) {
    const value = input.value.trim();
    if ((required && !value) || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
      input.setCustomValidity(`Enter ${required ? '1 to' : 'up to'} ${max} characters.`);
      return;
    }
    return value;
  }
  function read(report = true): Edition | undefined {
    const fields = [...form!.querySelectorAll<HTMLInputElement>('input')];
    fields.forEach(input => input.setCustomValidity(''));
    const first = normalize(field('first'), 80, true);
    const second = normalize(field('second'), 80, true);
    const events = schedule.map((_, index) => {
      const dayInput = field(`date-${index}`);
      const timeInput = field(`time-${index}`);
      const day = dayInput.value;
      const { time, instant, dayError, timeError } = validatePublicCeremonyDateTime(day, timeInput.value);
      dayInput.setCustomValidity(dayError);
      timeInput.setCustomValidity(timeError);
      const venue = normalize(field(`venue-${index}`), 160, true);
      const dress = normalize(field(`dress-${index}`), 100, false);
      return instant && time !== undefined && venue !== undefined && dress !== undefined ? { day, time, venue, dress, instant } : undefined;
    });
    if (!(report ? form!.reportValidity() : fields.every(input => input.validity.valid)) || first === undefined || second === undefined || events.some(event => !event)) return;
    return { first, second, events: events as Ceremony[] };
  }
  const baseline = read();
  if (!baseline) return;
  let applied = baseline;
  let attempted = false;
  let nativePending = false;
  let reporting = false;
  let feedbackEpoch = 0;
  let feedbackSignature = '';
  function clearFeedback() {
    feedbackEpoch++;
    attempted = false;
    nativePending = false;
    feedbackSignature = '';
    error!.hidden = true;
    error!.textContent = '';
    corrections!.hidden = true;
    corrections!.replaceChildren();
  }
  function showFeedback() {
    const invalid = [...form!.querySelectorAll<HTMLInputElement>('input')].filter(input => !input.validity.valid);
    const signature = JSON.stringify(invalid.map(input => [input.name, input.validationMessage]));
    if (signature === feedbackSignature) return;
    feedbackSignature = signature;
    if (!invalid.length) {
      error!.hidden = true;
      error!.textContent = '';
      corrections!.hidden = true;
      corrections!.replaceChildren();
      return;
    }
    const message = invalid.length === 1 ? 'Check the highlighted field. The current preview has not changed.' : 'Check the highlighted fields. The current preview has not changed.';
    if (error!.textContent !== message) error!.textContent = message;
    const items = invalid.map(input => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      const label = input.closest('label')?.textContent?.trim() || input.name;
      const group = input.closest('fieldset')?.querySelector(':scope > legend')?.textContent?.trim();
      button.textContent = [group, label, input.validationMessage].filter(Boolean).join(' — ');
      button.addEventListener('click', () => input.focus());
      item.append(button);
      return item;
    });
    corrections!.replaceChildren(...items);
    corrections!.hidden = false;
    error!.hidden = false;
  }
  const original = [...root.querySelectorAll<HTMLElement>('[data-iv-details-intro], [data-ticker]')].map(node => ({ node, text: node.textContent ?? '' }));
  const directions = root.querySelector<HTMLAnchorElement>('[data-iv-directions]');
  const directionHref = directions?.getAttribute('href');
  const share = root.querySelector<HTMLButtonElement>('[data-share]');
  const shareWasHidden = share?.hidden ?? true;
  const writeText = (selector: string, value: string) => root.querySelectorAll<HTMLElement>(selector).forEach(node => { node.textContent = value; });

  function fill(edition: Edition) {
    field('first').value = edition.first;
    field('second').value = edition.second;
    edition.events.forEach((event, index) => {
      field(`date-${index}`).value = event.day;
      field(`time-${index}`).value = event.time;
      field(`venue-${index}`).value = event.venue;
      field(`dress-${index}`).value = event.dress;
    });
    form!.querySelectorAll<HTMLInputElement>('input').forEach(input => input.setCustomValidity(''));
    clearFeedback();
  }

  function render(edition: Edition, reset = false) {
    const wedding = edition.events[weddingIndex];
    const timestamp = new Date(wedding.instant);
    writeText('[data-iv-first]', edition.first);
    writeText('[data-iv-second]', edition.second);
    writeText('[data-iv-monogram]', `${initial(edition.first)} & ${initial(edition.second)}`);
    const date = root.querySelector<HTMLTimeElement>('[data-event-date]');
    if (date) {
      date.dateTime = wedding.instant;
      date.textContent = `${fullDate.format(timestamp)}, ${formatTime(wedding.time).toUpperCase()} IST`;
    }
    writeText('[data-event-venue]', wedding.venue);
    countdownDate = wedding.instant;
    root.dataset.date = countdownDate;
    refreshCountdown();
    const issue = `The wedding issue  ·  ${edition.first} & ${edition.second}  ·  ${headlineDate.format(timestamp)}  ·  ${wedding.venue}  ·  `;
    writeText('[data-ticker]', issue + issue);
    writeText('[data-iv-details-intro]', `Join our families at ${wedding.venue}.`);
    schedule.forEach((article, index) => {
      const event = edition.events[index];
      const dateNode = article.querySelector<HTMLTimeElement>('[data-iv-event-date]');
      if (dateNode) {
        dateNode.dateTime = event.instant;
        dateNode.textContent = `${shortDate.format(new Date(event.instant))} · ${formatTime(event.time).toUpperCase()} IST`;
      }
      const venue = article.querySelector<HTMLElement>('[data-iv-event-venue]');
      const dress = article.querySelector<HTMLElement>('[data-iv-event-dress]');
      if (venue) venue.textContent = event.venue;
      if (dress) dress.textContent = event.dress || 'Not specified';
      writeText(`[data-iv-dress="${index}"]`, event.dress || 'Not specified');
    });
    root.toggleAttribute('data-iv-personalised', !reset);
    root.querySelectorAll<HTMLElement>('[data-iv-fiction]').forEach(node => { node.hidden = reset; });
    if (!reset) {
      // Don't turn typed sample venue into an external URL or share an unedited URL
      // under the misleading appearance of sharing these changes.
      if (directions) { directions.hidden = true; directions.removeAttribute('href'); }
      if (share) share.hidden = true;
    } else {
      original.forEach(({node, text}) => { node.textContent = text; });
      if (directions && directionHref) { directions.href = directionHref; directions.hidden = false; }
      if (share) share.hidden = shareWasHidden;
    }
    applied = edition;
    status!.textContent = reset ? 'Original sample restored · not saved' : 'Preview updated · not saved';
  }

  bar.hidden = false;
  opener.addEventListener('click', () => { fill(applied); dialog.showModal(); });
  root.querySelector('[data-iv-editor-cancel]')?.addEventListener('click', () => dialog.close());
  root.querySelector('[data-iv-editor-reset]')?.addEventListener('click', () => {
    render(baseline, true);
    fill(baseline);
    dialog.close();
  });
  form.addEventListener('invalid', event => {
    if (!(event.target instanceof HTMLInputElement) || reporting || nativePending || !dialog.open) return;
    nativePending = true;
    const epoch = feedbackEpoch;
    window.setTimeout(() => {
      if (epoch !== feedbackEpoch) return;
      nativePending = false;
      if (!dialog.open) return;
      attempted = true;
      read(false);
      showFeedback();
    }, 0);
  }, true);
  form.addEventListener('input', event => {
    if (event.target instanceof HTMLInputElement) {
      event.target.setCustomValidity('');
      const paired = pairedPublicCeremonyField(event.target.name, schedule.length);
      if (paired) field(paired).setCustomValidity('');
      if (attempted) {
        read(false);
        showFeedback();
      }
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    attempted = true;
    reporting = true;
    let edition: Edition | undefined;
    try { edition = read(); }
    finally { reporting = false; }
    if (!edition) {
      showFeedback();
      return;
    }
    clearFeedback();
    render(edition);
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    clearFeedback();
    opener.focus({ preventScroll: true });
  });
}
