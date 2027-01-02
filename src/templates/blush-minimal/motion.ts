import { createTransitions } from './transitions';
import { createRose } from './rose-mesh';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => n * n * (3 - 2 * n);

// Project a curling petal turning in the air. Edge-on petals catch a
// narrow highlight and cast a smaller, softer shadow on the paper.
function drift(ctx: CanvasRenderingContext2D, time: number, scroll: number, width: number, height: number) {
  ctx.clearRect(0, 0, width, height);
  const mobile = width < 760;
  for (let i = 0; i < (mobile ? 8 : 16); i++) {
    const seed = i * 2.4;
    const depth = .5 + .5 * Math.cos(seed);
    const angle = time * (.62 + depth * .42) + seed + scroll * .002;
    const phase = (time / (16 - 7 * depth) + i * .382 + .22 + scroll * (.26 + depth * .6) / height) % 1;
    const x = width * (.5 + (i % 2 ? 1 : -1) *
      ((mobile ? .438 : .318) + Math.sin(angle * .7) * (mobile ? .048 : .112) + .045 * Math.cos(seed)));
    const y = (height + 100) * phase - 50;
    if (!i) {
      ctx.canvas.dataset.petalX = x.toFixed(1);
      ctx.canvas.dataset.petalY = y.toFixed(1);
    }
    const size = (mobile ? 6 : 9) + depth * (mobile ? 7 : 13);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * .74);
    ctx.scale(size, size * (.16 + .84 * Math.abs(Math.cos(angle))));
    ctx.globalAlpha = (.54 + .42 * depth) * Math.min(1, phase * 12, (1 - phase) * 12);
    ctx.shadowColor = '#69211446';
    ctx.shadowOffsetX = size * .28;
    ctx.shadowOffsetY = size * .62;
    ctx.shadowBlur = size * .72;
    const pigment = ctx.createLinearGradient(-.75, -.85, .48, .92);
    pigment.addColorStop(0, '#fff1dc');
    pigment.addColorStop(.32, '#ffb4aa');
    pigment.addColorStop(.8, Math.sin(angle) > 0 ? '#cc5664' : '#ed9296');
    pigment.addColorStop(1, '#ffd6c6');
    ctx.fillStyle = pigment;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.bezierCurveTo(-.63, .57, -1.45, -.52, -.61, -.86);
    ctx.bezierCurveTo(-.21, -1, .04, -.72, .4, -.92);
    ctx.bezierCurveTo(1.27, -.86, 1, .54, 0, 1);
    ctx.fill();
    ctx.restore();
  }
}

// Keep the engraved rose until the GPU has produced its first frame.
// Rebuild the mesh after a context loss without interrupting navigation.
function roseSurface(canvas: HTMLCanvasElement, invalidate: () => void) {
  let draw: ReturnType<typeof createRose> | undefined;
  let last = '';
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    canvas.classList.remove('is-ready');
    draw = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = undefined;
    last = '';
    invalidate();
  });
  return (progress: number, yaw: number, tilt: number) => {
    const key = [progress, yaw, tilt].map(n => n.toFixed(3)).join('/');
    if (key === last) return;
    last = key;
    if (draw === undefined) {
      try {
        draw = createRose(canvas);
      } catch {
        draw = null;
      }
    }
    if (!draw) return;
    draw(progress, yaw, tilt);
    canvas.classList.add('is-ready');
  };
}

export function animateGarden(root: HTMLElement, reduced: MediaQueryList) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const main = find('.bm-main');
  const footer = find('.bm-footer');
  const hero = find('.bm-hero');
  const paper = find('.bm-paper');
  const garden = find('.bm-garden');
  const intro = find('.bm-intro');
  const sea = find('.bm-sea');
  const pause = find<HTMLButtonElement>('.bm-motion');
  const petals = find<HTMLCanvasElement>('[data-bm-petal-canvas]');
  const ctx = petals.getContext('2d');
  const stem = find('[data-bm-stem]');
  const stemPath = stem.querySelector<SVGPathElement>('path')!;
  const leaves = stem.querySelectorAll<SVGPathElement>('[data-bm-stem-leaf]');
  const entrances = root.querySelectorAll<HTMLElement>(
    '.bm-family-letter, .bm-occasion, .bm-programme-row, .bm-portrait, .bm-milestones-list, .wish-card',
  );
  let paused = false;
  let frame = 0;
  let dirty = true;
  let needsMeasure = true;
  let bloom = .35;
  let pull = 0;
  let heroVisible = true;
  let visualTop = 0;
  let lastGesture = -Infinity;
  let following = false;
  let gardenVisible = false;
  let openness = 0;
  let pointerX = 0, pointerY = 0;
  let x = 0, y = 0;
  let previous = 0;
  let lastPaint = -100;
  let time = 0;

  const active = () => !paused && !reduced.matches;
  function invalidate() {
    dirty = true;
    if (!frame && !document.hidden) frame = requestAnimationFrame(update);
  }
  const transitions = createTransitions(root, invalidate);
  const smallRose = roseSurface(find('.bm-bloom-stage canvas'), invalidate);
  const model = find<HTMLCanvasElement>('.bm-garden canvas');
  model.width = model.height = innerWidth < 760 ? 320 : 400;
  const largeRose = roseSurface(model, invalidate);

  // Read the layout in one batch after a resize, font load or content edit.
  // Normal scroll frames only need the current native scroll position.
  function measure() {
    transitions.measure();
    const height = window.innerHeight;
    return {
      height, width: window.innerWidth,
      end: main.getBoundingClientRect().height - height,
      footerHeight: footer.getBoundingClientRect().height,
      range: Math.max(1, document.documentElement.scrollHeight - height),
      cover: hero.offsetHeight,
      letter: transitions.topOf(intro), letterHeight: intro.offsetHeight,
      flower: transitions.topOf(garden), flowerHeight: garden.offsetHeight,
      sideBySide: transitions.sideBySide.matches,
      coast: transitions.topOf(sea),
      items: Array.from(entrances, node => ({
        node, top: transitions.topOf(node),
        distance: Math.min(height * .52, node.offsetHeight * .78 + 115),
      })),
    };
  }
  let layout: ReturnType<typeof measure>;

  function scroll(elapsed: number) {
    if (needsMeasure) {
      layout = measure();
      root.style.setProperty('--main-end', layout.end + 'px');
      root.style.setProperty('--footer-height', layout.footerHeight + 'px');
      needsMeasure = false;
    }
    const { height: h, width, cover, letter, letterHeight, flower, flowerHeight } = layout;
    const actual = Math.max(0, window.scrollY);
    const top = transitions.update(actual, h, width, elapsed, following ? visualTop : actual);
    // Pin the end of main and the start of the footer to the same edge.
    const reveal = Math.max(0, top - layout.end);
    root.style.setProperty('--footer-reveal', reveal + 'px');
    root.toggleAttribute('data-bm-at-end', top >= layout.end);
    visualTop = top;
    dirty = top !== actual;
    following = dirty;
    const departure = clamp(top / cover);
    if (heroVisible && departure >= .38) ctx?.clearRect(0, 0, width, h);
    heroVisible = departure < .38;
    // If a guest starts scrolling before the idle warmup, draw the bud
    // while it is still behind the band so the first visible frame is ready.
    gardenVisible = departure >= .32 && (layout.sideBySide ? letter + letterHeight : flower + flowerHeight) > top;
    const position = layout.sideBySide
      ? (h * .75 + top - letter) / Math.max(1, letterHeight - .22 * h)
      : (h + top - flower) / (h * .67 + flowerHeight * .26);
    openness = smooth(clamp(position));
    const drawn = .06 + .94 * clamp(top / layout.range);
    paper.style.visibility = departure < 1 ? '' : 'hidden';
    stem.dataset.stemProgress = drawn.toFixed(3);
    stemPath.style.strokeDashoffset = String(1 - drawn);
    for (const leaf of leaves) leaf.classList.toggle('is-grown', drawn >= Number(leaf.dataset.bmStemLeaf));
    paper.style.setProperty('--depart', String(departure));
    garden.style.setProperty('--open', String(openness));
    const dusk = smooth(clamp((h + top - layout.coast) / (h * .85)));
    sea.style.setProperty('--dusk', dusk.toFixed(3));
    for (const item of layout.items) {
      const value = smooth(clamp((h + top - item.top) / item.distance));
      item.node.style.setProperty('--enter', value.toFixed(4));
    }
  }

  function update(now: number) {
    frame = 0;
    if (!active() || document.hidden) return;
    const elapsed = now - previous > 100 ? 16 : Math.min(64, now - previous);
    if (dirty) scroll(elapsed);
    const easing = 1 - Math.exp(-elapsed / 115);
    x += (pointerX - x) * easing;
    y += (pointerY - y) * easing;
    time += elapsed / 1000;
    previous = now;
    if (heroVisible && now - lastPaint >= 30) {
      lastPaint = now;
      paper.style.setProperty('--pan-x', (x * 9).toFixed(2) + 'px');
      paper.style.setProperty('--pan-y', (y * 7).toFixed(2) + 'px');
      if (ctx) drift(ctx, time, visualTop, layout.width, layout.height);
      const unfold = smooth(clamp((bloom - .35) * 3.6));
      if (!visualTop || pull) {
        smallRose(.12 + unfold * .88, unfold * 1.48 + x * .32 + pull * .008, -.88 + unfold * .73 + y * .17);
      }
    }
    if (gardenVisible) {
      largeRose(.08 + openness * .92, -.75 + openness * 2.04 + x * .44, -.77 + openness * .66 + y * .23);
    }
    if (dirty || heroVisible || (gardenVisible && Math.abs(x - pointerX) + Math.abs(y - pointerY) > .004)) {
      frame = requestAnimationFrame(update);
    }
  }

  // Only continuous user input gets a trailing animation. Leave keyboard
  // navigation, focus jumps, page restoration and programmatic scrolling direct.
  function gesture() {
    lastGesture = performance.now();
  }

  function jump() {
    lastGesture = -Infinity;
    following = false;
    invalidate();
  }

  function onScroll() {
    const now = performance.now();
    if (active() && now - lastGesture < 180) {
      following = true;
      lastGesture = now; // Include native momentum after the finger lifts.
    }
    invalidate();
  }

  function resize() {
    needsMeasure = true;
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    const width = Math.round(innerWidth * scale);
    const height = Math.round(innerHeight * scale);
    if (petals.width !== width) petals.width = width;
    if (petals.height !== height) petals.height = height;
    ctx?.setTransform(scale, 0, 0, scale, 0, 0);
    // A collapsing mobile toolbar changes the height during the swipe.
    if (layout && layout.width === innerWidth && Math.abs(layout.height - innerHeight) < layout.height * .25) {
      invalidate();
    } else {
      jump();
    }
  }

  function syncMotion() {
    needsMeasure = true;
    pause.hidden = reduced.matches;
    root.dispatchEvent(new Event('bm-motion-change'));
    pause.setAttribute('aria-label', paused ? 'Resume motion' : 'Pause motion');
    root.toggleAttribute('data-bm-motion', active());
    if (!active()) {
      transitions.clear();
      root.removeAttribute('data-bm-at-end');
      paper.style.removeProperty('visibility');
      ctx?.clearRect(0, 0, innerWidth, innerHeight);
    }
    jump();
  }
  pause.addEventListener('click', () => {
    paused = !paused;
    syncMotion();
  });
  reduced.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', jump);
  window.addEventListener('pageshow', jump);
  window.addEventListener('keydown', jump, true);
  root.addEventListener('focusin', jump, true);
  window.addEventListener('wheel', gesture, { passive: true });
  window.addEventListener('touchmove', gesture, { passive: true });
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('pointermove', event => {
    if (!active() || event.pointerType !== 'mouse' || !(heroVisible || gardenVisible)) return;
    pointerX = event.clientX / innerWidth * 2 - 1;
    pointerY = event.clientY / innerHeight * 2 - 1;
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => {
      needsMeasure = true;
      invalidate();
    });
    observer.observe(root);
    root.querySelectorAll('[data-bm-page], .bm-wrap').forEach(node => observer.observe(node));
  }
  if ('requestIdleCallback' in window) {
    requestIdleCallback(() => {
      if (!active() || document.hidden) return;
      transitions.prepareBand();
      requestIdleCallback(() => {
        if (active() && !document.hidden && !window.scrollY) largeRose(.08, -.75, -.77);
      });
    });
  }
  resize();
  syncMotion();
  return {
    paused: () => !active(),
    setBloom: (value: number, drift: number) => {
      bloom = value;
      pull = drift;
    },
  };
}
