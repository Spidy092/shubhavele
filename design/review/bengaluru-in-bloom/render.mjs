import { chromium } from 'playwright';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = fileURLToPath(new URL('./', import.meta.url));
const sample = JSON.parse(await readFile(join(dir,'sample.json'),'utf8'));
const [first,second]=sample.title.split(' & ');
const date = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(sample.date));
const html = await readFile(join(dir,'study.html'),'utf8');
const mobile = await access(join(dir,'../../../src/templates/bengaluru-in-bloom/assets/portrait.webp')).then(()=>true,()=>false);
const browser = await chromium.launch({channel:'chrome'});
try{
  for(const width of [320,360,390,768,1440]){
    const height = {320:568,360:780,390:844,768:1024,1440:900}[width];
    const page = await browser.newPage({viewport:{width,height}});
    await page.goto(pathToFileURL(join(dir,'study.html')).href);
    for(const direction of ['dusk','paper']){
      const source=html.replaceAll('DIRECTION',direction)
        .replace('HEADLINE', sample.scene)
        .replace('FIRST',first).replace('SECOND',second)
        .replace('DAY',date).replace('CITY',sample.city)
        .replace('src="dusk.webp"',width<761 && mobile?'src="portrait.webp"':'src="dusk.webp"');
      await page.setContent(source.replace('class="art" src="','class="art" src="../../../src/templates/bengaluru-in-bloom/assets/'));
      await page.evaluate(async()=>{await document.fonts.ready;await document.images[0].decode()});
      console.log(direction,width,await page.evaluate(()=>['.copy','.actions'].map(x=>{const r=document.querySelector(x).getBoundingClientRect();return [r.top,r.bottom].map(Math.round)})));
      await page.screenshot({path:join(dir,direction+'-'+width+'.jpg'),quality:93});
    }
    await page.close();
  }
}finally{await browser.close()}
