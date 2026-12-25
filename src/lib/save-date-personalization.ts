import { saveDateExample } from './save-dates';

type Edition = { first: string; second: string; date: string; dateLabel: string; city: string };
const example: Edition = { ...saveDateExample, city: '' };
const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
function dateLabel(day: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000')) return;
  const date = new Date(day + 'T12:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) return;
  return format.format(date);
}
function replaceNames(element: HTMLElement, first: string, second: string) {
  const separator = document.createElement(element.tagName === 'H2' ? 'em' : 'i');
  separator.textContent = '&';
  element.replaceChildren(document.createTextNode(first + ' '), separator, document.createTextNode(' ' + second));
}

/** Edit the existing fictional sample in memory; no owner draft, storage, network or URL. */
export function wireSaveDatePersonalization(root: HTMLElement) {
  const bar = root.querySelector<HTMLElement>('[data-svt-personalize]');
  const dialog = root.querySelector<HTMLDialogElement>('[data-svt-edit-dialog]');
  const form = root.querySelector<HTMLFormElement>('[data-svt-edit-form]');
  const opener = root.querySelector<HTMLButtonElement>('[data-svt-edit-open]');
  const reset = root.querySelector<HTMLButtonElement>('[data-svt-reset]');
  const cancel = root.querySelector<HTMLButtonElement>('[data-svt-edit-cancel]');
  const status = root.querySelector<HTMLElement>('[data-svt-edit-status]');
  const error = root.querySelector<HTMLElement>('[data-svt-edit-error]');
  const scene = root.querySelector<HTMLElement>('[data-save-date-scene]');
  const names = scene?.querySelector<HTMLElement>('#wedding-date');
  const time = scene?.querySelector<HTMLTimeElement>('time[data-svt-preview-date]');
  const city = scene?.querySelector<HTMLElement>('[data-svt-preview-city]');
  const artNames = scene?.querySelector<HTMLElement>('[data-svt-art-names]');
  const artDate = scene?.querySelector<HTMLElement>('[data-svt-art-date]');
  const art = scene?.querySelector<HTMLElement>('.svt-art');
  const title = artNames?.parentElement;
  const artwork = scene?.querySelector<HTMLElement | SVGElement>('.svc-motion, .svt-rose-letter');
  const footnote = root.querySelector<HTMLElement>('[data-svt-footnote]');
  if (!bar || !dialog || !form || !opener || !reset || !cancel || !status || !error || !scene || !names || !time || !city || !artNames || !artDate || !art || !title || !artwork || !footnote || typeof dialog.showModal !== 'function') return;

  const field = (key: string) => {
    const el = form.elements.namedItem(key);
    if (!(el instanceof HTMLInputElement)) throw Error('Invalid sample field');
    return el;
  };
  let applied = { ...example };
  const changed = () => applied.first !== example.first || applied.second !== example.second || applied.date !== example.date || applied.city !== example.city;
  type FieldKey = 'first' | 'second' | 'date' | 'city';
  const keys: FieldKey[] = ['first', 'second', 'date', 'city'];
  let validationAttempted = false;
  const showFieldError = (key: FieldKey, message: string) => {
    const input = field(key);
    const hint = form.querySelector<HTMLElement>(`[data-svt-field-error="${key}"]`);
    input.setCustomValidity(message);
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    if (hint) {
      if (hint.textContent !== message) hint.textContent = message;
      hint.hidden = !message;
    }
  };
  const clearValidation = () => {
    validationAttempted = false;
    keys.forEach(key => showFieldError(key, ''));
    error.hidden = true;
    error.textContent = '';
  };
  const readableError = (value: string, max: number, requiredName?: string) => {
    if (requiredName && !value) return `Enter ${requiredName}.`;
    if (value.length > max) return `Use up to ${max} characters.`;
    if (/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) return 'Remove non-printing characters.';
    return '';
  };
  const read = (focusInvalid: boolean) => {
    const first = field('first').value.trim();
    const second = field('second').value.trim();
    const date = field('date').value;
    const city = field('city').value.trim();
    const label = dateLabel(date);
    const messages: Record<FieldKey, string> = {
      first: readableError(first, 64, "the first person's name"),
      second: readableError(second, 64, "the second person's name"),
      date: label ? '' : 'Enter a valid calendar date.',
      city: readableError(city, 80),
    };
    keys.forEach(key => showFieldError(key, messages[key]));
    const invalid = keys.filter(key => messages[key]);
    if (invalid.length || !label) {
      const message = invalid.length === 1 ? 'Correct the highlighted field before updating the preview.' : `Correct the ${invalid.length} highlighted fields before updating the preview.`;
      if (error.textContent !== message) error.textContent = message;
      error.hidden = false;
      if (focusInvalid && invalid[0]) {
        const input = field(invalid[0]);
        input.focus({ preventScroll: true });
        input.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      return;
    }
    error.hidden = true;
    error.textContent = '';
    return { first, second, date, dateLabel: label, city };
  };
  let fitFrame = 0;
  // Never shrink a long inscription into unreadable type or cover the gesture.
  // For a long name, use the date alone in artwork; full names remain in the card.
  const fitArt = () => {
    scene.removeAttribute('data-svt-art-compact');
    scene.removeAttribute('data-svt-art-small');
    if (!changed()) return;
    const frame = title.parentElement?.getBoundingClientRect();
    if (!frame || !frame.width || !title.getBoundingClientRect().height) return;
    const insufficientRoom = () => {
      const box = title.getBoundingClientRect();
      const motion = artwork.getBoundingClientRect();
      return box.height > frame.height * .33 || box.bottom > motion.top - 8 || artNames.scrollWidth > artNames.clientWidth + 1;
    };
    // Keep the original lettering size whenever it fits; test one legible smaller
    // size before falling back to a clear date-only illustration.
    if (insufficientRoom()) scene.setAttribute('data-svt-art-small', 'true');
    const noRoom = insufficientRoom();
    if (noRoom) scene.setAttribute('data-svt-art-compact', 'true');
    footnote.textContent = noRoom ? 'Local sample · full names in invitation details · original illustrated reveal shows the date · no sound' : 'Personalised local sample · artwork illustrative · no sound';
  };
  const requestFit = () => {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(fitArt);
  };
  const render = (edition: Edition) => {
    applied = edition;
    replaceNames(names, edition.first, edition.second);
    replaceNames(artNames, edition.first, edition.second);
    time.dateTime = edition.date;
    time.textContent = edition.dateLabel;
    artDate.textContent = edition.dateLabel;
    city.textContent = edition.city;
    city.hidden = !edition.city;
    scene.toggleAttribute('data-svt-personalized', changed());
    scene.toggleAttribute('data-svt-long-names', changed() && Array.from(edition.first+' '+edition.second).length > 44);
    reset.hidden = !changed();
    status.textContent = changed() ? 'Preview updated · not saved' : 'Try your details · only in this tab';
    footnote.textContent = changed() ? 'Personalised local sample · artwork illustrative · no sound' : 'Fictional sample · No sound · No account needed';
    requestFit();
  };
  const prefill = () => {
    field('first').value = applied.first;
    field('second').value = applied.second;
    field('date').value = applied.date;
    field('city').value = applied.city;
    clearValidation();
  };
  bar.hidden = false;
  opener.addEventListener('click', () => { prefill(); dialog.showModal(); field('first').focus(); });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (document.visibilityState !== 'hidden') opener.focus({ preventScroll: true }); });
  reset.addEventListener('click', () => { render({ ...example }); opener.focus(); });
  form.addEventListener('input', event => {
    if (validationAttempted && event.target instanceof HTMLInputElement) read(false);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    validationAttempted = true;
    const edition = read(true);
    if (!edition) return;
    render(edition);
    dialog.close();
  });
  window.addEventListener('resize', requestFit);
  document.fonts?.ready.then(requestFit);
  scene.querySelector('[data-svt-play]')?.addEventListener('click', requestFit);
  scene.querySelector('[data-svt-skip]')?.addEventListener('click', requestFit);
  window.addEventListener('pagehide', () => {
    render({ ...example });
    prefill();
    cancelAnimationFrame(fitFrame);
    if (dialog.open) dialog.close();
  });
  window.addEventListener('pageshow', requestFit);
}
