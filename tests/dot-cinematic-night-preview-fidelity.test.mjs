import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { formatDate, formatTime } from '../src/templates/shared/details.ts';
/** @param {string} path */
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const markup = read('src/templates/cinematic-night/Invitation.astro');
const fixture = JSON.parse(read('src/templates/cinematic-night/demo.json'));
/** @type {Intl.DateTimeFormatOptions} */
const timeOptions = { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
/** @param {string} date */
function syntheticDateLabel(date) {
  const wall = new Intl.DateTimeFormat('en-GB', timeOptions).format(new Date(date));
  return `${formatDate(date)}, ${formatTime(wall).toUpperCase()} IST`;
}
test('hero frontmatter derives names and India wall time from the canonical template', () => {
  assert.ok(markup.includes("const heroNames = template.title.split(' & ');"));
  assert.ok(markup.includes("const heroTime = formatTime(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(date))).toUpperCase();"));
});
test('hero markup preserves ampersand styling, venue, datetime and canonical fallback', () => {
  assert.ok(markup.includes('<h1 id="cn-title" data-event-title>{heroNames.length === 2 && heroNames.every(Boolean) ? <>{heroNames[0]} <span>&amp;</span> {heroNames[1]}</> : template.title}</h1><p><time datetime={date} data-event-date>{formatDate(date)}, {heroTime} IST</time><br />Wedding · <span data-event-venue>{template.venue}</span></p>'));
});
test('synthetic formatting retains canonical fictional fixture labels', () => {
  assert.equal(fixture.title, 'Shaurya Bedi & Tanvi Iyer');
  assert.equal(fixture.date, '2027-04-18T18:00:00+05:30');
  assert.equal(syntheticDateLabel(fixture.date), 'Sunday, 18 April 2027, 6:00 PM IST');
});
test('synthetic formatter checks offset rollover and midnight/noon independently of Astro', () => {
  assert.equal(syntheticDateLabel('2028-02-29T19:15:00Z'), 'Wednesday, 1 March 2028, 12:45 AM IST');
  assert.equal(syntheticDateLabel('2028-02-29T00:00:00+05:30'), 'Tuesday, 29 February 2028, 12:00 AM IST');
  assert.equal(syntheticDateLabel('2028-02-29T12:00:00+05:30'), 'Tuesday, 29 February 2028, 12:00 PM IST');
});
