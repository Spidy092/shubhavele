import { buildICS } from './ics';

const reducedMotion = '(prefers-reduced-motion: reduce)';

// Built wedding-effect chunks recovered from the hosted build. They live in
// public/_astro so they are served verbatim; @vite-ignore keeps the bundler
// from trying to resolve them as source imports.
const LANTERN_URL: string = '/_astro/wedding-lantern.D0DwLzZM.js';
const PETALS_URL: string = '/_astro/wedding-petals.2sL0U7Zg.js';
const MOTION_URL: string = '/_astro/wedding-motion.CYJy5UM7.js';

interface Lantern {
  turn: (angle: number) => void;
  dispose: () => void;
}

interface GestureControls {
  reset: () => void;
  opened: () => Promise<void>;
  stopMotion: () => void;
  turn: (delta?: number) => void;
}

function setText(root: HTMLElement, selector: string, value: string) {
  const node = root.querySelector<HTMLElement>(selector);
  if (node) node.textContent = value;
}

function sanitizeGuestName(raw: string | null): string {
  if (!raw) return 'Guest';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || !/^[\p{L}\p{M}\s'-]+$/u.test(cleaned)) return 'Guest';
  const bounded = cleaned.slice(0, 60).trim();
  return bounded || 'Guest';
}

function formatDayInIST(value: Date | string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(typeof value === 'string' ? new Date(value) : value);
}

function wireScratchCards(root: HTMLElement, preference: MediaQueryList) {
  const cards = root.querySelectorAll<HTMLElement>('[data-scratch-card]');
  for (const card of cards) {
    const canvas = card.querySelector<HTMLCanvasElement>('[data-scratch-canvas]');
    if (!canvas) continue;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;

    const scope = card.closest('section') ?? card.parentElement ?? root;
    const progress =
      card.querySelector<HTMLElement>('[data-scratch-progress]') ??
      scope.querySelector<HTMLElement>('[data-scratch-progress]');
    const hint =
      card.querySelector<HTMLElement>('[data-scratch-hint]') ??
      scope.querySelector<HTMLElement>('[data-scratch-hint]');
    const under =
      card.querySelector<HTMLElement>('[data-scratch-under]') ??
      ([...card.children].find((child) => child !== canvas) as HTMLElement | undefined);

    const threshold = Number(card.dataset.scratchThreshold) || 42;
    const label = card.dataset.scratchLabel || '✦ SCRATCH HERE ✦';
    const sublabel = card.dataset.scratchSublabel || '';
    const colors = (card.dataset.scratchColors || '#0f4a3a,#17614c,#0a352b,#12503d')
      .split(',')
      .map((color) => color.trim())
      .filter(Boolean);
    const inkColor = card.dataset.scratchInk || '#f7ecc4';
    const accentColor = card.dataset.scratchAccent || 'rgba(227, 200, 120, 0.25)';
    const revealedText = card.dataset.scratchRevealedText || 'Revealed!';

    let scratching = false;
    let revealed = false;
    let lastWidth = 0;
    let lastHeight = 0;

    const finishScratch = (burst: boolean) => {
      if (revealed) return;
      revealed = true;
      canvas.classList.add('done');
      canvas.setAttribute('aria-hidden', 'true');
      card.classList.add('done');
      if (progress) progress.style.width = '100%';
      if (hint) hint.textContent = revealedText;
      if (burst) {
        card.dispatchEvent(
          new CustomEvent('shubhavele:scratch-revealed', {
            bubbles: true,
            detail: { burst: true },
          }),
        );
      }
    };

    // Keyboard path (fix round, 2026-12-03 — replaces the removed
    // scratch-reveal button): the card itself is tabbable and
    // focusing it with the keyboard clears the foil. The :focus-visible
    // guard is load-bearing: a mouse user clicking the card to start
    // dragging focuses it too, but mouse focus does not match
    // :focus-visible, so the click must NOT clear the foil.
    card.tabIndex = 0;
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', `Scratch card — ${label} — focus to reveal`);
    card.addEventListener('focus', () => {
      if (!revealed && card.matches(':focus-visible')) finishScratch(true);
    });

    const paintFoil = (force = false) => {
      if (revealed || !under) return;
      const width = Math.max(240, card.clientWidth);
      const height = Math.max(140, under.offsetHeight);
      if (!force && width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      canvas.width = width;
      canvas.height = height;

      const grad = ctx.createLinearGradient(0, 0, width, height);
      if (colors.length <= 1) {
        grad.addColorStop(0, colors[0] ?? '#17614c');
        grad.addColorStop(1, colors[0] ?? '#17614c');
      } else {
        colors.forEach((color, idx) => {
          grad.addColorStop(idx / (colors.length - 1), color);
        });
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let d = -height; d < width + height; d += 24) {
        ctx.moveTo(d, 0);
        ctx.lineTo(d + height, height);
      }
      ctx.stroke();

      ctx.fillStyle = accentColor;
      for (let x = 16; x < width; x += 36) {
        for (let y = 16; y < height; y += 36) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-4, -4, 8, 8);
          ctx.restore();
        }
      }

      ctx.fillStyle = inkColor;
      ctx.textAlign = 'center';
      const maxTextWidth = Math.max(120, width - 16);
      let titleSize = width < 340 ? 18 : 22;
      while (titleSize > 12) {
        ctx.font = `600 ${titleSize}px Georgia, serif`;
        if (ctx.measureText(label).width <= maxTextWidth) break;
        titleSize -= 0.5;
      }
      ctx.font = `600 ${titleSize}px Georgia, serif`;
      ctx.fillText(label, width / 2, sublabel ? height / 2 - 4 : height / 2 + 7, maxTextWidth);
      if (sublabel) {
        let subSize = 13;
        while (subSize > 10) {
          ctx.font = `${subSize}px sans-serif`;
          if (ctx.measureText(sublabel).width <= maxTextWidth) break;
          subSize -= 0.5;
        }
        ctx.font = `${subSize}px sans-serif`;
        ctx.globalAlpha = 0.88;
        ctx.fillText(sublabel, width / 2, height / 2 + 20, maxTextWidth);
        ctx.globalAlpha = 1;
      }
    };

    const scratchAt = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = ((event.clientX - rect.left) * canvas.width) / rect.width;
      const cy = ((event.clientY - rect.top) * canvas.height) / rect.height;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fill();
    };

    const checkProgress = () => {
      if (revealed) return;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let cleared = 0;
      let total = 0;
      for (let i = 3; i < pixels.length; i += 160) {
        total += 1;
        if (pixels[i] === 0) cleared += 1;
      }
      const pct = total ? Math.round((cleared / total) * 100) : 0;
      if (progress) progress.style.width = `${Math.min(pct, 100)}%`;
      if (pct >= threshold) finishScratch(true);
    };

    if (preference.matches) {
      finishScratch(false);
    } else {
      paintFoil(true);
      window.addEventListener('resize', () => paintFoil(false));
      void document.fonts?.ready.then(() => {
        if (!revealed && !preference.matches) paintFoil(false);
      });
    }

    let lastCheck = 0;
    canvas.addEventListener('pointerdown', (event) => {
      if (revealed || preference.matches) return;
      scratching = true;
      canvas.setPointerCapture(event.pointerId);
      scratchAt(event);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!scratching || revealed) return;
      scratchAt(event);
      const now = Date.now();
      if (now - lastCheck > 140) {
        lastCheck = now;
        checkProgress();
      }
    });
    const stopScratch = () => {
      if (!scratching) return;
      scratching = false;
      checkProgress();
    };
    canvas.addEventListener('pointerup', stopScratch);
    canvas.addEventListener('pointercancel', () => {
      scratching = false;
    });
    preference.addEventListener('change', () => {
      if (preference.matches) finishScratch(false);
    });
  }
}

function wireRsvpEnvelopes(root: HTMLElement) {
  const envelopes = root.querySelectorAll<HTMLElement>('[data-rsvp-envelope]');
  for (const env of envelopes) {
    const btn = env.querySelector<HTMLButtonElement>('[data-rsvp-open]');
    const panel = env.querySelector<HTMLElement>('[data-rsvp-panel]');
    if (!btn || !panel) continue;

    const sync = (open: boolean) => {
      btn.setAttribute('aria-expanded', String(open));
      env.classList.toggle('is-open', open);
      panel.hidden = !open;
    };

    sync(btn.getAttribute('aria-expanded') === 'true');
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-expanded') !== 'true';
      sync(next);
      if (next) {
        const focusTarget = panel.querySelector<HTMLElement>('input, select, textarea, button');
        focusTarget?.focus({ preventScroll: true });
      }
    });
  }
}

function wireTapReveals(root: HTMLElement) {
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-tap-reveal]');
  for (const btn of buttons) {
    const wrapper = btn.closest<HTMLElement>('[data-reveal]');
    const controlsId = btn.getAttribute('aria-controls');
    const target =
      (controlsId ? root.querySelector<HTMLElement>(`#${CSS.escape(controlsId)}`) : null) ??
      wrapper?.querySelector<HTMLElement>('[data-reveal-target]') ??
      null;
    if (!target) continue;

    const openLabel = btn.dataset.labelOpen ?? 'Show details';
    const closeLabel = btn.dataset.labelClose ?? 'Hide details';

    const sync = (expanded: boolean) => {
      btn.setAttribute('aria-expanded', String(expanded));
      btn.textContent = expanded ? closeLabel : openLabel;
      wrapper?.classList.toggle('revealed', expanded);
      target.classList.toggle('revealed', expanded);
      target.hidden = !expanded;
    };

    btn.hidden = false;
    sync(btn.getAttribute('aria-expanded') === 'true');

    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-expanded') !== 'true';
      sync(next);
    });
  }
}

function wireWeddingScene(
  scene: HTMLElement,
  preference: MediaQueryList,
  open: () => void,
  startMusic: () => void,
): GestureControls | undefined {
  const gesture = scene.querySelector<HTMLElement>('[data-gesture]');
  if (!gesture) return undefined;
  const type = scene.dataset.scene;
  const hint = gesture.querySelector<HTMLElement>('[data-gesture-hint]');
  const hintText = hint?.textContent ?? '';
  const canvas = gesture.querySelector<HTMLCanvasElement>('canvas');
  const kolamCanvas = gesture.querySelector<HTMLCanvasElement>('[data-kolam]');
  const scratch =
    type === 'envelope' && canvas ? canvas.getContext('2d', { willReadFrequently: true }) : null;
  const kolam = kolamCanvas?.getContext('2d') ?? null;
  const lanternSlot = gesture.querySelector<HTMLElement>('[data-lantern]');
  const turnButton = scene.querySelector<HTMLButtonElement>('[data-turn-lantern]');
  let lantern: Lantern | undefined;
  let generation = 0;
  let angle = 0;
  let drag:
    | { id: number; first: { x: number; y: number }; last: { x: number; y: number }; distance: number }
    | undefined;

  function drawScratchCard() {
    if (!scratch) return;
    scratch.canvas.width = 240;
    scratch.canvas.height = 112;
    const gradient = scratch.createLinearGradient(0, 0, 240, 112);
    gradient.addColorStop(0, '#a46c35');
    gradient.addColorStop(0.48, '#f6d592');
    gradient.addColorStop(1, '#8d5026');
    scratch.fillStyle = gradient;
    scratch.fillRect(0, 0, 240, 112);
    scratch.strokeStyle = '#6f341f';
    scratch.strokeRect(8, 8, 224, 96);
    scratch.fillStyle = '#492315';
    scratch.textAlign = 'center';
    scratch.font = 'bold 21px Georgia';
    scratch.fillText('Scratch here', 120, 64);
    scratch.globalCompositeOperation = 'destination-out';
  }

  function clearKolam() {
    if (kolam) kolam.clearRect(0, 0, kolam.canvas.width, kolam.canvas.height);
  }

  function clearDrag() {
    for (const property of ['--drag-x', '--drag-y', '--drag-tilt']) scene.style.removeProperty(property);
    scene.removeAttribute('data-dragging');
  }

  function stopMotion() {
    generation += 1;
    lantern?.dispose();
    lantern = undefined;
    if (turnButton) turnButton.hidden = true;
    drag = undefined;
    clearDrag();
    clearKolam();
  }

  function reset() {
    stopMotion();
    angle = 0;
    drawScratchCard();
    if (hint) {
      hint.textContent = hintText;
      hint.hidden = false;
    }
  }

  async function openLantern() {
    clearDrag();
    if (hint) hint.hidden = type !== 'lamps';
    if (!lanternSlot || preference.matches) {
      if (hint) hint.hidden = true;
      return;
    }
    const current = ++generation;
    try {
      const { buildLantern } = (await import(/* @vite-ignore */ LANTERN_URL)) as {
        buildLantern: (slot: HTMLElement) => Lantern;
      };
      if (current !== generation || preference.matches) return;
      lantern = buildLantern(lanternSlot);
      if (lantern) lantern.turn(angle);
      if (turnButton) turnButton.hidden = !lantern;
      if (hint) {
        hint.hidden = !lantern;
        if (lantern) hint.textContent = 'Drag to turn the lantern';
      }
    } catch {
      if (current === generation && hint) hint.hidden = true;
    }
  }

  function turn(delta = 0.65) {
    if (preference.matches) return;
    angle += delta;
    lantern?.turn(angle);
  }

  function trace(
    context: CanvasRenderingContext2D,
    from: { x: number; y: number },
    to: { x: number; y: number },
    erase: boolean,
  ) {
    const rect = context.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scaleX = (point: { x: number; y: number }) => ((point.x - rect.left) * context.canvas.width) / rect.width;
    const scaleY = (point: { x: number; y: number }) => ((point.y - rect.top) * context.canvas.height) / rect.height;
    context.lineCap = 'round';
    context.lineWidth = erase ? 33 : 5;
    context.strokeStyle = erase ? '#000' : '#fff2c9';
    context.beginPath();
    context.moveTo(scaleX(from), scaleY(from));
    context.lineTo(scaleX(to) + 0.1, scaleY(to));
    context.stroke();
  }

  function movePointer(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const point = { x: event.clientX, y: event.clientY };
    const deltaX = point.x - drag.first.x;
    const deltaY = point.y - drag.first.y;
    drag.distance += Math.hypot(point.x - drag.last.x, point.y - drag.last.y);
    if (scene.classList.contains('opened')) {
      if (lantern) turn((point.x - drag.last.x) * 0.018);
    } else if (scratch) {
      trace(scratch, drag.last, point, true);
    } else if (kolam && !preference.matches) {
      trace(kolam, drag.last, point, false);
    } else if (!preference.matches) {
      scene.style.setProperty('--drag-x', Math.min(110, Math.abs(deltaX) * 1.2) + 'px');
      scene.style.setProperty('--drag-y', Math.min(115, Math.max(0, -deltaY * 1.5)) + 'px');
      scene.style.setProperty('--drag-tilt', Math.max(-18, Math.min(18, deltaX * 0.2)) + 'deg');
    }
    drag.last = point;
  }

  gesture.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || drag || (scene.classList.contains('opened') && !lantern)) return;
    const point = { x: event.clientX, y: event.clientY };
    drag = { id: event.pointerId, first: point, last: point, distance: 0 };
    gesture.setPointerCapture(event.pointerId);
    if (!preference.matches) scene.setAttribute('data-dragging', '');
    if (scratch) trace(scratch, point, point, true);
  });
  gesture.addEventListener('pointermove', movePointer);
  gesture.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    movePointer(event);
    const { first, last, distance } = drag;
    drag = undefined;
    clearDrag();
    if (scene.classList.contains('opened')) return;
    startMusic();
    if (scratch) {
      const pixels = scratch.getImageData(0, 0, scratch.canvas.width, scratch.canvas.height).data;
      let cleared = 0;
      for (let index = 3; index < pixels.length; index += 16) {
        if (pixels[index] < 100) cleared += 1;
      }
      if (cleared / (pixels.length / 16) >= 0.31) open();
      return;
    }
    const horizontal = Math.abs(last.x - first.x);
    const upward = first.y - last.y;
    if (
      type === 'lamps' ||
      (type === 'garlands'
        ? upward > 26
        : type === 'kolam' || type === 'wax-seal'
          ? distance > 85
          : horizontal > 28)
    ) {
      open();
    }
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    gesture.addEventListener(name, () => {
      drag = undefined;
      clearDrag();
    });
  }

  if (kolamCanvas) {
    kolamCanvas.width = 360;
    kolamCanvas.height = 360;
  }
  if (type !== 'envelope' || scratch) gesture.hidden = false;
  reset();
  return { reset, opened: openLantern, stopMotion, turn };
}

function wireScrollProgress(root: HTMLElement) {
  if (!root.hasAttribute('data-autoplay-ms') && !root.hasAttribute('data-scroll-progress')) return;
  if (root.querySelector('[data-scroll-progress]')) return;

  const track = document.createElement('div');
  track.className = 'sh-scroll-progress';
  track.setAttribute('data-scroll-progress', '');
  track.setAttribute('aria-hidden', 'true');
  track.style.cssText =
    'position:fixed;top:0;left:0;right:0;height:3px;z-index:85;pointer-events:none;background:transparent;';

  const bar = document.createElement('span');
  bar.setAttribute('data-scroll-progress-bar', '');
  bar.style.cssText =
    'display:block;width:100%;height:100%;transform-origin:0 50%;transform:scaleX(0);background:var(--scroll-accent,currentColor);';
  track.append(bar);
  root.prepend(track);

  let raf = 0;
  const update = () => {
    raf = 0;
    const doc = document.documentElement;
    const maxScroll = doc.scrollHeight - window.innerHeight;
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
    bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    bar.dataset.progress = progress.toFixed(3);
  };
  const schedule = () => {
    if (!raf) raf = window.requestAnimationFrame(update);
  };

  update();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('pagehide', () => {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
  });
}

function wireScrollReveals(root: HTMLElement, preference: MediaQueryList) {
  const revealEls = [...root.querySelectorAll<HTMLElement>('[data-scroll-reveal]')];
  if (!revealEls.length) return;

  const reveal = (el: HTMLElement) => {
    el.classList.add('in');
    el.dataset.scrollReveal = 'visible';
  };
  const revealAll = () => {
    for (const el of revealEls) reveal(el);
  };

  if (!('IntersectionObserver' in window) || preference.matches) {
    revealAll();
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          reveal(entry.target as HTMLElement);
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.06, rootMargin: '0px 0px -12px 0px' },
  );
  for (const el of revealEls) io.observe(el);
  preference.addEventListener('change', () => {
    if (preference.matches) {
      io.disconnect();
      revealAll();
    }
  });
}

export interface TextKeepOut {
  alphaFor: (x: number, y: number, radius: number) => number;
  clear: (ctx: CanvasRenderingContext2D) => void;
  refresh: (force?: boolean) => void;
}

export function createTextKeepOut(): TextKeepOut {
  let cachedNodes: Text[] = [];
  let nodesDirty = true;
  let boxes: { x: number; y: number; w: number; h: number }[] = [];
  let lastScan = -1000;
  let lastScrollX = -1;
  let lastScrollY = -1;
  let lastW = -1;
  let lastH = -1;
  let boxesDirty = true;

  const collectTextNodes = () => {
    const out: Text[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => {
        const el = node as Element;
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'CANVAS', 'SVG', 'TEMPLATE'].includes(el.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (el.closest('[hidden]') || el.closest('[aria-hidden="true"]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let el: Node | null;
    while ((el = walker.nextNode())) {
      for (const child of el.childNodes) {
        if (child.nodeType === Node.TEXT_NODE && child.textContent && child.textContent.trim().length > 0) {
          out.push(child as Text);
        }
      }
    }
    cachedNodes = out;
    nodesDirty = false;
  };

  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      nodesDirty = true;
      boxesDirty = true;
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'aria-hidden', 'class', 'style'],
    });
  }
  window.addEventListener('scroll', () => { boxesDirty = true; }, { passive: true });
  window.addEventListener('resize', () => { boxesDirty = true; }, { passive: true });

  const refresh = (force = false) => {
    const now = performance.now();
    const sx = window.scrollX;
    const sy = window.scrollY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (
      !force &&
      !boxesDirty &&
      !nodesDirty &&
      sx === lastScrollX &&
      sy === lastScrollY &&
      vw === lastW &&
      vh === lastH &&
      // 60ms (not 140ms): cover text flips/rotates on open, and a stale box
      // lets a particle land on a moving glyph (petal-post postmark @390,
      // emerald-arch flip button @768). Transform reads are cheap (no layout).
      now - lastScan < 60
    ) {
      return;
    }
    if (nodesDirty) collectTextNodes();
    lastScan = now;
    lastScrollX = sx;
    lastScrollY = sy;
    lastW = vw;
    lastH = vh;
    boxesDirty = false;

    const next: { x: number; y: number; w: number; h: number }[] = [];
    const visibleEls = new Map<Element, boolean>();
    const range = document.createRange();

    for (const txt of cachedNodes) {
      const parent = txt.parentElement;
      if (!parent || !parent.isConnected) continue;
      let isVis = visibleEls.get(parent);
      if (isVis === undefined) {
        if (parent.closest('[hidden]') || parent.closest('[aria-hidden="true"]')) {
          isVis = false;
        } else {
          const rect = parent.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2 || rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) {
            isVis = false;
          } else {
            const st = getComputedStyle(parent);
            isVis = st.visibility !== 'hidden' && st.display !== 'none' && parseFloat(st.opacity) >= 0.08;
          }
        }
        visibleEls.set(parent, isVis);
      }
      if (!isVis) continue;

      range.selectNodeContents(txt);
      for (const r of range.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
        next.push({ x: r.x, y: r.y, w: r.width, h: r.height });
      }
    }
    range.detach();
    boxes = next;
  };

  const alphaFor = (x: number, y: number, radius: number): number => {
    const pad = radius + 14;
    const pad2 = pad * pad;
    let minD2 = pad2;
    for (let i = 0; i < boxes.length; i += 1) {
      const b = boxes[i];
      if (x + pad < b.x || x - pad > b.x + b.w || y + pad < b.y || y - pad > b.y + b.h) continue;
      const dx = x < b.x ? b.x - x : x > b.x + b.w ? x - (b.x + b.w) : 0;
      const dy = y < b.y ? b.y - y : y > b.y + b.h ? y - (b.y + b.h) : 0;
      const d2 = dx * dx + dy * dy;
      if (d2 === 0) return 0;
      if (d2 < minD2) minD2 = d2;
    }
    if (minD2 >= pad2) return 1;
    const d = Math.sqrt(minD2);
    // Fade to zero before the particle halo can reach a text box: the halo
    // extends "radius" from the centre, so only draw once the centre is clear
    // of the box by the full halo radius plus a margin. A partial fade let a
    // faint halo edge graze cover text (nam-mane @390, 0.0159 coverage).
    return Math.max(0, Math.min(1, (d - radius) / 14));
  };

  const clear = (ctx: CanvasRenderingContext2D) => {
    for (let i = 0; i < boxes.length; i += 1) {
      const b = boxes[i];
      // 6px margin (not 2px): erases a halo that landed just outside a box
      // that moved since the last refresh.
      ctx.clearRect(Math.floor(b.x) - 6, Math.floor(b.y) - 6, Math.ceil(b.w) + 12, Math.ceil(b.h) + 12);
    }
  };

  return { alphaFor, clear, refresh };
}

function wireAmbientParticles(root: HTMLElement, preference: MediaQueryList) {
  const canvases = [...root.querySelectorAll<HTMLCanvasElement>('[data-ambient-particles]')];
  const keepOut = canvases.length ? createTextKeepOut() : null;
  for (const canvas of canvases) {
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    const kind = canvas.dataset.ambientKind || 'sparkles';
    const colors = (canvas.dataset.ambientColors || '#d4a64a,#f3d98b,#fae4b2')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      sway: number;
      phase: number;
      rot: number;
      vr: number;
      alpha: number;
      color: string;
      variant: 'spark' | 'petal' | 'leaf' | 'orb';
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTime = 0;
    let particles: Particle[] = [];

    // Colour weighting (visible-screen fix round, 2026-12-03): pick from the
    // template's own data-ambient-colors list only, but weight toward the
    // darkest, most saturated entries — near-white colours on a light page
    // change almost no screen pixels even at full alpha. Weight is computed
    // from the hex values, so no template's list is edited.
    const colorWeights = colors.map((c) => {
      const match = /^#([0-9a-f]{6})$/i.exec(c);
      if (!match) return 1;
      const r = parseInt(match[1].slice(0, 2), 16) / 255;
      const g = parseInt(match[1].slice(2, 4), 16) / 255;
      const b = parseInt(match[1].slice(4, 6), 16) / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hi = Math.max(r, g, b);
      const lo = Math.min(r, g, b);
      const sat = hi === 0 ? 0 : (hi - lo) / hi;
      return 0.04 + (1 - lum) * (0.35 + 0.65 * sat);
    });
    const totalWeight = colorWeights.reduce((sum, w) => sum + w, 0) || 1;
    const pickColor = () => {
      let roll = Math.random() * totalWeight;
      for (let i = 0; i < colors.length; i += 1) {
        roll -= colorWeights[i];
        if (roll <= 0) return colors[i];
      }
      return colors[colors.length - 1] || '#d4a64a';
    };

    const chooseVariant = (): Particle['variant'] => {
      if (kind === 'petals') return 'petal';
      if (kind === 'petals-leaves') return Math.random() > 0.48 ? 'leaf' : 'petal';
      if (kind === 'sparks-petals') return Math.random() > 0.45 ? 'petal' : 'spark';
      if (kind === 'diyas-petals') return Math.random() > 0.45 ? 'orb' : 'petal';
      if (kind === 'leaves-fireflies') return Math.random() > 0.45 ? 'leaf' : 'orb';
      if (kind === 'embers' || kind === 'motes') return 'orb';
      return 'spark';
    };

    const makeParticle = (seed: boolean): Particle => {
      const small = width < 640;
      const variant = chooseVariant();
      const rising =
        kind === 'sparkles' ||
        kind === 'embers' ||
        kind === 'motes' ||
        kind === 'shimmer' ||
        (kind === 'sparks-petals' && variant === 'spark') ||
        (kind === 'diyas-petals' && variant === 'orb') ||
        (kind === 'leaves-fireflies' && variant === 'orb');

      let vy = 0;
      let vx = 0;
      let size = 4;
      let alpha = 0.6;

      // Sizes, alphas and speeds raised in the visible-screen fix round
      // (2026-12-03): the round-1 values were small, dim and slow, so most
      // particles changed <1% of visible screen pixels over 2s. Alphas sit
      // near opaque and the pulse floor keeps particles visible at all times.
      if (kind === 'petals-leaves') {
        vy = 170 + Math.random() * 170;
        vx = (Math.random() - 0.5) * 20;
        size = small ? 10 + Math.random() * 8 : 13 + Math.random() * 10;
        alpha = 0.85 + Math.random() * 0.15;
      } else if (variant === 'petal' || variant === 'leaf') {
        vy = 75 + Math.random() * 85;
        vx = (Math.random() - 0.5) * 24;
        size = small ? 8 + Math.random() * 7 : 9.5 + Math.random() * 9.5;
        alpha = 0.8 + Math.random() * 0.2;
      } else if (variant === 'orb') {
        vy = -(50 + Math.random() * 70);
        vx = (Math.random() - 0.5) * 28;
        size = small ? 4.2 + Math.random() * 4.0 : 4.8 + Math.random() * 4.5;
        alpha = 0.85 + Math.random() * 0.15;
      } else {
        vy = -(55 + Math.random() * 80);
        vx = (Math.random() - 0.5) * 32;
        size = 4.5 + Math.random() * 5;
        alpha = 0.85 + Math.random() * 0.15;
      }

      const y = seed
        ? Math.random() * height
        : rising
          ? height + 24 + Math.random() * 30
          : -24 - Math.random() * 30;

      // Bias ~45% of particles toward the outer margins while letting the rest
      // drift through artwork & vertical gaps, softly fading around text lines.
      const edgeRoll = Math.random();
      const x =
        edgeRoll < 0.22
          ? Math.random() * Math.max(36, width * 0.18)
          : edgeRoll < 0.44
            ? width - Math.random() * Math.max(36, width * 0.18)
            : Math.random() * width;

      return {
        x,
        y,
        vx,
        vy,
        size,
        sway: 16 + Math.random() * 28,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 1.4,
        alpha,
        color: pickColor(),
        variant,
      };
    };

    const sizeCanvas = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = (() => {
        // Densities tuned so the VISIBLE SCREEN pixel-change over 2s clears
        // 1% on every template (criterion 4, measured on screenshots, not
        // on canvas pixels — the round-1 canvas-only numbers did not
        // reproduce). Small spark/orb kinds need far more, larger and faster
        // particles than petal kinds for the same changed area.
        if (width < 640) {
          if (kind === 'petals-leaves') return 90;
          if (kind === 'sparkles' || kind === 'shimmer') return 140;
          if (kind === 'sparks-petals' || kind === 'petals') return 80;
          if (kind === 'leaves-fireflies') return 70;
          return 85;
        }
        if (kind === 'petals-leaves') return 150;
        if (kind === 'sparkles' || kind === 'shimmer') return 240;
        if (kind === 'sparks-petals') return 130;
        if (kind === 'petals') return 120;
        if (kind === 'leaves-fireflies') return 110;
        return 140;
      })();
      particles = Array.from({ length: count }, () => makeParticle(true));
    };

    const drawParticle = (p: Particle, t: number) => {
      const x = p.x + Math.sin(t / 1200 + p.phase) * p.sway * 0.65;
      const rad = p.variant === 'orb' ? p.size * 1.9 : p.size * 1.35;
      const fade = keepOut ? keepOut.alphaFor(x, p.y, rad) : 1;
      if (fade <= 0.02) return;
      const pulse =
        p.variant === 'spark' || p.variant === 'orb'
          ? 0.85 + 0.15 * Math.sin(t / 550 + p.phase)
          : 1;
      ctx.save();
      ctx.translate(x, p.y);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha * pulse * fade));
      ctx.fillStyle = p.color;

      if (p.variant === 'petal') {
        ctx.rotate(p.rot + Math.sin(t / 900 + p.phase) * 0.45);
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.3, p.size * 0.7, p.size * 0.7, 0, p.size);
        ctx.bezierCurveTo(-p.size * 0.7, p.size * 0.7, -p.size * 0.9, -p.size * 0.3, 0, -p.size);
        ctx.fill();
      } else if (p.variant === 'leaf') {
        ctx.rotate(p.rot + Math.sin(t / 850 + p.phase) * 0.5);
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 1.2);
        ctx.quadraticCurveTo(p.size * 0.72, -p.size * 0.1, 0, p.size * 1.2);
        ctx.quadraticCurveTo(-p.size * 0.72, -p.size * 0.1, 0, -p.size * 1.2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(18, 58, 42, 0.32)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 0.85);
        ctx.lineTo(0, p.size * 0.85);
        ctx.stroke();
      } else if (p.variant === 'orb') {
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size * 1.9);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.85, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.rotate(p.rot);
        const r = p.size * 1.35;
        const inner = r * 0.28;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(inner, -inner);
        ctx.lineTo(r, 0);
        ctx.lineTo(inner, inner);
        ctx.lineTo(0, r);
        ctx.lineTo(-inner, inner);
        ctx.lineTo(-r, 0);
        ctx.lineTo(-inner, -inner);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    const drawStaticFrame = () => {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
      keepOut?.refresh(true);
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < Math.min(10, particles.length); i += 1) {
        drawParticle(particles[i], 0);
      }
      keepOut?.clear(ctx);
    };

    const loop = (t: number) => {
      if (preference.matches || document.hidden) {
        rafId = 0;
        lastTime = 0;
        return;
      }
      const dt = lastTime ? Math.min((t - lastTime) / 1000, 0.05) : 0.016;
      lastTime = t;
      keepOut?.refresh();
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.vy > 0 && p.y > height + 36) {
          particles[i] = makeParticle(false);
        } else if (p.vy < 0 && p.y < -36) {
          particles[i] = makeParticle(false);
        } else if (p.x < -40) {
          p.x = width + 20;
        } else if (p.x > width + 40) {
          p.x = -20;
        }
        drawParticle(p, t);
      }
      keepOut?.clear(ctx);
      rafId = window.requestAnimationFrame(loop);
    };

    const sync = () => {
      if (preference.matches) {
        drawStaticFrame();
      } else if (!document.hidden && !rafId) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(loop);
      }
    };

    sizeCanvas();
    sync();
    window.addEventListener('resize', () => {
      sizeCanvas();
      if (preference.matches) drawStaticFrame();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        lastTime = 0;
      } else {
        sync();
      }
    });
    window.addEventListener('pagehide', () => {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    });
    preference.addEventListener('change', sync);
  }
}

export function wireInvitation(root: HTMLElement) {
  const button = root.querySelector<HTMLButtonElement>('[data-open]');
  const scene = root.querySelector<HTMLElement>('[data-scene]');
  const details = root.querySelector<HTMLElement>('#details-title');
  const preference = window.matchMedia(reducedMotion);

  const openingLabel = button?.textContent ?? '';
  const enhanced = root.hasAttribute('data-chapter-opening');
  const isWedding = root.hasAttribute('data-wedding');
  const hasWeddingScene = root.hasAttribute('data-wedding-scene');
  let motionGeneration = 0;
  let startMusic: () => void = () => {};
  const sceneControls =
    isWedding && scene
      ? wireWeddingScene(scene, preference, () => openScene(), () => startMusic())
      : undefined;
  let cancelMotion: (() => void) | undefined;

  function cancelOpeningMotion() {
    motionGeneration += 1;
    cancelMotion?.();
    cancelMotion = undefined;
  }

  async function playOpeningMotion() {
    if (!scene || preference.matches) return;
    const current = ++motionGeneration;
    try {
      const { animateWeddingOpening } = (await import(/* @vite-ignore */ MOTION_URL)) as {
        animateWeddingOpening: (scene: HTMLElement, seconds: number) => () => void;
      };
      if (current === motionGeneration && !preference.matches) {
        cancelMotion = animateWeddingOpening(scene, Number(root.dataset.duration) / 1000);
      }
    } catch {
      // The opening still works without the motion effect.
    }
  }

  const skipLink = root.querySelector<HTMLAnchorElement>('[data-skip]');
  const coverSkipLinks = [...root.querySelectorAll<HTMLAnchorElement>('[data-cover-skip]')];
  const replay = root.querySelector<HTMLButtonElement>('[data-replay]');
  const flipButton = root.querySelector<HTMLButtonElement>('[data-flip]');
  const sceneBack = scene?.querySelector<HTMLElement>('[data-scene-back]');
  const artwork = scene?.querySelector<HTMLImageElement>('[data-opening-art]');
  const revealAlt = artwork?.alt;
  const autoplayMs = Number(root.dataset.autoplayMs);
  let autoplayTimer: number | undefined;

  function clearAutoplay() {
    if (autoplayTimer !== undefined) {
      window.clearTimeout(autoplayTimer);
      autoplayTimer = undefined;
    }
    scene?.classList.remove('opening');
    root.removeAttribute('data-opening-playing');
  }

  function setFlipped(flipped: boolean) {
    if (!scene || !flipButton) return;
    scene.classList.toggle('flipped', flipped);
    flipButton.setAttribute('aria-pressed', String(flipped));
    flipButton.textContent = flipped ? 'See the front' : 'See the back';
    sceneBack?.setAttribute('aria-hidden', String(!flipped));
  }

  if (flipButton && scene && sceneBack) {
    flipButton.hidden = false;
    flipButton.addEventListener('click', () => {
      setFlipped(!scene.classList.contains('flipped'));
    });
  }

  function setSceneOpen(open: boolean) {
    scene?.classList.toggle('opened', open);
    if (artwork && revealAlt) artwork.alt = open ? revealAlt : (scene?.dataset.coverAlt ?? revealAlt);
    if (button) {
      button.textContent = open ? 'View event details' : openingLabel;
      if (enhanced || isWedding) {
        button.setAttribute('aria-controls', open ? 'details' : 'opening-scene');
      }
    }
    if ((enhanced || hasWeddingScene) && skipLink) skipLink.hidden = open;
    if (replay) replay.hidden = !open;
    if (!open) sceneControls?.reset();
  }

  function openScene(keyboard = false, fromAutoplay = false) {
    if (!scene) return;
    clearAutoplay();
    if (scene.classList.contains('flipped')) setFlipped(false);
    if (scene.classList.contains('opened')) return;
    if (!fromAutoplay) {
      startMusic();
      if (Number.isFinite(autoplayMs) && autoplayMs > 0) {
        scene.dataset.instantOpen = 'true';
      }
    } else {
      delete scene.dataset.instantOpen;
    }
    scene.classList.toggle('skipped', enhanced && keyboard);
    setSceneOpen(true);
    if (!fromAutoplay) {
      const title = root.querySelector<HTMLElement>('#invite-title');
      if (title) {
        title.setAttribute('tabindex', '-1');
        title.focus({ preventScroll: true });
      }
    }
    void sceneControls?.opened();
    if (hasWeddingScene) void playOpeningMotion();
  }

  function startAutoplay() {
    if (!scene || !Number.isFinite(autoplayMs) || autoplayMs <= 0) return;
    if (scene.classList.contains('opened')) return;
    clearAutoplay();
    if (preference.matches) {
      scene.dataset.instantOpen = 'true';
      openScene(true, true);
      return;
    }
    scene.classList.add('opening');
    root.setAttribute('data-opening-playing', '');
    autoplayTimer = window.setTimeout(() => {
      autoplayTimer = undefined;
      scene.classList.remove('opening');
      root.removeAttribute('data-opening-playing');
      openScene(false, true);
    }, autoplayMs);
  }

  function showDetails(skip = false) {
    clearAutoplay();
    cancelOpeningMotion();
    if (audioAutoplayOnce) startMusic();
    if (skip && scene) {
      scene.classList.add('skipped');
      scene.dataset.instantOpen = 'true';
      sceneControls?.stopMotion();
    }
    setSceneOpen(true);
    details?.focus({ preventScroll: true });
    root.querySelector('#details')?.scrollIntoView({ behavior: skip || preference.matches ? 'instant' : 'smooth' });
  }

  if (button) {
    if (hasWeddingScene) root.setAttribute('data-wedding-opening-ready', '');
    if (enhanced) {
      root.setAttribute('data-opening-ready', '');
      setSceneOpen(false);
    }
    button.hidden = false;
    button.addEventListener('click', (event) => {
      if (scene?.classList.contains('opened')) {
        showDetails();
        return;
      }
      openScene(event.detail === 0, false);
    });
  }

  scene
    ?.querySelector('[data-turn-lantern]')
    ?.addEventListener('click', () => sceneControls?.turn());
  replay?.addEventListener('click', (event) => {
    clearAutoplay();
    cancelOpeningMotion();
    if (scene) delete scene.dataset.instantOpen;
    scene?.classList.toggle('skipped', event.detail === 0);
    button?.focus({ preventScroll: true });
    setSceneOpen(false);
    startAutoplay();
  });
  skipLink?.addEventListener('click', (event) => {
    event.preventDefault();
    showDetails(true);
  });
  for (const coverSkip of coverSkipLinks) {
    coverSkip.addEventListener('click', (event) => {
      event.preventDefault();
      showDetails(true);
    });
  }

  const blessing = root.querySelector<HTMLElement>('[data-blessing]');
  const petals = blessing?.querySelector<HTMLElement>('[data-petals]');
  const bless = blessing?.querySelector<HTMLButtonElement>('[data-bless]');
  let blessingGeneration = 0;
  let cancelPetals: (() => void) | undefined;

  function cancelBlessing() {
    blessingGeneration += 1;
    cancelPetals?.();
    cancelPetals = undefined;
  }

  if (blessing && petals && bless) {
    blessing.hidden = false;
    bless.addEventListener('click', async () => {
      setText(blessing, '[data-blessing-status]', 'Thank you for celebrating with us.');
      cancelBlessing();
      if (preference.matches) return;
      const current = blessingGeneration;
      try {
        const { showerPetals } = (await import(/* @vite-ignore */ PETALS_URL)) as {
          showerPetals: (slot: HTMLElement) => () => void;
        };
        if (current !== blessingGeneration || preference.matches) return;
        cancelPetals = showerPetals(petals);
      } catch {
        // Fall through to the lightweight petal effect.
      }
      if (!cancelPetals && current === blessingGeneration && !preference.matches) {
        try {
          const { animatePetalFallback } = (await import(/* @vite-ignore */ MOTION_URL)) as {
            animatePetalFallback: (slot: HTMLElement) => () => void;
          };
          if (current === blessingGeneration && !preference.matches) {
            cancelPetals = animatePetalFallback(petals);
          }
        } catch {
          // The blessing message already confirms the gesture.
        }
      }
    });
  }

  if (isWedding) {
    preference.addEventListener('change', () => {
      if (preference.matches) {
        cancelOpeningMotion();
        sceneControls?.stopMotion();
        cancelBlessing();
      }
    });
    window.addEventListener('pagehide', () => {
      cancelOpeningMotion();
      sceneControls?.stopMotion();
      cancelBlessing();
    });
  }

  const audio = root.querySelector<HTMLAudioElement>('[data-audio]');
  const audioAutoplayOnce = audio?.dataset.musicAutoplay === 'once';
  const musicButtons = root.querySelectorAll<HTMLButtonElement>('[data-music]');
  const status = (value: string) => setText(root, '[data-status]', value);
  if (audio && musicButtons.length) {
    const sound = root.querySelector<HTMLElement>('[data-wedding-sound]');
    const soundHint = root.querySelector<HTMLElement>('[data-sound-hint]');
    if (sound) sound.hidden = false;
    let started = false;
    const syncMusic = () => {
      const playing = !audio.paused;
      const label = playing ? 'Pause music' : 'Play music';
      for (const musicButton of musicButtons) {
        musicButton.setAttribute('aria-pressed', String(playing));
        musicButton.classList.toggle('playing', playing);
        if (musicButton.hasAttribute('data-music-icon')) {
          musicButton.setAttribute('aria-label', label);
        } else {
          musicButton.textContent = label;
        }
      }
    };
    const markStarted = () => {
      started = true;
      if (soundHint) soundHint.hidden = true;
    };
    const playMusic = async () => {
      try {
        audio.volume = 0.35;
        await audio.play();
        status('');
      } catch {
        syncMusic();
      }
    };
    if (isWedding) {
      startMusic = () => {
        if (!started && navigator.userActivation.isActive) {
          markStarted();
          void playMusic();
        }
      };
    }
    syncMusic();
    audio.addEventListener('play', syncMusic);
    audio.addEventListener('pause', syncMusic);
    for (const musicButton of musicButtons) {
      if (!musicButton.hasAttribute('data-music-icon')) {
        musicButton.hidden = false;
      }
      musicButton.addEventListener('click', () => {
        markStarted();
        if (audio.paused) void playMusic();
        else audio.pause();
      });
    }
    window.addEventListener('pagehide', () => audio.pause());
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
  const dayOfBanner = root.querySelector<HTMLElement>('[data-dayof-banner]');
  const dayOfText = root.querySelector<HTMLElement>('[data-dayof-text]');
  let date = root.dataset.date ?? '';

  function refreshDayOfBanner(currentDate: string) {
    if (!dayOfBanner || !dayOfText) return;
    const parsed = new Date(currentDate);
    if (!Number.isFinite(parsed.getTime())) return;
    const eventDay = formatDayInIST(parsed);
    const todayIST = formatDayInIST(new Date());
    dayOfBanner.dataset.eventDay = eventDay;
    if (todayIST === eventDay) {
      dayOfText.textContent = "Today is the day — we can't wait to celebrate with you.";
      dayOfBanner.setAttribute('data-today', '');
    } else {
      const formatted = new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'full',
        timeZone: 'Asia/Kolkata',
      }).format(parsed);
      dayOfText.textContent = `Save the date — ${formatted}`;
      dayOfBanner.removeAttribute('data-today');
    }
  }
  refreshDayOfBanner(date);

  if (isWedding) {
    const guestName = sanitizeGuestName(new URLSearchParams(window.location.search).get('guest'));
    setText(root, '[data-guest-name]', guestName);

    let activeLang: 'en' | 'kn' = 'en';
    const langToggle = root.querySelector<HTMLElement>('[data-lang-toggle]');
    const applyLanguage = (lang: 'en' | 'kn') => {
      activeLang = lang;
      langToggle?.querySelectorAll<HTMLButtonElement>('[data-lang-btn]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.langBtn === lang));
      });
      root.querySelectorAll<HTMLElement>('[data-en][data-kn]').forEach((node) => {
        const text = lang === 'kn' ? node.dataset.kn : node.dataset.en;
        if (text) node.textContent = text;
        if (lang === 'kn') node.setAttribute('lang', 'kn');
        else node.removeAttribute('lang');
      });
    };
    langToggle?.addEventListener('click', (event) => {
      const btn = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-lang-btn]') : null;
      if (btn?.dataset.langBtn === 'en' || btn?.dataset.langBtn === 'kn') {
        applyLanguage(btn.dataset.langBtn);
      }
    });

    const rsvpForm = root.querySelector<HTMLFormElement>('[data-rsvp]');
    if (rsvpForm) {
      rsvpForm.addEventListener('change', (event) => {
        const input = event.target;
        if (input instanceof HTMLInputElement && input.hasAttribute('data-rsvp-attend')) {
          const row = input.closest<HTMLElement>('[data-rsvp-row]');
          const stateNode = row?.querySelector<HTMLElement>('[data-rsvp-row-state]');
          if (stateNode) {
            stateNode.dataset.en = input.checked ? 'Attending' : 'Unable to attend';
            stateNode.dataset.kn = input.checked ? 'ಬರುತ್ತೇನೆ' : 'ಬರಲು ಸಾಧ್ಯವಿಲ್ಲ';
            stateNode.textContent = activeLang === 'kn' ? stateNode.dataset.kn : stateNode.dataset.en;
          }
        }
      });
      rsvpForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const rows = [...rsvpForm.querySelectorAll<HTMLElement>('[data-rsvp-row]')];
        const attendingSummary: string[] = [];
        for (const row of rows) {
          const checkbox = row.querySelector<HTMLInputElement>('[data-rsvp-attend]');
          const guests = row.querySelector<HTMLSelectElement>('[data-rsvp-guests]');
          if (checkbox?.checked) {
            const count = guests?.value ?? '1';
            attendingSummary.push(`${checkbox.value} (${count} ${count === '1' ? 'guest' : 'guests'})`);
          }
        }
        const mealInput = rsvpForm.querySelector<HTMLInputElement>('input[name="meal"]:checked');
        const meal = mealInput?.value ?? 'Veg';
        const statusText = attendingSummary.length
          ? `Thank you — RSVP noted for ${attendingSummary.join('; ')}. Meal preference: ${meal}. (Demo only, nothing stored or sent.)`
          : 'Thank you — RSVP noted as unable to attend. (Demo only, nothing stored or sent.)';
        setText(rsvpForm, '[data-rsvp-status]', statusText);
      });
    }

    const wishForm = root.querySelector<HTMLFormElement>('[data-wish-form]');
    const wishesList = root.querySelector<HTMLElement>('[data-wishes-list]');
    if (wishForm && wishesList) {
      wishForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const data = new FormData(wishForm);
        const author = String(data.get('author') ?? '').trim().slice(0, 60);
        const message = String(data.get('message') ?? '').trim().slice(0, 280);
        if (!author || !message) {
          setText(wishForm, '[data-wish-status]', 'Please enter both your name and wish.');
          return;
        }
        const item = document.createElement('li');
        item.className = 'wish-card';
        const quote = document.createElement('p');
        quote.textContent = message;
        const credit = document.createElement('span');
        credit.className = 'wish-author';
        credit.textContent = `— ${author}`;
        item.append(quote, credit);
        wishesList.append(item);
        wishForm.reset();
        setText(wishForm, '[data-wish-status]', 'Thank you — your wish was added to the wall (demo only).');
      });
    }
  }
  function refreshCountdown() {
    const hasTiles = root.querySelector('[data-cd-days]') !== null;
    if (!countdown && !hasTiles) return;
    const remaining = Date.parse(date) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const minutes = Math.max(0, Math.ceil(remaining / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes / 60) % 24;
    const unit = (value: number, word: string) => `${value} ${word}${value === 1 ? '' : 's'}`;
    if (countdown) {
      if (remaining <= 0) {
        countdown.textContent = 'The event date has passed.';
      } else {
        const prefix =
          days > 0
            ? `${unit(days, 'day')} and ${unit(hours, 'hour')} `
            : `${unit(hours, 'hour')} and ${unit(minutes % 60, 'minute')} `;
        const tail = document.createElement('span');
        tail.style.whiteSpace = 'nowrap';
        tail.textContent = 'to go';
        countdown.replaceChildren(document.createTextNode(prefix), tail);
      }
      countdown.hidden = false;
    }
    // Extension point for per-template countdown tiles: a layout may render
    // [data-cd-days], [data-cd-hours], [data-cd-mins] and [data-cd-secs]
    // spans and they are kept in sync with the same remaining time.
    const pad = (value: number) => String(value).padStart(2, '0');
    const tile = (selector: string, value: number) => {
      root.querySelectorAll<HTMLElement>(selector).forEach((node) => { node.textContent = pad(value); });
    };
    if (remaining <= 0) {
      tile('[data-cd-days]', 0);
      tile('[data-cd-hours]', 0);
      tile('[data-cd-mins]', 0);
      tile('[data-cd-secs]', 0);
    } else {
      tile('[data-cd-days]', days);
      tile('[data-cd-hours]', hours);
      tile('[data-cd-mins]', minutes % 60);
      tile('[data-cd-secs]', Math.floor((remaining % 60000) / 1000));
    }
  }
  if (countdown || root.querySelector('[data-cd-days]')) {
    refreshCountdown();
    // Tick every second when a seconds tile is present, otherwise every 15s.
    window.setInterval(refreshCountdown, root.querySelector('[data-cd-secs]') ? 1000 : 15000);
  }

  const editor = root.querySelector<HTMLFormElement>('[data-edit]');
  const editPanel = root.querySelector<HTMLDetailsElement>('[data-edit-panel]');
  const dateNode = root.querySelector<HTMLTimeElement>('[data-event-date]');
  const calendar = root.querySelector<HTMLAnchorElement>('[data-calendar]');
  let calendarUrl: string | undefined;
  function revokeCalendarUrl() {
    if (calendarUrl) URL.revokeObjectURL(calendarUrl);
    calendarUrl = undefined;
  }
  const directions = root.querySelector<HTMLAnchorElement>('[data-directions]');
  const editStatus = (value: string) => setText(root, '[data-edit-status]', value);
  function applyForm(form: HTMLFormElement, announce = true) {
    const input = new FormData(form);
    const title = String(input.get('title')).trim();
    const venue = String(input.get('venue')).trim();
    const description = String(input.get('description')).trim();
    const timestamp = `${String(input.get('date'))}:00+05:30`;
    if (!title || !description || !Number.isFinite(Date.parse(timestamp))) {
      if (announce) editStatus('Enter a name, message and valid date before updating.');
      return false;
    }
    if (calendar?.dataset.calendar) {
      revokeCalendarUrl();
      const ics = buildICS({
        id: calendar.dataset.calendar,
        date: timestamp,
        title,
        venue,
        description,
      });
      calendarUrl = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      calendar.href = calendarUrl;
    }
    date = timestamp;
    setText(root, '[data-event-title]', title);
    setText(root, '[data-preview-title]', title);
    setText(root, '[data-event-description]', description);
    setText(root, '[data-event-venue]', venue || 'Venue to be announced');
    setText(root, '[data-preview-venue]', venue || 'Venue to be announced');
    if (dateNode) {
      dateNode.dateTime = date;
      const eventDate = new Date(date);
      const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(eventDate);
      const time = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(eventDate);
      dateNode.textContent = day + ' · ' + time + ' IST';
      setText(root, '[data-preview-date]', dateNode.textContent);
      setText(root, '[data-scratch-date]', day);
      if (root.hasAttribute('data-mallige-morning')) {
        const local = { timeZone: 'Asia/Kolkata' } as const;
        setText(root, '[data-mallige-day]', new Intl.DateTimeFormat('en-IN', { ...local, day: '2-digit' }).format(eventDate));
        setText(root, '[data-mallige-weekday]', new Intl.DateTimeFormat('en-IN', { ...local, weekday: 'long' }).format(eventDate));
        const save = root.querySelector<HTMLTimeElement>('[data-mallige-save]');
        const programme = root.querySelector<HTMLTimeElement>('[data-mallige-programme-date]');
        if (save) { save.dateTime = date; save.textContent = new Intl.DateTimeFormat('en-IN', { ...local, day:'numeric', month:'long', year:'numeric' }).format(eventDate); }
        if (programme) { programme.dateTime = date; programme.textContent = day; }
        const couple = root.querySelector<HTMLElement>('[data-mallige-couple]');
        if (couple) {
          const names = title.split(' & ');
          if (names.length === 2) {
            const first = document.createElement('span'), amp = document.createElement('b'), second = document.createElement('span');
            first.textContent=names[0]; amp.textContent='&'; second.textContent=names[1];
            couple.replaceChildren(first,amp,second);
          } else couple.textContent=title;
        }
        root.querySelectorAll<HTMLElement>('[data-mallige-override-venue]').forEach(node => { node.textContent = venue || 'Venue to be announced'; });
        root.querySelectorAll<HTMLAnchorElement>('[data-mallige-override-map]').forEach(link => {
          link.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(venue);
          link.hidden = !venue;
        });
      }

    }
    if (directions) {
      directions.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(venue);
      directions.hidden = !venue;
    }
    refreshCountdown();
    refreshDayOfBanner(date);
    return true;
  }
  if (editor && editPanel) {
    editPanel.hidden = false;
    if (isWedding) {
      editor.addEventListener('input', () => {
        editStatus('');
        applyForm(editor, false);
      });
    }
    editor.addEventListener('submit', (event) => {
      event.preventDefault();
      if (applyForm(editor)) editStatus('Preview updated.');
    });
    editor.addEventListener('reset', () => {
      window.setTimeout(() => {
        if (applyForm(editor)) editStatus('Demo values restored.');
      }, 0);
    });
  }

  wireScratchCards(root, preference);
  wireTapReveals(root);
  wireRsvpEnvelopes(root);
  wireScrollProgress(root);
  wireScrollReveals(root, preference);
  wireAmbientParticles(root, preference);

  if (Number.isFinite(autoplayMs) && autoplayMs > 0) {
    preference.addEventListener('change', () => {
      if (preference.matches) {
        clearAutoplay();
        if (scene) scene.dataset.instantOpen = 'true';
        openScene(true, true);
      }
    });
    window.addEventListener('pagehide', clearAutoplay);
    startAutoplay();
  }
}
