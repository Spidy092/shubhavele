/** Optional motion only; the server-rendered invitation stays readable without it. */
export function wireSaveDate() {
  const scene = document.querySelector<HTMLElement>('[data-save-date-scene]');
  const play = scene?.querySelector<HTMLButtonElement>('[data-svt-play]');
  const skip = scene?.querySelector<HTMLAnchorElement>('[data-svt-skip]');
  const date = scene?.querySelector<HTMLElement>('#wedding-date');
  const status = scene?.querySelector<HTMLElement>('[data-svt-status]');
  if (!scene || !play || !skip || !date || !status) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const duration = Number(scene.dataset.duration) || 1800;
  let frame = 0;
  let timer = 0;

  const cancel = () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
  const settle = (focus: boolean) => {
    cancel();
    scene.classList.add('revealed', 'instant');
    play.textContent = reduce.matches ? 'Show still' : 'Replay animation';
    skip.textContent = 'Skip to date';
    status.textContent = 'Date revealed.';
    if (focus) date.focus({ preventScroll: true });
  };
  const start = () => {
    if (reduce.matches) return settle(false);
    cancel();
    scene.classList.remove('revealed', 'instant');
    status.textContent = '';
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        scene.classList.add('revealed');
        play.textContent = 'Replay animation';
        skip.textContent = 'Skip motion';
        timer = window.setTimeout(() => settle(false), duration);
      });
    });
  };

  play.hidden = false;
  if (reduce.matches) play.textContent = 'Show still';
  play.addEventListener('click', start);
  skip.addEventListener('click', (event) => {
    event.preventDefault();
    date.scrollIntoView({ block: 'nearest' });
    settle(true);
  });
  reduce.addEventListener('change', () => {
    if (scene.classList.contains('revealed') || reduce.matches) settle(false);
    else play.textContent = play.dataset.opening ?? 'Open invitation';
  });
}
