import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createPrivateReleaseRehearsal} from '../tools/rehearsal/retired-template-availability.mjs';
import {currentTemplatePins} from '../workers/application/template-version.mjs';
import {renderInvitationHtml,normalizeInvitation} from '../workers/shared/invitations.mjs';
const pins=currentTemplatePins('naadu'),scope={actor:'fixture-owner',workspace:'fixture-workspace',draftId:'fixture-draft'};
const denied={available:false},hash=v=>createHash('sha256').update(v).digest('hex');
function setup(){
 let n=10;const {controls:ctrl,customer}=createPrivateReleaseRehearsal({clock:()=>n});
 let expectedRetirement=1;
 const release=(state,expectedRevision,id='naadu')=>{const revision=ctrl.setRelease({templateId:id,pins:currentTemplatePins(id),state,expectedRevision});
  if(id==='naadu')expectedRetirement=state==='retired'?revision:revision+1;return revision;};
 const raw=JSON.stringify({...normalizeInvitation({templateId:'naadu',title:'Wedding sample',sections:[{id:'hidden',type:'text',title:'Hidden client note',text:'Never on the frozen guest page',enabled:false}],ceremonies:[{id:'guest-ceremony',enabled:true,title:'Sample ceremony'}]}),_versions:{...pins}});
 ctrl.seedExisting({id:scope.draftId,workspace:scope.workspace,templateId:'naadu',entitlementRef:'term-fixture',revision:7,snapshot:raw});
 const base={workspace:scope.workspace,draftId:scope.draftId,templateId:'naadu',pins:{...pins},entitlementRef:'term-fixture',until:200};
 const entitlement=over=>ctrl.setEntitlement({...base,state:'active',...over});
 const grant=over=>ctrl.setGrant({...base,actor:scope.actor,state:'allowed',actions:['view-existing','edit-existing'],retiredActions:['view-existing','edit-existing'],retiredReleaseRevision:expectedRetirement,policyRef:'fictional-grandfathering-decision',...over});
 return {ctrl,customer,raw,release,entitlement,grant,tick:x=>{n=x;}};
}
test('draft, unknown, stale and retired designs cannot be newly selected, including direct ID or stale catalogue row; no fallback to another version',()=>{
 const {customer:c,ctrl,release}=setup();assert.deepEqual(c.listNew(),[]);release('draft',0);release('published',0,'woodland-birthday');
 assert.deepEqual(c.listNew().map(r=>r.templateId),['woodland-birthday']);assert.deepEqual(c.selectNew('naadu',1,1),denied);
 release('published',1);const found=c.listNew().find(r=>r.templateId==='naadu');assert.equal(c.selectNew('naadu',1,found.releaseRevision).available,true);
 release('retired',2);assert.deepEqual(c.listNew().map(r=>r.templateId),['woodland-birthday']);
 for(const args of [['naadu',2,2],['naadu',1,found.releaseRevision],['unknown',1,1]])assert.deepEqual(c.selectNew(...args),denied);
 release('published',3);assert.deepEqual(c.selectNew('naadu',1,2),denied);assert.equal(c.selectNew('naadu',1,4).available,true);
 assert.throws(()=>release('retired',2),/stale_fixture_release/);assert.throws(()=>ctrl.setRelease({templateId:'naadu',pins:{schema:1,template:2,renderer:1},state:'published',expectedRevision:0}),/unrecognized_pin/);
});
test('retirement alone does not change source bytes, pins or draft revision. Existing edit requires an explicit grandfather decision and separate view/edit rights.',()=>{
 const {customer:c,ctrl,release,raw,grant,entitlement}=setup();release('published',0);entitlement();grant({retiredActions:[],policyRef:null});
 assert.equal(c.viewExisting(scope).available,true);const before=ctrl.inspect(scope.draftId);release('retired',1);
 assert.deepEqual(ctrl.inspect(scope.draftId),before);assert.equal(before.snapshot,raw);assert.deepEqual(c.viewExisting(scope),denied);
 grant({retiredActions:['view-existing'],policyRef:null});assert.deepEqual(c.viewExisting(scope),denied);
 grant({retiredActions:['view-existing']});assert.equal(c.viewExisting(scope).available,true);assert.deepEqual(c.saveExistingTitle(scope,7,'Not authorized'),denied);
 grant();const edited=c.saveExistingTitle(scope,7,'Updated private title');assert.equal(edited.revision,8);assert.deepEqual(edited.pins,pins);
 const d=c.viewExisting(scope);assert.equal(d.draft.title,'Updated private title');assert.equal(d.draft.sections[0].enabled,false);assert.equal(d.draft.ceremonies[0].id,'guest-ceremony');
 assert.deepEqual(c.saveExistingTitle(scope,7,'Stale edit'),{available:false,conflict:'draft_changed'});assert.equal(c.viewExisting(scope).draft.title,'Updated private title');
});
test('unknown tenant/actor, wrong entitlement, missing or revoked decisions, expired permissions and corrupt pins fail closed without revealing a resource',()=>{
 const {customer:c,ctrl,release,grant,entitlement,tick}=setup();release('retired',0);
 for(const state of ['missing','allowed','expired','revoked']){if(state!=='missing')grant(state==='expired'?{until:9}:state==='revoked'?{state:'revoked'}:{});assert.deepEqual(c.viewExisting(scope),denied);}
 entitlement();grant();assert.equal(c.viewExisting(scope).available,true);for(const bad of [{...scope,actor:'studio-admin'},{...scope,workspace:'other'},{...scope,draftId:'other'},{...scope,elevated:true}]){assert.deepEqual(c.viewExisting(bad),denied);assert.deepEqual(c.saveExistingTitle(bad,7,'ignored'),denied);}
 grant({state:'revoked'});assert.deepEqual(c.saveExistingTitle(scope,7,'ignored'),denied);grant({entitlementRef:'a-different-term'});assert.deepEqual(c.viewExisting(scope),denied);
 grant();entitlement({state:'revoked'});assert.deepEqual(c.viewExisting(scope),denied);entitlement({until:11});tick(11);assert.deepEqual(c.viewExisting(scope),denied);entitlement({until:300});tick(200);assert.deepEqual(c.viewExisting(scope),denied);
 assert.equal(ctrl.inspect(scope.draftId).revision,7);assert.throws(()=>grant({pins:{schema:1,template:1,renderer:9}}),/unrecognized_pin/);
});
test('public listing exposes only catalogue metadata; photo/selfie/index/service credentials and editor-private content are not allowed in fixtures or guest results',()=>{
 for(const serviceEnabled of [false,true]){const sidecar=serviceEnabled?new Map([['private_selfie','TEST_NEVER_DISPLAY']]):null;
  const {customer:c,ctrl,raw,release}=setup();release('published',0);assert.deepEqual(Object.keys(c.listNew()[0]).sort(),['category','name','pins','releaseRevision','templateId']);
  for(const key of ['selfie','photoIndex','studioCredential']){const injected={...JSON.parse(raw),[key]:'TEST_NEVER_DISPLAY'};
    assert.throws(()=>ctrl.seedExisting({id:'another',workspace:scope.workspace,templateId:'naadu',entitlementRef:'term-fixture',revision:1,snapshot:JSON.stringify(injected)}),/noncanonical_or_extra_source_data/);}
  assert.doesNotMatch(JSON.stringify(c.listNew()),/TEST_NEVER_DISPLAY|Hidden client note|fixture-owner/);assert.deepEqual(c.viewExisting(scope),denied);if(sidecar)assert.equal(sidecar.get('private_selfie'),'TEST_NEVER_DISPLAY');
 }
});
test('real local delivery Worker + R2: same unsigned guest URL, exact old HTML/ETag and generation before retirement, after a private edit and after permission withdrawal',async t=>{
 const {customer:c,ctrl,raw,release,grant,entitlement}=setup();release('published',0);grant();entitlement();
 const source=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'retirement-delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'index.mjs',contents:source}],r2Buckets:{PUBLISHED_HTML:'private-retirement-bucket'}}]}));t.after(()=>mf.dispose());
 const worker=await mf.getWorker('retirement-delivery'),bucket=await mf.getR2Bucket('PUBLISHED_HTML','retirement-delivery');
 const pid='fictional-stable-guest-01',path='live/'+pid+'/index.html',url='https://guest.example.invalid/i/'+pid+'/',frozen=renderInvitationHtml(JSON.parse(raw));
 assert.doesNotMatch(frozen,/Hidden client note|Never on the frozen guest page/);
 // One explicit test setup write, before the lifecycle transition. The resolver
 // has no binding/reference to the bucket or Delivery Worker.
 await bucket.put(path,frozen,{customMetadata:{kind:'live',publicId:pid,generation:'4'}});
 const first=await worker.fetch(url);assert.equal(first.status,200);const etag=first.headers.get('etag');assert.ok(etag);assert.equal(hash(Buffer.from(await first.arrayBuffer())),hash(frozen));const before=ctrl.inspect(scope.draftId);
 release('retired',1);assert.deepEqual(ctrl.inspect(scope.draftId),before);assert.equal(c.viewExisting(scope).available,true);c.saveExistingTitle(scope,7,'Fictional later private revision');grant({state:'revoked'});assert.deepEqual(c.viewExisting(scope),denied);
 const last=await worker.fetch(url);assert.equal(last.status,200);assert.equal(last.headers.get('etag'),etag);assert.equal(hash(Buffer.from(await last.arrayBuffer())),hash(frozen));assert.equal((await bucket.head(path)).customMetadata.generation,'4');
 assert.equal((await worker.fetch(url,{headers:{'if-none-match':etag}})).status,304);
});
test('a prior retirement decision does not authorize a subsequent retirement or a newly inserted record after the cutoff',()=>{
 const {customer:c,ctrl,raw,release,grant,entitlement}=setup();release('published',0);entitlement();grant();release('retired',1);assert.equal(c.viewExisting(scope).available,true);
 release('published',2);release('retired',3);assert.deepEqual(c.viewExisting(scope),denied);grant();assert.equal(c.viewExisting(scope).available,true);
 const late={...scope,draftId:'fixture-late'};ctrl.seedExisting({id:late.draftId,workspace:late.workspace,templateId:'naadu',entitlementRef:'term-fixture',revision:1,snapshot:raw});
 entitlement({draftId:late.draftId});grant({draftId:late.draftId});assert.deepEqual(c.viewExisting(late),denied);assert.deepEqual(c.saveExistingTitle(late,1,'Not allowed'),denied);
});
