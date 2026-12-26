import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {configureAliasNamespace,changeAlias,resolveAlias} from '../workers/application/hosting-alias-ledger.mjs';
import {readHostingAliasDeliveryCandidate as candidate} from '../workers/application/hosting-alias-delivery-candidate.mjs';

// Existing native disposable ledger writer used only to create fictional
// preconditions/races; new helper only reads. Synthetic rights receipts are
// not an actual publication/access producer or any permission evidence.
const NS='fictional-namespace-a',OTHER='fictional-namespace-b',VERSION='fictional-policy';
const A='fictional-stable-site-a',B='fictional-stable-site-b';
const policy=n=>({namespace:n,version:VERSION,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',
 rename:'redirect-to-current',minLength:1,maxLength:63,reserved:['fictional-reserved']});
const edit=(namespace,site,request,expectedRevision,verb,slug)=>({namespace,site,version:VERSION,request,expectedRevision,verb,...(slug===undefined?{}:{slug})});
const access=(stableSite,at,overrides={})=>({site:stableSite,publicationGeneration:12,accessRevision:8,kind:'live',mode:'public',
 expiresAt:at+60000,allowed:true,observedAt:Math.max(at,Date.now()),...overrides});
const unavailable={status:'unavailable'};
const snapshot=async db=>({policy:(await db.prepare('SELECT * FROM rehearsal_alias_policy ORDER BY namespace').all()).results,
 events:(await db.prepare('SELECT * FROM rehearsal_alias_event ORDER BY namespace,site_id,revision').all()).results});

test('native same-site alias observation and repeated exact current publication/access decision; denial on mismatches and concurrent rename', {timeout:120000},async t=>{
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[{name:'alias-candidate',modules:true,
  script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',
  d1Databases:{DB:'fictional-alias-current-candidate'},outboundService:'denied'},
  {name:'denied',modules:true,script:'export default {fetch(){throw Error("fixture egress denied")}}',compatibilityDate:'2026-12-10'}]}));
 t.after(()=>runtime.dispose());
 const db=await runtime.getD1Database('DB','alias-candidate');
 const schema=(await fs.readFile('tools/rehearsal/hosting-alias.sql','utf8')).replace(/^\s*--.*$/gm,'');
 await db.batch(schema.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 for(const namespace of [NS,OTHER])assert.deepEqual(await configureAliasNamespace(db,policy(namespace)),{status:'configured'});
 assert.deepEqual(await changeAlias(db,edit(NS,A,'fixture-initial',0,'claim','original')),{status:'recorded',revision:1});
 assert.deepEqual(await changeAlias(db,edit(NS,A,'fixture-rename',1,'rename','current')),{status:'recorded',revision:2});
 assert.deepEqual(await changeAlias(db,edit(OTHER,B,'fixture-other',0,'claim','original')),{status:'recorded',revision:1});
 assert.deepEqual(await resolveAlias(db,NS,'original'),{status:'redirect',slug:'current'}); // existing DTO is unchanged
 const before=await snapshot(db),expiry=Date.now()+60000,reads=[];
 const good=async o=>{assert.deepEqual(Object.keys(o),['site','requestReceivedAt']);reads.push(o.site);
   return access(o.site,o.requestReceivedAt,{expiresAt:expiry});};
 const opts=(extra={})=>({namespace:NS,policyVersion:VERSION,slug:'original',readCurrentAccess:good,...extra});
 const same={status:'candidate',site:A,canonicalSlug:'current',aliasRevision:2,publicationGeneration:12,accessRevision:8,expiresAt:expiry};
 assert.deepEqual(await candidate(db,opts()),same);
 assert.deepEqual(await candidate(db,opts({slug:'current'})),same);
 assert.deepEqual(await candidate(db,opts({namespace:OTHER})),{...same,site:B,canonicalSlug:'original',aliasRevision:1});
 assert.deepEqual(reads,[A,A,A,A,B,B]);
 for(const v of [{slug:'nonexistent'},{policyVersion:'wrong'},{namespace:'unknown'},{slug:'https://fixture.invalid'},{slug:'../original'}]){
   const start=reads.length;assert.deepEqual(await candidate(db,opts(v)),unavailable);assert.equal(reads.length,start);
 }
 // Same stable site alone does not confer live or current open access.
 for(const override of [{site:B},{kind:'tombstone'},{mode:'password'},{mode:'unknown'},{allowed:false},
    {expiresAt:1},{observedAt:1},{observedAt:Number.MAX_SAFE_INTEGER},{publicationGeneration:0},
    {accessRevision:0},{publicationGeneration:'12'},{expiresAt:undefined},{allowed:'true'}]){
   assert.deepEqual(await candidate(db,opts({readCurrentAccess:async o=>access(o.site,o.requestReceivedAt,{expiresAt:expiry,...override})})),unavailable);
 }
 for(const bad of [null,{},undefined])assert.deepEqual(await candidate(db,opts({readCurrentAccess:async()=>bad})),unavailable);
 assert.deepEqual(await candidate(db,opts({readCurrentAccess:async()=>{throw Error('fixture unavailable')}})),unavailable);
 // Same site but different generation/access revision, expiry or withdrawal
 // between observations cannot be a coherent readback candidate.
 for(const override of [{publicationGeneration:13},{accessRevision:9},{expiresAt:expiry+1000},{allowed:false},{mode:'password'}]){
   let n=0;assert.deepEqual(await candidate(db,opts({readCurrentAccess:async o=>access(o.site,o.requestReceivedAt,
     {expiresAt:expiry,...(++n===2?override:{})})})),unavailable);assert.equal(n,2);
 }
 // Reused producer object cannot mutate the first exact observation in place.
 let reused=null;
 assert.deepEqual(await candidate(db,opts({readCurrentAccess:async o=>{
   if(reused){reused.publicationGeneration++;reused.observedAt=Math.max(o.requestReceivedAt,Date.now());}
   else reused=access(o.site,o.requestReceivedAt,{expiresAt:expiry});
   return reused;
 }})),unavailable);
 // Exact helper never writes; fixture-only concurrent writes below.
 assert.deepEqual(await snapshot(db),before);
 let n=0;
 const renamed=await candidate(db,opts({readCurrentAccess:async o=>{
   if(++n===2)assert.deepEqual(await changeAlias(db,edit(NS,A,'fixture-later-rename',2,'rename','later')),{status:'recorded',revision:3});
   return access(o.site,o.requestReceivedAt,{expiresAt:expiry});
 }}));
 assert.deepEqual(renamed,unavailable);assert.equal(n,2);
 const later={...same,canonicalSlug:'later',aliasRevision:3};
 assert.deepEqual(await candidate(db,opts()),later);
 assert.deepEqual(await candidate(db,opts({slug:'current'})),later);
 assert.deepEqual(await candidate(db,opts({slug:'later'})),later);
 // Retirement fixture leaves all previous names unavailable; no lookup
 // may return a routing target even if earlier rights would have allowed it.
 let retired=0;
 const blocked=await candidate(db,opts({readCurrentAccess:async o=>{
   if(++retired===1)assert.deepEqual(await changeAlias(db,edit(NS,A,'fixture-retire',3,'retire')),{status:'recorded',revision:4});
   return access(o.site,o.requestReceivedAt,{expiresAt:expiry});
 }}));
 assert.deepEqual(blocked,unavailable);assert.equal(retired,1);
 const final=await snapshot(db),start=reads.length;
 for(const slug of ['original','current','later'])assert.deepEqual(await candidate(db,opts({slug})),unavailable);
 assert.equal(reads.length,start);
 assert.deepEqual(await snapshot(db),final);
 assert.deepEqual(await candidate(db,opts({namespace:OTHER})),{...same,site:B,canonicalSlug:'original',aliasRevision:1});
 assert.deepEqual(await snapshot(db),final);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
});
