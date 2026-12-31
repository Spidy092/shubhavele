import { test, expect, type Page } from '@playwright/test';
const ids = ['emerald-arch','mysuru-royal','mallige-morning'];
async function fallback(page: Page) {
  const group=page.locator('[data-mood-controls]');
  const cards=page.locator('.invite-grid article[data-category]');
  await expect(cards).toHaveCount(29);
  for (const id of ids) await expect(cards.locator(`a.invite-link[href="/invitations/${id}/"]`)).toBeVisible();
  await expect(page.locator('[data-mood-preview]')).toHaveAttribute('href','/invitations/emerald-arch/');
  await expect(page.locator('[data-mood-cta]')).toHaveText('Open Emerald Arch demo');
  await expect(group).toBeHidden();
  await expect(group.getByRole('button')).toHaveCount(0);
}
for (const mode of ['scriptless','missing module'] as const) {
 test(`wedding mood keeps honest static discovery, ${mode}`, async ({ browser, baseURL }) => {
   const context=await browser.newContext({baseURL,javaScriptEnabled:mode!=='scriptless',serviceWorkers:'block',viewport:{width:390,height:844},reducedMotion:'reduce'});
   try {
     const origin=new URL(baseURL!).origin;
     const page=await context.newPage();let faults=0;
     const html=await (await context.request.get('/')).text();
     const scripts=[...html.matchAll(/<script\b[^>]*\bsrc="([^"\s]+)"[^>]*>/g)].map(m=>m[1]).filter(p=>/^\/_astro\/[A-Za-z0-9._-]+\.js$/.test(p));
     const matched:string[]=[];
     for(const p of scripts){const response=await context.request.get(p);if((await response.text()).includes('[data-mood-controls]'))matched.push(p);}
     expect(matched).toHaveLength(1);
     await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();if(mode==='missing module'&&u.pathname===matched[0]){faults++;return route.abort();}return route.continue();});
     await page.goto('/',{waitUntil:'load'});
     expect(faults).toBe(mode==='missing module'?1:0);
     await fallback(page);
   } finally {await context.close();}
 });
}
test('enhanced wedding mood selector switches ordinary existing destinations', async ({page,baseURL})=>{
 const origin=new URL(baseURL!).origin;
 await page.context().route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto('/');
 const group=page.locator('[data-mood-controls]');await expect(group).toBeVisible();
 for (const id of ['mysuru-royal','mallige-morning','emerald-arch']) {
  const button=group.locator(`[data-mood="${id}"]`);await button.focus();await button.press('Enter');
  await expect(button).toHaveAttribute('aria-pressed','true');await expect(page.locator('[data-mood-preview]')).toHaveAttribute('href',`/invitations/${id}/`);
 }
});
