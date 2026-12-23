import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadApprovedPublicLegal} from '../src/lib/approved-public-legal.mjs';
import {renderApprovedPolicy,checkPolicy} from '../tools/rehearsal/public-policy-preflight.mjs';
import {approve} from './fixtures/public-policy.synthetic.mjs';
import {live,manifest,approval,rehearsal,simulatedMain,approvedMain} from './fixtures/approved-public-legal.synthetic.mjs';

const now=new Date('2026-12-23T12:00:00Z');
const bundle=(m,a=approve('google-legal',m))=>JSON.stringify({manifest:m,approval:a});
test('normal locked final/apex builds with no gate produce no policy pages or fragment; incomplete or invalid gate rejects safely',()=>{
 for(const env of [{},{SHUBHAVELE_PAGES_SITE_TARGET:'live'},simulatedMain,{...simulatedMain,CF_PAGES_BRANCH:'review/shubhavele-foundation'}])
  assert.equal(loadApprovedPublicLegal(env,now),null);
 for(const env of [{SHUBHAVELE_PUBLIC_LEGAL_MODE:'owner-approved-main'}, {SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:'{}'},
  {...rehearsal,SHUBHAVELE_PUBLIC_LEGAL_MODE:'yes'}, {...rehearsal,SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:'{private-invalid-token'}])
  assert.throws(()=>loadApprovedPublicLegal(env,now),/Approved public legal pages are not configured/);
});
test('rehearsal cannot enter any actual Pages context, production requires exact final project main and cannot be enabled on preview/apex by an override',()=>{
 assert.throws(()=>loadApprovedPublicLegal({...rehearsal,...simulatedMain},now),/failed validation/);
 for(const env of [{...rehearsal,SHUBHAVELE_PUBLIC_LEGAL_MODE:'owner-approved-main'},
  {...approvedMain,CF_PAGES_BRANCH:'review/shubhavele-foundation',SHUBHAVELE_PAGES_SITE_TARGET:'live'},
  {...approvedMain,CF_PAGES_URL:'https://foreign.pages.dev',SHUBHAVELE_PAGES_SITE_TARGET:'live'},
  {...approvedMain,CF_PAGES:'0',SHUBHAVELE_PAGES_SITE_TARGET:'live'}, {...approvedMain,SHUBHAVELE_PAGES_SITE_TARGET:'apex'},{...approvedMain,SHUBHAVELE_PAGES_SITE_TARGET:'live'}])
  assert.throws(()=>loadApprovedPublicLegal(env,now),/failed validation/);
});
test('exact owner-approved new profile required; stale/missing/foreign receipts, legal placeholders, commerce or unlisted private fields refuse release',()=>{
 const errors=[
  {m:{...manifest,operatorAddress:'[Operator address]'}},{m:{...manifest,previewTerms:'TBD'}},
  {m:{...manifest,previewTerms:''}},{m:{...manifest,operator:'Changed after approval'},a:approval},
  {m:{...manifest,supportEmail:'bad'}},{m:{...manifest,grievanceEmail:'support@example.com'}},{m:{...manifest,grievanceName:''}},{m:{...manifest,grievanceRole:'TBD'}},{m:{...manifest,operatorType:'[business form]'}},{m:{...manifest,supportPhone:'bad'}},{m:{...manifest,salesEmail:'bad'}},
  {m:{...manifest,effectiveDate:'2039-01-01'}},{m:{...manifest,origin:'https://another.org',consentPrivacyUrl:'https://another.org/privacy/'}},
  {m:{...manifest,commerce:{pricePaise:1}}},{m:{...manifest,privateNote:'not public'}},
  {m:{...manifest,privacy:{...manifest.privacy,secret:'private'}}},
  {m:manifest,a:approve('google',manifest)},{m:manifest,a:approve('cashfree',manifest)},
  {m:manifest,a:{...approval,sha256:'0'.repeat(64)}},{m:manifest,a:{...approval,decision:'draft'}},
  {m:manifest,a:{...approval,approvedOn:'2039-01-01'}},{m:manifest,a:{...approval,internal:'unapproved'}}
 ];
 for(const {m,a} of errors)assert.throws(()=>loadApprovedPublicLegal({...approvedMain,SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:bundle(m,a)},now),/failed validation/);
});
test('pure simulated final-main build path reuses exactly renderer-approved HTML, three routes and homepage fragment, not Cashfree commerce',()=>{
 const output=loadApprovedPublicLegal(approvedMain,now);
 assert.deepEqual(output.routes,['/privacy/','/terms/','/contact/']);
 const rendered=renderApprovedPolicy('google-legal',manifest,approval,now);
 assert.equal(checkPolicy('google-legal',manifest).sha256,approval.sha256);
 for(const path of output.routes){
  assert.equal(output.pages[path],rendered.pages[path.slice(1)+'index.html']);
  assert.match(output.pages[path],new RegExp('rel="canonical" href="'+live+path+'"'));
  assert.ok(output.homepageFragment.includes('href="'+live+path+'"'));
 }
 assert.equal(output.homepageFragment,rendered.pages['homepage-fragment.html']);
 const all=Object.values(output.pages).join('')+output.homepageFragment;
 assert.match(all,/Fictional local operator only &lt;&amp;&gt;/);
 assert.match(all,/Fictional local noncommercial use terms/);
 assert.doesNotMatch(all,/Synthetic test review|<script|<iframe|\/refunds\/|\/services\/|INR|cashfree/i);
 assert.ok(output.pages['/contact/'].includes('mailto:'+manifest.supportEmail));
 assert.ok(output.pages['/contact/'].includes('mailto:'+manifest.grievanceEmail));
 assert.ok(output.pages['/contact/'].includes(manifest.operatorAddress));
 assert.ok(output.pages['/contact/'].includes(manifest.grievanceName));
 assert.ok(output.pages['/contact/'].includes(manifest.grievanceRole));
 assert.ok(output.pages['/contact/'].includes('mailto:'+manifest.salesEmail));
 assert.doesNotMatch(output.pages['/contact/'],/tel:/);
 const changed={...manifest,supportPhone:'+12025550101',grievancePhone:'+12025550102'};
 const phones=loadApprovedPublicLegal({...approvedMain,SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:bundle(changed)},now);
 assert.ok(phones.pages['/contact/'].includes('tel:'+changed.supportPhone));
 assert.ok(phones.pages['/contact/'].includes('tel:'+changed.grievancePhone));
});
test('local rehearsal only is visibly synthetic and noindex; no manifest/approval content exposed by returned object',()=>{
 const output=loadApprovedPublicLegal(rehearsal,now);assert.deepEqual(Object.keys(output).sort(),['homepageFragment','pages','publicSupport','routes']);
 for(const html of Object.values(output.pages)){
  assert.match(html,/Synthetic local legal-page rehearsal; not published terms\./);
  assert.match(html,/name="robots" content="noindex,nofollow"/);
 }
 assert.match(output.homepageFragment,/Synthetic local legal-page rehearsal/);
 assert.doesNotMatch(JSON.stringify(output),/Synthetic test review; never an actual business approval|owner-approved|sha256/);
});

test('private owner-input checkpoint remains unset and cannot emit approved pages',()=>{
 const draft=JSON.parse(readFileSync(new URL('../docs/phase0/policies/public-legal-fields.owner-input.unset.json',import.meta.url)));
 assert.equal(checkPolicy('google-legal',draft).status,'missing-or-invalid');
 assert.throws(()=>loadApprovedPublicLegal({...approvedMain,SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:JSON.stringify({manifest:draft,approval:null})},now),/failed validation/);
});
