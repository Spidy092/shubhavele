// Private renderers only: never registered as public or paid versions.
import { chapterPlan, chapterSettings, woodlandChapterManifest } from './woodland-chapter-manifest.mjs';
import { getInvitationAssetIds, normalizeInvitation } from '../../workers/shared/invitations.mjs';

const TEMPLATE_ID = 'woodland-birthday';
export const PROPOSED_WOODLAND_PINS = Object.freeze({ schema: 1, template: 2, renderer: 2 });
const esc = value => String(value).replace(/[&<>"']/g, token => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[token]);
const dateLabel = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

/** This candidate intentionally accepts only the first local-edit slice, not existing owner media. */
export function freezeWoodlandStudyDraft(input) {
  const data = normalizeInvitation(input, { templateId: TEMPLATE_ID, requireTitle: true });
  if (input?.templateId !== TEMPLATE_ID) throw new TypeError('The storybook requires an explicit Woodland Birthday draft.');
  if (data.eventTime && !data.eventDate) throw new TypeError('Add the party date before its time.');
  if (getInvitationAssetIds(data).length || data.coverImageAlt ||
      data.sections.some(section => section.type !== 'text' || section.imageAlt)) {
    throw new TypeError('This private study supports only party details and optional text chapters.');
  }
  for (const section of data.sections) {
    Object.freeze(section.images);
    Object.freeze(section);
  }
  Object.freeze(data.sections);
  return Object.freeze({ ...data, _versions: PROPOSED_WOODLAND_PINS });
}

const PAPER_ART = `<svg viewBox="0 0 600 440" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="woodland-art-title">
<title id="woodland-art-title">An orange fox following a ribbon path between woodland trees</title>
<defs><linearGradient id="canopy" x2="0" y2="1"><stop stop-color="#314b34"/><stop offset="1" stop-color="#6f815c"/></linearGradient><pattern id="linen" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5 5 0" stroke="#f7efd9" stroke-opacity=".09"/></pattern></defs>
<path fill="url(#canopy)" d="M32 414V202a268 168 0 0 1 536 0v212Z"/>
<circle cx="421" cy="123" r="54" fill="#e7c881"/>
<path d="M32 310Q123 244 214 311T380 303Q485 239 568 312V414H32Z" fill="#52694a"/>
<path d="M36 361Q150 323 235 363T414 355Q500 324 564 371V414H36Z" fill="#95a16b"/>
<path d="M276 414c25-48 67-63 22-78-38-12-84-6-63-29 11-12 67-22 82-35 18-16-16-23-48-31 31 2 88 11 79 31-13 23-66 23-66 38 0 3 34 4 60 7 73 7 77 38 13 97Z" fill="#e8cd86"/>
<g fill="none" stroke="#283d30" stroke-width="8" stroke-linecap="round"><path d="M80 397q3-89 25-155m-17 78-25-31m31 0 29-26M502 399q-1-80-24-158m13 57-28-30m33 55 32-32"/><path d="M154 291q-2-57 12-105m286 79q7-49-8-88"/></g>
<g fill="#aabb76"><path d="M53 258q46-65 87-29-19 57-87 29m44 20q42-53 74-30-17 53-74 30m347-34q60-40 92 9-44 28-92-9m47 42q31-49 60-24-13 46-60 24"/><ellipse cx="156" cy="208" rx="34" ry="17"/><ellipse cx="444" cy="184" rx="30" ry="13"/></g>
<g transform="translate(333 305)"><ellipse cx="1" cy="68" rx="64" ry="11" fill="#735535" opacity=".4"/><path d="M1 54q42-49 79-10 17 18-10 22-30 6-65-2" fill="#b85f35"/><path d="M57 43q16-13 28 1 17 19-9 22-9 1-16 0 9-11-3-23" fill="#f7e4bf"/><path d="M-23 39Q35 28 27 66h-65q-14-17 15-27" fill="#d47647"/><path d="M-50 27l8-42 22 23 32-19-4 43q-7 32-38 23-31-7-20-28" fill="#d47647"/><path d="M-50 29q18 1 29 14 14-9 29-11-7 33-38 23-20-6-20-26" fill="#f7e4bf"/><circle cx="-34" cy="25" r="2.7" fill="#263426"/><circle cx="-6" cy="26" r="2.7" fill="#263426"/><path d="m-25 40 8 1-5 5Z" fill="#263426"/></g>
<g fill="#f8e3a6"><circle cx="209" cy="144" r="3"/><circle cx="273" cy="114" r="3"/><circle cx="307" cy="177" r="3"/><circle cx="384" cy="196" r="2.5"/><circle cx="176" cy="310" r="3"/><circle cx="417" cy="282" r="2.5"/></g>
<path fill="url(#linen)" d="M32 414V202a268 168 0 0 1 536 0v212Z"/>
<path d="M32 414V202a268 168 0 0 1 536 0v212Z" fill="none" stroke="#bf9b58" stroke-width="2"/>
</svg>`;

const CSS = `
:root{color:#302a21;background:#fbf4e4;font-family:Georgia,serif;line-height:1.6;--green:#273e30;--rust:#9a442b;--paper:#fff9ea;--line:#c6ac75}
*{box-sizing:border-box}body{margin:0}main{max-width:70rem;margin:auto;padding:clamp(1rem,4vw,3rem);min-width:0}
.skip{position:absolute;top:min(-6rem,0px);left:1rem;background:white;color:var(--green);padding:.7rem;z-index:2}.skip:focus{top:1rem}
:focus-visible{outline:3px solid #9a442b;outline-offset:5px}a{color:inherit}strong{font-weight:700}
.cover{display:grid;align-items:center;gap:clamp(1rem,3vw,3rem);margin:0;border-block:1px solid var(--line);padding-block:1.25rem}
.kicker{margin:0;color:#6e4935;font:700 .75rem/1.5 system-ui,sans-serif;letter-spacing:.13em;text-transform:uppercase}
h1,h2{margin:.25em 0;color:var(--green);line-height:1.12;overflow-wrap:anywhere;text-wrap:balance}h1{font-size:clamp(2.25rem,9vw,5rem)}h2{font-size:clamp(1.65rem,5vw,2.75rem)}
.celebrants{font-weight:bold;font-size:1.2rem}.copy,.chapter-text,.venue{white-space:pre-wrap;overflow-wrap:anywhere}
.plate{margin:0}.plate svg{display:block;width:100%;height:auto}
.cover-action,.directions{display:inline-flex;align-items:center;min-height:44px;padding:.5rem 1rem;border:1px solid var(--green);font:700 .9rem/1.35 system-ui,sans-serif;text-underline-offset:.18em}
.cover-action{background:var(--green);color:#fffaf0}.cover-action:is(:hover,:focus-visible){background:#385743}
.leaf{padding-block:.45rem}.leaf summary{display:list-item;min-height:44px;align-content:center;max-width:max-content;text-underline-offset:.2em;cursor:pointer;font:650 .9rem/1.4 system-ui,sans-serif;color:#563d2d;text-decoration:underline}
.leaf p{margin:0;max-width:37ch}.note{font:600 .85rem/1.3 system-ui,sans-serif;color:#5b4336}
.chapter{scroll-margin-top:1rem;margin:clamp(1.25rem,5vw,3.75rem) 0;padding:clamp(1rem,4vw,2rem);border:1px solid var(--line);border-inline-start:5px solid #748456;background:var(--paper)}
.sections{padding:0}.details-grid{display:grid;gap:1rem;margin:1rem 0}.details-grid div{min-width:0}.details-grid dt{font:700 .8rem/1.5 system-ui,sans-serif;color:#563d2d;letter-spacing:.04em}.details-grid dd{margin:0;overflow-wrap:anywhere}
@media(min-width:43rem){.cover{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.details-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(prefers-reduced-motion:no-preference){.leaf[open] p{animation:leaf-reveal .5s ease both}#party:target{animation:paper-reveal .55s ease both}@keyframes leaf-reveal{from{opacity:0;transform:translateY(.5rem)}}@keyframes paper-reveal{from{transform:translateY(.7rem);background:#ede0b9}}}
`;

/** Compile the proposed frozen candidate only; never guess a renderer for an older revision. */
export function renderWoodlandStorybookStudy(snapshot, { preview = false } = {}) {
  const versions = snapshot?._versions;
  if (!versions || Object.keys(PROPOSED_WOODLAND_PINS).some(key => versions[key] !== PROPOSED_WOODLAND_PINS[key])) {
    throw new TypeError('An exact Woodland Storybook study revision is required.');
  }
  return renderPages(freezeWoodlandStudyDraft(snapshot), preview, null);
}

/** Keep saved preferences separate from invitation content and exact version pins. */
export function freezeWoodlandChapterDraft(draft, settings) {
  const content=freezeWoodlandStudyDraft(draft);
  chapterPlan(content);
  return Object.freeze({...content,_versions:woodlandChapterManifest.pins,chapterSettings:chapterSettings(settings)});
}

export function renderWoodlandChapterStudy(snapshot) {
  if (!snapshot?._versions || Object.entries(woodlandChapterManifest.pins).some(([key,n])=>snapshot._versions[key]!==n)) {
    throw new TypeError('Expected the exact private chapter version');
  }
  const d=freezeWoodlandChapterDraft(snapshot,snapshot.chapterSettings);
  return renderPages(d, true, d.chapterSettings);
}

function renderPages(d, preview, settings) {
  const date = d.eventDate && `<div><dt>Date</dt><dd><time datetime="${esc(d.eventDate)}">${esc(dateLabel.format(new Date(d.eventDate + 'T12:00:00Z')))}</time></dd></div>`;
  const time = d.eventTime && `<div><dt>Time (at the venue)</dt><dd><time datetime="${esc(d.eventTime)}">${esc(d.eventTime)}</time></dd></div>`;
  const venue = [d.venue, d.address].filter(Boolean).join('\n');
  const map = d.mapUrl && `<a class="directions" href="${esc(d.mapUrl)}" rel="noopener noreferrer" referrerpolicy="no-referrer">Get directions</a>`;
  const targets = settings ? chapterPlan(d) : [];
  const contents = settings?.contents==='on' && targets.length
    ? '<nav class="contents" aria-labelledby="chapters-label"><h2 id="chapters-label">In this storybook</h2><ol>' +
      targets.map(c=>`<li><a href="#${esc(c.anchor)}">${esc(c.label)}</a></li>`).join('') + '</ol></nav>' : '';
  const candidateCSS=settings ? '\n.contents{border-block-end:1px solid var(--line);padding-block:1rem}.contents h2{font-size:1.25rem}.contents ol{margin:0;padding-inline-start:1.5rem}.contents a{display:inline-flex;min-block-size:2.75rem;align-items:center;overflow-wrap:anywhere;max-inline-size:100%}.contents li{padding-inline-start:.25rem}.chapter:focus-visible{outline-offset:0}' +
    (settings.reading==='large'?'.chapter-text{font-size:1.25rem;line-height:1.65}':'') : '';
  const chapters = settings ? targets.map(c=>`<section class="chapter" id="${esc(c.anchor)}" aria-labelledby="heading-${esc(c.anchor)}" tabindex="-1"><h2 id="heading-${esc(c.anchor)}">${esc(c.label)}</h2>${c.text ? `<p class="chapter-text">${esc(c.text)}</p>` : ''}</section>`).join('') : d.sections.filter(chapter => chapter.enabled && (chapter.title || chapter.text)).map(chapter =>
    `<section class="chapter"><h2>${esc(chapter.title || 'A note from the host')}</h2>${chapter.text ? `<p class="chapter-text">${esc(chapter.text)}</p>` : ''}</section>`).join('');
  return `<!doctype html>
<html lang="en" data-woodland-study="${settings ? 3 : 2}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive,nosnippet"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(d.title)}</title><style>${CSS}${candidateCSS}</style></head>
<body><a class="skip" href="#party">Skip to party details</a><main>
${preview ? '<p class="note">Private invitation preview</p>' : ''}${settings ? '<p><a href="./settings/">Edit chapter settings</a></p>' : ''}
<header class="cover" aria-label="Woodland storybook">
<div><p class="kicker">Chapter one · In the woodland</p><h1>${esc(d.title)}</h1>
${d.celebrants ? `<p class="celebrants">${esc(d.celebrants)}</p>` : ''}
${d.description ? `<p class="copy">${esc(d.description)}</p>` : ''}
<a class="cover-action" href="#party">Turn the page to party details</a>
<details class="leaf"><summary>Lift the leaf</summary><p>Follow the fox past the golden trees. The winding path leads to a celebration.</p></details>
</div><figure class="plate">${PAPER_ART}</figure>
</header>${contents}
<section class="chapter" id="party" tabindex="-1" aria-labelledby="party-title"><p class="kicker">Chapter two · At the clearing</p><h2 id="party-title">Party details</h2>
${date || time || venue ? `<dl class="details-grid">${date}${time}${venue ? `<div><dt>Venue</dt><dd class="venue">${esc(venue)}</dd></div>` : ''}</dl>` : ''}
${map}</section>
${chapters ? `<div class="sections">${chapters}</div>` : ''}
</main></body></html>`;
}
