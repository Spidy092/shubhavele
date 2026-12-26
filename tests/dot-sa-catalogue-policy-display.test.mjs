import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../docs/phase0/design-wireframes/super-admin.html',import.meta.url),'utf8');
const section=id=>{
 const start=source.indexOf('<section id="'+id+'"');assert.ok(start>=0,id);
 const end=source.indexOf('<section id=',start+1);
 return source.slice(start,end<0?source.length:end);
};
const once=(text,needle)=>assert.equal(text.split(needle).length-1,1,needle);
test('existing static SA catalogue notes distinguish intended release, retirement history and open policy',()=>{
 const catalogue=section('template-catalog'),review=section('template-review'),moderation=section('moderation'),privacy=section('privacy-media');
 once(catalogue,'<p class="intro">Catalogue availability is separate from sample-editor presence. All designs are intended for release, subject to D18 per-design review of rights, language and renderer acceptance. This frozen inventory does not establish current release status.</p>');
 once(catalogue,'<p class="intro">Proposed per-template sound assignment is a separate, unconfigured concept. This snapshot records no verified track, rights or activation; no historical saved or paid sound assignment changes are implied.</p>');
 once(review,'<p class="intro">Retirement is intended to remove a design from new selection only. Existing owned drafts, paid invitations, saved/published version pins and their stable URLs must remain compatible.</p>');
 once(moderation,'<p class="intro">Optional text-only guestbook (REQ-076): separate invitation-owner review before public display; this screen is not that owner queue. Policy and infrastructure acceptance remain open.</p>');
 once(privacy,'<p class="intro">Optional writing, translation and design suggestions (REQ-082): customer review required; separate from face matching. Configuration/availability unverified.</p>');
});
test('frozen inventory, review disclaimer and earlier keyboard focus semantics remain',()=>{
 const catalogue=section('template-catalog'),review=section('template-review'),privacy=section('privacy-media'),sa06=section('studio-queue');
 once(catalogue,'Frozen public source inventory at <code>7fab850</code> · 25 December 2026. This design-only, read-only snapshot is not the live Super Admin and does not certify launch readiness.');
 assert.equal([...catalogue.matchAll(/data-sa11-id=/g)].length,36);
 assert.equal([...catalogue.matchAll(/data-sa11-group=/g)].length,4);
 for(const [id,title] of [['conventional','Conventional temporary sample editors · 20'],['bespoke','Bespoke temporary sample editors · 3'],['absent','No sample editor declared · 6'],['savedate','Separate Save-the-Date samples · 7']]) once(catalogue,'<h4 id="sa11-'+id+'-heading">'+title+'</h4>');
 once(review,'Separate permission for read, submit, review, release request, and retirement request. Request ≠ actual release.');
 once(privacy,'AI face matching');
 once(sa06,'role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading"');
 once(source,'#studio-queue .table:focus-visible{outline:2px solid var(--accent);outline-offset:2px}');
});

test('only the two adjacent policy notes that overflowed can wrap long words',()=>{
 const rule='#template-review .work > .intro + .intro,#privacy-media .work > .intro + .intro{overflow-wrap:anywhere}';
 once(source,rule);
 for(const [id,first,second] of [
  ['template-review','Separate permission for read, submit, review, release request, and retirement request. Request ≠ actual release.','Retirement is intended to remove a design from new selection only. Existing owned drafts, paid invitations, saved/published version pins and their stable URLs must remain compatible.'],
  ['privacy-media','Event/tenant access, original assets, retention and approved model/rights checks. No real face processing until approved.','Optional writing, translation and design suggestions (REQ-082): customer review required; separate from face matching. Configuration/availability unverified.']
 ]) {
  const scoped=section(id);
  once(scoped,'<p class="intro">'+first+'</p><p class="intro">'+second+'</p>');
  assert.equal([...scoped.matchAll(/<p class="intro">[^<]*<\/p><p class="intro">/g)].length,1,id);
 }
});
