import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const dir = fileURLToPath(new URL('./renders/',import.meta.url));
await mkdir(dir,{recursive:true});
const url=(process.env.ORIGIN||'http://localhost:4321')+'/invitations/bengaluru-in-bloom/';
const browser=await chromium.launch({channel:'chrome',args:['--remote-debugging-port=9264']});
try {
 for (const [width,height] of [[320,568],[360,780],[390,844],[768,1024],[1440,900]]) {
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.on('pageerror',error=>console.error(error.message));
  const response=await page.goto(url);
  if(!response.ok())throw new Error((await page.locator('body').innerText()).slice(0,390));
  await page.evaluate(async()=>{
   await document.fonts.ready;
   await Promise.all([...document.images].map(img=>{img.loading='eager';return img.decode()}));
  });
  if(process.env.IMPECCABLE_HOME && [390,1440].includes(width)){
   const result=spawnSync('.agents/skills/impeccable/scripts/impeccable',
     ['detect','--no-config','--json','--cdp','9264','--target',url],{encoding:'utf8',timeout:25000});
   console.log('Audit',result.status,result.stderr?.slice(0,300));
   if(result.stdout)await writeFile(dir+'audit-'+width+'.json',result.stdout);
  }
  const metrics=await page.evaluate(()=>['.bloom-cover','.bloom-copy','.bloom-actions','.bloom-paper','.bloom-letter','.bloom-story','.bloom-programme'].map(selector=>{
   const {top,bottom}=document.querySelector(selector).getBoundingClientRect();
   return [Math.round(top),Math.round(bottom)];
  }));
  console.log(width,JSON.stringify(metrics));
  for(const [label,selector] of Object.entries({gates:'.bloom-cover',dawn:'.bloom-paper',story:'.bloom-story',programme:'#programme',coffee:'.bloom-event:nth-child(2)',ending:'.bloom-finale'})){
   if(!['gates','dawn'].includes(label)&&[360].includes(width))continue;
   await page.locator(selector).evaluate(el=>el.scrollIntoView({behavior:'instant'}));
   await page.screenshot({path:dir+label+'-'+width+'.jpg',quality:90});
  }
  await page.close();
 }
}finally{await browser.close()}
