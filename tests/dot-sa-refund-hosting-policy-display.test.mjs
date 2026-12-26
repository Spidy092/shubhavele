import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../docs/phase0/design-wireframes/super-admin.html',import.meta.url),'utf8');
const section=id=>{
 const start=source.indexOf('<section id="'+id+'"'); assert.ok(start>=0,id);
 const end=source.indexOf('<section id=',start+1);
 return source.slice(start,end<0?source.length:end);
};
const once=(text,needle)=>assert.equal(text.split(needle).length-1,1,needle);
test('SA16 and SA17 static policy notes preserve approved directions without claiming live operation',()=>{
 const refund=section('refunds'),hosting=section('publishing');
 once(refund,'<p class="intro">Separate refund and dispute approvals, no real charge or policy assumption.</p><p class="intro">Policy direction only: after a confirmed full refund, suspend hosting by default; preserve the draft under existing retention. Partial refunds keep hosting active by default. Founder-reviewed case-by-case exceptions may vary these outcomes. A request alone must not suspend or delete; no automatic deletion.</p>');
 once(hosting,'<p class="intro">Retry a provider-confirmed publication with exact approved revision, idempotency and paid hosting term.</p><p class="intro">Planned hosting terms: 12 calendar months from first successful publication, configurable per offer; 15-day grace after expiry. Preserve existing bought terms. Republish must not restart the term. Actual configuration and operation unverified.</p><p class="intro">Planned link continuity: the generated invitation link and QR remain stable. Optional editable names follow configurable rules; prior names must remain usable only when the invitation is otherwise available and must not be reassigned. Premium custom domains remain separate. Actual naming/domain configuration unverified.</p>');
 once(source,'#refunds .work > .intro + .intro,#publishing .work > .intro + .intro{overflow-wrap:anywhere}');
 assert.equal([...refund.matchAll(/<p class="intro">[^<]*<\/p>/g)].length,2);
 assert.equal([...hosting.matchAll(/<p class="intro">[^<]*<\/p>/g)].length,3);
});
test('previous static inventory, table access, catalogue policy notes and scoped wrapping remain',()=>{
 const catalogue=section('template-catalog'),sa06=section('studio-queue'),review=section('template-review'),privacy=section('privacy-media');
 assert.equal([...catalogue.matchAll(/data-sa11-id=/g)].length,36);
 assert.equal([...catalogue.matchAll(/data-sa11-group=/g)].length,4);
 once(sa06,'role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading"');
 once(source,'#studio-queue .table:focus-visible{outline:2px solid var(--accent);outline-offset:2px}');
 once(review,'Retirement is intended to remove a design from new selection only. Existing owned drafts, paid invitations, saved/published version pins and their stable URLs must remain compatible.');
 once(privacy,'Optional writing, translation and design suggestions (REQ-082): customer review required; separate from face matching. Configuration/availability unverified.');
 once(source,'#template-review .work > .intro + .intro,#privacy-media .work > .intro + .intro{overflow-wrap:anywhere}');
});
