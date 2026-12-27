import { expect, test, type Page } from '@playwright/test';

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
