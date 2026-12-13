import { chromium } from 'playwright';
import {join} from 'node:path';
const browser = await chromium.launch({channel:'chrome'});
const dir='design/review/bengaluru-in-bloom/renders';
try {
for(const [w,h] of [[320,568],[390,844],[768,1024],[1440,900],[1366,768],[1920,900],[375,667],[844,390],[430,780]]){
 const page=await browser.newPage({viewport:{width:w,height:h}});
 page.on('pageerror',e=>console.error(e.message));
 await page.goto('http://127.0.0.1:4322/invitations/bengaluru-in-bloom/');
 await page.evaluate(()=>document.fonts.ready);
 const box=await page.evaluate(()=>{
    const area = selector=>document.querySelector(selector).getBoundingClientRect();
    const color=getComputedStyle(document.querySelector('.skip'));
    const image=document.querySelector('.bloom-dusk img');
    const cover=area('.bloom-cover');
    const isNarrow=image.naturalHeight>image.naturalWidth;
    const iw= Math.max(cover.height*image.naturalWidth/image.naturalHeight,cover.width);
    const ih=iw*image.naturalHeight/image.naturalWidth;
    const roof=ih*(isNarrow?.542:.42)+(cover.height-ih)*parseFloat(getComputedStyle(image).objectPosition.split(' ')[1])/100;
    return [cover.height,Math.round(roof-area('.bloom-copy').bottom),Math.round(area('.bloom-actions').bottom),Math.round(area('.bloom-paper .bloom-action').bottom-cover.height),color.color,color.backgroundColor];
 });
 console.log(w,h, JSON.stringify(box));
 if([390,1440].includes(w)){
   await page.locator('[data-bloom-open]').click();
   await page.waitForTimeout(645);
   await page.screenshot({path:join(dir,'lights-'+w+'.jpg'),quality:93});
   await page.waitForTimeout(1500);
   await page.screenshot({path:join(dir,'morning-'+w+'.jpg'),quality:93});
   console.log('after open',w,await page.evaluate(()=>[scrollY,document.activeElement.id]));
   await page.evaluate(()=>window.scrollTo({top:.33*innerHeight,behavior:'instant'}));
   await page.waitForTimeout(100);
   await page.screenshot({path:join(dir,'transition-'+w+'.jpg'),quality:92});
 }
 await page.close();
}
} finally {await browser.close()}
