import { chromium, expect, test, type Page } from '@playwright/test';

const origin = 'http://127.0.0.1:4322';
const stage = process.env.CUSTOMER_CAPTURE;
const owner = { id: 'sample-account', email: 'tara@example.invalid', emailVerified: true };
const order = {
  orderId: 'shv_00000000000000000000000000000001', template: 'mysuru-royal', amountPaisa: 49900,
  currency: 'INR', status: 'paid', days: 90, hosting: 'live',
  createdAt: Date.UTC(2026, 10, 30), hostingEndsAt: Date.UTC(2027, 1, 28)
};
async function fixture(page: Page, enabled = true, verified = true) {
  const attempts: string[] = [];
  const orders: string[] = [];
  const user = { ...owner, emailVerified: verified };
  const routes: Record<string, unknown> = {
    '/api/auth/get-session': { user },
    '/api/auth/capabilities': { password: true, google: false },
    '/api/templates': { templates: [], testSubscriptionsEnabled: enabled },
    '/api/invitations': { ownerId: user.id, invitations: [], pageCursor: null, nextCursor: null },
    '/api/subscription': { state: 'active', until: Date.UTC(2027, 2, 14), periodEndsAt: Date.UTC(2027, 1, 14) }
  };
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.method() === 'POST' && url.pathname === '/api/invitations/claim-local') {
      const body = req.postDataJSON();
      expect(body.expectedOwnerId).toBe(owner.id);
      expect(body.draft.title).toBe('Our wedding');
      attempts.push(body.localDraftId);
      if (attempts.length === 1) return route.abort();
      return route.fulfill({ json: { templateId: 'naadu', version: 1, id: '21000000-0000-4000-8000-000000000002' } });
    }
    if (req.method() !== 'GET') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname === '/api/account/orders') {
      orders.push(url.search);
      return route.fulfill({ json: url.search === '?page=0' ? { orders: [order,
        { ...order, orderId: 'sample-pending', template: 'naadu', status: 'paid_pending', hosting: null, hostingEndsAt: null }
      ], more: true } : { orders: [{ ...order, orderId: 'older-sample', hosting: 'expired', hostingEndsAt: Date.UTC(2026, 3, 1) }], more: false } });
    }
    if (url.pathname in routes) return route.fulfill({ json: routes[url.pathname] });
    return route.fulfill({ status: 404, json: {} });
  });
  return { attempts, orders };
}
async function capture(page: Page, selector: string, file: string) {
  if (stage !== 'before' && stage !== 'after') return;
  await page.evaluate(() => document.fonts.ready);
  await page.locator(selector).screenshot({ path: '../continuity/' + stage + '-' + file + '.png', animations: 'disabled' });
}
test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'Asia/Kolkata' });
for (const width of [320,360,390,768,1440]) {
  test('Account history and return at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { orders } = await fixture(page);
    await page.goto('/app/');
    await page.locator('#show-account').press('Enter');
    await expect(page.locator('#account-email')).toHaveText(owner.email);
    await expect(page.locator('#subscription-status')).toContainText(/extension/i);
    await page.locator('#orders-load').press('Enter');
    const rows = page.locator('#account-orders li');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('499');
    await expect(rows.first()).toContainText(order.orderId);
    await expect(rows.last()).not.toContainText('live');
    if (stage !== 'before') {
      await expect(rows.last()).toContainText('Confirmation pending');
      await expect(rows.last()).not.toContainText('purchased');
    }
    await capture(page, '#account', 'orders-' + width);
    for (const scale of [100,200]) {
      await page.evaluate(n => document.documentElement.style.fontSize = n + '%', scale);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.locator('#orders-next').press('Enter');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('older-sample');
    await page.locator('#orders-back').press('Enter');
    await expect(rows).toHaveCount(2);
    expect(orders).toEqual(['?page=0','?page=1','?page=0']);
    await page.locator('#account summary').press('Enter');
    await expect(page.locator('#password-change')).toBeVisible();
    await page.locator('[data-action=close-account]').press('Enter');
    await expect(page.locator('#show-account')).toBeFocused();
    await expect(rows).toHaveCount(0);
  });
}
test('Local save retries with the same identity and request', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  const { attempts } = await fixture(page);
  await page.goto('/app/?template=naadu');
  const claim = page.locator('#guest-claim');
  await expect(claim).toBeVisible();
  await page.locator('#guest-title').fill('Our wedding');
  await expect(claim).toBeEnabled();
  await claim.press('Enter');
  await expect(page.locator('#guest-error')).toBeVisible();
  await expect(page.locator('#guest-title')).toHaveValue('Our wedding');
  await capture(page, '.guest-resume','pending');
  await claim.press('Enter');
  await expect(page.locator('#guest-saved-link')).toBeFocused();
  await expect(page.locator('#guest-saved-link')).toHaveAttribute('href','/app/?invitation=21000000-0000-4000-8000-000000000002');
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toBeTruthy();
  expect(attempts[0]).toBe(attempts[1]);
  await capture(page,'.guest-resume','saved');
});
for (const [enabled,verified] of [[false,true],[true,false]]) {
  test('History stays gated for capability ' + enabled + ' and verification ' + verified, async ({page})=>{
    const { orders }=await fixture(page,enabled,verified);
    await page.goto('/app/');
    await page.locator('#show-account').press('Enter');
    await expect(page.locator('#account')).toBeVisible();
    await expect(page.locator('#order-history')).toBeHidden();
    await expect(page.locator('#subscription-status')).toBeHidden();
    expect(orders).toHaveLength(0);
  });
}

test('Retry stays on the failed page and closing clears password fields', async ({page})=>{
  await fixture(page);
  await page.route('**/api/account/orders?page=1',route=>route.abort(),{times:1});
  await page.goto('/app/');
  await page.locator('#show-account').press('Enter');
  await page.locator('#orders-load').press('Enter');
  await page.locator('#orders-next').press('Enter');
  await expect(page.locator('#orders-message')).toContainText('load page 2');
  await expect(page.locator('#orders-message')).toBeFocused();
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#account-orders')).toContainText('older-sample');
  await page.locator('#account summary').press('Enter');
  const field=page.locator('#password-change [name=currentPassword]');
  await field.fill('local test value');
  await page.locator('[data-action=close-account]').press('Enter');
  await page.locator('#show-account').press('Enter');
  await expect(field).toBeHidden();
  await expect(field).toHaveValue('');
});

test('A delayed response cannot overwrite a reopened empty account history', async ({page})=>{
  await fixture(page);
  await page.route('**/api/account/orders?*',route=>route.fulfill({json:{orders:[],more:false}}));
  let release!:()=>void;
  const delayed=new Promise<void>(resolve=>{ release=resolve; });
  await page.route('**/api/account/orders?*',async route=>{
    await delayed;
    await route.fulfill({json:{orders:[order],more:true}});
  },{times:1});
  await page.goto('/app/');
  await page.locator('#show-account').press('Enter');
  const sent=page.waitForRequest('**/api/account/orders?*');
  await page.locator('#orders-load').press('Enter');
  await sent;
  await page.locator('[data-action=close-account]').press('Enter');
  await page.locator('#show-account').press('Enter');
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#orders-message')).toHaveText('No orders found.');
  const finished=page.waitForEvent('requestfinished',r=>r.url().includes('/api/account/orders'));
  release();
  await finished;
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(page.locator('#account-orders li')).toHaveCount(0);
  await expect(page.locator('#orders-next')).toBeHidden();
  await expect(page.locator('#orders-message')).toHaveText('No orders found.');
});

/* Supplemental independent K review candidates. Local fictional only. 
 * No actual password submit, provider, account mutation or checkout. */
test('Expired order-history session does not retain the previous account or retry protected reads', async ({page}) => {
  await fixture(page);
  let expired=false, orderReads=0;
  await page.route('**/api/auth/get-session', async route => expired
    ? route.fulfill({contentType:'application/json',body:'null'}) : route.fallback());
  await page.route('**/api/account/orders?*', async route => {
    orderReads++;
    if (!expired) return route.fallback();
    return route.fulfill({status:401,json:{error:'sign_in_required'}});
  });
  await page.goto('/app/');
  await page.locator('#show-account').press('Enter');
  await expect(page.locator('#subscription-status')).toContainText('TEST subscription');
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#account-orders')).toContainText(order.orderId);
  expired=true;
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#auth')).toBeVisible();
  await expect(page.locator('#account')).toBeHidden();
  await expect(page.locator('#account-orders li')).toHaveCount(0);
  await expect(page.locator('#subscription-status')).toHaveText('');
  await expect(page.locator('#account-email')).toHaveText('');
  await expect(page.locator('#order-history')).toBeHidden();
  expect(orderReads).toBe(2);
});

test('Revalidated different fictional account cannot inherit held prior order or subscription data', async ({page}) => {
  await fixture(page);
  const other={id:'sample-account-two',email:'second@example.invalid',emailVerified:true};
  let switched=false, releaseOrder!:()=>void, releaseSub!:()=>void;
  const heldOrder=new Promise<void>(r=>{releaseOrder=r}), heldSub=new Promise<void>(r=>{releaseSub=r});
  let orderReads=0, subReads=0;
  await page.route('**/api/auth/get-session',async r=>switched
    ?r.fulfill({json:{user:other}}):r.fallback());
  await page.route('**/api/invitations',async r=>switched
    ?r.fulfill({json:{ownerId:other.id,invitations:[],pageCursor:null,nextCursor:null}}):r.fallback());
  await page.route('**/api/subscription',async r=>{
    subReads++;if(switched)return r.fulfill({json:{state:'unconfigured'}});
    await heldSub;return r.fulfill({json:{state:'active',until:Date.UTC(2030,0,1),periodEndsAt:Date.UTC(2029,0,1)}});
  });
  await page.route('**/api/account/orders?*',async r=>{
    orderReads++;if(switched)return r.fulfill({json:{orders:[],more:false}});
    await heldOrder;return r.fulfill({json:{orders:[order],more:true}});
  });
  await page.goto('/app/');
  await page.locator('#show-account').press('Enter');
  await page.locator('#orders-load').press('Enter');
  await expect.poll(()=>[subReads,orderReads]).toEqual([1,1]);
  switched=true;
  // Trigger the actual existing dashboard lifecycle listener with a synthetic
  // focus event in this disposable fixture; not physical browser switching.
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#account')).toBeHidden();
  await expect(page.locator('#account-email')).not.toContainText(owner.email);
  await page.locator('#show-account').press('Enter');
  await expect(page.locator('#account-email')).toHaveText(other.email);
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#orders-message')).toHaveText('No orders found.');
  await expect(page.locator('#subscription-status')).toContainText('No subscription');
  const oldOrders=page.waitForEvent('requestfinished',r=>r.url().includes('/api/account/orders'));
  const oldSub=page.waitForEvent('requestfinished',r=>r.url().endsWith('/api/subscription'));
  releaseOrder();releaseSub();
  await Promise.all([oldOrders,oldSub]);
  await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await expect(page.locator('#account-orders li')).toHaveCount(0);
  await expect(page.locator('#orders-next')).toBeHidden();
  await expect(page.locator('#account-email')).toHaveText(other.email);
  await expect(page.locator('#subscription-status')).not.toContainText(/Active until|extension/i);
});

test('Known order amounts and payment/hosting states are distinct; missing record dates do not invent dates', async ({page}) => {
  await fixture(page);
  await page.route('**/api/account/orders?*',r=>r.fulfill({json:{orders:[
    {...order, status:'paid_pending', hosting:null, hostingEndsAt:null, createdAt:null,days:null},
    {...order, orderId:'sample-unknown',currency:'XYZ',amountPaisa:49900,status:'unknown',hosting:'unknown',hostingEndsAt:null,createdAt:null,days:null},
  ],more:false}}));
  await page.goto('/app/');
  await page.locator('#show-account').press('Enter');
  await page.locator('#orders-load').press('Enter');
  const rows=page.locator('#account-orders li');await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Confirmation pending');
  await expect(rows.first()).not.toContainText(/Publication|Hosting ends|1970/);
  await expect(rows.last()).toContainText('Amount unavailable');
  await expect(rows.last()).toContainText('Payment status unavailable');
  await expect(rows.last()).toContainText('Status unavailable');
  await expect(rows.last()).not.toContainText(/1970|Hosting ends/);
});

for(const width of [320,390]) {
  test.describe('True native font preference on account at '+width,()=>{
    test('32px native label/target bounds, readable order rows and keyboard return',async()=>{
      const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
      try {
      const context=await browser.newContext({baseURL:origin,serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
      const page=await context.newPage();
      await page.setViewportSize({width,height:844});
      await page.goto('about:blank');
      expect(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize)).toBe('32px');
      await fixture(page);
      await page.goto('/app/');
      expect(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize)).toBe('32px');
      await page.locator('#show-account').press('Enter');
      await expect(page.locator('#account')).toBeFocused();
      await page.locator('#orders-load').press('Enter');
      await expect(page.locator('#account-orders li')).toHaveCount(2);
      const bounds=await page.locator('#account').evaluate(root=>{
        const items=[...root.querySelectorAll('h2,h3,p,small,strong,button,summary,.payment-state')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
        const tooSmall=[...root.querySelectorAll('button:enabled,summary')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden').flatMap(el=>{
          const r=el.getBoundingClientRect();return r.height<44||r.width<44
            ?[{tag:el.tagName,text:el.textContent?.trim().slice(0,100),width:r.width,height:r.height}]:[];
        });
        return {doc:document.documentElement.scrollWidth,tooSmall,issues:items.flatMap(el=>{
          const r=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);
          const rects=[...range.getClientRects()];return r.left<-.5||r.right>innerWidth+.5||el.scrollWidth>el.clientWidth+1&&el.clientWidth>0||
            rects.some(x=>x.left<r.left-.5||x.right>r.right+.5)
            ?[{tag:el.tagName,text:el.textContent?.trim().slice(0,100),left:r.left,right:r.right}]:[];
        })};
      });
      expect(bounds.doc).toBeLessThanOrEqual(width);expect(bounds.issues).toEqual([]);expect(bounds.tooSmall).toEqual([]);
      await page.locator('#orders-next').press('Enter');
      await expect(page.locator('#orders-message')).toBeFocused();
      await expect(page.locator('#account-orders li')).toHaveCount(1);
      await page.locator('[data-action=close-account]').press('Enter');
      await expect(page.locator('#show-account')).toBeFocused();
      } finally { await browser.close(); }
    });
  });
}
