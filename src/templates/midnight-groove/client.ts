import { sanitizeGuestName, shareDemo } from '../shared/guest';
import { buildICS } from '../shared/ics';
import { wireOpening } from './opening';
import { dateLabels, localInstant, programme, type Track } from './time';
import type { Copy } from './copy';
import { createGrooveEditFeedback } from './edit-feedback';

function wireMedia(root: HTMLElement, words: Copy, notify: (text: string) => void) {
  const audio = root.querySelector('audio');
  const video = root.querySelector('video');
  const music = root.querySelector<HTMLButtonElement>('[data-music]');
  const film = root.querySelector<HTMLButtonElement>('[data-film]');
  if (audio && music) {
    music.hidden = false;
    function update(playing: boolean) {
      music!.setAttribute('aria-pressed', String(playing));
      music!.setAttribute('aria-label', playing ? words.pause : words.music);
    }
    audio.addEventListener('play', () => { video?.pause(); update(true); });
    audio.addEventListener('pause', () => update(false));
    music.addEventListener('click', () => {
      if (audio.paused) audio.play().catch(() => { update(false); notify(words.audioError); });
      else audio.pause();
    });
  }
  if (video && film) {
    // Give the still a single accessible play action. Keep native controls
    // without JavaScript and once playback starts, including on pause.
    video.controls = false;
    film.hidden = false;
    function unavailable() {
      film!.hidden = true;
      root.querySelector<HTMLElement>('[data-film-error]')!.hidden = false;
      root.querySelector('figure details')!.setAttribute('open', '');
    }
    film.addEventListener('click', () => {
      video.controls = true;
      film.hidden = true;
      video.focus({ preventScroll: true });
      video.scrollIntoView({ block: 'center', behavior: 'instant' });
      video.play().catch(error => {
        if (error.name !== 'AbortError') unavailable();
      });
    });
    video.addEventListener('play', () => audio?.pause());
    video.addEventListener('error', unavailable);
    if (video.error) unavailable();
  }
  for (const img of root.querySelectorAll<HTMLImageElement>('.mg-jacket img,.mg-artist img')) {
    const hide = () => { img.hidden = true; };
    img.addEventListener('error', hide);
    if (img.complete && !img.naturalWidth) hide();
  }
  window.addEventListener('pagehide', () => { audio?.pause(); video?.pause(); });
}

export function wireGroove(root: HTMLElement) {
  const { timeZone, tracks, words }: { timeZone: string; tracks: Track[]; words: Copy } = JSON.parse(root.dataset.groove!);
  const lang = document.documentElement.lang;
  const status = root.querySelector<HTMLElement>('[data-status]')!;
  let noticeTimer: number | undefined;
  function notify(message: string) {
    clearTimeout(noticeTimer);
    status.textContent = message;
    noticeTimer = window.setTimeout(() => status.textContent = '', 7000);
  }
  const previewCover = wireOpening(root);
  wireMedia(root, words, notify);
  for (const share of root.querySelectorAll<HTMLButtonElement>('[data-share]')) {
    share.hidden = false;
    share.addEventListener('click', async () => {
      const result = await shareDemo();
      if (result) notify(result === 'copied' ? words.copied : words.copy + ' · ' + result);
    });
  }

  const panel = root.querySelector<HTMLDetailsElement>('[data-edit-panel]')!;
  const editor = panel.querySelector('form')!;
  const feedback = panel.querySelector<HTMLElement>('[data-edit-status]')!;
  const corrections = panel.querySelector<HTMLUListElement>('[data-edit-corrections]')!;
  const calendar = root.querySelector<HTMLAnchorElement>('[data-calendar]');
  const directions = root.querySelector<HTMLAnchorElement>('[data-directions]');
  const countdown = root.querySelector<HTMLElement>('[data-countdown]');
  const guest = editor.querySelector<HTMLInputElement>('[name="guest"]')!;
  const query = new URLSearchParams(location.search).get('guest');
  if (query) guest.defaultValue = sanitizeGuestName(query);
  const initialLink = calendar?.getAttribute('href');
  const initial = new FormData(editor);
  let calendarUrl: string | undefined;
  let lastTime = initial.get('date');
  let timer: number | undefined;
  let instants = programme(new Date(root.dataset.date!), timeZone, tracks)!;

  function tick() {
    if (!countdown) return;
    clearTimeout(timer);
    const minutes = Math.ceil((+instants[0] - Date.now()) / 60000);
    countdown.hidden = false;
    if (minutes > 0) {
      const units = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
      countdown.textContent = words.until + ' · ' + units.map((n, i) =>
        n.toLocaleString(lang + '-IN') + ' ' + (n === 1 ? [words.day, words.hour, words.minute] : [words.days, words.hours, words.minutes])[i]).join(' ');
    } else {
      countdown.textContent = Date.now() >= +instants[instants.length - 1] ? words.ended : words.now;
    }
    if (Date.now() < +instants[instants.length - 1]) timer = window.setTimeout(tick, 15000);
  }

  function setField(name: string, value: string) {
    for (const node of root.querySelectorAll(`[data-field="${name}"]`)) {
      if (node.textContent !== value) node.textContent = value;
    }
  }

  function dedicate(name: string) {
    setField('guest', name);
    root.querySelector<HTMLElement>('[data-dedication]')!.hidden = !name;
    root.querySelector<HTMLElement>('[data-greeting]')!.hidden = !!name;
  }

  function revoke() {
    if (calendarUrl) URL.revokeObjectURL(calendarUrl);
    calendarUrl = undefined;
  }

  function updateTimes(times: Date[]) {
    const labels = times.map(time => dateLabels(time, timeZone, lang));
    for (const node of root.querySelectorAll<HTMLTimeElement>('[data-date-part]')) {
      node.dateTime = times[0].toISOString();
      node.textContent = labels[0][node.dataset.datePart as keyof typeof labels[0]];
    }
    for (const node of root.querySelectorAll<HTMLTimeElement>('[data-track]')) {
      const i = Number(node.dataset.track);
      node.dateTime = times[i].toISOString();
      node.querySelector('span')!.textContent = labels[i].time;
      const day = node.querySelector('small');
      if (day) day.textContent = labels[i].short;
    }
    setField('year', labels[labels.length - 1].year);
  }

  function inspectEditor() {
    const fields = new FormData(editor);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const date = value('date') === lastTime ? instants[0] : localInstant(value('date'), timeZone);
    const times = date === instants[0] ? instants : date && programme(date, timeZone, tracks);
    const blank = [...editor.querySelectorAll<HTMLInputElement>('[required]')].some(input => !value(input.name));
    return {value, times, blank, scheduleValid: !!times};
  }
  const editorFeedback = createGrooveEditFeedback(editor, feedback, corrections, words.invalid, inspectEditor);
  function apply(focusInvalid = false) {
    const state = inspectEditor();
    const {value, times, blank} = state;
    if (!times || blank || !editorFeedback.checkNativeValidity()) {
      editorFeedback.show(state, focusInvalid);
      return false;
    }
    editorFeedback.clear();
    instants = times;
    const title = value('title');
    const [first, ...rest] = title.split(/\s+/);
    setField('title', title);
    const heading = root.querySelector('h1')!;
    heading.dataset.long = String(title.length > 18);
    heading.querySelector('span')!.textContent = first;
    heading.querySelector('em')!.textContent = rest.join(' ');
    for (const name of ['city', 'host', 'description', 'venue', 'artist']) setField(name, value(name));
    dedicate(value('guest'));
    if (value('date') !== lastTime) {
      lastTime = value('date');
      updateTimes(times);
    }
    if (directions) directions.hidden = ['city','venue'].some(key => value(key) !== initial.get(key));
    if (calendar) {
      revoke();
      if (['title','date','venue','city','description'].every(key => value(key) === initial.get(key))) {
        calendar.href = initialLink!;
      } else {
        const ics = buildICS({
          id: calendar.dataset.calendar!, category: 'new-year', title, date: times[0].toISOString(),
          endDate: times.length > 1 ? times[times.length - 1].toISOString() : undefined,
          venue: value('venue'), city: value('city'), description: value('description'), appendWedding: false,
        });
        calendarUrl = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
        calendar.href = calendarUrl;
      }
    }
    tick();
    return true;
  }

  panel.hidden = false;
  dedicate(guest.value);
  tick();
  editor.addEventListener('input', () => apply());
  // The reset event fires before the browser restores the controls.
  editor.addEventListener('reset', () => { editorFeedback.clear(); requestAnimationFrame(() => apply()); });
  editor.addEventListener('submit', event => {
    event.preventDefault();
    if (!apply(true)) return;
    panel.open = false;
    previewCover();
  });
  window.addEventListener('pagehide', () => { clearTimeout(timer); clearTimeout(noticeTimer); revoke(); });
  window.addEventListener('pageshow', event => { if (event.persisted) apply(); });
}
