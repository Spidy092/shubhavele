import {test,expect} from '@playwright/test';

test.use({viewport:{width:390,height:844}});

test('A3-DEF-015 footer wraps at 200% text size',async({page})=>{
  await page.goto('/');
  await page.evaluate(async()=>{
    document.documentElement.style.fontSize='200%';
    await document.fonts.ready;
  });
  const email=page.locator('.site-footer .footer-links a[href^="mailto:"]').first();
  await expect(email).toBeVisible();
  expect(await email.evaluate(el=>el.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('A3-DEF-018 delayed capability check keeps the footer stable',async({page})=>{
  let release!:()=>void;
  const ready=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/auth/capabilities',async route=>{
    await ready;
    await route.fulfill({status:404,json:{error:'not_found'}});
  });
  await page.goto('/app/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#studio-boot')).toBeVisible();
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const top=()=>page.locator('.studio-footer').evaluate(el=>el.getBoundingClientRect().top);
  const before=await top();
  release();
  await expect(page.locator('#studio-boot')).toBeHidden();
  expect(Math.abs(await top()-before)).toBeLessThan(10);
});
