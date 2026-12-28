// The existing selection and create-intent controller owns availability.
export function connectCollection(art: Record<string, string>) {
  const select = document.querySelector<HTMLSelectElement>('#template-select')!;
  const shelf = document.getElementById('customer-designs')!;
  const options = shelf.querySelector<HTMLElement>('.customer-options')!;
  const filters = shelf.querySelector<HTMLElement>('.design-filters')!;
  const saved = document.getElementById('invite-list')!;

  function thumbnail(id: string, unavailable?: () => void) {
    if (!Object.hasOwn(art, id)) { unavailable?.(); return; }
    const img = new Image(506, 506);
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => { img.remove(); unavailable?.(); }, { once: true });
    img.src = art[id];
    return img;
  }

  function decorate() {
    for (const item of saved.querySelectorAll<HTMLButtonElement>('button[data-design]')) {
      if (item.querySelector('img')) continue;
      const image = thumbnail(item.dataset.design!);
      if (image) item.prepend(image);
    }
  }

  function mark() {
    for (const button of options.querySelectorAll('button')) {
      if (button.value === select.value && button.hidden) {
        filters.querySelector('button')?.click();
      }
      button.setAttribute('aria-pressed', String(button.value === select.value));
    }
  }

  function sync() {
    options.replaceChildren();
    filters.replaceChildren();
    const groups = new Set<string>();
    shelf.hidden = true;
    if (select.disabled) return;
    for (const option of select.options) {
      if (!option.value || option.matches(':disabled')) continue;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.value = option.value;
      const group = option.closest('optgroup')?.label ?? 'Other';
      groups.add(group);
      tile.dataset.group = group;
      const tileIndex = options.childElementCount;
      const fallback = document.createElement('span');
      fallback.id = 'customer-design-artwork-' + tileIndex;
      fallback.className = 'design-art-fallback';
      fallback.textContent = 'Artwork unavailable';
      fallback.hidden = true;
      const image = thumbnail(option.value, () => {
        fallback.hidden = false;
        tile.setAttribute('aria-describedby', fallback.id);
      });
      if (image) tile.append(image);
      const label = document.createElement('span');
      label.id = 'customer-design-label-' + tileIndex;
      label.className = 'design-tile-label';
      label.textContent = option.text;
      tile.setAttribute('aria-labelledby', label.id);
      tile.append(fallback, label);
      tile.addEventListener('click', () => {
        if (select.disabled || !select.contains(option) || option.matches(':disabled')) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      options.append(tile);
    }
    if (groups.size > 1) {
      for (const label of ['All', ...groups]) {
        const filter = document.createElement('button');
        filter.type = 'button';
        filter.textContent = label;
        filter.setAttribute('aria-pressed', String(label === 'All'));
        filter.addEventListener('click', () => {
          for (const button of filters.querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button === filter));
          }
          for (const tile of options.querySelectorAll('button')) {
            tile.hidden = label !== 'All' && label !== tile.dataset.group;
          }
        });
        filters.append(filter);
      }
    }
    mark();
    shelf.hidden = !options.childElementCount;
  }
  select.addEventListener('change', mark);
  new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributeFilter: ['disabled'] });
  new MutationObserver(decorate).observe(saved, { childList: true });
  sync();
  decorate();
}
