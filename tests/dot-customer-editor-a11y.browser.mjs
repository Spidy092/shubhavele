import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';


const read = path => readFile(new URL('../'+path,import.meta.url),'utf8');
const [source,base,studio]=await Promise.all(['src/pages/app/index.astro','src/styles/base.css','public/app/studio.css'].map(read));
// Exact source markup, sliced before sharing/publishing. This is an isolated
// dashboard/editor layout fixture, not an authenticated application session.
const start=source.indexOf('<div id="workspace" class="studio-layout" hidden>');
const end=source.indexOf('<section class="studio-card" aria-labelledby="sharing-title">',start);
assert(start>=0 && end>start);
const markup=source.slice(start,end)
  .replace('id="workspace" class="studio-layout" hidden','id="workspace" class="studio-layout"')
  .replace('id="editor" class="studio-editor" aria-labelledby="editor-title" hidden','id="editor" class="studio-editor" aria-labelledby="editor-title"')
  .replace('id="create-submit" disabled','id="create-submit"')
  .replace('data-limit={MAX_CEREMONIES}','data-limit="8"')
  +'</section></div>';
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+base+'\n'+studio+'</style></head><body><main class="studio-wrap studio-main">'+markup+'</main></body></html>';

function declaration(sheet,selector,property){
 const blocks=[...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
 for(const [,list,body] of blocks.reverse()){
  const selectors=list.replace(/\/\*[\s\S]*?\*\//g,'').split(',').map(s=>s.trim());
  if(!selectors.includes(selector))continue;
  const value=body.split(';').map(s=>s.trim()).find(s=>s.startsWith(property+':'));
  if(value)return value.slice(property.length+1).trim();
 }
 return null;
}
function hexLuminance(color){
 assert.match(color,/^#[0-9a-f]{6}$/i);
 return [1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
 .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
}
function staticRatio(a,b){const x=hexLuminance(a),y=hexLuminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const ink=declaration(base,':root','--ink');
const card=declaration(studio,'.studio-card','background');
const textColor=declaration(studio,'.studio-primary:focus-visible','color');
const explicit=declaration(studio,'.studio-primary:focus-visible','outline-color');
assert.equal(declaration(base,':focus-visible','outline'),'2px solid currentColor');
assert.equal(declaration(base,':focus-visible','outline-offset'),'4px');
assert.equal(ink,'#4c1f2e');
assert.equal(card,'#fffaf3');
assert.equal(textColor,'#fffaf3');
assert.match(markup,/studio-button studio-primary[^>]*id="create-submit"/);
assert.match(markup,/studio-button studio-primary[^>]*type="submit">Save changes/);
const measuredContrast=staticRatio(explicit==='var(--ink)'?ink:textColor,card);
console.log('Source-traced primary keyboard-ring contrast: '+measuredContrast.toFixed(2)+':1 (paper card)');
assert(measuredContrast>=3,'Primary keyboard ring must contrast with its surrounding card, not its own button fill');
assert.equal(explicit,'var(--ink)');

if(process.env.CUSTOMER_EDITOR_BROWSER==='1'){
const {chromium}=await import('playwright');
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});
const rgb=hex=>hex.match(/\d+(\.\d+)?/g).slice(0,3).map(Number);
function luminance(color){const [r,g,b]=rgb(color).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b;}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
let failures=[];
try{
 for(const [width,scaled] of [320,360,390,768,1440].map(w=>[w,false]).concat([[320,true]])){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  const outside=[];
  await page.route('**/*',r=>{outside.push(r.request().url());return r.abort();});
  await page.setContent(html);
  if(scaled)await page.addStyleTag({content:'html{font-size:200%}body{font-size:32px}'});
  // Dynamic values are fictional; no auth, server state or private content.
  await page.locator('#invite-list').evaluate(el=>{for(const title of ['Garden celebration','A longer Kannada sample ಕನ್ನಡ ಆಚರಣೆ']){const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.textContent=title;li.appendChild(b);el.appendChild(li);}});
  await page.locator('#template-select').evaluate(el=>{el.innerHTML='<option value="classic-ivory">Classic Ivory</option>'});
  await page.locator('#draft-form [name=title]').fill('Synthetic garden celebration');
  const metrics=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
  if(metrics.scroll>metrics.viewport)failures.push({width,scaled,defect:'horizontal overflow',...metrics});
  for(const sel of ['#create-submit','#draft-form button[type=submit]']){
   const el=page.locator(sel);
   // Keyboard modality before focus; target is ordinary product markup.
   await page.keyboard.press('Tab');
   await el.focus();
   const data=await el.evaluate(e=>{const s=getComputedStyle(e),p=getComputedStyle(e.closest('.studio-card')),r=e.getBoundingClientRect();return {visible:e.matches(':focus-visible'),color:s.outlineColor,style:s.outlineStyle,width:parseFloat(s.outlineWidth),offset:parseFloat(s.outlineOffset),card:p.backgroundColor,height:r.height,button:s.backgroundColor};});
   const ratio=contrast(data.color,data.card);
   console.log(JSON.stringify({width,scaled,selector:sel,ratio,...data}));
   if(!data.visible||data.style==='none'||data.width<2||data.offset<0||ratio<3||data.height<44)failures.push({width,scaled,selector:sel,ratio,...data});
  }
  assert.deepEqual(outside,[]);
  await page.close();
 }
}finally{await browser.close();}
assert.deepEqual(failures,[],'Customer editor layout/focus fixture findings');
}else console.log('Browser fixture not requested; set CUSTOMER_EDITOR_BROWSER=1 to execute the six responsive keyboard checks.');

