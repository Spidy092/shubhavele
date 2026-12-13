export function wirePhotos(root: HTMLElement) {
  const viewer = root.querySelector<HTMLDialogElement>('.bloom-viewer');
  if (!viewer || !viewer.showModal) return;
  const prints = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-bloom-photo]'));
  const paging = viewer.querySelector<HTMLElement>('.bloom-paging')!;
  const position = paging.querySelector('span')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const photos = prints.map(print => print.querySelector('img')!);
  const count = photos.length;
  let selected = 0;

  const showPhoto = (change: number) => {
    if (!count || (count === 1 && change)) return;
    selected = (selected + change + count) % count;
    const image = new Image();
    image.src = photos[selected].src;
    image.alt = photos[selected].alt;
    image.draggable = false;
    viewer.querySelector('img')?.remove();
    viewer.insertBefore(image, paging);
    paging.hidden = count < 2;
    position.textContent = `${selected + 1} of ${count}`;
    if (!reduced.matches && change) {
      image.animate([
        { transform: `translateX(${change * 24}%) rotate(${change * 6}deg)`, opacity: .25 },
        { transform: 'none', opacity: 1 },
      ], {duration: 320, easing: 'cubic-bezier(.18,.77,.24,1)'});
    }
  };

  prints.forEach((print, index) => {
    print.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selected = index;
      showPhoto(0);
      viewer.showModal();
      viewer.querySelector<HTMLButtonElement>('.bloom-close')!.focus();
    });
  });
  paging.querySelector('[data-previous]')!.addEventListener('click', () => showPhoto(-1));
  paging.querySelector('[data-next]')!.addEventListener('click', () => showPhoto(1));
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') showPhoto(-1);
    if (event.key === 'ArrowRight') showPhoto(1);
  });
  let start: number | undefined;
  viewer.addEventListener('pointerdown', event => {
    if (!(event.target instanceof HTMLImageElement) || !event.isPrimary) return;
    start = event.clientX;
    viewer.setPointerCapture(event.pointerId);
  });
  viewer.addEventListener('pointercancel', () => { start = undefined; });
  viewer.addEventListener('pointerup', event => {
    if (start === undefined || !event.isPrimary) return;
    const offset = event.clientX - start;
    if (Math.abs(offset) > 42) showPhoto(offset > 0 ? -1 : 1);
    start = undefined;
  });
  viewer.addEventListener('close', () => {
    start = undefined;
    viewer.querySelector('img')?.remove();
  });
}
