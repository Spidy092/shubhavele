export function wireFloatingLotus(root: HTMLElement) {
  const cover = root.querySelector<HTMLElement>('#opening-scene');
  const veil = cover?.querySelector<HTMLElement>('[data-lotus-veil]');
  const seal = cover?.querySelector<HTMLButtonElement>('[data-lotus-seal]');
  const title = cover?.querySelector<HTMLElement>('#invite-title');
  const nav = cover?.querySelector<HTMLElement>('[data-lotus-open-nav]');
  const waves = cover?.querySelector<HTMLElement>('[data-lotus-waves]');
  const replay = cover?.querySelector<HTMLButtonElement>('[data-lotus-replay]');
  const image = cover?.querySelector<HTMLImageElement>('.plate img');
  if (!cover || !veil || !seal || !title || !nav || !waves || !replay || !image) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let timer = 0, lastRipple = -1000, frame = 0;
  function finish(focus: boolean) {
    clearTimeout(timer);
    veil!.hidden = true;
    cover!.classList.add('opened');
    nav!.inert = false;
    replay!.hidden = false;
    if (focus) title!.focus({ preventScroll: true });
  }
  function reset(focus: boolean) {
    clearTimeout(timer);
    cover!.classList.remove('opening', 'opened');
    veil!.hidden = false;
    nav!.inert = true;
    replay!.hidden = true;
    waves!.replaceChildren();
    if (focus) seal!.focus({ preventScroll: true });
  }
  // Direct links, including RSVP links shared with guests, should never reopen the cover.
  if (location.hash && [...root.querySelectorAll('[id]')].some(element => '#' + element.id === location.hash)) finish(false);
  else reset(false);
  seal.addEventListener('click', () => {
    if (cover.classList.contains('opening')) return;
    if (reduced.matches) { finish(true); return; }
    cover.classList.add('opening');
    timer = window.setTimeout(() => finish(cover.getBoundingClientRect().bottom > innerHeight / 2), 660);
  });
  replay.addEventListener('click', () => reset(true));
  cover.querySelectorAll<HTMLAnchorElement>('[data-lotus-jump]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const section = document.getElementById(link.hash.slice(1));
      if (!section || !root.contains(section)) return;
      event.preventDefault();
      finish(false);
      history.replaceState(null, '', link.hash);
      const heading = section.querySelector('h2');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus({ preventScroll: true });
      section.scrollIntoView({ behavior: 'instant' });
    });
  });
  cover.addEventListener('pointerdown', event => {
    if (!veil.hidden || !event.isPrimary || event.button !== 0 || reduced.matches ||
      (event.target instanceof Element && event.target.closest('a,button'))) return;
    const rect = cover.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    if (y < .34 || y > .87 || performance.now() - lastRipple < 190) return;
    lastRipple = performance.now();
    const ripple = document.createElement('span');
    ripple.className = 'rip';
    ripple.style.setProperty('--rx', (event.clientX - rect.left) / rect.width * 100 + '%');
    ripple.style.setProperty('--ry', y * 100 + '%');
    waves.append(ripple);
    window.setTimeout(() => ripple.remove(), 900);
  });
  const queue = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (reduced.matches) image.style.removeProperty('--move');
      else image.style.setProperty('--move', Math.min(17, Math.max(0, scrollY / innerHeight * 17)).toFixed(2) + 'px');
    });
  };
  window.addEventListener('scroll', queue, { passive: true });
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      waves.replaceChildren();
      if (cover.classList.contains('opening') && !veil.hidden) finish(document.activeElement === seal);
    }
    queue();
  });
  queue();
}
