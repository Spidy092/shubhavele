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
  let bloom = .35;
  let pull = 0;
  let heroVisible = true;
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
  const largeRose = roseSurface(find('.bm-garden canvas'), invalidate);

  // Measure from untransformed section boxes. Reversing scroll retraces
  // the same path, including when a guest jumps via a keyboard control.
  function layout() {
    if (!active()) return;
    const h = window.innerHeight;
    const top = window.scrollY;
    const departure = clamp(top / hero.offsetHeight);
    if (heroVisible && departure === 1) ctx?.clearRect(0, 0, innerWidth, innerHeight);
    heroVisible = departure < 1;
    const letterTop = transitions.topOf(intro);
    const flowerTop = transitions.topOf(garden);
    gardenVisible = flowerTop + garden.offsetHeight > 0 && letterTop < h;
    const isSticky = getComputedStyle(garden).position === 'sticky';
    const position = isSticky
      ? (h * .75 - letterTop) / Math.max(1, intro.offsetHeight - .22 * h)
      : (h - flowerTop) / (h * .67 + garden.offsetHeight * .26);
    openness = smooth(clamp(position));
    const coastTop = transitions.topOf(sea);
    const progress = Array.from(entrances, node => {
      const start = transitions.topOf(node);
      return smooth(clamp((h - start) / Math.min(h * .52, node.offsetHeight * .78 + 115)));
    });
    const drawn = .06 + .94 * clamp(top / Math.max(1, document.documentElement.scrollHeight - h));
    transitions.update(top, h, window.innerWidth);
    stem.dataset.stemProgress = drawn.toFixed(3);
    stemPath.style.strokeDashoffset = String(1 - drawn);
    for (const leaf of leaves) leaf.classList.toggle('is-grown', drawn >= Number(leaf.dataset.bmStemLeaf));
    paper.style.setProperty('--depart', String(departure));
    garden.style.setProperty('--open', String(openness));
    const dusk = smooth(clamp((h - coastTop) / (h * .85)));
    sea.style.setProperty('--dusk', dusk.toFixed(3));
    entrances.forEach((node, index) => node.style.setProperty('--enter', progress[index].toFixed(4)));
  }

  function update(now: number) {
    frame = 0;
    if (dirty) {
      layout();
      dirty = false;
    }
    if (!active() || document.hidden) return;
    const elapsed = Math.min(64, now - previous);
    const easing = 1 - Math.exp(-elapsed / 115);
    x += (pointerX - x) * easing;
    y += (pointerY - y) * easing;
    time += elapsed / 1000;
    previous = now;
    if (heroVisible && now - lastPaint >= 30) {
      lastPaint = now;
      paper.style.setProperty('--pan-x', (x * 9).toFixed(2) + 'px');
      paper.style.setProperty('--pan-y', (y * 7).toFixed(2) + 'px');
      if (ctx) drift(ctx, time, window.scrollY, innerWidth, innerHeight);
      const unfold = smooth(clamp((bloom - .35) * 3.6));
      smallRose(.12 + unfold * .88, unfold * 1.48 + x * .32 + pull * .008, -.88 + unfold * .73 + y * .17);
    }
    if (gardenVisible) {
      largeRose(.08 + openness * .92, -.75 + openness * 2.04 + x * .44, -.77 + openness * .66 + y * .23);
    }
    if (heroVisible || (gardenVisible && Math.abs(x - pointerX) + Math.abs(y - pointerY) > .004)) {
      frame = requestAnimationFrame(update);
    }
  }

  function resize() {
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    petals.width = Math.round(innerWidth * scale);
    petals.height = Math.round(innerHeight * scale);
    ctx?.setTransform(scale, 0, 0, scale, 0, 0);
    invalidate();
  }

  function syncMotion() {
    pause.hidden = reduced.matches;
    root.dispatchEvent(new Event('bm-motion-change'));
    pause.setAttribute('aria-label', paused ? 'Resume motion' : 'Pause motion');
    root.toggleAttribute('data-bm-motion', active());
    if (!active()) {
      transitions.clear();
      ctx?.clearRect(0, 0, innerWidth, innerHeight);
    }
    invalidate();
  }
  pause.addEventListener('click', () => {
    paused = !paused;
    syncMotion();
  });
  reduced.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', invalidate);
  window.addEventListener('pageshow', invalidate);
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('scroll', invalidate, { passive: true });
  window.addEventListener('pointermove', event => {
    if (!active() || event.pointerType !== 'mouse' || !(heroVisible || gardenVisible)) return;
    pointerX = event.clientX / innerWidth * 2 - 1;
    pointerY = event.clientY / innerHeight * 2 - 1;
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(invalidate).observe(root);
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
