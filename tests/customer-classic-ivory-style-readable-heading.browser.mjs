import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';
import {CLASSIC_IVORY_STYLE_CONTRACT,resetClassicIvoryStyle,resolveClassicIvoryStyle} from '../workers/shared/classic-ivory-style-contract.mjs';

// Technical future appearance candidate only, not a new product style/pin.
// Keep full user text and ordinary boundaries, emergency wrapping unchanged.
// Relative narrow sizes double with root text scaling; desktop untouched.
const narrowCSS='@media(max-width:360px){#invitation h1{font-size:1.25rem}#invitation h2{font-size:1.125rem}}@media(min-width:361px) and (max-width:480px){#invitation h1{font-size:1.5rem}#invitation h2{font-size:1.25rem}}';
const originalTitle='Fictional invitation for Ananya and Christopher';
const mixedTitle='ಕಲ್ಪಿತ ಆಹ್ವಾನ नमूना निमंत्रण Fictional UnbrokenExampleTokenForEmergencyWrapping';
const defaults=resetClassicIvoryStyle();
const values=Object.fromEntries(['classic','shubhavele-warm'].flatMap(p=>['classic-serif','existing-system-sans'].map(h=>[p+'|'+h,resolveClassicIvoryStyle({contract:CLASSIC_IVORY_STYLE_CONTRACT,palette:p,heading:h})])));
const digest=d=>JSON.stringify(d);
function source(title){return {...normalizeInvitation({templateId:'classic-ivory',title,celebrants:'Fictional celebrating names',description:'Fictional text for testing only.',eventDate:'2028-02-29',eventTime:'11:10',venue:'Fictional venue',sections:[{id:'note-one',type:'note',title:'Fictional note',text:'Fictional details.'}]}),_versions:{schema:1,template:1,renderer:1}};}
async function fixture(ctx,width,scale,title){
 const d=source(title),html=renderInvitationHtml(d,{preview:true,mediaUrl:()=>{throw Error('Unexpected media')}});
 const page=await ctx.newPage();await page.setViewportSize({width,height:900});await page.setContent(html);
 await page.evaluate(({scale,values,defaults})=>{
  const root=document.documentElement;root.style.fontSize=scale+'%';
  const panel=document.createElement('section');panel.id='technical-panel';panel.style.cssText='margin:.75rem auto;padding:.75rem;max-width:68rem;background:var(--paper);color:var(--ink);border:2px solid currentColor;overflow-wrap:anywhere';
  const title=document.createElement('p');title.textContent='Technical appearance preview — fictional only';panel.append(title);
  function group(legend,name,options){
   const set=document.createElement('fieldset');set.style.cssText='min-width:0;margin:.5rem 0;padding:.6rem;border:2px solid currentColor';
   const title=document.createElement('legend');title.textContent=legend;set.append(title);
   for(const [value,short,description] of options){
    const wrap=document.createElement('div');wrap.style.cssText='display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:.35rem;padding:.35rem 0';
    const input=document.createElement('input');input.type='radio';input.name=name;input.id=name+'-'+value;input.value=value;input.checked=value===defaults[name];input.style.cssText='margin:.25em 0;accent-color:var(--ink)';
    const label=document.createElement('label');label.htmlFor=input.id;label.style.cssText='min-height:44px;min-width:0;display:block;overflow-wrap:anywhere';
    const strong=document.createElement('strong');strong.textContent=short;label.append(strong,document.createTextNode(' — '+description));
    wrap.append(input,label);set.append(wrap);
   }panel.append(set);
  }
  group('Palette','palette',[['classic','Classic','Original Classic Ivory'],['shubhavele-warm','Warm','Project warm sample']]);
  group('Heading font','heading',[['classic-serif','Serif','Original heading stack'],['existing-system-sans','Sans','Existing system stack']]);
  const actions=document.createElement('div');actions.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.5rem';
  function button(text){const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText='min-height:44px;font:inherit;white-space:normal;background:var(--paper);color:var(--ink);border:2px solid currentColor';actions.append(b);return b}
  const apply=button('Preview appearance'),reset=button('Restore original');panel.append(actions);
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Original appearance.';panel.append(status);
  document.body.insertBefore(panel,document.getElementById('invitation'));
  function appearance(p,h){const r=values[p+'|'+h];if(!r)return;for(const key of ['ground','paper','ink','trim'])root.style.setProperty('--'+key,r[key]);for(const n of document.querySelectorAll('#invitation h1,#invitation h2'))n.style.fontFamily=r.headingFont;status.textContent=p===defaults.palette&&h===defaults.heading?'Original appearance.':'Technical appearance preview; nothing saved.'}
  apply.addEventListener('click',()=>appearance(panel.querySelector('[name=palette]:checked').value,panel.querySelector('[name=heading]:checked').value));
  reset.addEventListener('click',()=>{panel.querySelector('[name=palette][value=classic]').checked=true;panel.querySelector('[name=heading][value=classic-serif]').checked=true;appearance(defaults.palette,defaults.heading)});
 },{scale,values,defaults});
 return {page,d,html};
}
async function metrics(page){
 return page.evaluate(()=>{
  const h=document.querySelector('h1'),h2=document.querySelector('#event-details'),hero=document.querySelector('.hero'),cel=document.querySelector('.celebrants'),root=document.documentElement,cs=n=>getComputedStyle(n),style=cs(h),n=h.firstChild;
  const words=[];
  for(const match of n.textContent.matchAll(/\S+/gu)){
   const measurement=document.createElement('span');measurement.textContent=match[0];measurement.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;display:inline-block;left:0;top:0;';
   for(const key of ['fontFamily','fontSize','fontWeight','fontStyle','letterSpacing','wordSpacing','fontKerning'])measurement.style[key]=style[key];
   document.body.append(measurement);const natural=measurement.getBoundingClientRect().width;measurement.remove();
   const r=document.createRange();r.setStart(n,match.index);r.setEnd(n,match.index+match[0].length);
   words.push({word:match[0],natural,lines:new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size});
  }
  const labels=[...document.querySelectorAll('#technical-panel label')].map(l=>({w:l.clientWidth,scroll:l.scrollWidth,height:l.getBoundingClientRect().height}));
  return {width:innerWidth,doc:root.scrollWidth,title:h.textContent,h1Size:parseFloat(style.fontSize),h2Size:parseFloat(cs(h2).fontSize),h1Width:h.clientWidth,h1Scroll:h.scrollWidth,heroWidth:hero.clientWidth,heroHeight:hero.clientHeight,bodySize:cs(document.body).fontSize,bodyFont:cs(document.body).fontFamily,celebrantFont:cs(cel).fontFamily,celebrantSize:cs(cel).fontSize,celebrantText:cel.textContent,headingFont:style.fontFamily,words,labels};
 });
}
test('future narrow text-relative heading and wrapping radio choices keep exact existing desktop and readable fictional words',{timeout:120000},async t=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const ctx=await browser.newContext({reducedMotion:'reduce'});t.after(()=>ctx.close());
 const requests=[],errors=[];await ctx.route('**/*',r=>{requests.push(r.request().url());return r.abort()});
 const output=process.env.CLASSIC_IVORY_READABLE_CAPTURE_DIR;
 const scaled=new Map();let baselineBreaks=0,candidateBreaks=0;
 for(const width of [320,390,768,1440])for(const scale of [100,200]){
  const {page,d,html}=await fixture(ctx,width,scale,originalTitle);const raw=digest(d);page.on('pageerror',e=>errors.push(e.message));
  const classic=page.getByRole('radio',{name:/^Classic/}),warm=page.getByRole('radio',{name:/^Warm/}),serif=page.getByRole('radio',{name:/^Serif/}),sans=page.getByRole('radio',{name:/^Sans/});
  const apply=page.getByRole('button',{name:'Preview appearance'}),restore=page.getByRole('button',{name:'Restore original'});
  await classic.focus();await classic.press('ArrowRight');await expect(warm).toBeChecked();
  await serif.focus();await serif.press('ArrowRight');await expect(sans).toBeChecked();
  const defaultState=await metrics(page);await apply.focus();await apply.press('Enter');await expect(page.getByRole('status')).toHaveText('Technical appearance preview; nothing saved.');
  const before=await metrics(page);assert.notEqual(before.headingFont,defaultState.headingFont);
  // The old renderer is tested first; only the following inert style is new.
  await page.addStyleTag({content:narrowCSS});const after=await metrics(page);
  assert.equal(after.title,originalTitle);assert.equal(after.celebrantText,before.celebrantText);
  for(const k of ['bodySize','bodyFont','celebrantFont','celebrantSize','headingFont','heroWidth'])assert.equal(after[k],before[k],k);
  assert.ok(after.doc<=width+1&&after.h1Scroll<=after.h1Width+1);
  for(const label of after.labels)assert.ok(label.scroll<=label.w+1&&label.height>=44,JSON.stringify(label));
  if(width<=480){
   for(const w of after.words.filter(w=>w.natural<=after.h1Width-1))assert.equal(w.lines,1,JSON.stringify(w));
   if(scale===200){baselineBreaks+=before.words.filter(w=>w.lines>1).length;candidateBreaks+=after.words.filter(w=>w.lines>1).length;}
   scaled.set(width+'/'+scale,[after.h1Size,after.h2Size]);
  }else{
   assert.equal(after.h1Size,before.h1Size);assert.equal(after.h2Size,before.h2Size);assert.equal(after.heroHeight,before.heroHeight);
   assert.deepEqual(after.words,before.words);
  }
  if(output&&width===320&&scale===200)await page.screenshot({path:resolve(output,'candidate-320-200.png'),fullPage:true});
  await restore.focus();await restore.press('Enter');await expect(classic).toBeChecked();await expect(serif).toBeChecked();await expect(page.getByRole('status')).toHaveText('Original appearance.');
  const reset=await metrics(page);assert.equal(reset.title,originalTitle);assert.equal(reset.headingFont,defaultState.headingFont);
  assert.equal(digest(d),raw);assert.equal(renderInvitationHtml(d,{preview:true}),html);
  t.diagnostic('actual '+width+'/'+scale+' baseline split '+before.words.filter(w=>w.lines>1).length+' candidate split '+after.words.filter(w=>w.lines>1).length+' heading '+before.h1Size+'→'+after.h1Size);
  await page.close();
 }
 for(const width of [320,390])assert.deepEqual(scaled.get(width+'/200'),scaled.get(width+'/100').map(x=>x*2));
 assert.ok(baselineBreaks>0&&candidateBreaks<baselineBreaks,'candidate must improve ordinary word wraps at enlarged widths');
 // Mixed-script text is supplied explicitly as fictional text; no language,
 // translation, font/glyph coverage or linguistic approval is inferred.
 const {page}=await fixture(ctx,320,200,mixedTitle);page.on('pageerror',e=>errors.push(e.message));await page.addStyleTag({content:narrowCSS});
 const mixed=await metrics(page);assert.equal(mixed.title,mixedTitle);assert.ok(mixed.doc<=320+1&&mixed.h1Scroll<=mixed.h1Width+1);
 const emergency=mixed.words.find(w=>w.word.startsWith('UnbrokenExample'));assert.ok(emergency.natural>mixed.h1Width&&emergency.lines>1);
 for(const w of mixed.words.filter(w=>w.natural<=mixed.h1Width-1))assert.equal(w.lines,1,JSON.stringify(w));
 if(output)await page.screenshot({path:resolve(output,'mixed-candidate-320-200.png'),fullPage:true});
 await page.close();assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
});
