import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');

test('assisted-design FAQ separates planned paid assistance from existing studio/self-service and does not imply sale', () => {
  const panel = page.match(/<details data-assisted-design-information>([\s\S]*?)<\/details>/)?.[1];
  assert.ok(panel, 'missing planned assisted design presentation');
  assert.match(panel, /<summary>Can Shubhavele help design my invitation\?<\/summary>/);
  assert.match(panel, /Paid Shubhavele design assistance is planned as a separate service from self-service and independent Studio work\./);
  assert.match(panel, /It is not yet available to order\./);
  assert.match(panel, /Deliverables, included revisions, approval and turnaround must be agreed before ordering\. Out-of-scope changes would require a separate quote\./);
  assert.doesNotMatch(panel, /<(?:form|button|input|script)\b|\bmailto:|\btel:|₹|\bINR\b/i);
  assert.deepEqual([...panel.matchAll(/href="([^"]+)"/g)].map(m => m[1]), ['#contact']);
});

test('internal contact anchor is unique and keeps existing footer contact branches', () => {
  assert.equal([...page.matchAll(/\bid="contact"/g)].length, 1);
  assert.match(page, /<footer class="site-footer">[\s\S]*?<div class="footer-links" id="contact">/);
  assert.match(page, /\{officialSupport \? <><a href=\{'mailto:' \+ officialSupport\.email\}/);
  assert.match(page, /officialSupport\.phone && <a href=\{'tel:' \+ officialSupport\.phone\}/);
  assert.match(page, /<a href="mailto:invitation@bhaivatech\.com">/);
  assert.match(page, /<a href="tel:\+918861331340">/);
});
