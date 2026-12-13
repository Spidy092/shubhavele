import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const dir = fileURLToPath(new URL('./renders/', import.meta.url));
await mkdir(dir, {recursive: true});
const url = 'http://127.0.0.1:4322/invitations/bengaluru-in-bloom/';
const browser = await chromium.launch({channel:'chrome', args:['--remote-debugging-port=9264']});
try {
  for (const width of [320,360,390,768,1440]) {
    const height = {320:568,360:780,390:844,768:1024,1440:900}[width];
    const page = await browser.newPage({ viewport: {width,height}, reducedMotion: 'reduce' });
    page.on('pageerror', error => console.error(error));
    await page.goto(url);
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.images].map(img=>{img.loading='eager';return img.decode()}));
    });
    const metrics = await page.evaluate(()=>['.bloom-cover','.bloom-copy','.bloom-actions','.bloom-paper','.bloom-story','.bloom-programme'].map(selector=>{
      const {top,bottom} = document.querySelector(selector).getBoundingClientRect();
      return [Math.round(top),Math.round(bottom)];
    }));
    console.log(width, JSON.stringify(metrics));
    if(process.env.IMPECCABLE_HOME && [390,1440].includes(width)){
      const result = spawnSync('.agents/skills/impeccable/scripts/impeccable',
        ['detect','--no-config','--json','--cdp','9264','--target',url],{encoding:'utf8',timeout:25000});
      console.log('Audit:',result.status,result.stderr?.slice(0,300));
      if(result.stdout)await writeFile(join(dir,`audit-${width}.json`),result.stdout);
    }
    for (const [section,selector] of Object.entries({dusk:'.bloom-cover',paper:'.bloom-paper',story:'.bloom-story',programme:'.bloom-programme'})){
      if (!['dusk','paper'].includes(section) && ![390,1440].includes(width)) continue;
      await page.locator(selector).evaluate(el=>el.scrollIntoView({behavior:'instant'}));
      await page.screenshot({path:join(dir,`${section}-${width}.jpg`), quality:92});
    }
    if(width===390 || width===1440) await page.screenshot({path:join(dir,`full-${width}.jpg`),quality:84,fullPage:true});
    await page.close();
  }
} finally {await browser.close()}
