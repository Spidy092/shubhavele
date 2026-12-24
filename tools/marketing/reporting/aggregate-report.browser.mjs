import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {renderSyntheticReport} from './aggregate-report.mjs';
import {openSyntheticIntake} from '../synthetic-intake.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const id=n=>'01000000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1), consentRef=id(2),noticeVersion='fixture-notice-ui';
const ledger=openSyntheticIntake({file:':memory:',allowedTenants:[tenant],noticeVersion,now:()=>1000,authorizeContext:()=>true,readReceipt:()=>null,readConsent:()=>({tenant,consentRef,noticeVersion,consentRevision:1,withdrawn:false,analytics_storage:true,ad_storage:false,ad_user_data:false,ad_personalization:false})});
const ctx={tenant,surface:'internal_report'};
for(let i=10;i<18;i++)assert.equal(ledger.observe({tenant,surface:'public_landing'},{eventKey:id(i),name:'catalogue_view',consentRef,noticeVersion,consentRevision:1}),'recorded');
const intakeReport=ledger.report(ctx);ledger.close();
const campaignFixture={format:'shv-fictional-consented-campaign-v1',rows:[
{source:'instagram',medium:'paid-social',campaign:'local-demo',arrivals:21,analyticsConsent:true,marketingConsent:true},
{source:'facebook',medium:'referral',campaign:'absent',arrivals:2,analyticsConsent:true,marketingConsent:true},
{source:'google',medium:'paid-unspecified',campaign:'unlisted',arrivals:8,analyticsConsent:true,marketingConsent:true}]};
test('offline reporting evidence, populated and unavailable at five widths',async()=>{
 const out=process.env.SHV_REPORT_SCREENSHOTS;
 if(out)await mkdir(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();const requests=[];const errors=[];
  page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
  for(const width of [320,360,390,768,1440]){
   await page.setViewportSize({width,height:900});
   for(const [state,input] of [['unavailable',{}],['populated',{intakeReport,campaignFixture}]]){
    await page.setContent(renderSyntheticReport(input),{waitUntil:'load'});
    assert.equal(await page.locator('h1').innerText(),'Measurement rehearsal');
    assert.equal(await page.locator('body').evaluate(e=>e.scrollWidth<=innerWidth),true);
    assert.equal(await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
    if(state==='populated'){
     assert.equal(await page.locator('dd').count(),6);
     assert.equal(await page.locator('dd').first().innerText(),'8');
     assert.equal(await page.getByRole('table',{name:'Fictional campaign arrival counts'}).count(),1);
     assert.equal(await page.getByRole('columnheader',{name:'Arrivals'}).count(),1);
     assert.equal(await page.getByRole('cell',{name:'Instagram'}).count(),1);
     assert.equal(await page.getByRole('cell',{name:'Facebook'}).count(),0);
    }else{
     assert.equal(await page.locator('dd').count(),0);
     assert.match(await page.locator('body').innerText(),/Counts are unavailable, not zero/);
    }
    if(out)await page.screenshot({path:out+'/'+state+'-'+width+'.png',fullPage:true});
   }
  }
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
  assert.equal(await page.locator('script,iframe,form').count(),0);
 }finally{await browser.close();}
});

