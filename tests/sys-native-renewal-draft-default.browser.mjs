import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Existing pure HTML renderer and its own ordinary form script, fictional
// DTOs in a blank document. No protected route, auth, actual pricing settings,
// ledger, provider, charge, publication, Save activation or network.
const source=readFileSync(new URL('../workers/application/operator-pricing.mjs',import.meta.url),'utf8');
const start=source.indexOf('const ROOT='),end=source.indexOf('export async function parseOperatorPricingForm',start);
assert.ok(start>=0&&end>start);
const render=Function(source.slice(start,end).replace('export function renderOperatorPricingDetail','function renderOperatorPricingDetail')+';return renderOperatorPricingDetail')();
const make=(over={})=>({id:'standard-invitation',revision:1,label:'Fictional offer',family:'invitation',billingBasis:'one-time',amountPaisa:1,storageBytes:null,photoCount:null,trialDays:null,state:'private-draft',publicDisplay:false,liveCheckout:false,currency:'INR',hostingDays:null,guestAccessDays:null,retentionDays:null,seatCount:null,taxTreatment:'inclusive',taxRateBasisPoints:0,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,termsDraftRecorded:true,initialHostingStartBasis:'first-successful-publication',reason:'fictional',recordedAt:0,...over});
async function markup(o){const response=render(o,[o],null,true,true,true,false);assert.equal(response.status,200);return response.text()}
const label='Use approved renewal draft default (₹1,999 incl. applicable tax / 12 months)';
test('native approved renewal suggestion fills only explicitly chosen editable fields and never submits',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Existing designated Chromium executable required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false}),requests=[],errors=[],downloads=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   async function blank(o){
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
    await page.setContent(await markup(o));
    await page.evaluate(()=>{window.submitAttempts=0;document.addEventListener('submit',event=>{window.submitAttempts++;event.preventDefault()},true)});
    return page;
   }
   try{
    const page=await blank(make());
    const form=page.locator('form[data-pricing-edit]');
    const amount=form.locator('input[name="renewalPrice"]'),months=form.locator('input[name="renewalMonths"]');
    const tax=form.locator('select[name="taxTreatment"]'),initial=form.locator('select[name="initialHostingMonths"]');
    const original=form.locator('input[name="price"]'),rate=form.locator('input[name="taxRatePercent"]');
    const suggestion=form.getByRole('button',{name:label,exact:true}),save=form.getByRole('button',{name:'Save as new draft',exact:true});
    const submits=()=>page.evaluate(()=>window.submitAttempts);
    assert.equal(await suggestion.getAttribute('type'),'button');
    assert.equal(await save.getAttribute('type'),'submit');assert.equal(await save.isEnabled(),true);
    assert.equal(await amount.inputValue(),'');assert.equal(await months.inputValue(),'');assert.equal(await suggestion.isEnabled(),true);
    assert.equal(await original.inputValue(),'0.01');assert.equal(await rate.inputValue(),'0');
    // Native input/change events disable the suggestion while current unsaved
    // zero, partial edits or changed prerequisites must not be overwritten.
    await amount.fill('0');assert.equal(await suggestion.isDisabled(),true);assert.equal(await months.inputValue(),'');
    await amount.fill('');assert.equal(await suggestion.isEnabled(),true);
    await months.fill('6');assert.equal(await suggestion.isDisabled(),true);assert.equal(await amount.inputValue(),'');
    await months.fill('');assert.equal(await suggestion.isEnabled(),true);
    await tax.selectOption('exclusive');assert.equal(await suggestion.isDisabled(),true);
    await tax.selectOption('inclusive');assert.equal(await suggestion.isEnabled(),true);
    await initial.selectOption('');assert.equal(await suggestion.isDisabled(),true);
    await initial.selectOption('12');assert.equal(await suggestion.isEnabled(),true);
    assert.equal(await amount.inputValue(),'');assert.equal(await months.inputValue(),'');assert.equal(await submits(),0);
    await suggestion.focus();assert.equal(await suggestion.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');
    assert.equal(await amount.inputValue(),'1999');assert.equal(await months.inputValue(),'12');assert.equal(await suggestion.isDisabled(),true);
    assert.equal(await original.inputValue(),'0.01');assert.equal(await rate.inputValue(),'0');assert.equal(await tax.inputValue(),'inclusive');assert.equal(await initial.inputValue(),'12');
    assert.equal(await save.isEnabled(),true);assert.equal(await form.getAttribute('aria-busy'),null);assert.equal(await submits(),0);
    assert.equal(await form.getByRole('status').textContent(),'');
    // The filled draft remains editable; there is no automatic save.
    await amount.fill('17');await months.fill('10');
    assert.equal(await amount.inputValue(),'17');assert.equal(await months.inputValue(),'10');assert.equal(await suggestion.isDisabled(),true);
    assert.equal(await save.isEnabled(),true);assert.equal(await submits(),0);
    await page.close();
    const saved=await blank(make({renewalAmountPaisa:0,renewalMonths:1}));
    assert.equal(await saved.locator('input[name="renewalPrice"]').inputValue(),'0');
    assert.equal(await saved.locator('input[name="renewalMonths"]').inputValue(),'1');
    assert.equal(await saved.getByRole('button',{name:label,exact:true}).count(),0);
    assert.equal(await saved.getByRole('button',{name:'Save as new draft',exact:true}).isEnabled(),true);
    assert.equal(await saved.evaluate(()=>window.submitAttempts),0);
    await saved.close();
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
