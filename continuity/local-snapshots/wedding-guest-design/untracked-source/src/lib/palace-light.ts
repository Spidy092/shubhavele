const motionPreference = '(prefers-reduced-motion: reduce)';

export function wirePalaceLight(root: HTMLElement) {
  if (root.hasAttribute('data-palace-ready')) return;
  const cover = root.querySelector<HTMLElement>('[data-palace-cover]');
  const enter = root.querySelector<HTMLButtonElement>('[data-palace-open]');
  const hint = root.querySelector<HTMLElement>('[data-palace-hint]');
  const court = root.querySelector<HTMLElement>('#welcome');
  if (!cover || !enter || !hint || !court) return;
  const reduced = matchMedia(motionPreference);
  const progress = root.querySelector<HTMLElement>('[data-palace-progress]');
  let timer = 0;
  const go = (section: HTMLElement, behavior: ScrollBehavior = reduced.matches ? 'instant' : 'smooth') => {
    const heading = section.querySelector<HTMLElement>('h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
    section.scrollIntoView({ behavior, block: 'start' });
  };

  root.querySelectorAll<HTMLAnchorElement>('[data-palace-jump]').forEach(link => {
    const target = link.hash.slice(1);
    const section = document.getElementById(target);
    if (!section || !root.contains(section)) return;
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      window.clearTimeout(timer);
      if (target !== 'courtyard') history.replaceState(null, '', link.hash);
      go(section, target === 'courtyard' ? undefined : 'instant');
    });
  });
  enter.hidden = false;
  hint.hidden = false;
  root.setAttribute('data-palace-ready', '');
  let opened = false;
  let drag: { id: number; x: number; y: number; captured: boolean } | undefined;
  const open = () => {
    if (opened) { window.clearTimeout(timer); go(court); return; }
    opened = true;
    cover.classList.remove('dragging');
    cover.classList.add('opened');
    enter.textContent = 'View welcome';
    hint.hidden = true;
    if (reduced.matches) go(court);
    else timer = window.setTimeout(() => go(court), 760);
  };
  enter.addEventListener('click', () => open());
  cover.addEventListener('pointerdown', event => {
    if (opened || event.button !== 0 || !event.isPrimary || (event.target instanceof Element && event.target.closest('a,button'))) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, captured: false };
  });
  cover.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || opened) return;
    const dx = Math.abs(event.clientX - drag.x), dy = Math.abs(event.clientY - drag.y);
    if (!drag.captured && dy > dx * 1.2 && dy > 8) { drag = undefined; return; }
    if (!drag.captured && dx > 11 && dx > dy * 1.25) {
      drag.captured = true;
      cover.setPointerCapture(event.pointerId);
      cover.classList.add('dragging');
    }
    if (drag.captured && !reduced.matches) cover.style.setProperty('--gap', Math.min(cover.clientWidth * .21, dx * .75) + 'px');
  });
  const endDrag = (event: PointerEvent, cancelled = false) => {
    if (drag?.id !== event.pointerId) return;
    const commit = drag.captured && !cancelled && Math.abs(event.clientX - drag.x) > Math.min(78, cover.clientWidth * .19);
    if (cover.hasPointerCapture(event.pointerId)) cover.releasePointerCapture(event.pointerId);
    drag = undefined;
    cover.classList.remove('dragging');
    if (commit) open();
    else cover.style.setProperty('--gap', '0px');
  };
  cover.addEventListener('pointerup', event => endDrag(event));
  cover.addEventListener('pointercancel', event => endDrag(event, true));
  cover.addEventListener('pointerleave', event => {
    if (drag?.id === event.pointerId && !drag.captured) drag = undefined;
  });
  // Do not pull the viewport back to the reveal once a guest starts scrolling.
  window.addEventListener('wheel', () => window.clearTimeout(timer), { passive: true });
  window.addEventListener('touchstart', () => window.clearTimeout(timer), { passive: true });

  wireFoil(root);
  wireAlbum(root, reduced);

  const photos = [...root.querySelectorAll<HTMLImageElement>('.cover-photo img,.scene-art img,.palace-welcome img')];
  let frame = 0;
  function draw() {
    frame = 0;
    const height = innerHeight;
    const extent = Math.max(1, document.documentElement.scrollHeight - height);
    if (progress) progress.style.transform = 'scaleX(' + (reduced.matches ? 0 : Math.min(1, Math.max(0, scrollY / extent))) + ')';
    photos.forEach(image => {
      if (reduced.matches) { image.style.removeProperty('--pull'); return; }
      const rect = image.parentElement?.getBoundingClientRect();
      if (rect && rect.top < height && rect.bottom > 0) {
        const amount = ((height / 2 - (rect.top + rect.height / 2)) / height) * 30;
        image.style.setProperty('--pull', Math.max(-18, Math.min(18, amount)).toFixed(2) + 'px');
      }
    });
  }
  const queue = () => { if (!frame) frame = requestAnimationFrame(draw); };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue, { passive: true });
  reduced.addEventListener('change', queue);
  queue();
  const target = root.querySelector('#details');
  if (target && 'IntersectionObserver' in window) {
    const observe = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add('palace-in-view');
        observe.unobserve(entry.target);
      }
    }, { threshold: .2 });
    observe.observe(target);
  }
}

function wireFoil(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-palace-foil]');
  const card = root.querySelector<HTMLElement>('[data-palace-card]');
  const secret = root.querySelector<HTMLElement>('#ceremony-detail');
  const toggle = root.querySelector<HTMLButtonElement>('[data-palace-reveal]');
  const status = root.querySelector<HTMLElement>('[data-palace-scratch-status]');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !card || !secret || !toggle || !status || !ctx) return;
  canvas.hidden = false;
  toggle.hidden = false;
  let revealed = false, width = 0, height = 0;
  let stroke: { id: number; x?: number; y?: number } | undefined;
  const erased = new Set<number>();
  const paint = () => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width; height = rect.height;
    const scale = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const foil = ctx.createLinearGradient(0, 0, width, height);
    ['#825024', '#c38b48', '#f1ca8b', '#a36935', '#e8bc78'].forEach((color, i) => foil.addColorStop(i / 4, color));
    ctx.fillStyle = foil;
    ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff5d22f';
    for (let x = -height; x < width; x += 6) {
      ctx.beginPath(); ctx.moveTo(x, height); ctx.lineTo(x + height, 0); ctx.stroke();
    }
    ctx.strokeStyle = '#52342399';
    for (const inset of [9, 14, 19]) {
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.min(width, height) / 2 - inset, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#422817';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '24px Georgia';
    ctx.fillText('✧', width / 2, height / 2 - 15);
    ctx.font = '800 13px DM Sans Variable, Arial';
    ctx.fillText('Scratch the seal', width / 2, height / 2 + 15);
  };
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    card.classList.add('revealed');
    secret.removeAttribute('aria-hidden');
    toggle.textContent = 'Scratch again';
    status.textContent = [...secret.children].map(node => node.textContent?.trim()).filter(Boolean).join(' · ');
  };
  const reset = () => {
    revealed = false;
    stroke = undefined;
    erased.clear();
    card.classList.remove('revealed');
    secret.setAttribute('aria-hidden', 'true');
    toggle.textContent = 'Reveal without scratching';
    status.textContent = '';
    paint();
  };
  const scratch = (event: PointerEvent) => {
    if (revealed || stroke?.id !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(width, event.clientX - rect.left));
    const y = Math.max(0, Math.min(height, event.clientY - rect.top));
    const fromX = stroke.x ?? x, fromY = stroke.y ?? y;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = ctx.strokeStyle = '#000';
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fromX, fromY); ctx.lineTo(x, y); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 21, 0, Math.PI * 2); ctx.fill();
    const steps = Math.ceil(Math.hypot(x - fromX, y - fromY) / 10);
    for (let i = 0; i <= steps; i++) {
      const fraction = steps ? i / steps : 0, px = fromX + (x - fromX) * fraction, py = fromY + (y - fromY) * fraction;
      for (let row = 0; row < 9; row++) for (let column = 0; column < 19; column++) {
        if (Math.hypot((column + .5) * width / 19 - px, (row + .5) * height / 9 - py) <= 22) erased.add(row * 19 + column);
      }
    }
    stroke.x = x; stroke.y = y;
    if (erased.size >= 47) reveal();
  };
  canvas.addEventListener('pointerdown', event => {
    if (revealed || event.button !== 0 || !event.isPrimary) return;
    stroke = { id: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
    scratch(event);
  });
  canvas.addEventListener('pointermove', scratch);
  const stop = (event: PointerEvent) => { if (stroke?.id === event.pointerId) stroke = undefined; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('lostpointercapture', stop);
  toggle.addEventListener('click', () => revealed ? reset() : reveal());
  reset();
  void document.fonts.ready.then(() => { if (!revealed && !erased.size) paint(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => {
    const rect = canvas.getBoundingClientRect();
    if (!revealed && (Math.abs(rect.width - width) > 1 || Math.abs(rect.height - height) > 1)) reset();
  }).observe(card);
}

function wireAlbum(root: HTMLElement, reduced: MediaQueryList) {
  const track = root.querySelector<HTMLElement>('#palace-photo-track');
  const controls = root.querySelector<HTMLElement>('[data-album-controls]');
  const status = controls?.querySelector<HTMLElement>('[data-album-position]');
  const back = controls?.querySelector<HTMLButtonElement>('[data-album-step="-1"]');
  const next = controls?.querySelector<HTMLButtonElement>('[data-album-step="1"]');
  if (!track || !controls || !status || !back || !next) return;
  const photos = [...track.children].filter((node): node is HTMLElement => node instanceof HTMLElement);
  const scrollable = () => track.scrollWidth > track.clientWidth + 3;
  const position = (photo: HTMLElement) => photo.getBoundingClientRect().left - photos[0].getBoundingClientRect().left;
  const active = () => photos.reduce((nearest, photo, i) =>
    Math.abs(track.scrollLeft - position(photo)) < Math.abs(track.scrollLeft - position(photos[nearest])) ? i : nearest, 0);
  const sync = () => {
    controls.hidden = !scrollable();
    track.tabIndex = scrollable() ? 0 : -1;
    const current = active();
    back.setAttribute('aria-disabled', String(current === 0));
    next.setAttribute('aria-disabled', String(current === photos.length - 1));
    const label = (current + 1) + ' / ' + photos.length;
    if (status.textContent !== label) status.textContent = label;
  };
  const step = (delta: number) => {
    const i = Math.min(photos.length - 1, Math.max(0, active() + delta));
    track.scrollTo({ left: position(photos[i]), behavior: reduced.matches ? 'instant' : 'smooth' });
  };
  back.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  track.addEventListener('keydown', event => {
    if (!scrollable() || !['ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  track.addEventListener('scroll', sync, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(sync).observe(track);
  sync();
}
