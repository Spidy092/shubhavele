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
  let consumedUntil = 0;
  let drag: { id: number; x: number } | undefined;
  const cancel = () => { clearTimeout(pending); pending = 0; };
  const visit = (smooth = false) => {
    cancel();
    title.focus({ preventScroll: true });
    details.scrollIntoView({ behavior: smooth && !reduced.matches ? 'smooth' : 'instant' });
  };
  const open = () => {
    if (pending) return;
    if (cover.classList.contains('unthreaded') || reduced.matches) {
      cover.classList.add('unthreaded');
      visit();
    } else {
      cover.classList.add('unthreaded');
      pending = window.setTimeout(() => visit(true), 810);
    }
    control.setAttribute('aria-label', 'View the morning dial');
    if (copy) copy.textContent = 'View the morning dial';
  };
  control.addEventListener('click', () => { if (performance.now() >= consumedUntil) open(); });
  control.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || cover.classList.contains('unthreaded')) return;
    drag = { id: event.pointerId, x: event.clientX };
    control.setPointerCapture(event.pointerId);
  });
  control.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || reduced.matches) return;
    const distance = Math.max(0, event.clientX - drag.x);
    if (distance <= 7) return;
    cover.classList.add('pulling');
    cover.style.setProperty('--pull', Math.min(100,distance) + 'px');
  });
  const end = (event: PointerEvent, aborted: boolean) => {
    if (drag?.id !== event.pointerId) return;
    const activate = !aborted && event.clientX - drag.x > 44;
    drag = undefined;
    cover.classList.remove('pulling');
    cover.style.removeProperty('--pull');
    if (activate) { consumedUntil = performance.now() + 360; open(); }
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
  reduced.addEventListener('change', () => { if (pending && reduced.matches) visit(); });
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
  if (!viewer?.showModal || !large) return;
  root.querySelectorAll<HTMLButtonElement>('[data-mallige-photo]').forEach(button => {
    button.hidden = false;
    button.addEventListener('click', () => {
      const photo = button.closest('figure')?.querySelector('img');
      if (!photo) return;
      large.src = photo.currentSrc || photo.src;
      large.alt = photo.alt;
      viewer.showModal();
    });
  });
}
