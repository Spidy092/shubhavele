import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildICS } from '../src/templates/shared/ics.ts';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source = read('src/templates/cinematic-night/Invitation.astro');
const fixture = JSON.parse(read('src/templates/cinematic-night/demo.json'));
const route = read('src/pages/invitations/[id].ics.ts');

test('Cinematic exposes its existing original fictional calendar action, not a temporary-card export',()=>{
  const link=source.match(/<a href=\{\`\/invitations\/\$\{template.id\}\.ics\`\} download=\{\`\$\{template.id\}\.ics\`\} aria-describedby="cn-original-calendar-note">Save original sample date<\/a>/)?.[0];
  assert.ok(link);
  assert.equal(source.match(/id="cn-original-calendar-note"/g)?.length,1);
  assert.match(source,/<p id="cn-original-calendar-note">Uses original sample wedding details, not your temporary card\.<\/p>/);
  assert.ok(source.indexOf(link)>source.indexOf('id="details"'));
  assert.doesNotMatch(link,/data-calendar/);
  assert.equal(source.match(/<PublicInvitationSamplePreview \{template\} \/>/g)?.length,1);
  assert.equal(fixture.category,'wedding');
  assert.match(route,/template\.category === 'wedding'/);
  assert.match(route,/date: template\.date,/);
  assert.match(route,/title: template\.title,/);
  assert.match(route,/venue: template\.venue,/);
});

test('existing pure calendar helper renders the unedited fictional date using the static route fields',()=>{
  const ics=buildICS({id:fixture.id,date:fixture.date,endDate:fixture.endDate,category:fixture.category,
    appendWedding:fixture.category==='wedding',title:fixture.title,venue:fixture.venue,description:fixture.description});
  const unfolded=ics.replace(/\r\n /g,'');
  assert.match(unfolded,/UID:cinematic-night@shubhavele\r\n/);
  assert.match(unfolded,/DTSTART:20270418T123000Z\r\n/);
  assert.match(unfolded,/SUMMARY:Shaurya Bedi & Tanvi Iyer wedding\r\n/);
  assert.ok(unfolded.includes('LOCATION:The Premiere Lawns\\, Bengaluru\r\n'));
  assert.doesNotMatch(unfolded,/DTEND:/);
  assert.equal((unfolded.match(/BEGIN:VEVENT/g)||[]).length,1);
  assert.ok(ics.split('\r\n').every(line=>Buffer.byteLength(line,'utf8')<=75));
});
