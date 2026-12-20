// A guest can tap while the jacket and label are still moving onto the page.
function coverPose(stage: HTMLElement) {
  const style = (selector: string) => getComputedStyle(stage.querySelector(selector)!);
  const glint = style('.mg-glint');
  return {
    disc: style('.mg-vinyl').transform,
    label: style('.mg-label').transform,
    jacket: style('.mg-jacket').transform,
    title: style('.mg-intro').transform,
    glint: { opacity: glint.opacity, transform: glint.transform },
  };
}

// One record leaves the jacket, turns in the light, then slips into the note.
// Measure both positions once, before any transforms change the geometry.
function playRecord(root: HTMLElement, duration: number, motions: Animation[], initial?: ReturnType<typeof coverPose>) {
  const record = root.querySelector<HTMLElement>('.mg-record')!;
  const disc = record.querySelector<HTMLElement>('.mg-vinyl')!;
  const start = record.getBoundingClientRect();
  const end = root.querySelector('.mg-rest .mg-vinyl')!.getBoundingClientRect();
  const centreX = start.left + start.width / 2;
  const centreY = start.top + start.height / 2;
  const offset = disc.offsetLeft + (disc.offsetWidth - record.offsetWidth) / 2;
  const width = root.clientWidth;
  const height = root.querySelector('.mg-stage')!.clientHeight;
  const size = Math.min(width * .78, height * .67);
  const easeOut = 'cubic-bezier(.18,.74,.23,1)';
  const travel = 'cubic-bezier(.51,0,.22,1)';
  const pose = (x: number, y: number, diameter: number) => {
    const scale = diameter / disc.offsetWidth;
    return `translate(${x - centreX - offset * scale}px,${y - centreY}px) rotate(0deg) scale(${scale})`;
  };
  const land = pose(end.left + end.width / 2, end.top + end.height / 2, end.width);

  function animate(selector: string, frames: Keyframe[]) {
    // Hold the first and last poses outside each part's window. Otherwise
    // Web Animations interpolates back to the underlying stylesheet.
    const last = frames[frames.length - 1];
    if (frames[0].offset) frames.unshift({ ...frames[0], offset: 0 });
    if (last.offset && last.offset < 1) frames.push({ ...last, offset: 1 });
    motions.push(root.querySelector(selector)!.animate(frames, { duration, fill: 'both' }));
  }

  animate('.mg-record', [
    { transform: getComputedStyle(record).transform, easing: travel },
    { transform: pose(width / 2, height / 2, size), offset: .46, easing: easeOut },
    { transform: pose(width / 2, height / 2, size * 1.035), offset: .58, easing: travel },
    { transform: land, offset: .94 },
    { transform: land },
  ]);
  animate('.mg-jacket', [
    { transform: initial?.jacket ?? 'none', easing: easeOut },
    { transform: 'translateX(4%) rotate(3deg)', offset: .07, easing: travel },
    { transform: 'translateX(-83%) rotate(-12deg)', offset: .28, opacity: 1 },
    { transform: 'translateX(-155%) rotate(-25deg)', offset: .43, opacity: 0 },
  ]);
  animate('.mg-glint', [
    initial?.glint ?? { opacity: 0, transform: 'scale(.3)' },
    { opacity: 1, transform: 'scale(1.2)', offset: .075 },
    { opacity: 0, transform: 'scale(.1)', offset: .2 },
  ]);
  for (const selector of ['.mg-intro', '.mg-open']) {
    animate(selector, [
      { opacity: 1, transform: selector === '.mg-intro' ? initial?.title ?? 'none' : 'none', easing: easeOut },
      { opacity: 0, transform: `translateY(${selector === '.mg-intro' ? -32 : 32}px)`, offset: .19 },
    ]);
  }
  // Reflections move more slowly than the printed label under a stationary light.
  animate('.mg-record .mg-vinyl', [
    { transform: initial?.disc ?? 'none', easing: easeOut },
    { transform: 'rotate(0deg)', offset: .1, easing: travel },
    { transform: 'rotate(42deg)', offset: .47, easing: travel },
    { transform: 'rotate(0deg)', offset: .94 },
  ]);
  animate('.mg-record .mg-label', [
    { transform: initial?.label ?? 'none', easing: easeOut },
    { transform: 'rotate(0deg)', offset: .12, easing: 'cubic-bezier(.38,0,.12,1)' },
    { transform: 'rotate(360deg)', offset: .89 },
  ]);
  animate('.mg-burst', [
    { opacity: 0, transform: 'translate(-50%,-50%) scale(.42) rotate(-10deg)', offset: .28, easing: easeOut },
    { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', offset: .48 },
    { opacity: 0, transform: 'translate(-50%,-50%) scale(1.16) rotate(6deg)', offset: .72 },
  ]);
  animate('.mg-sky', [{ opacity: 1, offset: .57 }, { opacity: 0, offset: .88 }]);
  animate('.mg-inside', [
    { transform: 'translateY(100%)', offset: .56, easing: 'cubic-bezier(.42,0,.15,1)' },
    { transform: 'translateY(-5px)', offset: .915, easing: easeOut },
    { transform: 'translateY(0)' },
  ]);
}

export function wireOpening(root: HTMLElement) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stage = root.querySelector<HTMLElement>('.mg-stage')!;
  const inside = root.querySelector<HTMLElement>('.mg-inside')!;
  const open = root.querySelector<HTMLAnchorElement>('[data-open]')!;
  const skip = root.querySelector<HTMLAnchorElement>('[data-motion-skip]')!;
  const play = root.querySelector<HTMLButtonElement>('[data-play-opening]')!;
  const replay = root.querySelector<HTMLButtonElement>('[data-replay-opening]')!;
  const duration = Number(root.dataset.duration);
  const canPlay = duration > 0 && typeof root.animate === 'function';
  const motions: Animation[] = [];
  let initial: ReturnType<typeof coverPose> | undefined;
  const sections = inside.querySelectorAll('section:not(.mg-letter)');
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || root.dataset.view !== 'open') continue;
      target.setAttribute('data-arrived', '');
      observer?.unobserve(target);
    }
  });

  function cancel() {
    for (const motion of motions) {
      motion.onfinish = null;
      motion.cancel();
    }
    motions.length = 0;
  }

  function show(hash: string, focus = true) {
    const fromCover = root.dataset.view === 'opening' && motions.length > 0;
    cancel();
    const entered = hash === '#invitation' || hash === '#details';
    const wasOpen = root.dataset.view === 'open';
    root.dataset.view = entered ? 'open' : 'cover';
    root.toggleAttribute('data-direct-entry', hash === '#invitation' && !fromCover && !wasOpen);
    stage.inert = entered;
    inside.inert = !entered;
    if (!entered) {
      observer?.disconnect();
      sections.forEach(section => section.removeAttribute('data-arrived'));
      root.querySelector('video')?.pause();
      stage.scrollTop = 0;
    } else if (!wasOpen) {
      sections.forEach(section => observer?.observe(section));
    }
    if (focus) {
      const target = entered ? root.querySelector<HTMLElement>(hash)! : open;
      target.focus({ preventScroll: true });
      if (entered) target.scrollIntoView({ behavior: 'instant' });
      else window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function visit(hash: string) {
    if (location.hash !== hash) history.pushState(null, '', hash);
    show(hash);
  }

  function finish() {
    if (root.dataset.view === 'opening') visit(open.hash);
  }

  function run(elapsed = 0) {
    try {
      playRecord(root, duration, motions, initial);
      if (elapsed) for (const motion of motions) motion.currentTime = elapsed;
      motions[0].onfinish = finish;
    } catch {
      // A missing animation feature must never strand the guest on the cover.
      finish();
    }
  }

  function start(explicit = false) {
    if (root.dataset.view !== 'cover') return;
    if (!canPlay || (reduce.matches && !explicit)) return visit(open.hash);
    initial = explicit ? undefined : coverPose(stage);
    root.dataset.view = 'opening';
    skip.focus({ preventScroll: true });
    stage.inert = true;
    run();
  }

  // A browser bar resizing or a phone rotating must not count as a skip.
  function remeasure() {
    if (!motions.length) return;
    const elapsed = Number(motions[0].currentTime);
    cancel();
    run(elapsed);
  }

  play.hidden = !canPlay || !reduce.matches;
  replay.hidden = !canPlay;
  play.addEventListener('click', () => start(true));
  replay.addEventListener('click', () => {
    show('', false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    start(true);
  });
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.shiftKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      if (link.hash === open.hash) start();
      else visit(link.hash);
    });
  }
  show(location.hash, false);
  reduce.addEventListener('change', () => {
    play.hidden = !canPlay || !reduce.matches;
    if (reduce.matches) finish();
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') finish();
  });
  window.addEventListener('resize', remeasure);
  window.addEventListener('popstate', () => show(location.hash));
  window.addEventListener('pagehide', () => show(location.hash, false));

  return function previewCover() {
    history.replaceState(null, '', location.pathname + location.search);
    show('');
  };
}
