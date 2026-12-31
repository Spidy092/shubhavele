// The existing selection and create-intent controller owns availability.
export function connectCollection(art: Record<string, string>) {
  const select = document.querySelector<HTMLSelectElement>('#template-select')!;
  const shelf = document.getElementById('customer-designs')!;
  const options = shelf.querySelector<HTMLElement>('.customer-options')!;
  const filters = shelf.querySelector<HTMLElement>('.design-filters')!;
  const saved = document.getElementById('invite-list')!;

  // The name search is a presentation filter on the already-offered labels.
  // It never changes the native selected option or enables a design.
  const searchWrap = document.createElement('div');
  searchWrap.className = 'studio-form';
  const searchLabel = document.createElement('label');
  searchLabel.textContent = 'Search designs by name';
  const search = document.createElement('input');
  search.id = 'customer-design-search';
  search.type = 'search';
  search.autocomplete = 'off';
  options.id ||= 'customer-design-options';
  search.setAttribute('aria-controls', options.id);
  searchLabel.append(search);
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'studio-button';
  clear.textContent = 'Clear search';
  clear.hidden = true;
  const result = document.createElement('p');
  result.className = 'studio-small';
  result.setAttribute('role', 'status');
  searchWrap.append(searchLabel, clear);
  filters.before(searchWrap);
  options.before(result);
  let activeGroup = 'All';

  function matchesName(tile: HTMLButtonElement) {
    const name = tile.querySelector('.design-tile-label')?.textContent ?? '';
    return name.toLowerCase().includes(search.value.trim().toLowerCase());
  }

  function applyFilters() {
    let shown = 0;
    for (const tile of options.querySelectorAll<HTMLButtonElement>('button')) {
      tile.hidden = (activeGroup !== 'All' && activeGroup !== tile.dataset.group) || !matchesName(tile);
      if (!tile.hidden) shown++;
    }
    for (const filter of filters.querySelectorAll('button')) {
      filter.setAttribute('aria-pressed', String(filter.textContent === activeGroup));
    }
    clear.hidden = search.value === '';
    result.textContent = shown ? `${shown} design${shown === 1 ? '' : 's'} shown`
      : 'No designs match this search. Clear the search to see available designs.';
  }
  search.addEventListener('input', applyFilters);
  clear.addEventListener('click', () => {
    search.value = '';
    applyFilters();
    search.focus();
  });

  // Native lazy-loading can begin far below a saved-drafts dashboard on a
  // slow connection. Keep decorative dimensions and labels in the DOM, but
  // assign the same artwork URL only when the actual tile approaches view.
  const pendingArtwork = new Map<HTMLImageElement, string>();
  const nearbyArtwork: IntersectionObserver | null = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        for (const entry of entries) {
          const image = entry.target as HTMLImageElement;
          if (!entry.isIntersecting && image.isConnected) continue;
          const source = pendingArtwork.get(image);
          pendingArtwork.delete(image);
          nearbyArtwork?.unobserve(image);
          if (image.isConnected && source) image.src = source;
        }
      }, { rootMargin: '160px' })
    : null;

  function loadNearby(image: HTMLImageElement, id: string) {
    if (!nearbyArtwork) { image.src = art[id]; return; }
    pendingArtwork.set(image, art[id]);
    nearbyArtwork.observe(image);
  }

  function pruneArtwork() {
    for (const image of pendingArtwork.keys()) {
      if (image.isConnected) continue;
      pendingArtwork.delete(image);
      nearbyArtwork?.unobserve(image);
    }
  }

  function thumbnail(id: string, unavailable?: () => void) {
    if (!Object.hasOwn(art, id)) { unavailable?.(); return; }
    const img = new Image(506, 506);
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => { img.remove(); unavailable?.(); }, { once: true });
    return img;
  }

  function decorate() {
    pruneArtwork();
    for (const item of saved.querySelectorAll<HTMLButtonElement>('button[data-design]')) {
      if (item.querySelector('img')) continue;
      const image = thumbnail(item.dataset.design!);
      if (image) { item.prepend(image); loadNearby(image, item.dataset.design!); }
    }
  }

  function mark() {
    for (const button of options.querySelectorAll<HTMLButtonElement>('button')) {
      if (button.value === select.value && button.hidden) {
        // Preserve the existing native-select reveal behavior: an explicit
        // choice outside the shown results is revealed, not silently changed.
        activeGroup = 'All';
        if (!matchesName(button)) search.value = '';
        applyFilters();
      }
      button.setAttribute('aria-pressed', String(button.value === select.value));
    }
  }

  function sync() {
    options.replaceChildren();
    pruneArtwork();
    filters.replaceChildren();
    const groups = new Set<string>();
    // The existing option teardown (including account/scope/catalogue change)
    // also clears transient search; no query is saved or restored elsewhere.
    search.value = '';
    activeGroup = 'All';
    clear.hidden = true;
    result.textContent = '';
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
      if (image) loadNearby(image, option.value);
    }
    if (groups.size > 1) {
      for (const label of ['All', ...groups]) {
        const filter = document.createElement('button');
        filter.type = 'button';
        filter.textContent = label;
        filter.setAttribute('aria-pressed', String(label === 'All'));
        filter.addEventListener('click', () => {
          activeGroup = label;
          applyFilters();
        });
        filters.append(filter);
      }
    }
    if (options.childElementCount) applyFilters();
    mark();
    shelf.hidden = !options.childElementCount;
  }
  select.addEventListener('change', mark);
  new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributeFilter: ['disabled'] });
  new MutationObserver(decorate).observe(saved, { childList: true });
  sync();
  decorate();
}
