const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

test('D13 review notes preserve multiline layout and input direction at five widths',async t=>{
 const ui=await import('../workers/application/handover-review-view.mjs');
 const browser=await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:840},reducedMotion:'reduce'});
 const note='Please adjust the date.\n\nಕನ್ನಡ wedding · हिन्दी समारोह\n'+ 'Longword'.repeat(28);
 const digest='1'.repeat(64);
 const view={ok:true,audience:'customer',invitationLabel:'Fictional invitation',reviewerLabel:'Fictional reviewer',state:'draft_in_review',version:1,digest,approval:null,deliveryReady:false,deliveryRecordedAt:null,actions:{requestChanges:true},history:[{action:'changes_requested',version:1,digest,note,recordedAt:1766600000000}]};
 await page.setContent('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px}'+ui.handoverReviewStyles+'</style></head><body>'+ui.renderHandoverReviewPanel(view,{routes:{requestChanges:'/fixture/changes'}})+'</body></html>');
 const text=page.locator('li p');
 const field=page.getByLabel('What should the Studio change? (optional)');
 const report=[];
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:840});
  const style=await text.evaluate(p=>({whiteSpace:getComputedStyle(p).whiteSpace,text:p.textContent,width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  await field.fill('ملاحظة fictional');
  const direction=await field.evaluate(e=>({dir:e.getAttribute('dir'),computed:getComputedStyle(e).direction}));
  await field.focus();
  await page.keyboard.press('Tab');
  await page.getByRole('button',{name:'Request changes'}).evaluate(e=>{if(document.activeElement!==e)throw Error('lost keyboard focus');});
  report.push({width,style,direction});
 }
 for(const r of report){
  assert.equal(r.style.text,note);
  assert.equal(r.style.whiteSpace,'pre-wrap','multiline notes at '+r.width);
  assert.ok(r.style.scroll<=r.style.width,'horizontal overflow at '+r.width);
  assert.equal(r.direction.dir,'auto','input dir at '+r.width);
  assert.equal(r.direction.computed,'rtl','input direction at '+r.width);
 }
});

test('rendered correction note retains source text and whitespace styling; textarea uses automatic direction',async()=>{
 const ui=await import('../workers/application/handover-review-view.mjs');
 const note='First line\n\nಕನ್ನಡ wedding · हिन्दी समारोह\nLongword';
 const view={ok:true,invitationLabel:'Fictional',reviewerLabel:'Fictional',state:'draft_in_review',version:1,digest:'1'.repeat(64),approval:null,deliveryReady:false,deliveryRecordedAt:null,actions:{requestChanges:true},history:[{action:'changes_requested',version:1,digest:'1'.repeat(64),note,recordedAt:1766600000000}]};
 const html=ui.renderHandoverReviewPanel(view,{routes:{requestChanges:'/fixture/changes'}});
 assert.ok(html.includes(note),'unchanged note text');
 assert.match(html,/<p class="review-note"><bdi dir="auto">/);
 assert.match(ui.handoverReviewStyles,/\.handover-review \.review-note\{white-space:pre-wrap;overflow-wrap:anywhere\}/);
 assert.match(html,/<textarea name="note" dir="auto"/);
});