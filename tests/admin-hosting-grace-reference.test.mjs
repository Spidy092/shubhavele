import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../workers/application/admin-customer-settings.mjs',import.meta.url),'utf8');
const section=source.match(/<section id="invitation-access-reference" aria-labelledby="invitation-access-heading">[\s\S]*?<\/section>/)?.[0]??'';
const approved="A stable public link requires verified payment and an authorised publication. A TEST capture does not grant public hosting. The standard paid hosting term is 12 calendar months in India time from first successful publication. Under this policy, guests retain access using the same link through the configured grace period after the paid term ends (15 days by default), subject to current invitation availability. Guest access ends at the final grace cutoff unless renewal is separately authorised. The separate private recovery window starts after the final guest grace cutoff and lasts up to 30 days, subject to applicable retention and removal. It is for private owner review or a support-reviewed recovery request only; it does not guarantee recovery, extend guest access or automatically restore public publication.";
test('public invitation reference distinguishes paid term, configured grace and private recovery',()=>{
  assert.ok(section.includes('<dt>Public invitation</dt><dd>'+approved+'</dd>'));
});
test('existing policy reference remains noninteractive and not an activation or availability claim',()=>{
  assert.ok(section.includes('<strong>Read-only policy reference, not current feature availability.</strong>'));
  assert.ok(section.includes('Saving the settings below does not enable sharing, checkout or public publication.'));
  assert.doesNotMatch(section,/<(?:a|button|input|select|textarea|form)\b/i);
  assert.equal([...section.matchAll(/<dt>/g)].length,4);
});

test('RSVP reference distinguishes approved retention default from current configuration and availability',()=>{
  assert.ok(section.includes('<dt>RSVP retention</dt><dd>RSVP is off by default. The invitation owner must explicitly opt in. The approved RSVP response retention default is during active hosting plus up to 30 days of recovery, editable by Super Admin, with earlier removal on request. This reference does not confirm current configuration, availability or recovery.</dd>'));
});
