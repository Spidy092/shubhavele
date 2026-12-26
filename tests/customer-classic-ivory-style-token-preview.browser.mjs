import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {renderInvitationHtml,normalizeInvitation} from '../workers/shared/invitations.mjs';
import {CLASSIC_IVORY_STYLE_CONTRACT,resetClassicIvoryStyle,resolveClassicIvoryStyle} from '../workers/shared/classic-ivory-style-contract.mjs';

// Actual existing V1 renderer, only fictional guest text. Native technical
// controls inserted into this inert browser document, not the real editor.
const draft={...normalizeInvitation({templateId:'classic-ivory',title:'Fictional invitation for Ananya and Christopher',celebrants:'Fictional celebrating names',description:'Fictional invitation message for a special gathering.',eventDate:'2028-02-29',eventTime:'11:10',venue:'Fictional event hall',address:'Fictional location',sections:[{id:'note-one',type:'note',enabled:true,title:'Fictional note',text:'Please join us for a celebration.'}]}),_versions:{schema:1,template:1,renderer:1}};
const original=JSON.stringify(draft);
const html=renderInvitationHtml(draft,{preview:true,mediaUrl:()=>{throw Error('Unexpected media resolution')}});
const palettes=['classic','shubhavele-warm'],headings=['classic-serif','existing-system-sans'];
const roles=Object.fromEntries(palettes.flatMap(p=>headings.map(h=>[p+'|'+h,resolveClassicIvoryStyle({contract:CLASSIC_IVORY_STYLE_CONTRACT,palette:p,heading:h})])));
const defaults=resetClassicIvoryStyle(),defaultRoles=resolveClassicIvoryStyle(defaults);
const rgb=hex=>'rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';
const font=s=>s.replace(/[\s"' ]/g,'').toLowerCase();
const luminance=s=>{const c=s.match(/\d+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};

async function fixture(context,width,scale){
 const page=await context.newPage();
 await page.setViewportSize({width,height:900});
 await page.setContent(html);
 await page.evaluate(({scale,roles,defaults})=>{
  const root=document.documentElement;
  root.style.fontSize=scale+'%';
  const panel=document.createElement('section');
  panel.setAttribute('aria-labelledby','technical-style-heading');
  panel.style.cssText='margin:.75rem auto;padding:.75rem;max-width:68rem;background:var(--paper);color:var(--ink);border:2px solid currentColor;overflow-wrap:anywhere';
  const title=document.createElement('p');title.id='technical-style-heading';title.textContent='Technical appearance preview — fictional only';panel.append(title);
  const choices=document.createElement('div');
  choices.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.75rem';
  const select=(id,label,choicesData)=>{
   const wrap=document.createElement('div'),labelNode=document.createElement('label');labelNode.htmlFor=id;labelNode.textContent=label;
   wrap.append(labelNode);
   const input=document.createElement('select');input.id=id;input.style.cssText='display:block;width:100%;min-width:0;max-width:100%;font:inherit;min-height:44px;background:var(--paper);color:var(--ink);border:2px solid currentColor';
   for(const [value,text] of choicesData){const option=document.createElement('option');option.value=value;option.textContent=text;input.append(option)}
   wrap.append(input);choices.append(wrap);return input;
  };
  const palette=select('technical-palette','Palette',[['classic','Classic Ivory'],['shubhavele-warm','Project warm sample']]);
  const heading=select('technical-heading-font','Heading font',[['classic-serif','Classic serif'],['existing-system-sans','System sans']]);
  const button=(text,id)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=text;b.style.cssText='font:inherit;min-height:44px;min-width:0;white-space:normal;background:var(--paper);color:var(--ink);border:2px solid currentColor';choices.append(b);return b};
  const apply=button('Preview appearance','technical-apply'),reset=button('Restore original','technical-reset');
  panel.append(choices);
  const status=document.createElement('p');status.id='technical-status';status.setAttribute('role','status');status.textContent='Original appearance.';panel.append(status);
  document.body.insertBefore(panel,document.getElementById('invitation'));
  const applyChoice=(p,h)=>{
   const value=roles[p+'|'+h];if(!value)return;
   for(const k of ['ground','paper','ink','trim'])root.style.setProperty('--'+k,value[k]);
   // Do not replace --display: actual existing renderer also uses it for
   // non-heading celebrant text. Technical scope is only h1/h2.
   for(const node of document.querySelectorAll('#invitation h1,#invitation h2'))node.style.fontFamily=value.headingFont;
   status.textContent=p===defaults.palette&&h===defaults.heading?'Original appearance.':'Technical preview applied. Nothing saved.';
  };
  apply.addEventListener('click',()=>applyChoice(palette.value,heading.value));
  reset.addEventListener('click',()=>{palette.value=defaults.palette;heading.value=defaults.heading;applyChoice(defaults.palette,defaults.heading)});
 },{scale,roles,defaults});
 return page;
}
async function measured(page){
 return page.evaluate(()=>{
  const root=document.documentElement,style=getComputedStyle(root),cs=el=>getComputedStyle(el);
  const hero=document.querySelector('.hero'),title=document.querySelector('h1'),celebrants=document.querySelector('.celebrants'),notes=document.querySelector('#section-note-one');
  const panel=document.querySelector('#technical-palette');
  return {width:innerWidth,doc:root.scrollWidth,bodyWidth:document.body.scrollWidth,
   role:Object.fromEntries(['ground','paper','ink','trim'].map(k=>[k,style.getPropertyValue('--'+k).trim()])),
   ground:style.backgroundColor,paper:cs(hero).backgroundColor,ink:cs(hero).color,trim:cs(hero).borderTopColor,
   bodyFont:cs(document.body).fontFamily,celebrantsFont:cs(celebrants).fontFamily,headingFont:cs(title).fontFamily,noteFont:cs(notes).fontFamily,
   titleWidth:title.clientWidth,titleScroll:title.scrollWidth,controlWidth:panel.getBoundingClientRect().width,
   controlHeight:panel.getBoundingClientRect().height,controlInk:cs(panel).color,controlBg:cs(panel).backgroundColor,controlBorder:cs(panel).borderTopColor,
   titleText:title.textContent,celebrantsText:celebrants.textContent,noteText:notes.textContent,
   layout:root.dataset.layout,template:root.dataset.template};
 });
}
function verify(m,expected,baseline){
 assert.deepEqual(m.role,Object.fromEntries(['ground','paper','ink','trim'].map(k=>[k,expected[k]])));
 assert.equal(m.ground,rgb(expected.ground));assert.equal(m.paper,rgb(expected.paper));assert.equal(m.ink,rgb(expected.ink));assert.equal(m.trim,rgb(expected.trim));
 assert.equal(font(m.headingFont),font(expected.headingFont));assert.equal(font(m.noteFont),font(expected.headingFont));
 assert.equal(font(m.bodyFont),font(expected.bodyFont));assert.equal(font(m.celebrantsFont),font(baseline.celebrantsFont));
 assert.equal(m.template,'classic-ivory');assert.equal(m.layout,'editorial');
 assert.equal(m.titleText,baseline.titleText);assert.equal(m.celebrantsText,baseline.celebrantsText);assert.equal(m.noteText,baseline.noteText);
 assert.ok(m.doc<=m.width+1&&m.bodyWidth<=m.width+1,JSON.stringify(m));
 assert.ok(m.titleScroll<=m.titleWidth+1,'heading clips');
 assert.ok(m.controlHeight>=44&&m.controlWidth<=m.width);
 assert.ok(ratio(m.ink,m.paper)>=4.5&&ratio(m.ink,m.ground)>=4.5);
 assert.ok(ratio(m.controlInk,m.controlBg)>=4.5&&ratio(m.controlBorder,m.controlBg)>=3);
}
test('actual existing V1 text renders, native technical palette and heading preview applies and restores at responsive widths',{timeout:120000},async t=>{
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE);
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({reducedMotion:'reduce'});t.after(()=>ctx.close());
 const attempted=[],errors=[];await ctx.route('**/*',route=>{attempted.push(route.request().url());return route.abort()});
 const captureDir=process.env.CLASSIC_IVORY_STYLE_CAPTURE_DIR;
 for(const width of [320,390,768,1024,1440])for(const scale of [100,200]){
  const page=await fixture(ctx,width,scale);page.on('pageerror',e=>errors.push(e.message));
  const baseline=await measured(page);verify(baseline,defaultRoles,baseline);
  const palette=page.getByLabel('Palette',{exact:true}),heading=page.getByLabel('Heading font',{exact:true}),apply=page.getByRole('button',{name:'Preview appearance'}),reset=page.getByRole('button',{name:'Restore original'});
  await palette.focus();await palette.press('End');await expect(palette).toHaveValue('shubhavele-warm');
  await palette.press('Tab');await expect(heading).toBeFocused();await heading.press('End');await expect(heading).toHaveValue('existing-system-sans');
  // Selecting controls alone must not modify the visible actual invitation.
  verify(await measured(page),defaultRoles,baseline);
  await heading.press('Tab');await expect(apply).toBeFocused();await apply.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Technical preview applied. Nothing saved.');
  verify(await measured(page),roles['shubhavele-warm|existing-system-sans'],baseline);
  if(captureDir&&((width===320&&scale===200)||(width===1440&&scale===100)))await page.screenshot({path:resolve(captureDir,'warm-'+width+'-'+scale+'.png'),fullPage:true});
  // Independent role selection: palette retained while heading returns.
  if(width===390&&scale===100){
   await heading.focus();await heading.press('Home');await apply.press('Enter');verify(await measured(page),roles['shubhavele-warm|classic-serif'],baseline);
   await palette.focus();await palette.press('Home');await heading.focus();await heading.press('End');await apply.press('Enter');verify(await measured(page),roles['classic|existing-system-sans'],baseline);
  }
  await reset.focus();await reset.press('Enter');await expect(palette).toHaveValue(defaults.palette);await expect(heading).toHaveValue(defaults.heading);
  await expect(page.getByRole('status')).toHaveText('Original appearance.');verify(await measured(page),defaultRoles,baseline);
  if(captureDir&&((width===320&&scale===200)||(width===1440&&scale===100)))await page.screenshot({path:resolve(captureDir,'original-'+width+'-'+scale+'.png'),fullPage:true});
  t.diagnostic('actual '+width+'/'+scale+' unchanged guest text, heading-only appearance, no clipping, reset exact');
  await page.close();
 }
 assert.deepEqual(attempted,[]);assert.deepEqual(errors,[]);
 assert.equal(JSON.stringify(draft),original);assert.equal(renderInvitationHtml(draft,{preview:true}),html);
});
