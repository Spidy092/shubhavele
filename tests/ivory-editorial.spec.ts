import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const diff = (a:string,b:string) => Number(execFileSync('python3',['-c','from PIL import Image, ImageChops\nimport sys\na=Image.open(sys.argv[1]).convert("RGB"); b=Image.open(sys.argv[2]).convert("RGB"); d=ImageChops.difference(a,b); print(sum(1 for p in d.getdata() if max(p)>15)/(a.width*a.height))',a,b],{encoding:'utf8'}).trim());
test('cover, index, drag and ambient movement', async ({page}) => {
 test.setTimeout(60000); const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.setViewportSize({width:390,height:844}); await page.goto('/invitations/ivory-editorial/');
 const leaf=page.locator('[data-leaf]'); const states:string[]=[]; for(let i=0;i<4;i++){if(i) await page.waitForTimeout(5000); states.push(await leaf.evaluate(e=>getComputedStyle(e).transform));} console.log('cover transforms 0/5/10/15:',states); expect(states[0]).not.toBe(states[3]);
 await expect(page.locator('.iv-mono')).toBeInViewport(); await expect(page.locator('.iv-count')).toBeInViewport(); const sec=await page.locator('[data-iv-cd-secs]').textContent(); await page.waitForTimeout(1100); expect(await page.locator('[data-iv-cd-secs]').textContent()).not.toBe(sec);
 await expect(page.locator('[data-event-date]')).toContainText('Sunday, 7 March 2027, 5:00 PM IST'); await expect(page.locator('.iv-events')).toContainText('Sat, 6 Mar 2027'); await expect(page.locator('.iv-events')).toContainText('Sun, 7 Mar 2027');
 const ticker=page.locator('[data-ticker]'); const x=await ticker.evaluate(e=>getComputedStyle(e).transform); await page.waitForTimeout(500); expect(await ticker.evaluate(e=>getComputedStyle(e).transform)).not.toBe(x);
 const dir=mkdtempSync(join(tmpdir(),'ivory-')); try { await page.screenshot({path:join(dir,'a.png')}); await page.waitForTimeout(2000); await page.screenshot({path:join(dir,'b.png')}); const regions = await page.locator('[data-ink], [data-ticker]').evaluateAll(els => els.map(el => { const r=el.getBoundingClientRect(); return { name:el.hasAttribute('data-ink') ? 'ink canvas' : 'ticker', x:Math.max(0,Math.floor(r.left)), y:Math.max(0,Math.floor(r.top)), right:Math.min(innerWidth,Math.ceil(r.right)), bottom:Math.min(innerHeight,Math.ceil(r.bottom)), width:r.width, height:r.height }; })); for (const region of regions) { expect(region.width * region.height).toBeGreaterThan(0); if(region.right>region.x && region.bottom>region.y) { const fraction=Number(execFileSync('python3',['-c','from PIL import Image,ImageChops\nimport sys\na=Image.open(sys.argv[1]).convert("RGB");b=Image.open(sys.argv[2]).convert("RGB");box=tuple(map(int,sys.argv[3:]));d=ImageChops.difference(a.crop(box),b.crop(box));print(sum(1 for p in d.getdata() if max(p)>15)/(d.width*d.height))',join(dir,'a.png'),join(dir,'b.png'),String(region.x),String(region.y),String(region.right),String(region.bottom)],{encoding:'utf8'}).trim()); console.log(`${region.name} region change: ${(fraction*100).toFixed(3)}%`); } } const ambient=diff(join(dir,'a.png'),join(dir,'b.png')); console.log(`Ivory ambient pixel change: ${(ambient*100).toFixed(3)}%`); expect(ambient).toBeGreaterThan(.01);
 const corner=page.locator('[data-page]'); const box=(await corner.boundingBox())!; expect(box.width*box.height).toBeGreaterThan(0); await page.screenshot({path:join(dir,'c.png')}); await page.mouse.move(box.x+box.width*.9,box.y+box.height*.8); await page.mouse.down(); await page.mouse.move(box.x-box.width,box.y+box.height*.8,{steps:10}); await page.mouse.up(); await page.screenshot({path:join(dir,'d.png')}); const drag=diff(join(dir,'c.png'),join(dir,'d.png')); console.log(`Ivory drag pixel change: ${(drag*100).toFixed(3)}%`); expect(drag).toBeGreaterThan(.005);
 } finally {rmSync(dir,{recursive:true,force:true});} await page.locator('.iv-index a[href="#couple"]').click(); await expect(page).toHaveURL(/#couple/); expect(errors).toEqual([]);
});
test('responsive captures and no overflow', async ({page})=>{for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:800});await page.goto('/invitations/ivory-editorial/');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();if(width!==320)await page.screenshot({path:`design/review/ivory-editorial-${width}.png`,fullPage:true});}});

test('index navigates to every section and scroll turns the page', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/invitations/ivory-editorial/');
  const corner = page.locator('[data-page]');
  const before = await corner.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--turn'));
  await page.evaluate(() => window.scrollTo(0, 500));
  await page.waitForTimeout(300);
  const after = await corner.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--turn'));
  expect(before).toBe('');
  expect(after).not.toBe('');
  expect(after).toContain('deg');
  for (const href of ['#details', '#couple', '#dress']) {
    await page.locator(`.iv-index a[href="${href}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator(href)).toBeInViewport();
  }
});

test('keeps both full names legible within three lines at phone widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 820 });
    await page.goto('/invitations/ivory-editorial/');
    const title = page.locator('#iv-title');
    await expect(title).toHaveText(/Aryan Khanna\s*&\s*Myra Kapoor/);
    const dimensions = await title.evaluate((node) => ({
      height: node.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(node).lineHeight),
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    expect(dimensions.height).toBeLessThanOrEqual(dimensions.lineHeight * 3 + 1);
    expect(dimensions.overflow).toBe(false);
  }
});
