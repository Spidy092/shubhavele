import { chromium } from 'playwright';
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try{
 for(const [width,height] of [[320,568],[360,780],[390,844],[768,1024],[1440,900]]){
  const p=await browser.newPage({viewport:{width,height}});
  for(const mode of ['gates','book']){
   await p.goto(new URL('card.html?'+mode,import.meta.url).href);
   await p.waitForSelector('.medal',{state:'attached'});
   await p.evaluate(async()=>await document.fonts.ready);
   const shot=async label=>p.screenshot({path:new URL(label+'-'+width+'.jpg',import.meta.url).pathname,quality:90});
   await shot(mode);
   if(mode==='gates') {
    await p.evaluate(()=>{document.querySelector('main').classList.add('inside');document.getAnimations().forEach(anim=>anim.finish())});
    await shot('dawn')
   }
  }
  await p.close()
 }
}finally{await browser.close()}
