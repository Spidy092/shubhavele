type Lantern = { turn(angle: number): void; dispose(): void };
type Point = { x: number; y: number };

export function wireWeddingGestures(
  scene: HTMLElement, motion: MediaQueryList, open: () => void, touch: () => void,
) {
  const surface = scene.querySelector<HTMLElement>('[data-gesture]');
  if (!surface) return;
  const kind = scene.dataset.scene;
  const hint = surface.querySelector<HTMLElement>('[data-gesture-hint]');
  const closedHint = hint?.textContent ?? '';
  const scratch = surface.querySelector('canvas');
  const trace = surface.querySelector<HTMLCanvasElement>('[data-kolam]');
  const mask = kind === 'envelope' && scratch ? scratch.getContext('2d', { willReadFrequently: true }) : null;
  const ink = trace?.getContext('2d');
  const modelHost = surface.querySelector<HTMLElement>('[data-lantern]');
  const modelKind = kind === 'thread' ? 'bell' : kind === 'devotion' ? 'diya' : 'lantern';
  const turnButton = scene.querySelector<HTMLButtonElement>('[data-turn-lantern]');
  let model: Lantern | undefined;
  let revision = 0;
  let angle = 0;
  let drag: { id: number; first: Point; last: Point; distance: number } | undefined;

  function coverSeal() {
    if (!mask) return;
    mask.canvas.width = 240;
    mask.canvas.height = 112;
    const foil = mask.createLinearGradient(0, 0, 240, 112);
    foil.addColorStop(0, '#a46c35');
    foil.addColorStop(.48, '#f6d592');
    foil.addColorStop(1, '#8d5026');
    mask.fillStyle = foil;
    mask.fillRect(0, 0, 240, 112);
    mask.strokeStyle = '#6f341f';
    mask.strokeRect(8, 8, 224, 96);
    mask.fillStyle = '#492315';
    mask.textAlign = 'center';
    mask.font = 'bold 21px Georgia';
    mask.fillText('Scratch here', 120, 64);
    mask.globalCompositeOperation = 'destination-out';
  }

  function clearTrail() {
    if (ink) ink.clearRect(0, 0, ink.canvas.width, ink.canvas.height);
  }

  function clearPreview() {
    for (const name of ['--drag-x', '--drag-y', '--thread-pull']) scene.style.removeProperty(name);
    scene.removeAttribute('data-dragging');
  }

  function stopMotion() {
    revision += 1;
    model?.dispose();
    model = undefined;
    if (turnButton) turnButton.hidden = true;
    drag = undefined;
    clearPreview();
    clearTrail();
  }

  function reset() {
    stopMotion();
    angle = 0;
    coverSeal();
    if (hint) {
      hint.textContent = closedHint;
      hint.hidden = false;
    }
  }

  async function opened() {
    clearPreview();
    if (hint) hint.hidden = !modelHost;
    if (!modelHost || motion.matches) {
      if (hint) hint.hidden = true;
      return;
    }
    const run = ++revision;
    try {
      const { buildLantern } = await import('./wedding-lantern');
      if (run !== revision || motion.matches) return;
      model = buildLantern(modelHost, modelKind);
      if (model) model.turn(angle);
      if (turnButton) turnButton.hidden = !model;
      if (hint) {
        hint.hidden = !model;
        if (model) hint.textContent = modelKind === 'bell' ? 'Drag to swing the bell'
          : modelKind === 'diya' ? 'Drag to turn the diya' : 'Drag to turn the lantern';
      }
    } catch {
      if (run === revision && hint) hint.hidden = true;
    }
  }

  function turn(amount = .65) {
    if (motion.matches) return;
    angle += amount;
    model?.turn(angle);
  }

  function draw(context: CanvasRenderingContext2D, from: Point, to: Point, erase: boolean) {
    const rectangle = context.canvas.getBoundingClientRect();
    if (!rectangle.width || !rectangle.height) return;
    const x = (point: Point) => (point.x - rectangle.left) * context.canvas.width / rectangle.width;
    const y = (point: Point) => (point.y - rectangle.top) * context.canvas.height / rectangle.height;
    context.lineCap = 'round';
    context.lineWidth = erase ? 33 : 5;
    context.strokeStyle = erase ? '#000' : '#fff2c9';
    context.beginPath();
    context.moveTo(x(from), y(from));
    context.lineTo(x(to) + .1, y(to));
    context.stroke();
  }

  function track(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const point = { x: event.clientX, y: event.clientY };
    const dx = point.x - drag.first.x;
    const dy = point.y - drag.first.y;
    drag.distance += Math.hypot(point.x - drag.last.x, point.y - drag.last.y);
    if (scene.classList.contains('opened')) {
      if (model) turn((point.x - drag.last.x) * .018);
    } else if (mask) {
      draw(mask, drag.last, point, true);
    } else if (ink && !motion.matches) {
      draw(ink, drag.last, point, false);
    } else if (!motion.matches) {
      scene.style.setProperty('--drag-x', Math.min(110, Math.abs(dx) * 1.2) + 'px');
      scene.style.setProperty('--drag-y', Math.min(115, Math.max(0, -dy * 1.5)) + 'px');
      if (kind === 'thread') scene.style.setProperty('--thread-pull', Math.min(14, Math.max(0, dy * .28)) + 'px');
    }
    drag.last = point;
  }

  surface.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    if (scene.classList.contains('opened') && !model) return;
    const first = { x: event.clientX, y: event.clientY };
    drag = { id: event.pointerId, first, last: first, distance: 0 };
    surface.setPointerCapture(event.pointerId);
    if (!motion.matches) scene.setAttribute('data-dragging', '');
    if (mask) draw(mask, first, first, true);
  });
  surface.addEventListener('pointermove', track);
  surface.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    track(event);
    const { first, last, distance } = drag;
    drag = undefined;
    clearPreview();
    if (scene.classList.contains('opened')) return;

    // Pointer-up is the first activation event that also works for mobile touch media.
    touch();
    if (mask) {
      const pixels = mask.getImageData(0, 0, mask.canvas.width, mask.canvas.height).data;
      let cleared = 0;
      for (let index = 3; index < pixels.length; index += 16) if (pixels[index] < 100) cleared += 1;
      if (cleared / (pixels.length / 16) >= .31) open();
      return;
    }
    const dx = Math.abs(last.x - first.x);
    const dy = first.y - last.y;
    if (kind === 'thread') {
      const { top, height } = scene.getBoundingClientRect();
      const threadY = top + height * .54;
      if (first.y <= threadY + 6 && last.y >= threadY && dy < -22) open();
      return;
    }
    if (kind === 'lamps' || kind === 'devotion' || (kind === 'garlands' ? dy > 26 : kind === 'kolam' ? distance > 85 : dx > 28)) open();
  });
  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    surface.addEventListener(eventName, () => {
      drag = undefined;
      clearPreview();
    });
  }

  if (trace) {
    trace.width = 360;
    trace.height = 360;
  }
  if (kind !== 'envelope' || mask) surface.hidden = false;
  reset();
  return { reset, opened, stopMotion, turn };
}
