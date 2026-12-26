export function wireMalligeMorning(root: HTMLElement) {
  const cover = root.querySelector<HTMLElement>('[data-mallige-cover]');
  const control = root.querySelector<HTMLButtonElement>('[data-mallige-pull]');
  const title = root.querySelector<HTMLElement>('#details-title');
  const details = root.querySelector<HTMLElement>('#details');
  if (!cover || !control || !title || !details) return;
  const copy = control.querySelector('[data-mallige-pull-copy]');
  const progress = root.querySelector<HTMLProgressElement>("[data-mm-progress]");
  if (progress) {
    const remaining = (Date.parse(root.dataset.date ?? "") - Date.now()) / 86400000;
    if (Number.isFinite(remaining)) { progress.value = Math.max(0, Math.min(100, Math.round(100 - remaining / 3.65))); progress.hidden = false; }
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  control.hidden = false;
  let pending = 0;
  let focusAtPull: Element | null = null;
  let ignorePointerClick = false;
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined;
  const cancel = () => {
    clearTimeout(pending);
    pending = 0;
    focusAtPull = null;
  };
  const visit = (smooth = false) => {
    cancel();
    title.focus({ preventScroll: true });
    details.scrollIntoView({ behavior: smooth && !reduced.matches ? 'smooth' : 'instant' });
  };
  const visitAfterBloom = (smooth = false) => {
    // The guest can keep navigating while the flowers open.
    if (document.activeElement !== focusAtPull) {
      cancel();
      return;
    }
    visit(smooth);
  };
  const open = () => {
    if (pending) return;
    if (cover.classList.contains('unthreaded') || reduced.matches) {
      cover.classList.add('unthreaded');
      visit();
    } else {
      cover.classList.add('unthreaded');
      focusAtPull = document.activeElement;
      pending = window.setTimeout(() => visitAfterBloom(true), 810);
    }
    control.setAttribute('aria-label', 'View the morning dial');
    if (copy) copy.textContent = 'View the morning dial';
  };
  control.addEventListener('click', event => {
    // Pointer capture may dispatch click even after a cancelled or reversed pull.
    // Keyboard and assistive activation still use the button's native click.
    if (event.detail > 0 && ignorePointerClick) return;
    open();
  });
  control.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    ignorePointerClick = false;
    if (cover.classList.contains('unthreaded')) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    control.setPointerCapture(event.pointerId);
  });
  const movedBeyondTap = (event: PointerEvent, start: { x: number; y: number }) =>
    Math.abs(event.clientX - start.x) > 7 || Math.abs(event.clientY - start.y) > 7;
  control.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    drag.moved ||= movedBeyondTap(event, drag);
    if (reduced.matches) return;
    const distance = Math.max(0, event.clientX - drag.x);
    if (distance <= 7) return;
    cover.classList.add('pulling');
    cover.style.setProperty('--pull', Math.min(100,distance) + 'px');
  });
  const end = (event: PointerEvent, aborted: boolean) => {
    if (drag?.id !== event.pointerId) return;
    const activate = !aborted && event.clientX - drag.x > 44;
    ignorePointerClick = aborted || drag.moved || movedBeyondTap(event, drag);
    drag = undefined;
    cover.classList.remove('pulling');
    cover.style.removeProperty('--pull');
    if (activate) open();
  };
  control.addEventListener('pointerup', event => end(event,false));
  control.addEventListener('pointercancel', event => end(event,true));
  control.addEventListener('lostpointercapture', event => end(event,true));
  window.addEventListener('wheel', cancel, { passive: true });
  root.querySelectorAll<HTMLAnchorElement>('[data-mallige-jump]').forEach(link => link.addEventListener('click', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    history.replaceState(null, '', link.hash);
    visit();
  }));
  reduced.addEventListener('change', () => { if (pending && reduced.matches) visitAfterBloom(); });
  const dial = root.querySelector<HTMLElement>('[data-mallige-dial]');
  const field = dial?.querySelector<HTMLFieldSetElement>('[data-mallige-stops]');
  if (dial && field) {
    const choices = [...field.querySelectorAll<HTMLInputElement>('input')];
    const panels = [...dial.querySelectorAll<HTMLLIElement>('[data-mallige-events] > li')];
    if (choices.length > 0 && choices.length === panels.length) {
      const select = (index: number) => {
        panels.forEach((panel,i) => { panel.hidden = i !== index; });
        dial.style.setProperty('--sweep', choices[index].dataset.angle + 'deg');
      };
      select(Math.max(0, choices.findIndex(choice => choice.checked)));
      dial.classList.add('ready');
      field.hidden = false;
      field.addEventListener('change', event => {
        const index = choices.indexOf(event.target as HTMLInputElement);
        if (index >= 0) select(index);
      });
    }
  }
  const viewer = root.querySelector<HTMLDialogElement>('[data-mallige-viewer]');
  const large = viewer?.querySelector('img');
  const caption = viewer?.querySelector<HTMLElement>('[data-mallige-viewer-caption]');
  if (!viewer?.showModal || !large || !caption) return;
  root.querySelectorAll<HTMLButtonElement>('[data-mallige-photo]').forEach(button => {
    button.hidden = false;
    button.addEventListener('click', () => {
      const figure = button.closest('figure');
      const photo = figure?.querySelector('img');
      const label = figure?.querySelector<HTMLElement>('[data-mallige-photo-caption]');
      if (!photo || !label) return;
      large.src = photo.currentSrc || photo.src;
      large.alt = photo.alt;
      caption.textContent = label.textContent ?? '';
      viewer.showModal();
    });
  });
}
