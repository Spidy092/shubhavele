import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('./baseline/', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const browser = await chromium.launch({channel:'chrome'});
try {
  for (const width of [320,360,390,768,1440]) {
    const page = await browser.newPage({ viewport: {width, height: width<768?844:900}, reducedMotion: 'reduce' });
    await page.route('**/*', async route => {
      const {pathname,hostname}=new URL(route.request().url());
      if(hostname !== 'local.test') return route.abort();
      const asset=join('dist',pathname.endsWith('/')? pathname+'index.html':pathname);
      try {await route.fulfill({body:await readFile(asset),contentType:types[extname(asset)]})} catch {await route.fulfill({status:404})}
    });
    for(const id of ['mallige-morning','deepa-muhurtham']){
      await page.goto('http://local.test/invitations/'+id+'/');
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:join(dir,id+'-'+width+'.jpg'),quality:82});
    }
    await page.close();
  }
}finally{await browser.close()}
