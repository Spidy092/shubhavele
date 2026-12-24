import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSyntheticReport,renderSyntheticReport} from './aggregate-report.mjs';
import {openSyntheticIntake} from '../synthetic-intake.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),ref=id(2),noticeVersion='fixture-notice-report';
const consent={tenant,consentRef:ref,noticeVersion,consentRevision:1,withdrawn:false,analytics_storage:true,ad_storage:false,ad_user_data:false,ad_personalization:false};
const ctx={tenant,surface:'internal_report'};
const campaignFixture={format:'shv-fictional-consented-campaign-v1',rows:[
 {source:'instagram',medium:'paid-social',campaign:'local-demo',arrivals:21,analyticsConsent:true,marketingConsent:true},
 {source:'facebook',medium:'referral',campaign:'absent',arrivals:2,analyticsConsent:true,marketingConsent:true},
 {source:'google',medium:'paid-unspecified',campaign:'unlisted',arrivals:8,analyticsConsent:true,marketingConsent:true}
]};
test('reads current authorized aggregate from actual local intake; withdrawal and permission loss are reflected',()=>{
 let current={...consent},authorized=true;
 const ledger=openSyntheticIntake({file:':memory:',allowedTenants:[tenant],noticeVersion,now:()=>1000,readConsent:()=>current,readReceipt:()=>null,authorizeContext:()=>authorized});
 try{
 const b={eventKey:id(3),name:'catalogue_view',consentRef:ref,noticeVersion,consentRevision:1};
 assert.equal(ledger.observe({tenant,surface:'public_landing'},b),'recorded');
 assert.equal(ledger.observe({tenant,surface:'public_landing'},b),'duplicate');
 assert.equal(ledger.observe({tenant,surface:'guest_invitation'}, {...b,eventKey:id(4)}),'held');
 const result=buildSyntheticReport({intakeReport:ledger.report(ctx)});
 assert.equal(result.counts.catalogue_view,1);
 assert.equal(result.counts.purchase_confirmed,0);
 assert.equal(result.campaignRows,null);
 current={...current,consentRevision:2,withdrawn:true,analytics_storage:false};
 assert.equal(buildSyntheticReport({intakeReport:ledger.report(ctx)}).counts.catalogue_view,0);
 authorized=false;
 assert.equal(buildSyntheticReport({intakeReport:ledger.report(ctx)}).counts,null);
 }finally{ledger.close();}
});
test('campaign fixture is separately consented, bounded, unlinked and small buckets withheld',()=>{
 const report=buildSyntheticReport({campaignFixture});
 assert.equal(report.counts,null);
 assert.deepEqual(report.campaignRows.map(r=>[r.source,r.medium,r.arrivals]),[['Instagram','Paid social',21],['Google','Paid, placement unknown',8]]);
 assert.equal(report.withheld,true);
 const html=renderSyntheticReport({campaignFixture});
 assert.match(html,/Small fictional buckets are withheld/);assert.doesNotMatch(html,/Facebook/);
 assert.match(html,/not joined to action counts/);assert.match(html,/spend and return on ad spend: unavailable/);
});
test('rejects mixed consent, raw fields, unsupported taxonomy and duplicate aggregate cells',()=>{
 for(const patch of [{marketingConsent:false},{analyticsConsent:false},{url:'https://example.test/private'},{campaign:'person@example.test'},{source:'<img>'},{arrivals:-1},{arrivals:1.5}]){
  const rows=[{...campaignFixture.rows[0],...patch}];
  assert.throws(()=>buildSyntheticReport({campaignFixture:{...campaignFixture,rows}}),/Invalid synthetic aggregate/);
 }
 assert.throws(()=>buildSyntheticReport({campaignFixture:{...campaignFixture,rows:[campaignFixture.rows[0],campaignFixture.rows[0]]}}));
 assert.throws(()=>buildSyntheticReport({name:'test'}));
 assert.throws(()=>buildSyntheticReport({intakeReport:{counts:{},uniquePeople:1,deniedVisits:0}}));
});
test('unavailable is not zero; approved zero counts remain distinguishable',()=>{
 const html=renderSyntheticReport();
 assert.match(html,/Counts are unavailable, not zero/);
 assert.match(html,/Campaign attribution is not connected/);
 assert.match(html,/Private invitation guest visits and RSVP data: excluded, not zero/);
 assert.doesNotMatch(html,/<dd>/);
});

