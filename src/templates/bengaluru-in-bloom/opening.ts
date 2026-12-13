import { clamp, gardenEntrance, scrollScenes } from './motion';

export function lightGarden(root: HTMLElement) {
  const open = root.querySelector<HTMLAnchorElement>('[data-bloom-open]')!;
  const cover = root.querySelector<HTMLElement>('.bloom-cover')!;
  const garden = root.querySelector<HTMLElement>('#garden')!;
  const day = root.querySelector<HTMLElement>('.bloom-day')!;
  const ceremony = root.querySelector<HTMLElement>('#details')!;
  const programme = root.querySelector<HTMLElement>('#programme')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  // The seal and gate use the configured duration. Leave the remaining
  // time for daylight and the letter to unfold.
  const duration = Number(garden.dataset.duration) / .6;
  const countdown = root.querySelector<HTMLElement>('.bloom-countdown');
  if (countdown && Date.parse(root.dataset.date!) > Date.now()) countdown.hidden = false;

  let entrance: ReturnType<typeof gardenEntrance> | undefined;
  let scenes: ReturnType<typeof scrollScenes> | undefined;
  let top = 0;
  let distance = 1;
  let position = window.scrollY;
  let previousTime = 0;
  let frame = 0;
  let automatic: { start: number; from: number } | undefined;

  function paint(y: number) {
    position = y;
    entrance?.seek(clamp((y - top) / distance));
    scenes?.seek(y);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    automatic = undefined;
  }
  function arrive(target: HTMLElement) {
    stop();
    if (target === ceremony) {
      window.scrollTo({top:top + distance, behavior:'instant'});
    } else {
      target.scrollIntoView({behavior:'instant'});
    }
    paint(window.scrollY);
    target.focus({preventScroll:true});
  }
  function update(now: number) {
    frame = 0;
    if (automatic) {
      const progress = clamp((now - automatic.start) / duration);
      if (progress === 1) return arrive(ceremony);
      const y = automatic.from + (top + distance - automatic.from) * progress;
      window.scrollTo({top:y, behavior:'instant'});
      paint(y);
    } else {
      const y = window.scrollY;
      // Wheel detents arrive in jumps. Smooth just the artwork, leaving
      // the document, scrollbar and touch momentum under browser control.
      const delta = y - position;
      if (Math.abs(delta) < .45 || Math.abs(delta) > innerHeight) return paint(y);
      const elapsed = Math.max(1, Math.min(now - previousTime, 50));
      paint(position + delta * (1 - Math.exp(-elapsed / 53)));
    }
    previousTime = now;
    frame = requestAnimationFrame(update);
  }
  function schedule() {
    if (frame || !scenes) return;
    previousTime = performance.now() - 16;
    frame = requestAnimationFrame(update);
  }
  function measure() {
    top = garden.getBoundingClientRect().top + window.scrollY;
    distance = cover.offsetHeight;
    garden.style.setProperty('--cover-height', distance + 'px');
    const lights = cover.querySelector<HTMLElement>('.bloom-illumination')!;
    const image = cover.querySelector('img')!;
    if (image.naturalWidth) {
      const ratio = image.naturalWidth / image.naturalHeight;
      const width = Math.max(cover.clientWidth, distance * ratio);
      lights.style.width = width + 'px';
      lights.style.height = width / ratio + 'px';
      lights.style.top = (distance / 2 - (matchMedia('(min-aspect-ratio: 17/10)').matches ? .1 * (width / ratio - distance) : 0)) + 'px';
    }
    scenes?.measure(day, top + distance);
    paint(window.scrollY);
  }
  function configure() {
    const opening = automatic;
    stop();
    entrance?.cancel();
    scenes?.cancel();
    garden.classList.toggle('bloom-staged', !reduced.matches && duration > 0);
    entrance = !reduced.matches && duration > 0 ? gardenEntrance(garden) : undefined;
    scenes = reduced.matches ? undefined : scrollScenes(root);
    measure();
    if (opening) arrive(ceremony);
  }

  open.addEventListener('keydown', event => {
    if (event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) open.click();
  });
  open.addEventListener('click', event => {
    event.preventDefault();
    if (!entrance || automatic) return arrive(ceremony);
    automatic = {start:performance.now(), from:window.scrollY};
    schedule();
  });
  root.querySelector('[data-bloom-skip]')!.addEventListener('click', event => {
    event.preventDefault();
    arrive(programme);
  });
  root.querySelector('[data-bloom-return]')!.addEventListener('click', event => {
    event.preventDefault();
    arrive(garden);
    open.focus({preventScroll:true});
  });
  // Sticky layers share a viewport. Tab can focus the covered layer
  // without the browser moving it back into view.
  cover.addEventListener('focusin', event => {
    if (!entrance || position <= top || !(event.target instanceof HTMLElement)) return;
    if (event.target.matches(':focus-visible')) {
      stop();
      window.scrollTo({top, behavior:'instant'});
      paint(top);
    }
  });
  ceremony.addEventListener('focusin', event => {
    if (event.target !== ceremony && entrance && position < top + distance) {
      stop();
      window.scrollTo({top:top + distance, behavior:'instant'});
      paint(top + distance);
    }
  });
  document.addEventListener('keydown', event => {
    if (!automatic || event.defaultPrevented) return;
    if (event.key === 'Escape' || event.key === 'Tab') arrive(ceremony);
    else automatic = undefined;
  });
  const interrupt = () => { automatic = undefined; };
  window.addEventListener('wheel', interrupt, {passive:true});
  window.addEventListener('touchstart', interrupt, {passive:true});
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', measure);
  window.addEventListener('pagehide', stop);
  reduced.addEventListener('change', configure);
  cover.querySelector('img')!.addEventListener('load', measure);
  const observer = new ResizeObserver(measure);
  observer.observe(root);
  observer.observe(cover);
  configure();
  if (location.hash === '#details') arrive(ceremony);
}
