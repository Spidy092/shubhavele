import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const before=process.argv.includes('--before');
const widths=process.argv.slice(2).map(Number).filter(Number.isFinite);
const dir=fileURLToPath(new URL(before?'./before/':'./renders/',import.meta.url));
const url=(process.env.ORIGIN||'http://localhost:4321')+'/invitations/bengaluru-in-bloom/';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--remote-debugging-port=9264']});
try {
 for(const [width,height] of [[320,568],[360,780],[390,844],[768,1024],[1440,900],[1920,963]]){
  if(widths.length && !widths.includes(width)) continue;
  const page=await browser.newPage({viewport:{width,height}});
  page.on('pageerror',e=>console.error(e.message));
  const response=await page.goto(url);
  if(!response.ok())throw new Error(response.status()+' '+url);
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(img=>{img.loading='eager';return img.decode()}));
  });
  async function shot(label, selector, offset=0, pause=260) {
   await page.locator(selector).evaluate((el,by)=>{
     const y=el.id==='details' ? document.querySelector('.bloom-cover').offsetHeight : window.scrollY+el.getBoundingClientRect().top;
     window.scrollTo({top:y+by,behavior:'instant'});
   },offset);
   await page.waitForTimeout(pause);
   await page.screenshot({path:dir+label+'-'+width+'.jpg',quality:87});
  }
  await shot('join','#details',Math.floor(height*.37));
  if(!before){
    if([320,390,1440,1920].includes(width)){
      await shot('walk','#details',Math.floor(height*.72));
      await shot('letter','#details');
      await shot('bench','.bloom-story',0,950);
    }
    await shot('album','.bloom-album',0,1100);
    if(process.env.IMPECCABLE_HOME && [390,1440].includes(width)){
      const result=spawnSync('.agents/skills/impeccable/scripts/impeccable',
        ['detect','--no-config','--json','--cdp','9264','--target',url],{encoding:'utf8',timeout:25000});
      if(![0,2].includes(result.status)||!result.stdout)throw result.error || new Error(result.stderr||'Missing audit');
      console.log('Audit',width,JSON.parse(result.stdout).length,'findings');
      await writeFile(dir+'audit-'+width+'.json',result.stdout);
    }
  }
  console.log(width,await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelectorAll('input[type=file]').length]));
  await page.close();
 }
}finally{await browser.close()}
