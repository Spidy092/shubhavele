import { weddingBand } from './band';

function ease(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// The sections keep their natural document positions. During one viewport of
// overlap, hold the outgoing page's last screen and bring in the next first screen.
export function createTransitions(root: HTMLElement, invalidate: () => void) {
  const pages = Array.from(root.querySelectorAll<HTMLElement>('[data-bm-page]'));
  const paper = root.querySelector<HTMLElement>('.bm-paper')!;
  const stage = root.querySelector<HTMLElement>('.bm-passage')!;
  const canvas = stage.querySelector('canvas')!;
  const garden = root.querySelector<HTMLElement>('.bm-garden')!;
  const mark = root.querySelector<HTMLElement>('.bm-mark')!;
  const horizon = root.querySelector<SVGSVGElement>('.bm-horizon svg')!;
  const petals = stage.querySelectorAll<HTMLElement>('.bm-flurry i');
  const shots = new Map<HTMLElement, HTMLElement>();
  for (const page of pages) {
    const shot = page.querySelector<HTMLElement>('.bm-horizon, .bm-arch, .bm-print');
    if (shot) shots.set(page, shot);
  }

  let draw: ReturnType<typeof weddingBand> | undefined;
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    draw = null;
    canvas.classList.remove('is-ready');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = undefined;
    invalidate();
  });
  function ring(yaw: number, pitch: number, roll: number, size: number, lift: number, alpha: number) {
    if (draw === undefined) {
      try { draw = weddingBand(canvas); } catch { draw = null; }
    }
    if (draw) {
      draw(yaw, pitch, roll);
      canvas.classList.add('is-ready');
    }
    const bands = canvas.parentElement!;
    bands.style.transform = `translate(-50%, -50%) translateY(${lift}px) scale(${size / 512})`;
    bands.style.opacity = String(alpha);
  }

  // Petals travel along a spiral towards the camera. All motion is derived
  // from position so the exact same petals return on a reverse scroll.
  function scatter(t: number, direction: number, width: number, height: number) {
    petals.forEach((petal, i) => {
      const depth = ((i * 13) % 17) / 17;
      const angle = i * 2.4 + direction * t * (1 + depth * 2.4);
      const distance = .08 + (.18 + depth * .68) * t;
      const x = Math.cos(angle) * distance * width;
      const y = Math.sin(angle) * distance * height + (.35 - t) * height * .22;
      const size = (.2 + depth) * (.3 + t * 1.65);
      petal.style.transform = `translate3d(${x}px,${y}px,0) rotate(${angle}rad) rotateX(${i + t * 7}rad) rotateY(${angle * .85 + t * 3}rad) scale(${size})`;
    });
  }

  // A keyboard user can tab into a page before its visual reveal has finished.
  // Put the focused control in the reading area without waiting for the mask.
  root.addEventListener('focusin', event => {
    const node = event.target;
    if (!(node instanceof HTMLElement) || !node.matches('a, button, input, textarea, [tabindex="0"]')) return;
    const page = node.closest<HTMLElement>('[data-arriving], [data-departing]');
    if (!page || !node.matches(':focus-visible')) return;
    const center = topOf(node) + window.scrollY + node.offsetHeight / 2;
    const bottom = page.offsetTop + page.offsetHeight;
    const y = Math.max(page.offsetTop, Math.min(center - innerHeight / 2, bottom - innerHeight));
    window.scrollTo({ top: y, behavior: 'instant' });
  });

  let outgoing: HTMLElement | undefined;
  let incoming: HTMLElement | undefined;

  // Layout offsets exclude all perspective, parallax and pinned translations.
  function topOf(node: HTMLElement) {
    let y = -window.scrollY;
    for (let el: HTMLElement | null = node; el; el = el.offsetParent as HTMLElement | null) y += el.offsetTop;
    return y;
  }

  function clear() {
    if (!incoming || !outgoing) return;
    delete outgoing.dataset.departing;
    delete incoming.dataset.arriving;
    delete outgoing.dataset.bmObscured;
    delete incoming.dataset.bmObscured;
    delete stage.dataset.passage;
    outgoing.style.removeProperty('--exit');
    outgoing.style.removeProperty('--shift');
    incoming.style.removeProperty('--shift');
    incoming.style.removeProperty('--arrive');
    incoming.style.removeProperty('--window');
    paper.style.removeProperty('--shift');
    const shot = shots.get(incoming);
    if (incoming.dataset.bmPage === 'sky') horizon.setAttribute('viewBox', '0 0 920 230');
    if (shot) {
      for (const prop of ['--dx', '--dy', '--dw', '--dh', '--zoom']) shot.style.removeProperty(prop);
    }
    incoming = outgoing = undefined;
    garden.style.removeProperty('--rose-x');
    garden.style.removeProperty('--rose-y');
  }

  function update(top: number, height: number, width: number) {
    const index = pages.findIndex((page, i) => i > 0 && page.offsetTop > top);
    const next = pages[index];
    const last = pages[index - 1];
    if (!next || !last) return clear();
    const boundary = next.offsetTop - top;
    const span = Math.min(height, last.offsetHeight, next.offsetHeight);
    if (boundary >= span) return clear();
    // Allow a reading pause on both sides of the handoff.
    const t = Math.min(1, Math.max(0, (1 - boundary / span - .11) / .76));
    const name = next.dataset.bmPage!;
    const shot = shots.get(next);
    const slot = shot?.parentElement;
    const box = slot && { left: slot.offsetLeft, width: slot.offsetWidth, height: slot.offsetHeight };
    const slotY = slot ? topOf(slot) - boundary : 0;
    const focal = name === 'letter' ? garden : mark;
    const center = topOf(focal) - boundary + focal.offsetHeight / 2;
    const left = garden.offsetLeft + garden.offsetWidth / 2;
    const diameter = mark.offsetWidth;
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

    const previousY = span - boundary;
    let nextY = -boundary;
    let mask = 'none';
    const leave = ease(.03, .46, t);
    const enter = shot ? ease(.68, .90, t) : ease(.71, .94, t);
    // Don't let taps activate hidden controls through a moving photograph.
    last.toggleAttribute('data-bm-obscured', leave > .5);
    next.toggleAttribute('data-bm-obscured', enter < .5);

    if (name === 'letter') {
      garden.style.setProperty('--rose-x', (width / 2 - left) * (1 - enter) + 'px');
      garden.style.setProperty('--rose-y', (height / 2 - center) * (1 - enter) + 'px');
      const turn = ease(.045, .52, t);
      const approach = ease(.45, .93, t);
      const size = smallSide * (.16 + .64 * turn) + (diagonal * 1.94 - smallSide * .8) * approach ** 2;
      ring(1.53 * (1 - turn), -.66 * (1 - turn), 1.3 - 3 * t,
        size, (.5 - .5 * turn) * height, ease(.08,.26,t) * (1 - ease(.84,.96,t)));
      const radius = size * .33 * ease(.43, .56, t);
      mask = `circle(${radius}px at 50% ${height/2}px)`;
      if (!radius) nextY = 0;
    } else if (name === 'sky') {
      const sweep = ease(.14, .62, t);
      mask = `ellipse(110% ${height * sweep * 1.21}px at 50% ${height}px)`;
    } else if (name === 'aisle') {
      const iris = ease(.12,.62,t);
      mask = `circle(${diagonal * .56 * iris}px at 50% ${height * .53}px)`;
    } else if (name === 'portrait') {
      const sheet = ease(.27, .74, t);
      mask = `inset(0 0 0 ${(1 - sheet) * 100}%)`;
    } else if (name === 'envelope') {
      stage.style.setProperty('--lift', String(ease(.04, .36, t)));
      const fold = ease(.32, .54, t);
      stage.style.setProperty('--fold', String(fold));
      stage.style.setProperty('--drop', String(ease(.48, .75, t)));
      nextY = (1 - ease(.42,.84,t)) * height - boundary;
    } else {
      const turn = ease(.12, .78, t);
      const settle = ease(.45,.83,t);
      const size = smallSide * (1 - settle) * .84 + diameter * 1.5 * settle;
      ring(2.95 * (1 - turn), .46 * Math.sin(turn * Math.PI), 3 * t,
        size, (center - height/2) * settle, ease(.12,.33,t) * (1 - ease(.78,.94,t)));
      mask = `circle(${diagonal * .54 * ease(.35,.78,t)}px at 50% ${height/2}px)`;
    }

    // Start on the actual illustration or photograph, then pull back to its
    // reserved slot. The image keeps its aspect ratio throughout the move.
    if (shot && box) {
      const zoom = 1 - ease(.48, .78, t);
      const portrait = name === 'portrait';
      const w = portrait ? Math.min(.87 * width, .62 * height) : width;
      const h = portrait ? 1.25 * w : height;
      if (name === 'sky') {
        // Open the vertical field of view so both towers and the sun stay in shot.
        const extent = 230 + Math.max(0, height / width * 565 - 230) * zoom;
        horizon.setAttribute('viewBox', `0 ${(230 - extent) / 2} 920 ${extent}`);
      }
      shot.style.setProperty('--zoom', String(zoom));
      shot.style.setProperty('--dw', (w - box.width) * zoom + 'px');
      shot.style.setProperty('--dh', (h - box.height) * zoom + 'px');
      shot.style.setProperty('--dx', ((width - w) / 2 - box.left) * zoom + 'px');
      shot.style.setProperty('--dy', ((height - h) / 2 - slotY) * zoom + 'px');
    }

    last.style.setProperty('--shift', previousY + 'px');
    last.style.setProperty('--exit', String(leave));
    if (last === pages[0]) paper.style.setProperty('--shift', previousY + 'px');
    next.style.setProperty('--shift', nextY + 'px');
    next.style.setProperty('--window', mask);
    next.style.setProperty('--arrive', String(enter));
    stage.style.setProperty('--shower', String(ease(.07,.32,t) * (1 - ease(.50,.87,t))));
    if (t > .07 && t < .87) scatter(t, index % 2 ? 1 : -1, width, height);
  }
  return { update, topOf, clear };
}
