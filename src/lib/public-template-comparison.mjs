// Frozen evidence taxonomy for original public invitation samples only.
// The selected pair exists in this form/DOM, never in an invitation draft.
export const PUBLIC_SAMPLE_INVENTORY_REVISION = '7fab850412e9ed37ebb9150f0a55715c1fa19ba0';
const conventional = new Set([
  'mysuru-royal', 'lotus-lights', 'mallige-morning', 'marigold-courtyard',
  'petal-post', 'silk-and-kolam', 'emerald-arch', 'temple-doors',
  'sealed-in-gold', 'peacock-hall-3d', 'naadu', 'woodland-birthday',
  'nam-mane', 'little-moon', 'royal-nikah-emerald', 'kalyanam',
  'chandni-mahal-3d', 'classic-ivory', 'rajdwar', 'blush-minimal',
]);
const absent = new Set([
  'deepa-muhurtham', 'cinematic-night', 'thiruvathira', 'kankotri',
  'panna', 'bengaluru-in-bloom',
]);
const threeCeremony = new Set(['deepotsav', 'ivory-editorial']);
const ready = new WeakSet();

export function publicSampleControls(id) {
  if (conventional.has(id)) return {
    mode: 'Conventional temporary demo editor',
    fields: 'Names or event title; date and time; venue; invitation message',
    deviceDraft: id === 'naadu'
      ? 'A separate device-local Naadu draft is advertised. This comparison does not open or change it.'
      : 'No separate device-local draft is advertised in the pinned inventory.',
  };
  if (threeCeremony.has(id)) return {
    mode: 'Bespoke temporary demo editor',
    fields: 'Separate first and second names; date, time, venue and dress code for three existing ceremony slots',
    deviceDraft: 'No separate device-local draft is advertised in the pinned inventory.',
  };
  if (id === 'midnight-groove') return {
    mode: 'Bespoke temporary demo editor',
    fields: 'Guest, host, title, artist (conditional), date and time, city, venue and message',
    deviceDraft: 'No separate device-local draft is advertised in the pinned inventory.',
  };
  if (absent.has(id)) return {
    mode: 'No invitation sample editor declared in the pinned source',
    fields: 'No invitation personalization fields declared there. Viewing and guest interactions are separate.',
    deviceDraft: 'No separate device-local draft is advertised in the pinned inventory.',
  };
  return {
    mode: 'Source-declared sample controls unknown',
    fields: 'Not established by this pinned inventory.',
    deviceDraft: 'Separate device-local draft availability unknown.',
  };
}

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

/** @typedef {{id:string,name:string,category:string,occasion:string,title:string,date:string,dateLabel:string,venue:string,mode:string,fields:string,deviceDraft:string}} ComparisonChoice */
/** @typedef {{id:string,name:string,category:string,occasion:string,title:string,date:string,venue?:string,city:string}} PublicTemplate */

/** @param {PublicTemplate[]} templates @returns {ComparisonChoice[]} */
export function buildPublicComparisonChoices(templates) {
  return templates.map(template => {
    const date = new Date(template.date);
    const validDate = Number.isFinite(date.getTime());
    return {
      id: template.id,
      name: template.name,
      category: template.category,
      occasion: template.occasion,
      title: template.title || 'Original example title not established',
      date: validDate ? template.date : '',
      dateLabel: validDate ? `${dateFormatter.format(date)} IST` : 'Original example date not established',
      venue: template.venue || template.city || 'Original example venue not established',
      ...publicSampleControls(template.id),
    };
  });
}

/**
 * @param {ComparisonChoice[]} choices
 * @param {string} left
 * @param {string} right
 * @returns {{ok:true,left:ComparisonChoice,right:ComparisonChoice}|{ok:false,side:'left'|'right',message:string}}
 */
export function validatePublicComparison(choices, left, right) {
  const validId = id => typeof id === 'string' && /^[a-z0-9-]+$/.test(id);
  const lookup = id => validId(id) ? choices.find(choice => choice.id === id) : undefined;
  const first = lookup(left);
  const second = lookup(right);
  if (!first) return { ok: false, side: 'left', message: 'Choose a registered first design.' };
  if (!second) return { ok: false, side: 'right', message: 'Choose a registered second design.' };
  if (first.id === second.id) return { ok: false, side: 'right', message: 'Choose two different designs. The comparison has not changed.' };
  return { ok: true, left: first, right: second };
}

export function originalDemoPath(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid public design ID');
  return '/invitations/' + id + '/';
}

/** @param {HTMLElement} root */
export function wirePublicTemplateComparison(root) {
  if (ready.has(root)) return true;
  const form = root.querySelector('[data-pc-form]');
  const leftSelect = /** @type {HTMLSelectElement|null} */ (root.querySelector('[data-pc-left]'));
  const rightSelect = /** @type {HTMLSelectElement|null} */ (root.querySelector('[data-pc-right]'));
  const reset = root.querySelector('[data-pc-reset]');
  const status = root.querySelector('[data-pc-status]');
  if (!form || !leftSelect || !rightSelect || !reset || !status) return false;

  // These public display-only data attributes are rendered from the catalogue;
  // no template source text, original project, or external data is serialized.
  const choices = [...leftSelect.querySelectorAll('option[data-pc-choice]')].map(option => ({
    id: option.value,
    name: option.dataset.pcName,
    category: option.dataset.pcCategory,
    occasion: option.dataset.pcOccasion,
    title: option.dataset.pcTitle,
    date: option.dataset.pcDate,
    dateLabel: option.dataset.pcDateLabel,
    venue: option.dataset.pcVenue,
    ...publicSampleControls(option.value),
  }));
  if (!choices.length || new Set(choices.map(choice => choice.id)).size !== choices.length ||
      choices.some(choice => !choice.name || !choice.category || !choice.occasion || !choice.title || !choice.dateLabel || !choice.venue)) return false;

  const cardNodes = side => {
    const card = root.querySelector(`[data-pc-card="${side}"]`);
    if (!card) return null;
    const fields = ['name', 'category', 'occasion', 'title', 'date', 'venue', 'mode', 'fields', 'draft', 'link'];
    const entries = Object.fromEntries(fields.map(field => [field, card.querySelector(`[data-pc-${field}]`)]));
    return fields.every(field => entries[field]) ? entries : null;
  };
  const leftCard = cardNodes('left');
  const rightCard = cardNodes('right');
  const initial = validatePublicComparison(choices, leftSelect.value, rightSelect.value);
  if (!leftCard || !rightCard || !initial.ok) return false;

  const clearError = () => {
    leftSelect.removeAttribute('aria-invalid');
    rightSelect.removeAttribute('aria-invalid');
  };
  const render = (card, choice) => {
    card.name.textContent = choice.name;
    card.category.textContent = choice.category;
    card.occasion.textContent = choice.occasion;
    card.title.textContent = choice.title;
    card.date.textContent = choice.dateLabel;
    if (choice.date) card.date.setAttribute('datetime', choice.date);
    else card.date.removeAttribute('datetime');
    card.venue.textContent = choice.venue;
    card.mode.textContent = choice.mode;
    card.fields.textContent = choice.fields;
    card.draft.textContent = choice.deviceDraft;
    card.link.textContent = 'Open ' + choice.name + ' original demo';
    card.link.setAttribute('href', originalDemoPath(choice.id));
  };
  const show = pair => {
    render(leftCard, pair.left);
    render(rightCard, pair.right);
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    clearError();
    const next = validatePublicComparison(choices, leftSelect.value, rightSelect.value);
    if (!next.ok) {
      const field = next.side === 'left' ? leftSelect : rightSelect;
      field.setAttribute('aria-invalid', 'true');
      status.textContent = next.message;
      field.focus();
      return;
    }
    show(next);
    status.textContent = 'Comparing ' + next.left.name + ' and ' + next.right.name + ' original demos.';
  });
  reset.addEventListener('click', () => {
    leftSelect.value = initial.left.id;
    rightSelect.value = initial.right.id;
    clearError();
    show(initial);
    status.textContent = 'Original comparison restored.';
  });
  show(initial);
  ready.add(root);
  form.hidden = false;
  return true;
}
