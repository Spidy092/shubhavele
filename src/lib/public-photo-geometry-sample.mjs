import { beginPhotoPresentation, stagePhotoPresentation, applyPhotoPresentation, cancelPhotoPresentation } from './invitation-photo-presentation.mjs';

const wired = new WeakSet();
let nextErrorId = 0;
const templateId = 'synthetic-geometry-only';
const manifest = Object.freeze({ templateId, complete: true, modes: Object.freeze(['template-frame','free-aspect']), frameRatio: 1 });
const original = Object.freeze({ sourceId: 'synthetic-grid', sourceWidth: 1600, sourceHeight: 1200, mode: 'template-frame',
  crop: Object.freeze({ left: .125, top: 0, right: .875, bottom: 1 }), focus: Object.freeze({ x: .5, y: .5 }),
  caption: 'Fictional geometry caption', alt: 'Fictional geometry alternative text',
});
const coordinates = ['left','right','top','bottom','x','y'];
const keys = ['mode', ...coordinates, 'caption','alt'];
const newSession = settings => beginPhotoPresentation({ templateId, manifest, settings });
/** @param {number} value */
const percent = value => `${value * 100}%`;

/** Ordinary abstract geometry interaction only; no image, storage, or network.
 * @param {HTMLElement} root
 */
export function wirePublicPhotoGeometrySample(root) {
  if (wired.has(root)) return true;
  const form = /** @type {HTMLFormElement|null} */ (root.querySelector('[data-pgs-form]'));
  const apply = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-pgs-apply]'));
  const cancel = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-pgs-cancel]'));
  const error = /** @type {HTMLElement|null} */ (root.querySelector('[data-pgs-error]'));
  const status = root.querySelector('[data-pgs-status]');
  const cropNode = /** @type {HTMLElement|null} */ (root.querySelector('[data-pgs-crop]'));
  const focusNode = /** @type {HTMLElement|null} */ (root.querySelector('[data-pgs-focus]'));
  const summary = root.querySelector('[data-pgs-summary]');
  const captionNode = root.querySelector('[data-pgs-caption]');
  const altNode = root.querySelector('[data-pgs-alt]');
  if (!form || !apply || !cancel || !error || !status || !cropNode || !focusNode || !summary || !captionNode || !altNode) return false;
  const fields = Object.fromEntries(keys.map(key => [key, form.querySelector(`[data-pgs-input="${key}"]`)]));
  if (keys.some(key => !fields[key])) return false;
  const begun = newSession(original);
  if (begun.status !== 'ready') return false;
  let session = begun.session;
  let previewPending = true;
  error.id = `pgs-local-error-${++nextErrorId}`;

  function clearError() {
    error.hidden = true;
    error.textContent = '';
    keys.forEach(key => { fields[key].removeAttribute('aria-invalid'); fields[key].removeAttribute('aria-describedby'); });
  }
  /** @param {string} message @param {string[]} invalidKeys */
  function showError(message, invalidKeys) {
    clearError();
    error.textContent = message;
    error.hidden = false;
    invalidKeys.forEach(key => {
      fields[key].setAttribute('aria-invalid','true');
      fields[key].setAttribute('aria-describedby',error.id);
    });
    fields[invalidKeys[0]]?.focus();
    previewPending = true;
    apply.disabled = true;
    status.textContent = 'The previous valid preview is unchanged.';
  }
  function fill(settings) {
    fields.mode.value = settings.mode;
    for (const key of ['left','right','top','bottom']) fields[key].value = String(settings.crop[key]);
    for (const key of ['x','y']) fields[key].value = String(settings.focus[key]);
    fields.caption.value = settings.caption;
    fields.alt.value = settings.alt;
  }
  function render(settings) {
    const { crop, focus, mode } = settings;
    cropNode.style.left = percent(crop.left);
    cropNode.style.top = percent(crop.top);
    cropNode.style.width = percent(crop.right - crop.left);
    cropNode.style.height = percent(crop.bottom - crop.top);
    focusNode.style.left = percent(focus.x);
    focusNode.style.top = percent(focus.y);
    const modeLabel = mode === 'template-frame' ? 'Template square' : 'Free aspect';
    summary.textContent = `${modeLabel}. Crop edges: left ${crop.left}, right ${crop.right}, top ${crop.top}, bottom ${crop.bottom}. Focal point: horizontal ${focus.x}, vertical ${focus.y}.`;
    captionNode.textContent = settings.caption;
    altNode.textContent = settings.alt;
  }
  function read() {
    const values = Object.fromEntries(coordinates.map(key => [key, fields[key].valueAsNumber]));
    const bad = coordinates.filter(key => !Number.isFinite(values[key]) || values[key] < 0 || values[key] > 1);
    if (bad.length) return { bad };
    return { bad: [], settings: { sourceId:original.sourceId, sourceWidth:original.sourceWidth, sourceHeight:original.sourceHeight,
      mode:fields.mode.value, crop:{left:values.left,top:values.top,right:values.right,bottom:values.bottom},
      focus:{x:values.x,y:values.y}, caption:fields.caption.value, alt:fields.alt.value,
    } };
  }
  /** @param {string|null} reason @returns {[string,string[]]} */
  function explain(reason) {
    if (reason === 'frame-ratio-mismatch') return ['The template frame is square. Adjust the edges to make source-grid width and height equal, or choose free aspect.', ['left','right','top','bottom']];
    if (reason === 'invalid-crop' || reason === 'unrepresentable-crop') return ['Left must be less than right, and top less than bottom. Enter a usable rectangle.', ['left','right','top','bottom']];
    if (reason === 'invalid-focus') return ['Enter both focal coordinates from 0 to 1.', ['x','y']];
    if (reason === 'unsupported-mode' || reason === 'invalid-mode') return ['Choose an available crop mode.', ['mode']];
    return ['The adjustment is unavailable. Check the sample fields.', []];
  }
  form.addEventListener('input', () => {
    clearError();
    previewPending = true;
    apply.disabled = true;
    status.textContent = 'Inputs changed. Preview the adjustment before applying.';
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    clearError();
    const value = read();
    if (value.bad.length) return showError('Enter numbers from 0 to 1 in the highlighted fields.', value.bad);
    const staged = stagePhotoPresentation(session, value.settings);
    if (staged.status !== 'ready') return showError(...explain(staged.reason));
    session = staged.session;
    render(session.draft);
    previewPending = false;
    apply.disabled = false;
    status.textContent = 'Preview updated. Not yet applied to local settings.';
  });
  apply.addEventListener('click', () => {
    if (previewPending || apply.disabled) return;
    const current = read();
    if (current.bad.length || JSON.stringify(current.settings) !== JSON.stringify(session.draft)) {
      previewPending = true; apply.disabled = true;
      status.textContent = 'Inputs changed. Preview the adjustment before applying.';
      return;
    }
    const applied = applyPhotoPresentation(session);
    if (applied.status !== 'ready') return showError('Local settings could not be applied.', []);
    const restarted = newSession(applied.settings);
    if (restarted.status !== 'ready') return showError('Local settings could not be applied.', []);
    session = restarted.session;
    fill(session.original); render(session.original); clearError();
    previewPending = true; apply.disabled = true;
    status.textContent = 'Applied to this local geometry sample only.';
  });
  cancel.addEventListener('click', () => {
    const restored = cancelPhotoPresentation(session);
    if (restored.status !== 'ready') return showError('Local settings could not be restored.', []);
    const restarted = newSession(restored.settings);
    if (restarted.status !== 'ready') return showError('Local settings could not be restored.', []);
    session = restarted.session;
    fill(session.original); render(session.original); clearError();
    previewPending = true; apply.disabled = true;
    status.textContent = 'Restored the previous applied local settings.';
  });
  fill(session.original); render(session.original); clearError();
  apply.disabled = true;
  wired.add(root);
  root.hidden = false;
  return true;
}
