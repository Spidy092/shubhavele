// D03 configurable launch language registry (25 Dec 2026).
// Launch locales: English (en), Kannada (kn), Hindi (hi). Additional locales configurable.
// Per AGENTS.md: fluent speakers and the host must approve customer-facing language and ritual copy.
export const LAUNCH_LOCALES = Object.freeze(['en', 'kn', 'hi']);

const BCP47 = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i;

export const LOCALE_METADATA = Object.freeze({
  en: Object.freeze({
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    dir: 'ltr',
    script: 'Latn',
    fontHint: 'DM Sans',
    reviewStatus: 'baseline-approved',
  }),
  kn: Object.freeze({
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    dir: 'ltr',
    script: 'Knda',
    fontHint: 'Noto Sans Kannada',
    reviewStatus: 'pending-fluent-review',
  }),
  hi: Object.freeze({
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    dir: 'ltr',
    script: 'Deva',
    fontHint: 'Noto Sans Devanagari',
    reviewStatus: 'pending-fluent-review',
  }),
});

export function buildLocaleRegistry(additionalLocales = []) {
  if (!Array.isArray(additionalLocales) || additionalLocales.length > 20) {
    throw new RangeError('additionalLocales must be an array of at most 20 BCP-47 tags');
  }
  const seen = new Set(LAUNCH_LOCALES);
  const extras = [];
  for (const entry of additionalLocales) {
    const code = typeof entry === 'string' ? entry.trim() : entry?.code;
    if (typeof code !== 'string' || !BCP47.test(code)) {
      throw new RangeError(`Invalid BCP-47 locale tag: ${String(code)}`);
    }
    const key = code.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    extras.push(
      Object.freeze({
        code,
        label: typeof entry === 'object' && typeof entry.label === 'string' ? entry.label.trim().slice(0, 60) : code,
        nativeLabel:
          typeof entry === 'object' && typeof entry.nativeLabel === 'string' ? entry.nativeLabel.trim().slice(0, 60) : code,
        dir: typeof entry === 'object' && entry.dir === 'rtl' ? 'rtl' : 'ltr',
        script: typeof entry === 'object' && typeof entry.script === 'string' ? entry.script.slice(0, 8) : 'Zyyy',
        fontHint: null,
        reviewStatus: 'pending-fluent-review',
      }),
    );
  }
  const supported = Object.freeze([...LAUNCH_LOCALES, ...extras.map((e) => e.code)]);
  const meta = Object.freeze({
    ...LOCALE_METADATA,
    ...Object.fromEntries(extras.map((e) => [e.code, e])),
  });
  return Object.freeze({ supported, metadata: meta });
}

export function resolveLocale(requested, registry = buildLocaleRegistry(), fallback = 'en') {
  // Language tags are case-insensitive. Return the original registry key/metadata.
  const matchTag = (tag) => typeof tag === 'string' && registry.supported.find((code) => code.toLowerCase() === tag.toLowerCase());
  const safeFallback = matchTag(fallback) || 'en';
  if (typeof requested !== 'string' || !requested.trim()) {
    return { locale: safeFallback, usedFallback: true, metadata: registry.metadata[safeFallback] };
  }
  const normalized = requested.trim().replace(/_/g, '-');
  const exact = matchTag(normalized);
  if (exact) {
    return { locale: exact, usedFallback: false, metadata: registry.metadata[exact] };
  }
  const base = matchTag(normalized.split('-')[0]);
  if (base) {
    return { locale: base, usedFallback: true, metadata: registry.metadata[base] };
  }
  return { locale: safeFallback, usedFallback: true, metadata: registry.metadata[safeFallback] };
}

// Core UI chrome catalog. Customer-facing ritual/cultural copy is NEVER auto-translated here.
const MESSAGES = Object.freeze({
  'nav.skip': {
    en: { text: 'Skip to main content', approved: true },
    kn: { text: 'ಮುಖ್ಯ ವಿಷಯಕ್ಕೆ ತೆರಳಿ', approved: false },
    hi: { text: 'मुख्य सामग्री पर जाएं', approved: false },
  },
  'auth.sign_in': {
    en: { text: 'Sign in', approved: true },
    kn: { text: 'ಸೈನ್ ಇನ್', approved: false },
    hi: { text: 'साइन इन करें', approved: false },
  },
  'invite.open': {
    en: { text: 'Open invitation', approved: true },
    kn: { text: 'ಆಮಂತ್ರಣ ತೆರೆಯಿರಿ', approved: false },
    hi: { text: 'निमंत्रण खोलें', approved: false },
  },
  'invite.event_details': {
    en: { text: 'Event details', approved: true },
    kn: { text: 'ಕಾರ್ಯಕ್ರಮದ ವಿವರಗಳು', approved: false },
    hi: { text: 'कार्यक्रम का विवरण', approved: false },
  },
});

export function getMessage(key, locale, { requireApproved = false, registry } = {}) {
  const entry = MESSAGES[key];
  if (!entry) return null;
  const { locale: resolved, usedFallback: localeFallback } = resolveLocale(locale, registry);
  const localized = entry[resolved];
  if (localized && (!requireApproved || localized.approved === true)) {
    return { key, locale: resolved, text: localized.text, approved: localized.approved, usedFallback: localeFallback };
  }
  const en = entry.en;
  return { key, locale: 'en', text: en.text, approved: en.approved, usedFallback: localeFallback || resolved !== 'en' };
}
