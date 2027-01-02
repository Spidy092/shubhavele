import { weddingBand } from './band';

function ease(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// A quick one-screen gesture should still show the full reveal. Ease the
// last few pixels and accelerate through excess distance on a long fling.
// A single target replaces any earlier input, so scenes never queue up.
function follow(current: number, target: number, height: number, elapsed: number) {
  const distance = Math.abs(target - current);
  if (distance < .5) return target;
  const step = height * elapsed / 980;
  const excess = Math.max(0, distance - height);
  const limit = step + excess * (1 - Math.exp(-elapsed / 135));
  const eased = distance * (1 - Math.exp(-elapsed / 95));
  return current + Math.sign(target - current) * Math.min(limit, eased);
}

// The sections keep their natural document positions. During one viewport of
// overlap, hold the outgoing page's last screen and bring in the next first screen.
export function createTransitions(root: HTMLElement, invalidate: () => void) {
  const pages = Array.from(root.querySelectorAll<HTMLElement>('[data-bm-page]'));
  const stage = root.querySelector<HTMLElement>('.bm-passage')!;
  const canvas = stage.querySelector('canvas')!;
  const garden = root.querySelector<HTMLElement>('.bm-garden')!;
  const letter = garden.closest<HTMLElement>('[data-bm-page]')!;
  const mark = root.querySelector<HTMLElement>('.bm-mark')!;
  const petals = stage.querySelectorAll<HTMLElement>('.bm-flurry i');
  const shots = new Map<HTMLElement, HTMLElement>();
  const boxes = new Map<HTMLElement, { left: number; top: number; width: number; height: number }>();
  const sideBySide = matchMedia('(min-width: 801px)');
  let roseX = 0, roseY = 0, markY = 0, diameter = 0;
  const offsets = new Map<HTMLElement, number>();
  const heights = new Map<HTMLElement, number>();
  for (const page of pages) {
    const shot = page.querySelector<HTMLElement>('.bm-horizon, .bm-arch, .bm-print');
    if (shot) shots.set(page, shot);
  }

  // A sticky element's offsetTop includes the distance the browser has
  // pinned it. Cache the normal flow instead, including fractional row sizes.
  function measure() {
    let start = 0;
    for (const page of pages) {
      const size = page.getBoundingClientRect().height;
      offsets.set(page, start);
      heights.set(page, size);
      start += size;
      const slot = shots.get(page)?.parentElement;
      if (slot) {
        boxes.set(page, {
          left: leftOf(slot), top: topOf(slot) - offsets.get(page)!,
          width: slot.offsetWidth, height: slot.offsetHeight,
        });
      }
    }

    roseX = leftOf(garden) + garden.offsetWidth / 2;
    roseY = topOf(garden) - offsets.get(letter)! + garden.offsetHeight / 2;
    markY = topOf(mark) - offsets.get(pages[pages.length - 1])! + mark.offsetHeight / 2;
    diameter = mark.offsetWidth;
  }

  function leftOf(node: HTMLElement) {
    let x = 0;
    for (let el: HTMLElement | null = node; el && !offsets.has(el); el = el.offsetParent as HTMLElement | null) {
      x += el.offsetLeft;
    }
    return x;
  }

  function topOf(node: HTMLElement) {
    let y = 0;
    for (let el: HTMLElement | null = node; el; el = el.offsetParent as HTMLElement | null) {
      if (offsets.has(el)) return y + offsets.get(el)!;
      y += el.offsetTop;
    }
    return y;
  }

  let lastPose = '';
  let draw: ReturnType<typeof weddingBand> | undefined;
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    draw = null;
    canvas.classList.remove('is-ready');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = undefined;
    lastPose = '';
    invalidate();
  });
  function prepareBand() {
    if (draw === undefined) {
      try {
        draw = weddingBand(canvas);
        draw?.(1.53, -.66, 1.3);
      } catch { draw = null; }
    }
  }

  const bands = canvas.parentElement!;
  function ring(yaw: number, pitch: number, roll: number, size: number, lift: number, alpha: number) {
    bands.style.opacity = String(alpha);
    if (!alpha) return;
    prepareBand();
    // The front-facing ring is rotationally symmetric. Let the compositor
    // enlarge its last frame as the viewer travels through the opening.
    const pose = yaw || pitch ? [yaw, pitch, roll].join('/') : 'front';
    if (draw && pose !== lastPose) {
      draw(yaw, pitch, roll);
      canvas.classList.add('is-ready');
      lastPose = pose;
    }
    bands.style.transform = `translate(-50%, -50%) translateY(${lift}px) scale(${size / 512})`;
  }

  // Petals travel along a spiral towards the camera. All motion is derived
  // from position so the exact same petals return on a reverse scroll.
  function scatter(t: number, direction: number, width: number, height: number) {
    const count = width <= 700 ? 14 : petals.length;
    for (let i = 0; i < count; i++) {
      const petal = petals[i];
      const depth = ((i * 13) % 17) / 17;
      const angle = i * 2.4 + direction * t * (1 + depth * 2.4);
      const distance = .08 + (.18 + depth * .68) * t;
      const x = Math.cos(angle) * distance * width;
      const y = Math.sin(angle) * distance * height + (.35 - t) * height * .22;
      const size = (.2 + depth) * (.3 + t * 1.65);
      petal.style.transform = `translate3d(${x}px,${y}px,0) rotate(${angle}rad) rotateX(${i + t * 7}rad) rotateY(${angle * .85 + t * 3}rad) scale(${size})`;
    }
  }

  // A keyboard user can tab into a page before its visual reveal has finished.
  // Put the focused control in the reading area without waiting for the mask.
  root.addEventListener('focusin', event => {
    const node = event.target;
    if (!(node instanceof HTMLElement) || !node.matches('a, button, input, textarea, [tabindex="0"]')) return;
    const page = node.closest<HTMLElement>('[data-arriving], [data-departing], [data-bm-hold]');
    if (!page || !node.matches(':focus-visible')) return;
    const center = topOf(node) + node.offsetHeight / 2;
    const start = offsets.get(page)!;
    const bottom = start + heights.get(page)!;
    const y = Math.max(start, Math.min(center - innerHeight / 2, bottom - innerHeight));
    window.scrollTo({ top: y, behavior: 'instant' });
  });

  let outgoing: HTMLElement | undefined;
  let incoming: HTMLElement | undefined;
  let held: HTMLElement | undefined;

  function release() {
    if (!held) return;
    delete held.dataset.bmHold;
    held.style.removeProperty('--rest-top');
    held.style.removeProperty('--rest-bottom');
    held = undefined;
  }

  function clear() {
    release();
    if (!incoming || !outgoing) return;
    delete outgoing.dataset.departing;
    delete incoming.dataset.arriving;
    delete outgoing.dataset.bmObscured;
    delete incoming.dataset.bmObscured;
    delete stage.dataset.passage;
    outgoing.style.removeProperty('--exit');
    outgoing.style.removeProperty('--pin');
    incoming.style.removeProperty('--pin');
    incoming.style.removeProperty('--rise');
    incoming.style.removeProperty('--arrive');
    incoming.style.removeProperty('--window');
    const shot = shots.get(incoming);
    if (shot) {
      for (const prop of ['--dx', '--dy', '--sx', '--sy', '--image-x', '--image-y', '--zoom']) shot.style.removeProperty(prop);
    }
    incoming = outgoing = undefined;
    garden.style.removeProperty('--rose-x');
    garden.style.removeProperty('--rose-y');
  }

  function update(actual: number, height: number, width: number, elapsed: number, previous: number) {
    const top = follow(previous, actual, height, elapsed);
    const index = pages.findIndex((page, i) => i > 0 && offsets.get(page)! > top);
    const next = pages[index];
    const last = index < 0 ? pages[pages.length - 1] : pages[index - 1];
    const end = next ? offsets.get(next)! : Infinity;
    const boundary = end - top;
    const span = Math.min(height, heights.get(last)!, next ? heights.get(next)! : height);

    // The desktop rose starts at the centre of the ring, then travels
    // upward more slowly than the letter. Stop at the sunset handoff.
    const movingRose = last === letter && sideBySide.matches;
    if (movingRose) {
      const travel = Math.max(0, heights.get(letter)! - height);
      const distance = Math.min(travel, top - offsets.get(letter)!);
      const rise = Math.min(travel * .3, height * .12);
      const progress = travel ? distance / travel : 0;
      const offset = height / 2 - roseY + distance - rise * progress;
      garden.style.setProperty('--rose-drift', offset + 'px');
    }

    if (boundary >= span) {
      // Keep the desktop letter and the last screen before the closing
      // reveal ready between gestures, including the first native frame.
      const keepPinned = movingRose || next?.dataset.bmPage === 'signature';
      if (next && !keepPinned && !incoming && !held && actual >= offsets.get(last)! && actual <= end - span) {
        return actual;
      }
      // A flick can overshoot the reveal. Glide to the native offset
      // before releasing the sheet, without writing the scroll position.
      if (incoming) clear();
      if (!keepPinned && top === actual) {
        release();
        return actual;
      }
      if (held !== last) {
        release();
        held = last;
        last.dataset.bmHold = '';
      }
      const y = offsets.get(last)! - top;
      last.style.setProperty('--rest-top', y + 'px');
      last.style.setProperty('--rest-bottom', height - heights.get(last)! - y + 'px');
      return top;
    }

    const position = 1 - boundary / span;
    const t = Math.min(1, Math.max(0, (position - .025) / .95));
    const name = next.dataset.bmPage!;
    const shot = shots.get(next);
    const box = boxes.get(next);
    const diagonal = Math.hypot(width, height);
    const smallSide = Math.min(width, height);

    if (incoming !== next) {
      clear();
      outgoing = last;
      incoming = next;
      last.dataset.departing = name;
      next.dataset.arriving = name;
      stage.dataset.passage = name;
    }
    last.style.setProperty('--pin', span - heights.get(last)! + 'px');
    // Keep the details anchor in normal flow until the ring starts to open.
    next.style.setProperty('--pin', name === 'letter' && t <= .43 ? 'auto' : height - heights.get(next)! + 'px');
    let mask = 'none';
    const leave = ease(0, .48, t);
    const enter = shot ? ease(.66, .92, t) : ease(.70, .96, t);
    // Don't let taps activate hidden controls through a moving photograph.
    last.toggleAttribute('data-bm-obscured', leave > .5);
    next.toggleAttribute('data-bm-obscured', enter < .5);

    if (name === 'letter') {
      garden.style.setProperty('--rose-x', (width / 2 - roseX) * (1 - enter) + 'px');
      const y = height / 2 - roseY;
      garden.style.setProperty('--rose-y', (sideBySide.matches ? y : y * (1 - enter)) + 'px');
      const turn = ease(.045, .52, t);
      const approach = ease(.45, .93, t);
      const size = smallSide * (.16 + .64 * turn) + (diagonal * 1.94 - smallSide * .8) * approach ** 2;
      ring(1.53 * (1 - turn), -.66 * (1 - turn), 1.3 - 3 * t,
        size, (.5 - .5 * turn) * height, ease(.08,.26,t) * (1 - ease(.84,.96,t)));
      const radius = size * .33 * ease(.43, .56, t);
      if (radius < diagonal / 2) mask = `circle(${radius}px at 50% ${height/2}px)`;
    } else if (name === 'sky') {
      const sweep = ease(.14, .62, t);
      if (sweep < 1) mask = `ellipse(110% ${height * sweep * 1.21}px at 50% ${height}px)`;
    } else if (name === 'aisle') {
      const iris = ease(.12,.62,t);
      if (iris < 1) mask = `circle(${diagonal * .56 * iris}px at 50% ${height * .53}px)`;
    } else if (name === 'portrait') {
      const sheet = ease(.27, .74, t);
      if (sheet < 1) mask = `inset(0 0 0 ${(1 - sheet) * 100}%)`;
    } else if (name === 'envelope') {
      stage.style.setProperty('--lift', String(ease(.04, .36, t)));
      const fold = ease(.32, .54, t);
      stage.style.setProperty('--fold', String(fold));
      stage.style.setProperty('--drop', String(ease(.48, .75, t)));
      next.style.setProperty('--rise', (1 - ease(.42,.84,t)) * height + 'px');
    } else {
      const turn = ease(.12, .78, t);
      const settle = ease(.45,.83,t);
      const size = smallSide * (1 - settle) * .84 + diameter * 1.5 * settle;
      ring(2.95 * (1 - turn), .46 * Math.sin(turn * Math.PI), 3 * t,
        size, (markY - height/2) * settle, ease(.12,.33,t) * (1 - ease(.78,.94,t)));
      if (t < .78) mask = `circle(${diagonal * .54 * ease(.35,.78,t)}px at 50% ${height/2}px)`;
    }

    // Start on the actual illustration or photograph, then pull back to its
    // reserved slot. The image keeps its aspect ratio throughout the move.
    if (shot && box) {
      const zoom = 1 - ease(.48, .78, t);
      const portrait = name === 'portrait';
      const w = portrait ? Math.min(.87 * width, .62 * height) : width;
      const h = portrait ? 1.25 * w : height;
      const sx = 1 + (w / box.width - 1) * zoom;
      const sy = 1 + (h / box.height - 1) * zoom;
      shot.style.setProperty('--zoom', String(zoom));
      shot.style.setProperty('--sx', String(sx));
      shot.style.setProperty('--sy', String(sy));
      shot.style.setProperty('--dx', ((width - box.width) / 2 - box.left) * zoom + 'px');
      shot.style.setProperty('--dy', ((height - box.height) / 2 - box.top) * zoom + 'px');
      if (!portrait) {
        // Keep the image scale uniform inside its changing crop. Widen
        // the field of view for the bridge on tall, narrow screens.
        let scale = Math.max(sx, sy);
        if (name === 'sky') {
          const extent = 230 + Math.max(0, height / width * 565 - 230) * zoom;
          scale = Math.max(box.width * sx / 920, box.height * sy / extent)
            / Math.max(box.width / 920, box.height / 230);
        }
        shot.style.setProperty('--image-x', String(scale / sx));
        shot.style.setProperty('--image-y', String(scale / sy));
      }
    }

    last.style.setProperty('--exit', String(leave));
    next.style.setProperty('--window', mask);
    next.style.setProperty('--arrive', String(enter));
    stage.style.setProperty('--shower', String(ease(.07,.32,t) * (1 - ease(.50,.87,t))));
    if (t > .07 && t < .87) scatter(t, index % 2 ? 1 : -1, width, height);
    // Drive the rose, sunset and text with the same position as their masks.
    return top;
  }
  return { measure, update, topOf, clear, prepareBand, sideBySide };
}
