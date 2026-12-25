// Opt-in presentation adapter. Caller supplies its own native select and
// dedicated leaf nodes. No shared route changes, automatic navigation, account
// settings, translated user data, global document language rewrite or storage.
import { createApplicationLocaleSession } from '../../workers/shared/application-localization.mjs';

// Reading the localStorage property itself can throw on restricted browsing
// contexts. Keep language choice functional only in this tab in that case.
export function createBrowserApplicationLocaleSession({ settings, window: browser = globalThis.window } = {}) {
  let storage;
  try { storage = browser?.localStorage; } catch { /* unavailable */ }
  return createApplicationLocaleSession({ settings, storage });
}

function eligibleLeaf(node) {
  return node && node.nodeType === 1 && !node.children.length &&
    !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'SCRIPT', 'STYLE'].includes(node.tagName) &&
    !node.isContentEditable;
}

export function applyApplicationMessage(node, message) {
  if (!message || message.kind !== 'ui' || !eligibleLeaf(node) ||
      node.getAttribute('data-app-locale-key') !== message.key) return false;
  node.textContent = message.text;
  node.setAttribute('lang', message.lang);
  node.setAttribute('dir', message.dir);
  return true;
}

export function mountApplicationLocale({ select, bindings = [], session, onChange = () => {} }) {
  if (!select || select.tagName !== 'SELECT' || !session || !Array.isArray(bindings)) throw new TypeError('Expected native language select and explicit message bindings');
  let activeBindings = bindings;
  const refresh = (nextBindings = activeBindings) => {
    if (!Array.isArray(nextBindings)) throw new TypeError('Expected explicit message bindings');
    activeBindings = nextBindings;
    const options = session.choices().map(choice => {
      const option = select.ownerDocument.createElement('option');
      option.value = choice.code;
      option.textContent = choice.label;
      if (choice.lang) option.lang = choice.lang;
      option.dir = choice.dir;
      return option;
    });
    select.replaceChildren(...options);
    select.value = session.selection.locale;
    const missing = [], fallbacks = [];
    for (const { node, key } of activeBindings) {
      const message = session.message(key);
      if (!applyApplicationMessage(node, message)) missing.push(key);
      else if (message.usedFallback) fallbacks.push(Object.freeze({key, locale: message.locale, reason: message.reason}));
    }
    return Object.freeze({
      selection: session.selection, unresolvedKeys: Object.freeze(missing),
      fallbackKeys: Object.freeze(fallbacks),
    });
  };
  function onSelect() {
    const outcome = session.select(select.value);
    const view = refresh();
    onChange(outcome, view);
  }
  refresh();
  select.addEventListener('change', onSelect);
  return Object.freeze({
    refresh,
    dispose() { select.removeEventListener('change', onSelect); },
  });
}
