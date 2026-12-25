// D03 application locale projection; consumes #117's registry semantics.
// No account, route, invitation, authentication or commercial setting writes.
import { LAUNCH_LOCALES, buildLocaleRegistry, resolveLocale, getMessage } from './locales.mjs';
import { APPLICATION_MESSAGE_INVENTORY } from './application-message-inventory.mjs';

export const APPLICATION_LOCALE_KEY = 'shubhavele:application-locale:v1';
// Keep the existing business-settings input syntax; do not widen permissions.
const configuredTag = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;
const launch = new Set(LAUNCH_LOCALES);
const registryMessageKeys = new Set(['nav.skip', 'auth.sign_in', 'invite.open', 'invite.event_details']);
const validLaunch = value => Array.isArray(value) && value.length === launch.size &&
  new Set(value).size === launch.size && value.every(tag => launch.has(tag));
function validAdditional(value) {
  if (!Array.isArray(value) || value.length > 20) return false;
  const seen = new Set(launch);
  for (const tag of value) {
    if (typeof tag !== 'string' || !configuredTag.test(tag)) return false;
    const key = tag.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Project only the two existing locale settings values. An unavailable or malformed
// settings response retains the three owner-required choices, never invented extras.
export function projectApplicationLocaleSettings(settings) {
  const issues = [];
  let additional = [];
  const absent = settings === undefined || settings === null;
  if (!absent && !plain(settings)) issues.push('invalid_settings');
  else if (!absent) {
    // The existing native ledger read returns {settings: [{key,value,...}]}.
    // Accept its locale projection explicitly; ignore all non-locale records.
    let source = settings;
    if (Object.hasOwn(settings, 'settings')) {
      if (!Array.isArray(settings.settings)) issues.push('invalid_settings');
      else {
        const launchRows = settings.settings.filter(row => row?.key === 'languages.launch');
        const additionalRows = settings.settings.filter(row => row?.key === 'languages.additional');
        if (launchRows.length !== 1 || additionalRows.length !== 1) issues.push('invalid_locale_rows');
        source = { launch: launchRows[0]?.value, additional: additionalRows[0]?.value };
      }
    }
    if (!validLaunch(source.launch)) issues.push('invalid_launch');
    if (!validAdditional(source.additional)) issues.push('invalid_additional');
    if (!issues.length) additional = [...source.additional];
  }
  return Object.freeze({
    registry: buildLocaleRegistry(additional),
    status: issues.length ? 'recovered' : absent ? 'defaults' : 'configured',
    issues: Object.freeze(issues),
  });
}

function storedPreference(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return { status: 'storage-unavailable' };
    const raw = storage.getItem(APPLICATION_LOCALE_KEY);
    if (raw === null) return { status: 'not-set' };
    if (typeof raw !== 'string' || raw.length > 120) return { status: 'invalid-stored-preference' };
    const parsed = JSON.parse(raw);
    if (!plain(parsed) || Object.keys(parsed).length !== 2 || parsed.version !== 1 ||
        typeof parsed.locale !== 'string' || !configuredTag.test(parsed.locale)) {
      return { status: 'invalid-stored-preference' };
    }
    return { status: 'stored', locale: parsed.locale };
  } catch (error) {
    return { status: error instanceof SyntaxError ? 'invalid-stored-preference' : 'storage-unavailable' };
  }
}

function selection(requested, config, status) {
  const resolved = resolveLocale(requested, config.registry);
  return Object.freeze({
    locale: resolved.locale,
    requestedLocale: typeof requested === 'string' ? requested : null,
    usedFallback: resolved.usedFallback,
    status,
  });
}

export function applicationLocaleChoices(config) {
  return Object.freeze(config.registry.supported.map(code => {
    const known = launch.has(code);
    const metadata = config.registry.metadata[code];
    // Additional configured tags do not come with approved human-readable labels,
    // script/direction metadata or translated copy. Expose the tag truthfully.
    return Object.freeze({
      code,
      label: known ? metadata?.nativeLabel || code : code,
      lang: known && metadata?.nativeLabel ? code : null,
      dir: known ? metadata?.dir || 'auto' : 'auto',
      metadataStatus: known && metadata ? 'registry' : 'unreviewed',
    });
  }));
}

// A selector is a device preference, not a persisted account or invitation locale.
// Invalid/removed choices are never silently stored as English.
export function createApplicationLocaleSession({ settings, storage } = {}) {
  let config = projectApplicationLocaleSettings(settings);
  let preferred = storedPreference(storage);
  let current;
  const restore = () => {
    const resolved = resolveLocale(preferred.locale, config.registry);
    const status = preferred.locale && resolved.usedFallback
      ? preferred.status === 'stored' ? 'stored-preference-unavailable' : 'session-preference-unavailable'
      : preferred.status;
    current = selection(preferred.locale, config, status);
    return current;
  };
  restore();
  const select = requested => {
    if (typeof requested !== 'string' || requested.length > 32) {
      return Object.freeze({ ok: false, reason: 'invalid-selection', selection: current });
    }
    const resolved = resolveLocale(requested, config.registry);
    if (resolved.usedFallback || !config.registry.supported.includes(resolved.locale)) {
      return Object.freeze({ ok: false, reason: 'unsupported-selection', selection: current });
    }
    let persisted = false;
    try {
      if (storage && typeof storage.setItem === 'function') {
        storage.setItem(APPLICATION_LOCALE_KEY, JSON.stringify({ version: 1, locale: resolved.locale }));
        persisted = true;
      }
    } catch { /* A deliberate selection can remain usable for this tab. */ }
    preferred = { status: persisted ? 'stored' : 'session-only', locale: resolved.locale };
    current = selection(preferred.locale, config, preferred.status);
    return Object.freeze({ ok: true, persisted, selection: current });
  };
  return Object.freeze({
    get configuration() { return config; },
    get selection() { return current; },
    choices: () => applicationLocaleChoices(config),
    select,
    configure(nextSettings) {
      config = projectApplicationLocaleSettings(nextSettings);
      return restore();
    },
    message(key) { return getApplicationMessage(key, current.requestedLocale ?? current.locale, config); },
    calendarDate(date) { return formatCalendarDate(date, current.requestedLocale ?? current.locale, config); },
    wallTime(time) { return formatWallTime(time, current.requestedLocale ?? current.locale, config); },
    instant(instant, zone) { return formatEventInstant(instant, zone, current.requestedLocale ?? current.locale, config); },
  });
}

// Existing approved registry messages may render only with their approval gate.
// Source-traced English strings are unchanged application copy, not a new
// translation approval. Unknown keys return null so an existing label is retained.
export function getApplicationMessage(key, requested, config = projectApplicationLocaleSettings()) {
  if (typeof key !== 'string') return null;
  const selected = resolveLocale(requested, config.registry);
  const mapped = Object.hasOwn(APPLICATION_MESSAGE_INVENTORY, key) ? APPLICATION_MESSAGE_INVENTORY[key] : null;
  if (mapped) {
    return Object.freeze({
      key, text: mapped.text, locale: 'en', lang: 'en', dir: 'ltr',
      usedFallback: selected.usedFallback || selected.locale !== 'en',
      reason: selected.locale !== 'en' ? 'translation-missing' : selected.usedFallback ? 'locale-fallback' : 'source-copy',
      reviewStatus: mapped.reviewStatus, kind: mapped.kind,
    });
  }
  if (!registryMessageKeys.has(key)) return null;
  const approved = getMessage(key, requested, { registry: config.registry, requireApproved: true });
  if (!approved || approved.approved !== true) return null;
  return Object.freeze({
    key, text: approved.text, locale: approved.locale, lang: approved.locale,
    dir: config.registry.metadata[approved.locale]?.dir || 'auto',
    usedFallback: approved.usedFallback,
    reason: approved.locale !== selected.locale ? (['kn','hi'].includes(selected.locale) ? 'translation-unreviewed' : 'translation-missing') : approved.usedFallback ? 'locale-fallback' : 'registry-copy',
    reviewStatus: 'baseline-approved', kind: 'ui',
  });
}

function dateValue(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000')) throw new RangeError('invalid_calendar_date');
  const date = new Date(day + 'T12:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) throw new RangeError('invalid_calendar_date');
  return date;
}
function timeValue(time) {
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('invalid_wall_time');
  return new Date('2000-01-01T' + time + ':00Z');
}
// The domain fact is the Gregorian calendar/wall time; locale changes only
// presentation. A missing Intl locale must be disclosed as a formatting fallback.
function formatter(requested, config, options, value) {
  const selected = resolveLocale(requested, config.registry);
  const available = code => {
    try { return Intl.DateTimeFormat.supportedLocalesOf([code], { localeMatcher: 'lookup' }).length === 1; }
    catch { return false; }
  };
  const locale = available(selected.locale) ? selected.locale : 'en';
  const format = new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory' });
  const actual = format.resolvedOptions().locale;
  return Object.freeze({
    text: format.format(value), locale: actual, lang: actual,
    usedFallback: selected.usedFallback || actual.toLowerCase() !== selected.locale.toLowerCase(),
    resolvedLocale: actual,
  });
}
export function formatCalendarDate(day, requested, config = projectApplicationLocaleSettings()) {
  return formatter(requested, config, { dateStyle: 'long', timeZone: 'UTC' }, dateValue(day));
}
export function formatWallTime(time, requested, config = projectApplicationLocaleSettings()) {
  return formatter(requested, config, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }, timeValue(time));
}
export function formatEventInstant(instant, timeZone, requested, config = projectApplicationLocaleSettings()) {
  // Require an explicit canonical instant and named function zone, not an
  // assumed viewer timezone, local wall timestamp or guessed UTC conversion.
  if (typeof instant !== 'string' || instant.startsWith('0000') || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(instant)) throw new RangeError('invalid_event_instant');
  const date = new Date(instant);
  if (!Number.isFinite(+date) || date.toISOString() !== (instant.length === 20 ? instant.slice(0, -1) + '.000Z' : instant)) throw new RangeError('invalid_event_instant');
  if (typeof timeZone !== 'string' || timeZone.length > 64 || !/^(?:UTC|[A-Za-z_][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(timeZone)) throw new RangeError('invalid_event_time_zone');
  try { new Intl.DateTimeFormat('en', { timeZone }); }
  catch { throw new RangeError('invalid_event_time_zone'); }
  const result = formatter(requested, config, { dateStyle: 'long', timeStyle: 'short', timeZone }, date);
  return Object.freeze({ ...result, timeZone });
}
