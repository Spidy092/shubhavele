const reducedMotion = '(prefers-reduced-motion: reduce)';

function setText(root: HTMLElement, selector: string, value: string) {
  const node = root.querySelector<HTMLElement>(selector);
  if (node) node.textContent = value;
}

export function wireInvitation(root: HTMLElement) {
  const button = root.querySelector<HTMLButtonElement>('[data-open]');
  const scene = root.querySelector<HTMLElement>('[data-scene]');
  const details = root.querySelector<HTMLElement>('#details-title');
  const preference = window.matchMedia(reducedMotion);

  const openingLabel = button?.textContent ?? '';
  const enhanced = root.hasAttribute('data-chapter-opening');
  const skipLink = root.querySelector<HTMLAnchorElement>('[data-skip]');
  const replay = root.querySelector<HTMLButtonElement>('[data-replay]');
  const artwork = scene?.querySelector<HTMLImageElement>('[data-opening-art]');
  const revealAlt = artwork?.alt;

  function setSceneOpen(open: boolean) {
    scene?.classList.toggle('opened', open);
    if (artwork && revealAlt) artwork.alt = open ? revealAlt : scene?.dataset.coverAlt ?? revealAlt;
    if (button) {
      button.textContent = open ? 'View event details' : openingLabel;
      if (enhanced) button.setAttribute('aria-controls', open ? 'details' : 'opening-scene');
    }
    if (enhanced && skipLink) skipLink.hidden = open;
    if (replay) replay.hidden = !open;
  }

  function showDetails(skip = false) {
    if (skip) scene?.classList.add('skipped');
    setSceneOpen(true);
    details?.focus({ preventScroll: true });
    root.querySelector('#details')?.scrollIntoView({ behavior: skip || preference.matches ? 'instant' : 'smooth' });
  }

  if (button) {
    if (enhanced) {
      root.setAttribute('data-opening-ready', '');
      setSceneOpen(false);
    }
    button.hidden = false;
    button.addEventListener('click', event => {
      if (scene?.classList.contains('opened')) {
        showDetails();
        return;
      }
      scene?.classList.toggle('skipped', enhanced && event.detail === 0);
      setSceneOpen(true);
    });
  }

  replay?.addEventListener('click', event => {
    scene?.classList.toggle('skipped', event.detail === 0);
    button?.focus({ preventScroll: true });
    setSceneOpen(false);
  });
  skipLink?.addEventListener('click', event => {
    event.preventDefault();
    showDetails(true);
  });

  const audio = root.querySelector<HTMLAudioElement>('[data-audio]');
  const music = root.querySelector<HTMLButtonElement>('[data-music]');
  const status = (value: string) => setText(root, '[data-status]', value);
  if (audio && music) {
    music.hidden = false;
    const syncAudio = () => {
      music.setAttribute('aria-pressed', String(!audio.paused));
      music.textContent = audio.paused ? 'Play music' : 'Pause music';
    };
    audio.addEventListener('play', syncAudio);
    audio.addEventListener('pause', syncAudio);
    music.addEventListener('click', async () => {
      if (!audio.paused) {
        audio.pause();
        return;
      }
      try {
        audio.volume = 0.4;
        await audio.play();
        status('');
      } catch {
        if (audio.paused) status('Music could not play. You can try again.');
      }
    });
  }

  const share = root.querySelector<HTMLButtonElement>('[data-share]');
  if (share) {
    share.hidden = false;
    share.addEventListener('click', async () => {
      const url = window.location.origin + window.location.pathname;
      try {
        if (navigator.share) await navigator.share({ title: document.title, url });
        else {
          await navigator.clipboard.writeText(url);
          status('Demo link copied.');
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        status(`Copy this demo link: ${url}`);
      }
    });
  }

  const countdown = root.querySelector<HTMLElement>('[data-countdown]');
  let date = root.dataset.date ?? '';
  function refreshCountdown() {
    if (!countdown) return;
    const remaining = Date.parse(date) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const minutes = Math.max(0, Math.ceil(remaining / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes / 60) % 24;
    const unit = (value: number, word: string) => `${value} ${word}${value === 1 ? '' : 's'}`;
    countdown.textContent = remaining <= 0 ? 'The event date has passed.' : days > 0
      ? `${unit(days, 'day')} and ${unit(hours, 'hour')} to go`
      : `${unit(hours, 'hour')} and ${unit(minutes % 60, 'minute')} to go`;
    countdown.hidden = false;
  }
  if (countdown) {
    refreshCountdown();
    window.setInterval(refreshCountdown, 15000);
  }
  const editor = root.querySelector<HTMLFormElement>('[data-edit]');
  const editPanel = root.querySelector<HTMLDetailsElement>('[data-edit-panel]');
  const dateNode = root.querySelector<HTMLTimeElement>('[data-event-date]');
  const directions = root.querySelector<HTMLAnchorElement>('[data-directions]');
  const editStatus = (value: string) => setText(root, '[data-edit-status]', value);
  function applyForm(form: HTMLFormElement) {
    const input = new FormData(form);
    const title = String(input.get('title')).trim();
    const venue = String(input.get('venue')).trim();
    const description = String(input.get('description')).trim();
    const timestamp = `${String(input.get('date'))}:00+05:30`;
    if (!title || !description || !Number.isFinite(Date.parse(timestamp))) {
      editStatus('Enter a name, message and valid date before updating.');
      return false;
    }
    date = timestamp;
    setText(root, '[data-event-title]', title);
    setText(root, '[data-event-description]', description);
    setText(root, '[data-event-venue]', venue || 'Venue to be announced');
    if (dateNode) {
      dateNode.dateTime = date;
      const eventDate = new Date(date);
      const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(eventDate);
      const time = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(eventDate);
      dateNode.textContent = day + ' · ' + time + ' IST';
    }
    if (directions) {
      directions.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(venue);
      directions.hidden = !venue;
    }
    refreshCountdown();
    return true;
  }
  if (editor && editPanel) {
    editPanel.hidden = false;
    editor.addEventListener('submit', event => {
      event.preventDefault();
      if (applyForm(editor)) editStatus('Preview updated.');
    });
    editor.addEventListener('reset', () => {
      window.setTimeout(() => {
        if (applyForm(editor)) editStatus('Demo values restored.');
      }, 0);
    });
  }
}
