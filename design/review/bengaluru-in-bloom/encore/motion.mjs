import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome'});
const dir=fileURLToPath(new URL('./renders/',import.meta.url));
const origin=process.env.ORIGIN||'http://127.0.0.1:4322';
const url=origin+'/invitations/bengaluru-in-bloom/';
await mkdir(dir,{recursive:true});
try {
 for(const [width,height] of [[320,568],[390,844],[768,1024],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height}});
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(url);
  await page.evaluate(()=>document.fonts.ready);
  const shot=(label)=>page.screenshot({path:dir+label+'-'+width+'.jpg',quality:90});
  const state=()=>page.evaluate(()=>{const rect=document.querySelector('.bloom-dawn').getBoundingClientRect();const style=document.querySelector('.bloom-arrival').style;
   return [window.scrollY,Math.floor(rect.top),...['--swing','--daylight','--invitation'].map(k=>Number(style.getPropertyValue(k)).toFixed(2)),document.activeElement.id];
  });
  if([390,1440].includes(width)){
   await page.waitForTimeout(1400);
   await page.locator('[data-bloom-open]').click();
   const start=Date.now();
   for(const [label,t] of Object.entries({turn:275,swing:680,morning:1100,letter:1460,open:2220})){
    await page.waitForTimeout(Math.max(0,t-Date.now()+start));
    console.log(width,label,await state());
    await shot(label);
   }
  }
  for(const [name,fraction] of Object.entries({reverse:.55,unlatch:.33,settled:1})){
   await page.evaluate(top=>scrollTo({top,behavior:'instant'}),height*fraction);
   await page.waitForTimeout(160);
   console.log(width,name,await state());
   await shot(name);
  }
  await page.close();
 }
}finally{await browser.close()}
