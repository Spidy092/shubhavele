// Unmounted synthetic photo metadata transaction. No asset lookup, ownership,
// pixel changes, persistence, renderer, or publication decisions.
const MODES = Object.freeze(['template-frame', 'free-aspect']);
const RELATIVE_RATIO_TOLERANCE = 1e-9;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value, key);
const complete = (value, keys) => record(value) && keys.every(key => own(value, key));
const exactKeys = (value, keys) => complete(value, keys) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
  Reflect.ownKeys(value).length === keys.length;
const token = value => typeof value === 'string' && value.length > 0 && value.trim() === value;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const pixelDimension = value => Number.isSafeInteger(value) && value > 0;
const unit = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const result = (status, reason) => ({ status, reason });

function inspectManifest(templateId, input) {
  if (!token(templateId)) return result('invalid', 'invalid-template');
  if (input == null) return result('unknown', 'manifest-unavailable');
  if (!record(input)) return result('invalid', 'malformed-manifest');
  if (!own(input, 'complete') || input.complete !== true) return result('unknown', 'manifest-incomplete');
  if (!own(input, 'templateId') || !token(input.templateId)) return result('invalid', 'malformed-manifest');
  if (input.templateId !== templateId) return result('unknown', 'manifest-mismatch');
  if (!own(input, 'modes') || !Array.isArray(input.modes) || Object.getPrototypeOf(input.modes) !== Array.prototype || input.modes.length > MODES.length || Reflect.ownKeys(input.modes).length !== input.modes.length + 1) return result('invalid', 'malformed-modes');
  const seen = new Set();
  for (let index = 0; index < input.modes.length; index++) {
    const mode = input.modes[index];
    if (!own(input.modes, index) || !MODES.includes(mode) || seen.has(mode)) return result('invalid', 'malformed-modes');
    seen.add(mode);
  }
  if (seen.has('template-frame') && (!own(input, 'frameRatio') || !positive(input.frameRatio))) return result('invalid', 'frame-ratio-required');
  const keys = seen.has('template-frame') ? ['templateId','complete','modes','frameRatio'] : ['templateId','complete','modes'];
  if (!exactKeys(input, keys)) return result('invalid', 'unknown-manifest-fields');
  const manifest = Object.freeze({ templateId, complete: true, modes: Object.freeze([...input.modes]),
    ...(seen.has('template-frame') ? { frameRatio: input.frameRatio } : {}),
  });
  return { status: 'ready', reason: null, manifest };
}

function inspectSettings(input, manifest) {
  if (!exactKeys(input, ['sourceId','sourceWidth','sourceHeight','mode','crop','focus','caption','alt'])) return result('invalid', 'incomplete-settings');
  const { sourceId, sourceWidth, sourceHeight, mode, crop, focus, caption, alt } = input;
  if (!token(sourceId) || !pixelDimension(sourceWidth) || !pixelDimension(sourceHeight)) return result('invalid', 'invalid-source-metadata');
  if (!MODES.includes(mode)) return result('invalid', 'invalid-mode');
  if (!manifest.modes.includes(mode)) return result('invalid', 'unsupported-mode');
  if (!exactKeys(crop, ['left','top','right','bottom']) || ![crop.left,crop.top,crop.right,crop.bottom].every(unit) ||
      crop.left >= crop.right || crop.top >= crop.bottom) return result('invalid', 'invalid-crop');
  if (!exactKeys(focus, ['x','y']) || ![focus.x,focus.y].every(unit)) return result('invalid', 'invalid-focus');
  if (typeof caption !== 'string' || typeof alt !== 'string') return result('invalid', 'invalid-description');
  const pixelWidth = (crop.right - crop.left) * sourceWidth;
  const pixelHeight = (crop.bottom - crop.top) * sourceHeight;
  const actualRatio = pixelWidth / pixelHeight;
  if (!positive(pixelWidth) || !positive(pixelHeight) || !positive(actualRatio)) return result('invalid', 'unrepresentable-crop');
  if (mode === 'template-frame') {
    // Relative tolerance covers floating-point coordinate arithmetic only.
    // No clamping, rounding, viewport guess, or implicit frame ratio.
    if (Math.abs(actualRatio - manifest.frameRatio) > RELATIVE_RATIO_TOLERANCE * Math.max(actualRatio, manifest.frameRatio))
      return result('invalid', 'frame-ratio-mismatch');
  }
  const settings = Object.freeze({ sourceId, sourceWidth, sourceHeight, mode,
    crop: Object.freeze({ left: crop.left, top: crop.top, right: crop.right, bottom: crop.bottom }),
    focus: Object.freeze({ x: focus.x, y: focus.y }), caption, alt,
  });
  return { status: 'ready', reason: null, settings };
}
const sessionOf = (templateId, manifest, original, draft) => Object.freeze({ templateId, manifest, original, draft });

export function beginPhotoPresentation(input) {
  if (!complete(input, ['templateId','settings'])) return result('invalid', 'incomplete-input');
  const policy = inspectManifest(input.templateId, own(input, 'manifest') ? input.manifest : undefined);
  if (policy.status !== 'ready') return policy;
  const checked = inspectSettings(input.settings, policy.manifest);
  if (checked.status !== 'ready') return checked;
  return { status: 'ready', reason: null, session: sessionOf(input.templateId, policy.manifest, checked.settings, checked.settings) };
}

function inspectSession(input) {
  if (!exactKeys(input, ['templateId','manifest','original','draft'])) return result('invalid', 'invalid-session');
  const policy = inspectManifest(input.templateId, input.manifest);
  if (policy.status !== 'ready') return policy;
  const original = inspectSettings(input.original, policy.manifest);
  const draft = inspectSettings(input.draft, policy.manifest);
  if (original.status !== 'ready' || draft.status !== 'ready') return result('invalid', 'invalid-session-settings');
  return { status: 'ready', reason: null, session: sessionOf(input.templateId, policy.manifest, original.settings, draft.settings) };
}

export function stagePhotoPresentation(session, nextSettings) {
  const checked = inspectSession(session);
  if (checked.status !== 'ready') return checked;
  const previous = checked.session;
  const next = inspectSettings(nextSettings, previous.manifest);
  if (next.status !== 'ready') return { ...next, session: previous };
  return { status: 'ready', reason: null, session: sessionOf(previous.templateId, previous.manifest, previous.original, next.settings) };
}

export function applyPhotoPresentation(session) {
  const checked = inspectSession(session);
  return checked.status === 'ready' ? { status: 'ready', reason: null, settings: checked.session.draft } : checked;
}

export function cancelPhotoPresentation(session) {
  const checked = inspectSession(session);
  return checked.status === 'ready' ? { status: 'ready', reason: null, settings: checked.session.original } : checked;
}
