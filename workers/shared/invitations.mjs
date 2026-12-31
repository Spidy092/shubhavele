import { INVITATION_TEMPLATES } from "./invitation-themes.mjs";
export { INVITATION_TEMPLATES };

export const SECTION_TYPES = Object.freeze([
  "text", "image", "text-image", "schedule", "story", "dress-code", "travel", "gallery", "note",
]);

const SECTION_TITLE = Object.freeze({
  schedule: "Schedule",
  story: "Our story",
  "dress-code": "Dress code",
  travel: "Travel information",
  gallery: "Photos",
  note: "A note from the host",
});

export const INVITATION_SCHEMA_VERSION = 1;
export const INVITATION_RENDERER_VERSION = 1;
export const INVITATION_TEMPLATE_VERSION = 1;
// Version 4 is a source-only, separately releasable navigation renderer.
// 2/3 remain reserved for the earlier private Woodland studies.
export const NAVIGATION_TEMPLATE_VERSION = 4;
export const NAVIGATION_RENDERER_VERSION = 4;
const MAX_SECTIONS = 32;
export const MAX_CEREMONIES = 32;
const MAX_SECTION_IMAGES = 12;
const MAX_ASSETS = 48;
// Existing ordinary field limits, shared by canonical validation and the
// descriptive V1 editor capability. This does not approve any new field.
const NORMAL_FIELD_LIMITS = Object.freeze({
  title:160, description:1400, celebrants:180, eventDate:10, eventTime:5,
  venue:260, address:720, mapUrl:2048, coverImageAlt:240,
});
const SECTION_FIELD_LIMITS = Object.freeze({title:160,text:1500,imageAlt:240});
const CEREMONY_FIELD_LIMITS = Object.freeze({
  title:160,date:NORMAL_FIELD_LIMITS.eventDate,time:NORMAL_FIELD_LIMITS.eventTime,timeZone:64,venue:260,
});
export const ORDINARY_NAADU_V1_CAPABILITY = Object.freeze({
  templateId:"naadu",
  pins:Object.freeze({schema:1,template:1,renderer:1}),
  fieldLimits:NORMAL_FIELD_LIMITS,
  sectionTypes:SECTION_TYPES,
  sectionLimit:MAX_SECTIONS,
  sectionFieldLimits:SECTION_FIELD_LIMITS,
  ceremonyLimit:MAX_CEREMONIES,
  ceremonyFieldLimits:CEREMONY_FIELD_LIMITS,
});
// A caller supplies the actual server-resolved retained pin, not a client
// preference. All other templates/versions keep their previous contract.
export function ordinaryNaaduV1Capability(templateId, pins) {
  const expected=ORDINARY_NAADU_V1_CAPABILITY.pins;
  return templateId==="naadu" && pins && Object.keys(pins).sort().join(",")==="renderer,schema,template"
    && pins.schema===expected.schema && pins.template===expected.template && pins.renderer===expected.renderer
    ? ORDINARY_NAADU_V1_CAPABILITY : null;
}
const ASSET_ID = /^[A-Za-z0-9_-]{8,128}$/;
const SECTION_ID = /^[A-Za-z0-9_-]{1,80}$/;
const NO_CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function object(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(field + " must be an object");
  }
  return value;
}

function string(value, field, max) {
  if (value == null) return "";
  if (typeof value !== "string") throw new TypeError(field + " must be text");
  if (value.length > max) throw new RangeError(field + " is too long (maximum " + max + ")");
  if (NO_CONTROLS.test(value)) throw new TypeError(field + " contains unsupported control characters");
  return value.replace(/\r\n?/g, "\n").trim();
}

function asset(value, field) {
  const id = string(value, field, 128);
  if (id && !ASSET_ID.test(id)) throw new TypeError(field + " must be an uploaded asset ID");
  return id;
}

function mapAddress(value) {
  const input = string(value, "mapUrl", NORMAL_FIELD_LIMITS.mapUrl);
  if (!input) return "";
  let url;
  if (/[\s\\]/u.test(input) || !/^https:\/\//i.test(input)) {
    throw new TypeError("mapUrl must be an absolute HTTPS URL");
  }
  try { url = new URL(input); } catch { throw new TypeError("mapUrl must be an absolute HTTPS URL"); }
  if (url.protocol !== "https:" || url.username || url.password || url.href.length > NORMAL_FIELD_LIMITS.mapUrl) {
    throw new TypeError("mapUrl must be an absolute HTTPS URL without credentials");
  }
  return url.href;
}

function dateOnly(value) {
  const input = string(value, "eventDate", NORMAL_FIELD_LIMITS.eventDate);
  if (!input) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || input.startsWith("0000-")
      || !Number.isFinite(Date.parse(input))
      || new Date(input + "T00:00:00Z").toISOString().slice(0, 10) !== input) {
    throw new TypeError("eventDate must be a valid date in YYYY-MM-DD format");
  }
  return input;
}

function timeOnly(value) {
  const input = string(value, "eventTime", NORMAL_FIELD_LIMITS.eventTime);
  if (input && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input)) {
    throw new TypeError("eventTime must be a valid time in HH:mm format");
  }
  return input;
}

function templateValue(value) {
  const id = string(value, "templateId", 64);
  if (!Object.hasOwn(INVITATION_TEMPLATES, id)) throw new TypeError("Unknown invitation template");
  return id;
}

function normalizeSections(input) {
  if (input == null) return [];
  if (!Array.isArray(input)) throw new TypeError("sections must be a list");
  if (input.length > MAX_SECTIONS) throw new RangeError("Too many invitation sections");
  const used = new Set();
  return input.map((section, index) => {
    const row = object(section, "Section");
    const id = string(row.id, "section.id", 80) || "section-" + (index + 1);
    const type = string(row.type, "section.type", 20);
    if (!SECTION_ID.test(id) || used.has(id)) throw new TypeError("Each section needs a distinct valid ID");
    used.add(id);
    if (!SECTION_TYPES.includes(type)) throw new TypeError("Unknown invitation section type");
    if (row.enabled != null && typeof row.enabled !== "boolean") throw new TypeError("section.enabled must be true or false");
    if (row.images != null && !Array.isArray(row.images)) throw new TypeError("section.images must be a list");
    if ((row.images?.length || 0) > MAX_SECTION_IMAGES) throw new RangeError("Too many images in a section");
    const images = (row.images ?? []).map((entry) => {
      const image = object(entry, "Image");
      const assetId = asset(image.assetId, "image.assetId");
      if (!assetId) throw new TypeError("image.assetId is required");
      return { assetId, alt: string(image.alt, "image.alt", SECTION_FIELD_LIMITS.imageAlt) };
    });
    return {
      id, type, enabled: row.enabled ?? true,
      title: string(row.title, "section.title", SECTION_FIELD_LIMITS.title),
      text: string(row.text, "section.text", SECTION_FIELD_LIMITS.text),
      imageAssetId: asset(row.imageAssetId, "section.imageAssetId"),
      imageAlt: string(row.imageAlt, "section.imageAlt", SECTION_FIELD_LIMITS.imageAlt),
      images,
    };
  });
}

/** Structured Naadu ceremonies. Existing drafts may omit the array. */
function normalizeCeremonies(input, templateId) {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > MAX_CEREMONIES || (input.length && templateId !== "naadu")) throw new TypeError("Unsupported ceremony list");
  const ids = new Set();
  return Array.from(input, (entry) => {
    const row = object(entry, "Ceremony"), id = string(row.id, "ceremony.id", 80);
    if (!SECTION_ID.test(id) || ids.has(id)) throw new TypeError("Each ceremony needs a distinct valid ID");
    ids.add(id);
    if (typeof row.enabled !== "boolean") throw new TypeError("ceremony.enabled must be explicit");
    const date = dateOnly(row.date), time = timeOnly(row.time), timeZone = string(row.timeZone, "ceremony.timeZone", CEREMONY_FIELD_LIMITS.timeZone);
    if (time && (!date || !timeZone)) throw new TypeError("A ceremony time needs its date and time zone");
    if (timeZone) {
      if (!/^(?:UTC|[A-Za-z_][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(timeZone)) throw new TypeError("Choose a supported named ceremony time zone");
      try { new Intl.DateTimeFormat("en", { timeZone }); }
      catch { throw new TypeError("Choose a supported named ceremony time zone"); }
    }
    return {id, enabled: row.enabled, title: string(row.title, "ceremony.title", CEREMONY_FIELD_LIMITS.title), date, time, timeZone, venue: string(row.venue, "ceremony.venue", CEREMONY_FIELD_LIMITS.venue)};
  });
}

/** Canonical guest data. Drafts can be incomplete; public callers should require a real title. */
export function normalizeInvitation(input, options = {}) {
  const value = object(input, "Invitation");
  const templateId = templateValue(options.templateId ?? value.templateId);
  if (options.templateId != null && value.templateId != null && value.templateId !== templateId) {
    throw new TypeError("Invitation template does not match this draft");
  }
  const title = string(value.title, "title", NORMAL_FIELD_LIMITS.title);
  if (options.requireTitle && !title) throw new TypeError("Invitation title is required");
  const normalized = {
    templateId,
    title,
    description: string(value.description, "description", NORMAL_FIELD_LIMITS.description),
    celebrants: string(value.celebrants, "celebrants", NORMAL_FIELD_LIMITS.celebrants),
    eventDate: dateOnly(value.eventDate),
    eventTime: timeOnly(value.eventTime),
    venue: string(value.venue, "venue", NORMAL_FIELD_LIMITS.venue),
    address: string(value.address, "address", NORMAL_FIELD_LIMITS.address),
    mapUrl: mapAddress(value.mapUrl),
    coverImageAssetId: asset(value.coverImageAssetId, "coverImageAssetId"),
    coverImageAlt: string(value.coverImageAlt, "coverImageAlt", NORMAL_FIELD_LIMITS.coverImageAlt),
    sections: normalizeSections(value.sections),
  };
  const ceremonies = normalizeCeremonies(value.ceremonies, templateId);
  if (templateId === "naadu") normalized.ceremonies = ceremonies;
  if (getInvitationAssetIds(normalized).length > MAX_ASSETS) throw new RangeError("Too many invitation assets");
  return normalized;
}

export function emptyInvitation(templateId) {
  return normalizeInvitation({ templateId });
}

/** Use all refs for ownership validation; use enabledOnly for guest media access. */
export function getInvitationAssetIds(invitation, { enabledOnly = false } = {}) {
  const result = new Set();
  if (invitation.coverImageAssetId) result.add(invitation.coverImageAssetId);
  for (const section of (invitation.sections ?? [])) {
    if (enabledOnly && section.enabled === false) continue;
    if (section.imageAssetId) result.add(section.imageAssetId);
    for (const image of (section.images ?? [])) {
      if (image.assetId) result.add(image.assetId);
    }
  }
  return [...result];
}

const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (input) => String(input).replace(/[&<>"']/g, (letter) => escapes[letter]);
const para = (copy) => copy ? `<p class="copy">${escape(copy)}</p>` : "";

function resolveMedia(resolver, assetId) {
  if (!assetId || !resolver) return "";
  const value = resolver(assetId);
  if (typeof value !== "string" || value.length > 4096 || /[\s\\]/u.test(value)) return "";
  // Trusted application-supplied resolver only. Disallow schemes such as data/blob and protocol-relative paths.
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (!/^https:\/\//i.test(value)) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? value : "";
  } catch { return ""; }
}

function picture(resolver, id, alt, hero = false) {
  const src = resolveMedia(resolver, id);
  return src ? `<img src="${escape(src)}" alt="${escape(alt)}"${hero ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" referrerpolicy="no-referrer">` : "";
}

function dateLabel(input) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date(input + "T00:00:00Z"));
}

function timeLabel(input) {
  const hour = Number(input.slice(0, 2));
  return (hour % 12 || 12) + ":" + input.slice(3) + (hour >= 12 ? " PM" : " AM");
}

const MOTIFS = Object.freeze({
  vinyl: '<circle cx="80" cy="56" r="42"/><circle cx="80" cy="56" r="15" fill="currentColor"/><circle cx="80" cy="56" r="4" fill="var(--paper)"/><path d="M44 56a36 36 0 0 1 36-36M51 56a29 29 0 0 1 29-29M58 56a22 22 0 0 1 22-22M116 56a36 36 0 0 1-36 36M109 56a29 29 0 0 1-29 29M102 56a22 22 0 0 1-22 22M134 17v20m-10-10h20M22 80v20M12 90h20"/>',
  doors: '<path d="M45 91V57a35 35 0 0 1 70 0v34M36 91h88M80 23v68M54 90V56q0-18 15-25M106 90V56q0-18-15-25"/><circle cx="73" cy="65" r="1.5"/><circle cx="87" cy="65" r="1.5"/>',
  lotus: '<path d="M80 86Q56 65 80 28q24 37 0 58Zm0 0Q49 87 30 47q36 6 50 39Zm0 0q31 1 50-39-36 6-50 39Zm-43 3q43 19 86 0"/><circle cx="80" cy="17" r="2"/>',
  jasmine: '<path d="M34 84Q80 76 121 30M52 78q-2-21 20-19-3 16-20 19Zm31-14q-2-21 21-22-5 18-21 22Z"/><path d="M106 43q-15-6-12-16 8-11 15 2 3-16 13-9 7 8-3 17 15 1 12 9-4 10-18 1-4 13-14 9-8-6 7-13Z"/>',
  garlands: '<path d="M18 28q31 37 62 0 31 37 62 0M18 44q31 37 62 0 31 37 62 0"/><path d="M34 45v24m46-30v37m46-31v24"/><circle cx="34" cy="74" r="4"/><circle cx="80" cy="82" r="5"/><circle cx="126" cy="74" r="4"/>',
  envelope: '<rect x="26" y="29" width="108" height="62" rx="4"/><path d="m28 32 52 38 52-38m-104 55 39-28m65 28L93 59"/><circle cx="80" cy="69" r="6" fill="var(--paper)"/>',
  kolam: '<path d="M80 24q25 19 25 35t-25 27Q55 75 55 59t25-35Zm-37 33q18-25 37-25t37 25q-18 25-37 25T43 57Z"/><path d="M62 56q0-12 18-12 18 0 18 12T80 69q-18 0-18-13Z"/><circle cx="80" cy="56" r="2"/>',
  peacock: '<path d="M80 94Q26 68 27 26q29 1 53 68Zm0 0q54-26 53-68-29 1-53 68Zm0 0Q56 51 80 17q24 34 0 77Z"/><ellipse cx="80" cy="44" rx="7" ry="11"/><ellipse cx="47" cy="49" rx="6" ry="9" transform="rotate(-27 47 49)"/><ellipse cx="113" cy="49" rx="6" ry="9" transform="rotate(27 113 49)"/>',
  temple: '<path d="M26 89h108M35 85h90V47H35Zm-10-38 55-26 55 26Zm29 38V58h52v27M70 85V66h20v19M80 13v8"/>',
  seal: '<circle cx="80" cy="57" r="37"/><circle cx="80" cy="57" r="30" stroke-dasharray="1 4"/><path d="m80 39 5 11 12 2-9 8 3 12-11-6-11 6 3-12-9-8 12-2Z"/><path d="m66 90-7 14m35-14 7 14"/>',
  fan: '<path d="M28 85a53 53 0 1 1 104 0l-52 10Z"/><path d="m80 94-39-49m39 49L61 30m19 64V26m0 68 19-64M80 94l39-49"/><circle cx="80" cy="95" r="4" fill="var(--paper)"/>',
  rail: '<path d="M46 73h68V38a7 7 0 0 0-7-7H53a7 7 0 0 0-7 7Zm0-7h68M59 43h17v12H59Zm25 0h17v12H84Zm-20 32-15 21m47-21 15 21M57 86h46M54 94h52"/><circle cx="57" cy="69" r="1"/><circle cx="103" cy="69" r="1"/>',
  leaf: '<path d="M40 89Q64 74 111 29M53 78q-8-19 7-30 12 15-7 30Zm18-14q-7-25 15-32 7 16-15 32Zm-9 8q24 8 34-12-22-7-34 12Zm23-19q24 1 27-18-20 1-27 18Z"/><path d="M116 73v16m-8-8h16"/>',
  home: '<path d="M25 57 80 22l55 35m-96-7v43h82V50M66 93V66h28v27M53 61h8v12h-8Zm46 0h8v12h-8Z"/><path d="M65 44q15 9 30 0"/><circle cx="80" cy="41" r="1"/>',
  moon: '<path d="M92 25a34 34 0 1 0 15 55A37 37 0 0 1 92 25Z"/><path d="M107 28v15m-7-7h14m10 12v10m-5-5h10"/><circle cx="43" cy="26" r="1.6"/><circle cx="119" cy="75" r="1.6"/>',
  ogive: '<path d="M37 92V60q0-17 43-40 43 23 43 40v32m-76 0V62q0-13 33-32 33 19 33 32v30m-79 0h92"/><path d="m80 45 6 13 14 3-10 10 2 14-12-7-12 7 2-14-10-10 14-3Z"/>',
  lamp: '<path d="M43 65q37 17 74 0-4 27-37 27-33 0-37-27Zm22 30h30M80 60c-15-9-8-22 0-36 6 14 13 27 0 36Z"/><path d="M51 56l-9-5m67 5 9-5m-38-39v6"/>',
  crescent: '<path d="M45 85V69h16V56h13V44h12v12h13v13h16v16M36 85h88"/><path d="M97 18a12 12 0 1 0 12 18A14 14 0 0 1 97 18Z"/><circle cx="64" cy="27" r="1.5"/>',
  rule: '<path d="M22 39h116M22 46h116M43 73h74M58 63h44"/><path d="m80 82 5 5-5 5-5-5Z"/>',
  gate: '<path d="M24 92h112M31 92V34h12V22h13v16h12V24h24v14h12V22h13v12h12v58M62 92V69q0-11 18-22 18 11 18 22v23"/><path d="M43 47h12m50 0h12"/>',
  stem: '<path d="M61 92Q82 66 93 29m-11 32q-14 0-18-19 18 2 18 19Zm-7 14q-12 0-15-14 13 0 15 14Zm12-29q16-2 17-16-14 4-17 16Z"/><path d="M92 31q-7-9-1-16 10 5 10 11-2 7-9 5Z"/>',
  sparks: '<path d="M48 78q32 17 64 0-6 17-32 17T48 78ZM80 72q-14-7 0-22 14 15 0 22Zm0-57v19M47 28l8 14m58-14-8 14M30 51l15 4m85-4-15 4"/><circle cx="51" cy="16" r="1.6"/><circle cx="109" cy="16" r="1.6"/>',
  columns: '<path d="M23 30h114m-114 7h114M23 85h114M80 46v29m-56-21h45m-45 10h45m-45 10h45m22-20h45m-45 10h45m-45 10h45"/>',
  frame: '<path d="M31 46V29h18m62 0h18v17m0 19v17h-18m-62 0H31V65"/><path d="m70 43 27 13-27 13Z"/><circle cx="80" cy="56" r="23"/>',
  bell: '<path d="M58 72q11-17 11-30a11 11 0 0 1 22 0q0 13 11 30ZM74 72a6 6 0 0 0 12 0M80 31V16M43 48q-6 11 0 21m74-21q6 11 0 21"/>',
  fold: '<path d="M25 38h110v47H25Zm0 1 55 35 55-35M43 37V25h74v12M52 31h56M35 78l32-22m58 22L93 56"/><path d="m80 66 6 6-6 6-6-6Z" fill="var(--paper)"/>',
  gem: '<path d="m49 32 31-11 31 11 9 30-20 26H60L40 62Zm31-11 20 67m-20-67L60 88M40 62h80M49 32l8 30m54-30-8 30"/><path d="M25 94h110"/>',
  bloom: '<path d="M80 94q0-28 5-42M80 79q-23 1-32-15 26-5 32 15Zm2 6q18-14 33-8-8 16-33 8Z"/><path d="M86 55q-16-3-12-15 6-11 15 0-3-14 8-14 12 1 5 13 13-5 15 5 1 12-15 9 5 13-5 16-10 0-11-14Z"/><circle cx="96" cy="48" r="3"/>',
});

function ornament(theme) {
  return `<svg class="ornament" aria-hidden="true" focusable="false" viewBox="0 0 160 112" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${MOTIFS[theme.motif]}</svg>`;
}

function expiryText(value) {
  if (value == null || value === "") return "";
  let candidate = value;
  if (typeof value === "number" && value > 0 && value < 100_000_000_000) candidate = value * 1000;
  const date = new Date(candidate);
  if (!Number.isFinite(date.getTime())) return "";
  const iso = date.toISOString();
  const label = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
  return ` · expires <time datetime="${escape(iso)}">${escape(label)}</time>`;
}

function renderCeremonies(ceremonies = [], navigation = null) {
  const visible = ceremonies.filter(c => c.enabled && c.title);
  if (!visible.length) return "";
  const rows = visible.map(({id,title,date,time,timeZone,venue}) => {
    const dateTime = time ? date + "T" + time : date;
    const label = date ? dateLabel(date) + (time ? " · " + timeLabel(time) : "") : "";
    const when = date ? '<p class="ceremony-when"><time datetime="' + escape(dateTime) + '">' + escape(label) + '</time>' + (time ? ' <span>(' + escape(timeZone) + ')</span>' : '') + '</p>' : '';
    return '<li id="ceremony-entry-' + escape(id) + '"><h3>' + escape(title) + '</h3>' + when + para(venue) + '</li>';
  });
  if (navigation) navigation.push({ id: "guest-ceremonies", label: "Ceremonies" });
  return '<section' + (navigation ? ' id="guest-ceremonies" tabindex="-1"' : '') + ' class="section section-ceremonies" aria-labelledby="ceremony-programme"><div class="section-content"><h2 id="ceremony-programme">Ceremonies</h2><ol class="schedule ceremony-list">' + rows.join("") + '</ol></div></section>';
}

function renderSection(section, mediaUrl, navigation = null) {
  if (!section.enabled) return "";
  const title = section.title || SECTION_TITLE[section.type] || "";
  const photos = section.imageAssetId ? [{ assetId: section.imageAssetId, alt: section.imageAlt }] : [];
  photos.push(...section.images);
  const unique = new Map();
  for (const photo of photos) {
    const previous = unique.get(photo.assetId);
    if (!previous || (!previous.alt && photo.alt)) unique.set(photo.assetId, photo);
  }
  const frames = [...unique.values()].map((image) => picture(mediaUrl, image.assetId, image.alt)).filter(Boolean);
  const hasAnyCopy = Boolean(section.title || section.text || frames.length);
  if (!hasAnyCopy) return "";
  let body = para(section.text);
  if (section.type === "schedule" && section.text) {
    body = `<ol class="schedule">${section.text.split(/\n+/).filter((line) => line.trim()).map(
      (line) => `<li>${escape(line.trim())}</li>`,
    ).join("")}</ol>`;
  }
  const heading = title ? `<h2 id="section-${escape(section.id)}">${escape(title)}</h2>` : "";
  const images = frames.length ? `<div class="photos${frames.length === 1 ? " single" : ""}">${frames.join("")}</div>` : "";
  const anchor = navigation ? "guest-section-" + section.id : "";
  if (navigation) navigation.push({ id: anchor, label: title || ({ text: "Note", image: "Photo", "text-image": "Story" }[section.type] || "Details") });
  return `<section${anchor ? ` id="${escape(anchor)}" tabindex="-1"` : ""} class="section section-${escape(section.type)}"${title ? ` aria-labelledby="section-${escape(section.id)}"` : ""}>
    <div class="section-content">${heading}${body}</div>${images}</section>`;
}

// All entries are collected only by the same code that emits a reachable section.
// The ID namespace is validated independently; unresolved/duplicate internal
// targets fail closed before any preview or publication bytes are returned.
function guestNavigation(entries, renderedTargets) {
  if (!entries.length) return "";
  const ids = new Set(); const totals = new Map(); const seq = new Map();
  // Browser link names collapse whitespace. Keep the literal heading text,
  // but reserve every visible literal label before allocating duplicate suffixes.
  const labelKey = label => label.replace(/\s+/gu, " ").trim();
  const reserved = new Set(), used = new Set();
  for (const {id,label} of entries) {
    if (!/^(?:programme|guest-details|guest-ceremonies|guest-section-[A-Za-z0-9_-]{1,80})$/.test(id) || ids.has(id) || !label) throw new TypeError("Unresolved invitation navigation target");
    const marker='id="'+id+'"';
    if (renderedTargets.split(marker).length !== 2) throw new TypeError("Unresolved invitation navigation target");
    const key=labelKey(label);
    ids.add(id); reserved.add(key); totals.set(key,(totals.get(key)||0)+1);
  }
  return '<nav class="guest-nav" aria-label="Invitation sections"><p class="guest-nav-title">Explore the invitation</p><ul>' + entries.map(({id,label}) => {
    const key=labelKey(label);
    let text=label;
    if(totals.get(key)>1){
      let n=seq.get(key)||0;
      do { text=label+' ('+(++n)+')'; } while(reserved.has(labelKey(text))||used.has(labelKey(text)));
      seq.set(key,n);
    }
    used.add(labelKey(text));
    return '<li><a href="#'+escape(id)+'">'+escape(text)+'</a></li>';
  }).join("") + '</ul></nav>';
}
const NAVIGATION_CSS = String.raw`
.guest-nav{margin-block:1rem;padding:clamp(.8rem,2vw,1.25rem);background:var(--paper);color:var(--ink);border-block:1px solid var(--trim);min-width:0}
.guest-nav-title{font-family:var(--display);font-size:1.05rem;margin:0 0 .45rem;text-align:center}
.guest-nav ul{list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;justify-content:center;gap:.35rem .65rem;min-width:0}
.guest-nav li{min-width:0;max-width:100%;display:flex}
.guest-nav a{display:inline-flex;min-height:44px;align-items:center;justify-content:center;max-width:100%;padding:.45rem .8rem;font-size:.9rem;line-height:1.35;text-align:center;overflow-wrap:anywhere;white-space:normal;text-decoration:underline;text-underline-offset:.2em;border:1px solid currentColor;border-radius:.25rem}
.guest-nav a:focus-visible,.wrapper [tabindex="-1"]:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.wrapper section[id^="guest-"],.wrapper #programme{scroll-margin-block-start:1rem}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.guest-nav *{transition:none;animation:none}}
@media print{.guest-nav{display:none}}
`;

const CSS = String.raw`
:root{font-family:system-ui,"Noto Sans Kannada",sans-serif;color:var(--ink);background:var(--ground);font-synthesis:none;line-height:1.6;--display:Georgia,"Noto Sans Kannada","Times New Roman",serif}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;min-width:0}
a{color:inherit;text-underline-offset:.24em}
a:focus-visible{outline:3px solid currentColor;outline-offset:4px}
.skip{position:absolute;inset-block-start:.4rem;inset-inline-start:.7rem;padding:.55rem 1rem;background:var(--paper);color:var(--ink);clip-path:inset(50%);z-index:4}
.skip:focus{clip-path:none}
.notice{margin:0;padding:.5rem 1rem;background:#241717;color:#fff3e7;font-size:.86rem;text-align:center}
.wrapper{max-width:68rem;margin-inline:auto;padding:clamp(.65rem,3vw,2rem)}
.hero,.section,.details{background:var(--paper);color:var(--ink)}
.hero{position:relative;display:grid;min-width:0;gap:1.15rem;margin:0;overflow:hidden;isolation:isolate;border:1px solid var(--trim);padding:clamp(1.35rem,5vw,4.2rem);text-align:center}
.hero::before{content:"";position:absolute;inset:clamp(.35rem,1.5vw,.85rem);pointer-events:none;border:1px solid color-mix(in srgb,var(--trim) 62%,transparent);z-index:-1}
.hero-copy{max-width:48rem;margin:auto;min-width:0}
.ornament{display:block;width:clamp(5rem,16vw,9.75rem);height:auto;margin:0 auto .65rem;color:var(--trim)}
h1,h2{font-family:var(--display);line-height:1.15;font-weight:500;margin:0;overflow-wrap:anywhere;white-space:pre-line}
h1{font-size:clamp(2.15rem,7.05vw,5.4rem);letter-spacing:-.037em}
h2{font-size:clamp(1.6rem,4vw,2.75rem);letter-spacing:-.022em}
p{overflow-wrap:anywhere}
.kicker{font-size:.78rem;font-weight:650;letter-spacing:.14em;text-transform:uppercase;margin:.1rem 0 .65rem}
.celebrants{font-family:var(--display);font-size:clamp(1.1rem,2.9vw,1.7rem);margin:.4rem 0 0;white-space:pre-line}
.copy{white-space:pre-wrap;margin:.75rem auto 0;max-width:63ch}
.cover{margin:0 auto;max-width:50rem;width:100%;min-width:0}
.cover img{height:auto;max-height:25rem;max-width:100%;width:100%;object-fit:cover;display:block}
.details{margin:clamp(1rem,2.6vw,2rem) auto;border-block:1px solid var(--trim);padding:clamp(1rem,4vw,2.2rem);text-align:center;max-width:100%}
.detail-grid{display:grid;gap:.8rem 1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));align-items:start;margin-top:1.1rem}
.details h2{font-size:clamp(1.5rem,3.4vw,2.1rem)}
.detail-grid>div{min-width:0}
.detail-grid dt{font-size:.74rem;font-weight:650;text-transform:uppercase;letter-spacing:.11em}
.detail-grid dd{margin:.15rem 0 0;overflow-wrap:anywhere;white-space:pre-line}
.directions{display:inline-block;margin-top:.75rem;padding:.42rem 1rem;border:1px solid currentColor;border-radius:.18rem}
.section{display:grid;gap:clamp(.85rem,3vw,1.4rem);padding:clamp(1.2rem,4vw,2.85rem);margin:clamp(.75rem,2.5vw,1.6rem) 0;border:1px solid color-mix(in srgb,var(--trim) 64%,transparent);min-width:0}
.section-content{min-width:0}
.section-content:empty{display:none}
.section .copy{margin-left:0}
.section-story,.section-note{border-inline-start:.22rem solid var(--trim)}
.schedule{list-style:none;counter-reset:scene;margin:.75rem 0 0;padding:0}
.schedule li{border-top:1px solid color-mix(in srgb,var(--trim) 54%,transparent);counter-increment:scene;padding:.72rem 0 .72rem 2.3rem;position:relative;overflow-wrap:anywhere}
.schedule li::before{content:counter(scene,decimal-leading-zero);position:absolute;inset-inline-start:0;font-variant-numeric:tabular-nums;font-size:.8rem;font-weight:650}
.photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr));gap:.85rem;align-items:start;min-width:0}
.photos img{display:block;width:100%;height:auto;max-height:28rem;object-fit:cover}
.photos:not(.single) img{aspect-ratio:4/3}
[data-layout="garden"] .hero{border-radius:26% 26% .32rem .32rem/13% 13% .32rem .32rem}
[data-layout="garden"] .hero::before{border-radius:inherit;border-style:dotted}
[data-layout="arch"] .hero{border-radius:45% 45% .3rem .3rem/21% 21% .3rem .3rem}
[data-layout="arch"] .hero::before{border-radius:inherit}
[data-layout="letter"] .hero::before{border-style:dashed}
[data-layout="letter"] .hero{border-width:1px 1px .35rem;border-radius:.15rem}
[data-layout="temple"] .hero{border:4px double var(--trim)}
[data-layout="temple"] .details{border-block:3px double var(--trim)}
[data-layout="storybook"] .hero{border-radius:.25rem .9rem .9rem .25rem;border-inline-start:.4rem solid var(--trim)}
[data-layout="storybook"] .hero::before{border-inline-start:0}
[data-layout="celestial"] .hero{background-image:radial-gradient(circle at 52% 30%,color-mix(in srgb,var(--trim) 18%,transparent),transparent 65%)}
[data-layout="celestial"] .hero::before{border-radius:50% 50% 0 0/12% 12% 0 0}
[data-layout="editorial"] .hero{text-align:left;border-inline:0;border-block-start:.25rem solid var(--trim);padding-inline:clamp(.9rem,4vw,2.7rem)}
[data-layout="editorial"] .hero::before,[data-layout="minimal"] .hero::before{display:none}
[data-layout="editorial"] .ornament,[data-layout="split"] .ornament{margin-inline-start:0}
[data-layout="editorial"] .copy,[data-layout="split"] .copy{margin-inline-start:0}
[data-layout="editorial"] .hero-copy,[data-layout="split"] .hero-copy{margin-inline-start:0}
[data-layout="minimal"] .hero{border-inline:0}
[data-layout="cinema"] .hero{border-inline-width:.3rem;aspect-ratio:auto;background-image:linear-gradient(142deg,color-mix(in srgb,var(--trim) 13%,transparent),transparent 58%)}
[data-layout="split"] .hero{text-align:left;border-block-start:.2rem solid var(--trim)}
[data-layout="split"] .hero::before{border:0;border-inline-start:1px solid var(--trim)}
@media(min-width:44rem){
  [data-layout="editorial"] .hero.has-cover,[data-layout="split"] .hero.has-cover,[data-layout="cinema"] .hero.has-cover{grid-template-columns:minmax(0,1fr) minmax(0,.9fr);align-items:center}
  .section-text-image:has(.photos),.section-story:has(.photos){grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
}
@media print{
  :root,body,.hero,.details,.section{background:#fff!important;color:#111!important}
  body{margin:.5in}.skip,.notice{display:none}.wrapper{padding:0}
  .hero,.details,.section{break-inside:avoid}
}
`;

// The customer renderer has no JavaScript, external fonts or demo media.
// The CSS record still works for an empty draft and accepts the approved cover.
const RECORD_CSS = String.raw`
.hero{background:repeating-radial-gradient(circle at 100% 110%,transparent 0 17px,#ffbf5b15 18px 19px),var(--paper);padding-block:clamp(2rem,6vw,5rem);border:0}
.hero::before{border:0}
h1{font-weight:800;font-style:italic;color:var(--trim)}
.cover{position:relative;width:94%;max-width:24rem;aspect-ratio:1.48;transform:rotate(-7deg);margin:1.35rem auto}
.cover::before{content:"";position:absolute;right:0;height:99%;aspect-ratio:1;border-radius:50%;border:2px solid #615462;background:radial-gradient(#100b14 1%,var(--trim) 1% 14%,#e8422a 14% 23%,transparent 23%),repeating-radial-gradient(#ffffff20 0 1px,transparent 1px 3px),conic-gradient(#110d19,#514254,#08070d,#50404c,#110d19);box-shadow:4px 10px 20px #09071180}
.jacket{position:relative;display:grid;place-items:center;height:100%;aspect-ratio:1;background:#e8422a;box-shadow:4px 8px 15px #09071180}
.jacket img{height:100%;max-height:none;position:absolute;inset:0}
.jacket .ornament{width:100%;margin:0;color:var(--ink)}
.details{background:var(--trim);color:var(--ground);scroll-margin-block-start:1.25rem}
.record-open{display:inline-flex;align-items:center;justify-content:center;min-height:44px;background:var(--trim);color:var(--ground);font-weight:700;padding:.65rem 1.4rem;border-radius:2rem;text-decoration:none;margin-top:1.3rem}
.record-open:focus-visible{outline-color:var(--ink)}
.section-schedule{border-style:dashed}
.ceremony-list>li{min-width:0;overflow-wrap:anywhere;padding-block:.75rem}
.ceremony-list h3,.ceremony-list p{margin:.15rem 0}
.ceremony-when span{font-size:.875em}
@media(min-width:44rem){.hero{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}}
@media(prefers-reduced-motion:no-preference){
  html{scroll-behavior:smooth}
  .wrapper:has(.details:target) .cover::before{transform:translateX(18%) rotate(150deg)}
  .wrapper:has(.details:target) .jacket{transform:translateX(-12%)}
  .jacket,.cover::before{transition:transform .5s ease}
}
`;

/** Render isolated guest HTML. Expiry/payment/capability checks belong to the calling route. */
// Only the authenticated saved-draft route supplies this structured notice. None
// of the data becomes markup unless the link is a tightly scoped relative href.
const OWNER_COMPARE_CSS='.owner-compare{max-width:68rem;margin:1rem auto;padding:1rem;border:1px solid #744955;border-radius:.5rem;background:#fff7ee;color:#301e25}.owner-compare p,.owner-compare details{margin:.4rem 0}.owner-compare a{color:#622740;font-weight:700;text-decoration:underline}.owner-compare :focus-visible{outline:2px solid currentColor;outline-offset:.3rem}@media print{.owner-compare{display:none}}';
function ownerCompareNotice(view){
  if(!view||typeof view.href!=='string'||!/^\/preview\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/(?:\?compare=[a-z0-9-]{1,64}&v=[1-9][0-9]*)?$/.test(view.href))return "";
  const name=escape(view.targetName), href=escape(view.href);
  if(!view.active)return '<aside class="owner-compare" aria-label="Private design comparison">'+
    (view.stale?'<p><strong>Your saved draft changed.</strong> This is the current draft. Open a fresh comparison below.</p>':'')+
    '<p><a href="'+href+'">Compare with '+name+'</a> using this saved draft.</p><p>Private layout preview only. Nothing is applied, shared or published.</p></aside>';
  const sections=view.retainedSections.filter(s=>SECTION_TYPES.includes(s.type)).map(s=>
    '<li>'+escape(SECTION_TITLE[s.type]||s.type)+(s.enabled?'':' (hidden)')+'</li>').join('');
  const omitted=view.sourceOnlyCeremonies?'<p><strong>Not shown:</strong> Naadu ceremony programme ('+
    escape(view.sourceOnlyCeremonies)+' '+(view.sourceOnlyCeremonies===1?'entry':'entries')+'). It is still saved in Naadu.</p>':'<p>No sections from the saved draft were omitted by this comparison.</p>';
  return '<aside class="owner-compare" aria-label="Private design comparison"><p><strong>'+name+' comparison</strong></p>'+
    '<p>Private layout preview only. Demo animations are not included. Your saved draft, payment and published invitation are unchanged.</p>'+
    '<p><a href="'+href+'">Back to original preview</a></p>'+omitted+
    '<details><summary>What carries over in this preview</summary><p>Invitation details, cover image and the sections below. Hidden sections stay hidden.</p>'+
    (sections?'<ul>'+sections+'</ul>':'<p>No optional sections are saved.</p>')+'</details></aside>';
}

export function renderInvitationHtml(snapshot, options = {}) {
  const data = normalizeInvitation(snapshot, { requireTitle: options.requireTitle !== false });
  const theme = INVITATION_TEMPLATES[data.templateId];
  const newRenderer = snapshot?._versions?.renderer === NAVIGATION_RENDERER_VERSION;
  if (newRenderer && (snapshot._versions.schema !== INVITATION_SCHEMA_VERSION || snapshot._versions.template !== NAVIGATION_TEMPLATE_VERSION)) throw new TypeError("Invalid navigation renderer pins");
  const navigation = newRenderer ? [] : null;
  const { mediaUrl, preview = false, expiresAt } = options;
  const title = data.title || "Untitled invitation";
  const colors = `--ground:${theme.ground};--paper:${theme.paper};--ink:${theme.ink};--trim:${theme.trim}`;
  const coverImage = picture(mediaUrl, data.coverImageAssetId, data.coverImageAlt, true);
  const details = [
    data.eventDate ? `<div><dt>Date</dt><dd><time datetime="${escape(data.eventDate)}">${escape(dateLabel(data.eventDate))}</time></dd></div>` : "",
    data.eventTime ? `<div><dt>Time</dt><dd><time datetime="${escape(data.eventTime)}">${escape(timeLabel(data.eventTime))}</time></dd></div>` : "",
    data.venue || data.address ? `<div><dt>Venue</dt><dd>${escape([data.venue, data.address].filter(Boolean).join("\n"))}</dd></div>` : "",
  ].filter(Boolean);
  const directions = data.mapUrl ? `<a class="directions" rel="noopener noreferrer" referrerpolicy="no-referrer" href="${escape(data.mapUrl)}">Get directions</a>` : "";
  const record = theme.layout === "record";
  const renderDetails = details.length || directions ? `<section${record ? ' id="programme" tabindex="-1"' : navigation ? ' id="guest-details" tabindex="-1"' : ""} class="details" aria-labelledby="event-details"><h2 id="event-details">Event details</h2>${details.length ? `<dl class="detail-grid">${details.join("")}</dl>` : ""}${directions}</section>` : "";
  if (navigation && renderDetails) navigation.push({ id: record ? "programme" : "guest-details", label: "Event details" });
  const ceremonyMarkup = renderCeremonies(data.ceremonies, navigation);
  const notice = preview ? `<p class="notice">Invitation preview${expiryText(expiresAt)}</p>` : "";
  const comparison = preview ? ownerCompareNotice(options.ownerComparison) : "";
  const sections = data.sections.map((section) => renderSection(section, mediaUrl, navigation)).join("");
  const contents = navigation ? guestNavigation(navigation, renderDetails + ceremonyMarkup + sections) : "";
  return `<!doctype html>
<html lang="en" style="${colors}" data-template="${escape(theme.id)}" data-layout="${escape(theme.layout)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(title)}</title>
<style>${CSS}${record ? RECORD_CSS : ""}${comparison ? OWNER_COMPARE_CSS : ""}${contents ? NAVIGATION_CSS : ""}</style>
</head>
<body>
<a class="skip" href="#invitation">Skip to invitation</a>
${notice}${comparison}
<main id="invitation" class="wrapper" tabindex="-1">
<header class="hero${coverImage ? " has-cover" : ""}">
  <div class="hero-copy">
    ${record ? "" : ornament(theme)}
    <p class="kicker">${escape(theme.name)}</p>
    <h1>${escape(title)}</h1>
    ${data.celebrants ? `<p class="celebrants">${escape(data.celebrants)}</p>` : ""}
    ${para(data.description)}
    ${record && renderDetails ? '<a class="record-open" href="#programme">View event details ↓</a>' : ""}
  </div>
  ${record ? `<figure class="cover"><div class="jacket">${coverImage || ornament(theme)}</div></figure>` : coverImage ? `<figure class="cover">${coverImage}</figure>` : ""}
</header>
${contents ? contents + "\n" : ""}${renderDetails}
${ceremonyMarkup}
${sections}
</main>
</body>
</html>`;
}
