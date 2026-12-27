// The existing selection and create-intent controller owns availability.
export function connectCollection(art: Record<string, string>) {
  const select = document.querySelector<HTMLSelectElement>('#template-select')!;
  const shelf = document.getElementById('customer-designs')!;
  const options = shelf.querySelector<HTMLElement>('.customer-options')!;
  const filters = shelf.querySelector<HTMLElement>('.design-filters')!;
  const saved = document.getElementById('invite-list')!;

  function thumbnail(id: string) {
    if (!Object.hasOwn(art, id)) return;
    const img = new Image(506, 506);
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove(), { once: true });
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
      const image = thumbnail(option.value);
      if (!image) continue;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.value = option.value;
      const group = option.closest('optgroup')?.label ?? 'Other';
      groups.add(group);
      tile.dataset.group = group;
      tile.append(image, option.text);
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
