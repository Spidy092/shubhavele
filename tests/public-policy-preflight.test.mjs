import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPolicy, renderApprovedPolicy } from '../tools/rehearsal/public-policy-preflight.mjs';
const cli=fileURLToPath(new URL('../tools/rehearsal/public-policy-preflight.mjs',import.meta.url));
import {origin,fixture,commercial,approve} from './fixtures/public-policy.synthetic.mjs';
const now=new Date('2025-02-03T12:00:00Z');
test('nothing is generated from missing facts, placeholders, test hosts or a mismatched Google URL',()=>{
 for(const update of [{operator:'TODO'},{supportEmail:'person@example.com'},{grievanceEmail:''},{effectiveDate:'2025-02-31'},
  {privacy:{...fixture.privacy,deletion:'[insert text]'}},{consentPrivacyUrl:'https://external.site/privacy/'},
  {environment:'sandbox'},...['http://fictional-school-operator.org','https://example.org','https://sandbox.example.org','https://staging.fictional-school-operator.org','https://fictional-school-operator.org:8080'].map(origin=>({origin,consentPrivacyUrl:origin+'/privacy/'}))]){
  const result=renderApprovedPolicy('google',{...fixture,...update},approve('google',fixture),now);
  assert.equal(result.status,'missing-or-invalid');assert.ok(result.fields.length>0);assert.equal(result.pages,undefined);
 }
 assert.equal(checkPolicy('invalid',fixture).status,'missing-or-invalid');
});
test('Google materials do not require a price, advertise paid checkout, or include draft commercial fields',()=>{
 const m={...fixture,commerce:{staffNote:'NEVER-PRINT',service:'Priced secret'}};
 assert.equal(checkPolicy('google',m).sha256,checkPolicy('google',fixture).sha256);
 const r=renderApprovedPolicy('google',m,approve('google',m),now);
 assert.deepEqual(Object.keys(r.pages).sort(),['contact/index.html','homepage-fragment.html','privacy/index.html']);
 assert.ok(r.pages['homepage-fragment.html'].includes('href="'+origin+'/privacy/"'));
 assert.ok(r.pages['homepage-fragment.html'].includes(m.googleDataUse));
 assert.doesNotMatch(Object.values(r.pages).join(''),/NEVER-PRINT|Priced secret|INR|cashfree|<script/i);
});
test('mismatched, absent, future or changed approval never renders even one page',()=>{
 const receipt=approve('google',fixture);
 for(const bad of [null,{...receipt,reference:''},{...receipt,decision:'draft'},{...receipt,sha256:'0'.repeat(64)},
  {...receipt,approvedOn:'2039-01-01'},{...receipt,profile:'cashfree'}]){
  assert.deepEqual(renderApprovedPolicy('google',fixture,bad,now),{status:'approval-required'});
 }
 for(const m of [{...fixture,description:'Changed.'},{...fixture,effectiveDate:'2039-01-01'},{...fixture,grievanceEmail:'new@fictional-school-operator.org'}]){
  assert.deepEqual(renderApprovedPolicy('google',m,receipt,now),{status:'approval-required'});
 }
});
test('Cashfree profile separately requires INR pricing, service, specific term, terms, refunds and cancellations',()=>{
 assert.equal(checkPolicy('cashfree',fixture).status,'missing-or-invalid');
 for(const update of [{currency:'USD'},{pricePaise:0},{pricePaise:100.1},{term:'TBD'},{terms:''},{refunds:''},{cancellations:''},{service:''}]){
  assert.equal(checkPolicy('cashfree',{...fixture,commerce:{...commercial,...update}}).status,'missing-or-invalid');
 }
 const m={...fixture,commerce:commercial};
 assert.deepEqual(renderApprovedPolicy('cashfree',m,approve('google',m),now),{status:'approval-required'});
 const r=renderApprovedPolicy('cashfree',m,approve('cashfree',m),now);
 assert.equal(Object.keys(r.pages).length,6);assert.match(r.pages['services/index.html'],/INR 1\.01/);
 assert.ok(r.pages['terms/index.html'].includes(commercial.terms));
 assert.ok(r.pages['refunds/index.html'].includes(commercial.refunds)); assert.ok(r.pages['refunds/index.html'].includes(commercial.cancellations));
 assert.deepEqual(renderApprovedPolicy('cashfree',{...m,commerce:{...commercial,pricePaise:102}},approve('cashfree',m),now),{status:'approval-required'});
});
test('renders literal text with no scripts, external embeds, forms, raw input or internal receipt data',()=>{
 const m={...fixture,operator:'Illustrative <&> identity',description:'Names & <venues>',internal:'secret-unlisted-field'};
 const r=renderApprovedPolicy('google',m,approve('google',m),now);
 const html=Object.values(r.pages).join('');
 assert.match(html,/Illustrative &lt;&amp;&gt; identity/);assert.match(html,/Names &amp; &lt;venues&gt;/);
 assert.doesNotMatch(html,/secret-unlisted-field|Synthetic test review|<script|<form|<iframe/i);
});
test('CLI checks without writing public HTML; approved output is isolated and leaves working files unchanged',t=>{
 const dir=mkdtempSync(join(tmpdir(),'synthetic-policy-inputs-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const m=join(dir,'manifest.json'),r=join(dir,'review.json'),inputs=['manifest.json','review.json'];
 writeFileSync(m,JSON.stringify(fixture)); writeFileSync(r,JSON.stringify({}));
 function run(args){return spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});}
 assert.equal(JSON.parse(run(['check','google',m]).stdout).sha256,approve('google',fixture).sha256);
 const blocked=run(['render','google',m,r]);assert.equal(blocked.status,2);assert.equal(JSON.parse(blocked.stdout).directory,undefined);
 assert.deepEqual(readdirSync(dir).sort(),inputs);
 writeFileSync(r,JSON.stringify(approve('google',fixture)));
 const ready=run(['render','google',m,r]);assert.equal(ready.status,0,ready.stderr);
 const target=JSON.parse(ready.stdout).directory;t.after(()=>rmSync(target,{recursive:true,force:true}));
 assert.match(readFileSync(join(target,'privacy/index.html'),'utf8'),/Fixture collection explanation/);
 assert.equal(statSync(target).mode&0o077,0);assert.deepEqual(readdirSync(dir).sort(),inputs);
});
