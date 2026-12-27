import test from 'node:test';
import assert from 'node:assert/strict';
import {renderOperationalPresentation} from './operational-presentation.mjs';
const common={created:0,draft_failed:0,checkout_failed:0,payment_confirmed:0,publish_failed:0,published:0,expired:0,upload_failed:0,no_results:0,disputed:0,currently_live:0};
const fixture=()=>({format:'shv-synthetic-counts-v1',counts:{direct:{signup:0,...common,created:1234,currently_live:12},studio:{activation:2,approved:3,revisions_requested:4,review_failed:0,...common,created:6,currently_live:0}}});
test('distinct direct and Studio totals keep zero, grouping and live counts',()=>{
 const html=renderOperationalPresentation(fixture());
 const direct=html.split('id="aggregate-direct"')[1].split('</section>')[0];
 const studio=html.split('id="aggregate-studio"')[1].split('</section>')[0];
 assert.match(direct,/<dt>Invitations created<\/dt><dd>1,234<\/dd>/);
 assert.match(direct,/<dt>Sign-ups<\/dt><dd>0<\/dd>/);
 assert.match(direct,/<dt>Currently live sites<\/dt><dd>12<\/dd>/);
 assert.doesNotMatch(direct,/Studio activations|Approvals/);
 assert.match(studio,/<dt>Invitations created<\/dt><dd>6<\/dd>/);
 assert.match(studio,/<dt>Approvals<\/dt><dd>3<\/dd>/);
 assert.match(studio,/<dt>Currently live sites<\/dt><dd>0<\/dd>/);
 assert.doesNotMatch(studio,/Sign-ups/);
});
test('owner totals and absent operational aggregates remain explicitly unavailable',()=>{
 const html=renderOperationalPresentation();
 assert.match(html,/<dt>Total visits<\/dt><dd>Unavailable<\/dd>/);
 assert.match(html,/<div><dt>Latest valid household responses<\/dt><dd>Unavailable<\/dd><\/div><div><dt>Attendance counts<\/dt><dd>Unavailable<\/dd><\/div><div><dt>Total visits<\/dt><dd>Unavailable<\/dd><\/div>/);
 assert.equal((html.match(/Counts unavailable, not zero\./g)||[]).length,2);
 assert.doesNotMatch(html,/<dd>0<\/dd>/);
 assert.match(renderOperationalPresentation(fixture()),/<dt>Total visits<\/dt><dd>Unavailable<\/dd>/);
});
test('only the existing fictional bounded numeric aggregate contract is displayed',()=>{
 for(const patch of [f=>f.format='other',f=>delete f.counts.studio.approved,f=>f.counts.direct.created=-1,f=>f.counts.direct.created=4097,f=>f.counts.direct.created=1.5,f=>f.counts.direct.created='12',f=>f.counts.studio.extra=0]){
  const input=fixture();patch(input);assert.throws(()=>renderOperationalPresentation(input),/Invalid fictional aggregate/);
 }
});
test('scriptless presentation has no enabled controls, network assets or live claim',()=>{
 const html=renderOperationalPresentation(fixture());
 assert.match(html,/Fictional display only\. Collection remains off/);
 assert.match(html,/Direct and Studio counts remain separate/);
 assert.doesNotMatch(html,/<(?:script|form|input|button|iframe|img|link)\b|\bhref=|\bsrc=/i);
 assert.match(html,/Actual permissions, permitted event definitions, retention and consent remain outside this fixture/);
});
test('all-unavailable rehearsal uses relative root text sizing and wrapping',()=>{
 const html=renderOperationalPresentation();
 assert.match(html,/:root\{color-scheme:light;font:100%\/1\.5 system-ui,sans-serif;background:#f6f2eb;color:#221b19\}/);
 assert.doesNotMatch(html,/:root\{[^}]*font:\d+px/);
 assert.match(html,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,180px\),1fr\)\)/);
 assert.match(html,/h1,h2,h3\{line-height:1\.2;overflow-wrap:anywhere\}/);
 assert.match(html,/dt\{overflow-wrap:anywhere\}/);
 assert.match(html,/dd\{[^}]*overflow-wrap:anywhere\}/);
 assert.match(html,/@media\(max-width:13rem\)\{h2\{font-size:1\.25rem\}\}@media\(max-width:11rem\)\{main\{padding-inline:\.25rem\}h1\{font-size:1\.5rem\}h2\{font-size:1\.1rem\}h3\{font-size:1\.05rem\}dd\{font-size:1\.15rem\}\}/);
 assert.equal((html.match(/Counts unavailable, not zero\./g)||[]).length,2);
 assert.match(html,/<dt>Total visits<\/dt><dd>Unavailable<\/dd>/);
 assert.match(html,/<div><dt>Latest valid household responses<\/dt><dd>Unavailable<\/dd><\/div><div><dt>Attendance counts<\/dt><dd>Unavailable<\/dd><\/div><div><dt>Total visits<\/dt><dd>Unavailable<\/dd><\/div>/);
 assert.doesNotMatch(html,/<(?:script|form|input|button|iframe|img|link)\b|\bhref=|\bsrc=/i);
});
