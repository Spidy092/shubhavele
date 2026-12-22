import { expect, test, type Route } from '@playwright/test';

const id = 'synthetic-phone-invitation';
const endpoint = '/api/invitations/' + id + '/orders';
const inv = { id, version: 1, draft: { templateId: 'classic-ivory', title: 'Synthetic phone checkout', sections: [] } };
const order = { orderId: 'shv_' + '3'.repeat(32), invitationId: id, status: 'creating', amountPaisa: 10000, currency: 'INR' };
const rejected = '123';
const corrected = '+91 (90000) 00000';
const fieldCopy = 'Enter a 10-digit phone number. You can include +91.';
const ambiguousCopy = 'Checkout hasn’t been confirmed. Check the existing payment before trying again.';
const reply = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const cases = [
  { name: '320 keyboard corrects an invalid phone', width: 320, mode: 'keyboard', fieldError: true },
  { name: '390 touch corrects an invalid phone', width: 390, mode: 'touch', fieldError: true },
  { name: 'owner moved to a different control during readback', width: 390, mode: 'keyboard', fieldError: true, moved: true },
  { name: 'owner changes the value while readback is pending', width: 390, mode: 'keyboard', changed: true },
  { name: 'same-invitation readback finds an order', width: 390, mode: 'keyboard', known: true },
  { name: 'same-invitation readback cannot be confirmed', width: 390, mode: 'keyboard', unavailable: true },
  { name: 'an existing checkout was explicitly resumed', width: 390, mode: 'keyboard', resume: true },
  { name: 'an unrelated API rejection', width: 390, mode: 'keyboard', wrongCode: true },
  { name: 'a wrong status with valid phone code', width: 390, mode: 'keyboard', wrongStatus: true },
];

for (const scenario of cases) test('checkout phone feedback: ' + scenario.name, async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    viewport: { width: scenario.width, height: 844 },
    isMobile: scenario.mode === 'touch', hasTouch: scenario.mode === 'touch',
    reducedMotion: 'reduce', baseURL,
  });
  const page = await context.newPage();
  const posts: unknown[] = [], outside: string[] = [];
  let readbackStarted = false;
  let releaseReadback!: () => void;
  const held = new Promise<void>(resolve => { releaseReadback = resolve; });
  await page.route('**/*', async r => {
    const req = r.request(), url = new URL(req.url()), method = req.method(), path = url.pathname;
    if (url.hostname !== '127.0.0.1') { outside.push(url.hostname); return r.abort(); }
    if (!path.startsWith('/api/')) return r.fallback();
    if (path === endpoint) {
      if (method === 'GET') {
        if (!posts.length) return reply(r, { order: scenario.resume ? order : null });
        readbackStarted = true;
        await held;
        return scenario.unavailable ? reply(r, { error: 'temporary_failure' }, 503) : reply(r, { order: scenario.known ? order : null });
      }
      expect(method).toBe('POST');
      posts.push(req.postDataJSON());
      if (posts.length === 2 && (scenario.fieldError || scenario.changed)) {
        return reply(r, { ...order, status: 'active', paymentMode: 'sandbox', paymentSessionId: null });
      }
      return reply(r, { error: scenario.wrongCode ? 'invalid_request' : 'CUSTOMER_PHONE_INVALID' }, scenario.wrongStatus ? 503 : 400);
    }
    expect(method).toBe('GET');
    if (path === '/api/auth/capabilities') return reply(r, { password: true });
    if (path === '/api/auth/get-session') return reply(r, { user: { id: 'synthetic-owner', email: 'owner@example.test', emailVerified: true }, session: {} });
    if (path === '/api/templates') return reply(r, { templates: [{ id: 'classic-ivory', name: 'Classic Ivory' }], checkoutEnabled: true, sandboxPrice: { amountPaisa: 10000, currency: 'INR' } });
    if (path === '/api/invitations') return reply(r, { invitations: [inv] });
    if (path === '/api/invitations/' + id) return reply(r, inv);
    if (path === '/api/invitations/' + id + '/publication') return reply(r, { state: 'not-published', entitled: false, url: null });
    return reply(r, {}, 404);
  });
  try {
    await page.goto('/app/?invitation=' + id);
    const phone = page.locator('#checkout [name="customerPhone"]');
    const button = page.getByRole('button', { name: scenario.resume ? 'Resume existing checkout' : 'Continue to checkout' });
    const correction = page.locator('#checkout-phone-error');
    const globalError = page.locator('#studio-error');
    async function activate() {
      if (scenario.mode === 'touch') await button.tap();
      else {
        await phone.focus();
        await phone.press('Tab');
        await expect(button).toBeFocused();
        await button.press('Enter');
      }
    }
    await expect(button).toBeVisible();
    await expect(phone).toHaveAccessibleName('Customer phone');
    await phone.fill(rejected);
    await activate();
    await expect.poll(() => readbackStarted).toBe(true);
    expect(posts).toEqual([scenario.resume ? { customerPhone: rejected, resumeOrderId: order.orderId } : { customerPhone: rejected }]);
    await expect(correction).toBeHidden();
    expect(await phone.getAttribute('aria-invalid')).toBeNull();
    await expect(globalError).toBeHidden();
    const otherControl = page.getByRole('button', { name: 'Account', exact: true });
    if (scenario.moved) await otherControl.focus();
    if (scenario.changed) {
      await phone.evaluate((input: HTMLInputElement, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }, corrected);
    }
    releaseReadback();
    if (scenario.fieldError) {
      await expect(correction).toHaveText(fieldCopy);
      if (scenario.moved) await expect(otherControl).toBeFocused();
      else {
        await expect(correction).toBeInViewport();
        await expect(phone).toBeFocused();
      }
      await expect(phone).toHaveValue(rejected);
      await expect(phone).toHaveAttribute('aria-invalid', 'true');
      await expect(phone).toHaveAccessibleDescription(fieldCopy);
      await expect(globalError).toBeHidden();
      await phone.fill(corrected);
      await expect(correction).toBeHidden();
      expect(await phone.getAttribute('aria-invalid')).toBeNull();
      await expect(phone).toHaveAccessibleDescription('');
    } else {
      if (scenario.changed) {
        await expect(button).toBeEnabled();
        await expect(phone).toHaveValue(corrected);
        await expect(globalError).toBeHidden();
      } else {
        await expect(globalError).toHaveText(ambiguousCopy);
      }
      await expect(correction).toBeHidden();
      expect(await phone.getAttribute('aria-invalid')).toBeNull();
    }
    if (scenario.fieldError || scenario.changed) {
      await activate();
      await expect(page.locator('#studio-status')).toContainText('Checkout isn’t ready');
      expect(posts).toEqual([{ customerPhone: rejected }, { customerPhone: corrected }]);
      await expect(correction).toBeHidden();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(scenario.width);
    } else {
      expect(posts).toHaveLength(1);
    }
    expect(outside).toEqual([]);
  } finally { releaseReadback(); await context.close().catch(() => {}); }
});
