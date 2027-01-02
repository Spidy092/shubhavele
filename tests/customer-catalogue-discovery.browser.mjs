import test from 'node:test';
import {chromium,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';

const root=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
const origin='http://localhost:19732';
for(const width of [320,1440])test('Catalogue search combines demo language, artwork and occasion at '+width,async t=>{
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  const file=resolve(root,url.pathname==='/'?'index.html':'.'+url.pathname);
  if(url.origin!==origin||!file.startsWith(root+sep))return route.abort();
  try{
   const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp'}[extname(file)];
   return route.fulfill({contentType,body:await readFile(file)});
  }catch{return route.abort();}
 });
 page.setDefaultTimeout(5000);
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 const language=page.getByRole('combobox',{name:'Demo language'});
 const query=page.getByLabel('Design or artwork',{exact:true});
 const cards=page.locator('#demo-cards article:visible');
 await expect(cards).toHaveCount(29);
 await language.selectOption('kn');
 await expect(cards).toHaveCount(10);
 await expect(page.locator('#demo-cards article:not([data-languages~="kn"]):visible')).toHaveCount(0);
 await language.selectOption('en');
 await query.fill('NAADU train');
 await expect(cards).toHaveCount(1);
 await expect(cards).toContainText('Naadu');
 await page.locator('button[data-filter="birthday"]').click();
 await expect(cards).toHaveCount(0);
 await page.locator('[data-catalogue-reset]').click();
 await expect(query).toHaveValue('');
 await expect(language).toHaveValue('');
 await expect(cards).toHaveCount(29);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
