import test from 'node:test';
import assert from 'node:assert/strict';
import {projectFinishedBrandPresentation as present} from '../tools/rehearsal/finished-invitation-brand-presentation.mjs';

const fixtureBrand={opt_in:true,display_name:'Fictional Studio',accent_hex:'#284735',logo_url:'fixture:mark-a',contact:'studio@example.invalid'};
const fixtureContact={...fixtureBrand,contact:'new@example.invalid'};
const base={mode:'studio',projectRef:'fictional-project-a',revisionRef:'revision-1',currentBrand:fixtureBrand,
  approvedAppearance:{projectRef:'fictional-project-a',revisionRef:'revision-1',brand:{...fixtureBrand}},
  suppliedPayee:'Fictional platform payee',supportedFinishedExport:true};
const exact='Supplied fictional approval matches this exact displayed revision.';
const stale='Review needed for this displayed revision; this is a draft preview.';

test('direct presentation ignores even a supplied Studio snapshot',()=>{
  const p=present({...base,mode:'direct'});
  assert.equal(p.brand,null);
  assert.equal(p.deliveryPolicy,null);
  assert.match(p.reviewLabel,/no Studio attribution/);
  assert.equal(p.receiptPayee,base.suppliedPayee);
});
test('exact fictional Studio revision retains supplied opt-in brand and truthful display facts',()=>{
  const p=present(base);
  assert.deepEqual(p.brand,fixtureBrand);
  assert.equal(p.state,'static-presentation-only');
  assert.equal(p.reviewLabel,exact);
  assert.equal(p.receiptPayee,base.suppliedPayee);
  assert.match(p.deliveryPolicy,/One purchased Studio project/);
  assert.match(p.rawSourcePolicy,/No resale or distribution/);
  assert.match(p.exportLabel,/No export action here/);
  // No mutation of supplied immutable-by-caller appearance record.
  p.brand.contact='other@example.invalid';
  assert.equal(base.approvedAppearance.brand.contact,fixtureBrand.contact);
  assert.equal(base.currentBrand.contact,fixtureBrand.contact);
});
test('same revision changed contact/logo/accent/name/opt-in cannot reuse supplied appearance label',()=>{
  for(const currentBrand of [fixtureContact,{...fixtureBrand,logo_url:'fixture:mark-b'},
    {...fixtureBrand,accent_hex:'#805931'},{...fixtureBrand,display_name:'Other fictional studio'},
    {...fixtureBrand,opt_in:false}]) assert.equal(present({...base,currentBrand}).reviewLabel,stale);
});
test('new revision, absent appearance, different project or stale revision is still preview',()=>{
  for(const input of [{...base,revisionRef:'revision-2'},{...base,approvedAppearance:null},
    {...base,projectRef:'fictional-project-b'},
    {...base,approvedAppearance:{...base.approvedAppearance,revisionRef:'revision-0'}}]) assert.equal(present(input).reviewLabel,stale);
  const reviewedNew=present({...base,revisionRef:'revision-2',currentBrand:fixtureContact,
    approvedAppearance:{projectRef:base.projectRef,revisionRef:'revision-2',brand:{...fixtureContact}}});
  assert.equal(reviewedNew.reviewLabel,exact);
  assert.equal(reviewedNew.brand.contact,fixtureContact.contact);
});
test('opt-out and absent export support remain explicit, no actual export controls',()=>{
  const optedOut={...fixtureBrand,opt_in:false};
  const p=present({...base,currentBrand:optedOut,supportedFinishedExport:false,
    approvedAppearance:{...base.approvedAppearance,brand:optedOut}});
  assert.equal(p.brand,null);
  assert.equal(p.reviewLabel,exact);
  assert.equal(p.receiptPayee,base.suppliedPayee);
  assert.match(p.exportLabel,/No supported finished export/);
  assert.match(p.rawSourcePolicy,/No resale or distribution/);
});
test('malformed required display data does not invent defaults',()=>{
  for(const input of [{...base,mode:'other'},{...base,projectRef:''},{...base,suppliedPayee:''},{...base,supportedFinishedExport:null},
    {...base,currentBrand:{...fixtureBrand,opt_in:'yes'}},{...base,currentBrand:{...fixtureBrand,accent_hex:'red'}},
    {...base,currentBrand:{opt_in:true}},{...base,currentBrand:{...fixtureBrand,contact:undefined}}]) assert.throws(()=>present(input),TypeError);
});

// Synthetic local-only, motionless display fixture. No external logo URLs are
// ever emitted or fetched. The known test reference resolves to a blank mark
// drawn from explicitly supplied local bytes, not real Studio artwork.
const marks={
  'fixture:mark-a':'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect x="6" y="6" width="52" height="52" rx="6" fill="#284735"/><circle cx="32" cy="32" r="11" fill="#fcf9f4"/></svg>'),
  'fixture:mark-b':'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect x="8" y="8" width="48" height="48" rx="24" fill="#8e4e38"/></svg>'),
};
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
function fixtureHtml(p){
  const mark=p.brand && Object.hasOwn(marks,p.brand.logo_url)?marks[p.brand.logo_url]:null;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <style>*{box-sizing:border-box}body{margin:16px;background:#fcf9f4;color:#22372b;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}main{max-width:680px;margin:auto}section{padding:16px;border:1px solid #78897e;margin-block:16px}img{width:64px;height:64px;max-width:100%;display:block}a{display:inline-flex;align-items:center;min-height:44px;color:#233f34;text-decoration:underline}a:focus-visible{outline:3px solid #8e4e38;outline-offset:3px}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}</style>
  <main><h1>Fictional finished invitation preview</h1><p>Project: ${esc(p.projectRef)} · Revision: ${esc(p.revisionRef)}</p>
  <p role="status">${esc(p.reviewLabel)}</p>
  ${p.brand?`<section aria-label="Optional Studio display"><h2>${esc(p.brand.display_name??'Studio display')}</h2>${mark?`<img src="${esc(mark)}" alt="Fictional supplied Studio mark">`:`${p.brand.logo_url?'Local mark not available in this fixture':''}`}
  ${p.brand.contact?`<p>Studio contact: ${esc(p.brand.contact)}</p>`:''}</section>`:''}
  <section aria-label="Delivery policy"><h2>Delivery policy</h2>${p.deliveryPolicy?`<p>${esc(p.deliveryPolicy)}</p>`:''}<p>${esc(p.rawSourcePolicy)}</p><p>${esc(p.exportLabel)}</p>
  <p>Supplied receipt payee: ${esc(p.receiptPayee)}</p><a href="#summary">Read summary</a></section><p id="summary">Static sample. No delivery, approval or payment action.</p></main></html>`;
}
const executable=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
test('actual static fictional view: direct, opt-in, revised brand and unsupported export at five widths',
 {skip:!executable?'Set PLAYWRIGHT_CHROMIUM_EXECUTABLE for static Chromium fixture':false},async t=>{
  const {chromium}=await import('playwright');
  const browser=await chromium.launch({executablePath:executable,args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({reducedMotion:'reduce',javaScriptEnabled:false});
  const requests=[];await ctx.route('**/*',r=>{requests.push(r.request().url());return r.abort()});
  for(const input of [{...base,mode:'direct'},base,{...base,currentBrand:{...fixtureContact,logo_url:'fixture:mark-b'},supportedFinishedExport:false}]){
    const p=present(input);
    for(const width of [320,360,390,768,1440]){
      const page=await ctx.newPage();
      await page.setViewportSize({width,height:900});
      await page.setContent(fixtureHtml(p));
      assert.equal(await page.getByRole('status').textContent(),p.reviewLabel);
      const region=page.getByRole('region',{name:'Optional Studio display'});
      assert.equal(await region.count(),p.brand?1:0);
      if(p.brand){
        assert.equal(await region.getByRole('heading').textContent(),p.brand.display_name);
        assert.ok(await region.getByText('Studio contact: '+p.brand.contact,{exact:true}).isVisible());
        assert.equal(await region.getByRole('img').evaluate(async img=>{await img.decode();return img.naturalWidth}),64);
      }else{
        assert.equal(await page.getByText(fixtureBrand.display_name,{exact:true}).count(),0);
        assert.equal(await page.getByText('Studio contact: '+fixtureBrand.contact,{exact:true}).count(),0);
      }
      assert.ok(await page.getByText('Supplied receipt payee: '+base.suppliedPayee,{exact:true}).isVisible());
      assert.ok(await page.getByText(p.rawSourcePolicy,{exact:true}).isVisible());
      assert.ok(await page.getByText(p.exportLabel,{exact:true}).isVisible());
      assert.equal(await page.getByRole('button').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      // A fresh document at each width starts its own native Tab order.
      // Do not Shift+Tab from the only link into browser chrome: returning
      // from browser chrome is not part of the fixture's page-focus behavior.
      await page.keyboard.press('Tab');
      const focus=await page.getByRole('link',{name:'Read summary'}).evaluate(el=>({active:el===document.activeElement,outline:getComputedStyle(el).outlineStyle,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,documentFocus:document.hasFocus(),activeTag:document.activeElement?.tagName}));
      assert.ok(focus.active&&focus.outline==='solid'&&focus.width>=44&&focus.height>=44,
        `Native first Tab in ${input.mode} ${p.brand?.logo_url??'unbranded'} at ${width}px: ${JSON.stringify(focus)}`);
      await page.close();
    }
  }
  assert.deepEqual(requests,[]);
 });
