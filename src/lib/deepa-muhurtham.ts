export function initDeepaMuhurtham(root: HTMLElement) {
  if (root.dataset.ready) return;
  root.dataset.ready = 'yes';
  const find = <T extends HTMLElement>(key: string) => root.querySelector<T>(`[data-aa-${key}]`)!;
  const gate = find<HTMLDialogElement>('gate');
  const flame = find<HTMLButtonElement>('drag');
  const inside = find<HTMLButtonElement>('enter');
  const lightButton = find<HTMLButtonElement>('light');
  const hint = find<HTMLElement>('hint');
  const target = find<HTMLElement>('target');
  const openingTop = root.querySelector<HTMLElement>('#aa-title')!;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const openMain = (animate = false) => {
    if (gate.open) gate.close();
    if (animate && !reduceMotion.matches) root.setAttribute('data-aa-revealed', '');
    openingTop.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const resetFlame = () => {
    flame.style.removeProperty('--drag-x');
    flame.style.removeProperty('--drag-y');
  };
  let lighting = false;
  let entering = false;
  let torchTravel: Animation | undefined;
  let welcomeTimer = 0;
  const stage = find('stage');
  const finishLighting = () => {
    if (!gate.open || gate.hasAttribute('data-lit')) return;
    gate.setAttribute('data-lit','');
    flame.hidden = lightButton.hidden = hint.hidden = true;
    const showWelcome = () => {
      if (!gate.open) return;
      inside.hidden = false;
      find('welcome').hidden = false;
      inside.focus({preventScroll:true});
    };
    if (reduceMotion.matches) showWelcome();
    else welcomeTimer = window.setTimeout(showWelcome, 2900);
  };
  const light = () => {
    if (lighting || gate.hasAttribute('data-lit')) return;
    lighting = true;
    const box = stage.getBoundingClientRect();
    const torch = flame.getBoundingClientRect();
    if (!reduceMotion.matches && flame.animate) {
      const dx = box.x + box.width*.5 - (torch.x + torch.width*.87);
      const dy = box.y + box.height*.235 - (torch.y + torch.height*.4);
      torchTravel = flame.animate([
        { translate:'0 0' },
        { translate:`${dx*.52}px ${Math.min(0,dy)-60}px`, offset:.52 },
        { translate:`${dx}px ${dy}px` },
      ],{ duration:1000, easing:'ease-in-out', fill:'forwards' });
      torchTravel.finished.then(finishLighting, () => {});
    } else finishLighting();
  };
  const skipOpening = () => {
    clearTimeout(welcomeTimer);
    torchTravel?.cancel();
    openMain();
  };
  find('skip').addEventListener('click', skipOpening);
  inside.addEventListener('click', () => {
    if (entering) return;
    entering = true;
    gate.setAttribute('data-exiting','');
    const enter = () => { if (gate.open) openMain(true); };
    if (reduceMotion.matches) enter();
    else window.setTimeout(enter, 1050);
  });
  gate.addEventListener('cancel', (event) => { event.preventDefault(); skipOpening(); });
  lightButton.addEventListener('click', light);

  let drag: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  let suppressPointerClick = false;
  flame.addEventListener('pointerdown', (e) => {
    if (lighting || !e.isPrimary || e.button !== 0) return;
    suppressPointerClick = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    flame.setPointerCapture(e.pointerId);
  });
  flame.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    drag.dx = e.clientX - drag.x;
    drag.dy = e.clientY - drag.y;
    flame.style.setProperty('--drag-x', `${drag.dx}px`);
    flame.style.setProperty('--drag-y', `${drag.dy}px`);
  });
  flame.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8;
    const bounds = target.getBoundingClientRect();
    const onLamp = e.clientX >= bounds.left + bounds.width * .1 && e.clientX <= bounds.right - bounds.width * .1
      && e.clientY >= bounds.top + bounds.height * .15 && e.clientY <= bounds.top + bounds.height * .69;
    suppressPointerClick = moved;
    drag = null;
    resetFlame();
    if (moved && onLamp) { lighting = true; finishLighting(); }
  });
  flame.addEventListener('lostpointercapture', () => { drag = null; resetFlame(); });
  flame.addEventListener('click', (e) => { if (!suppressPointerClick || e.detail === 0) light(); });

  const toast = find<HTMLElement>('toast');
  let toastTimer = 0;
  const showToast = (value: string) => {
    window.clearTimeout(toastTimer);
    toast.hidden = false;
    toast.textContent = value;
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 3300);
  };
  const sound = find<HTMLButtonElement>('sound');
  const audio = find<HTMLAudioElement>('audio');
  sound.hidden = false;
  sound.addEventListener('click', async () => {
    if (!audio.paused) { audio.pause(); return; }
    try { await audio.play(); } catch { showToast('Music could not be played.'); }
  });
  const renderSound = () => {
    sound.textContent = audio.paused ? 'Play music' : 'Pause music';
    sound.setAttribute('aria-pressed', String(!audio.paused));
  };
  audio.addEventListener('play', renderSound);
  audio.addEventListener('pause', renderSound);

  const copy = find<HTMLButtonElement>('copy');
  if (navigator.clipboard?.writeText) {
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(copy.dataset.value ?? ''); showToast('Location copied.'); }
      catch { showToast('Could not copy. You can select the location text instead.'); }
    });
  }
  const share = find<HTMLButtonElement>('share');
  if (/^https?:$/.test(location.protocol) && (navigator.share || navigator.clipboard?.writeText)) {
    share.hidden = false;
    share.addEventListener('click', async () => {
      const url = new URL(location.pathname, location.origin).href;
      if (navigator.share) {
        try { await navigator.share({ title: openingTop.textContent?.trim() || 'Wedding invitation', url }); return; }
        catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(url); showToast('Invitation link copied.'); }
      catch { showToast('Could not share. You can copy the link from your address bar.'); }
    });
  }
  const petals = find<HTMLElement>('petal-burst');
  let petalTimer = 0;
  const shower = () => {
    if (reduceMotion.matches) return;
    petals.hidden = true;
    void petals.offsetWidth;
    petals.hidden = false;
    clearTimeout(petalTimer);
    petalTimer = window.setTimeout(() => { petals.hidden = true; }, 2800);
  };
  find('blessing').hidden = false;
  const bless = () => {
    find('family-stage').setAttribute('data-lit','');
    find('blessing-status').textContent = 'A little light and a lifetime of joy.';
    shower();
  };
  find('blessing').addEventListener('click', bless);
  find('center-lamp').hidden = false;
  find('center-lamp').addEventListener('click', bless);
  find('petals').hidden = false;
  find('petals').addEventListener('click', () => { shower(); showToast('A little celebration for the couple.'); });

  const rsvp = find<HTMLFormElement>('rsvp');
  const choices = find('rsvp-choices');
  const updateReply = () => {
    const decline = new FormData(rsvp).get('reply') === 'decline';
    choices.hidden = decline;
    choices.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach(el => { el.disabled = decline; });
  };
  rsvp.hidden = false;
  rsvp.addEventListener('change', updateReply);
  rsvp.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = new FormData(rsvp);
    const name = String(form.get('name') ?? '').trim();
    const status = find('rsvp-status');
    if (!name) { status.textContent = 'Enter a sample guest name.'; return; }
    if (form.get('reply') === 'accept' && !form.getAll('event').length) {
      status.textContent = 'Choose at least one celebration.';
      return;
    }
    status.textContent = `Sample response previewed for ${name}. Nothing was sent.`;
  });
  const wish = find<HTMLFormElement>('wish');
  const wishCards = find('wishes');
  wish.hidden = false;
  wish.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = String(new FormData(wish).get('wish') ?? '').trim().slice(0, 180);
    if (!text) { find('wish-status').textContent = 'Enter a sample wish first.'; return; }
    const card = document.createElement('blockquote');
    const caption = document.createElement('cite');
    card.textContent = `“${text}”`;
    caption.textContent = 'Your sample wish';
    card.append(caption);
    wishCards.append(card);
    if (wishCards.children.length > 12) wishCards.children[2]?.remove();
    wish.reset();
    find('wish-status').textContent = 'Sample wish added for this visit.';
  });

  root.querySelectorAll<HTMLButtonElement>('[data-aa-event]').forEach(button => {
    const modal = root.querySelector<HTMLDialogElement>(`[data-aa-event-modal="${button.dataset.aaEvent}"]`);
    if (typeof modal?.showModal !== 'function') return;
    const fallback = button.closest('article')?.querySelector<HTMLElement>('[data-aa-event-fallback]');
    if (fallback) fallback.hidden = true;
    button.hidden = false;
    button.addEventListener('click', () => modal.showModal());
    modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });
  });

  const gallery = find('gallery');
  const slides = [...root.querySelectorAll<HTMLElement>('[data-aa-slide]')];
  const galleryButtons = [...gallery.querySelectorAll<HTMLButtonElement>('button')];
  gallery.hidden = false;
  galleryButtons.forEach((button, index) => button.addEventListener('click', () => {
    galleryButtons.forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)));
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
  }));

  const clock = find('clock');
  const units = clock.querySelectorAll<HTMLElement>('span');
  const finish = Date.parse(root.dataset.date || '');
  const tick = () => {
    const seconds = Math.max(0, Math.floor((finish - Date.now()) / 1000));
    const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
    units.forEach((unit, i) => { unit.textContent = String(values[i]).padStart(2, '0'); });
  };
  if (Number.isFinite(finish)) {
    clock.hidden = false;
    tick();
    if (finish > Date.now()) {
      const timer = window.setInterval(() => {
        tick();
        if (Date.now() >= finish) clearInterval(timer);
      }, 1000);
    }
  }
  if (!reduceMotion.matches) {
    const captions = [...root.querySelectorAll<HTMLElement>('.aa-hero-line span')];
    if (captions.length > 1) {
      let current = 0;
      window.setInterval(() => {
        if (gate.open || document.hidden) return;
        captions[current].classList.remove('aa-current');
        current = (current+1) % captions.length;
        captions[current].classList.add('aa-current');
      }, 3600);
    }
    if ('IntersectionObserver' in window) {
      const reveal = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) { entry.target.classList.add('aa-in'); reveal.unobserve(entry.target); }
        }
      }, { threshold: .07 });
      root.querySelectorAll('.aa-section-head,.aa-couple figure,.aa-chapters li,.aa-event').forEach(element => {
        if (element.getBoundingClientRect().top <= innerHeight) return;
        element.classList.add('aa-scroll-enter');
        reveal.observe(element);
      });
    }
  }
  if (typeof gate.showModal === 'function' && !location.hash && !reduceMotion.matches) {
    gate.showModal();
    lightButton.focus({ preventScroll:true });
  }
}
