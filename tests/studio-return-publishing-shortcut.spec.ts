import { expect, test, type Route } from '@playwright/test';

const orderId = 'shv_' + '2'.repeat(32);
const id = 'synthetic-return-invitation';
const other = 'synthetic-other-invitation';
const owner = { id: 'synthetic-owner', name: 'Synthetic', email: 'example@example.test', emailVerified: true };
const draft = { templateId: 'classic-ivory', title: 'Synthetic paid invitation', sections: [] };
const invitation = { id, version: 1, draft };
const sibling = { id: other, version: 1, draft: { ...draft, title: 'Another saved invitation' } };
const orderPath = '/api/orders/' + orderId;
const reply = (r: Route, json: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
const order = (paid: boolean) => ({ orderId, invitationId: id, currency: 'INR', amountPaisa: 10000, status: paid ? 'paid' : 'active', entitled: paid, entitlementOrderId: paid ? orderId : null, duplicateCapture: false });

const entitlementOrderId = 'shv_' + '3'.repeat(32);
const otherEntitlementCases = [
  { status: 'superseded', heading: 'Invitation already paid', message: 'This invitation is already paid through another order. This order’s payment is not confirmed.' },
  { status: 'paid_pending', heading: 'Invitation already paid', message: 'This invitation is already paid through another order. This order’s payment is not confirmed.' },
  { status: 'paid', heading: 'Additional payment recorded', message: 'A payment is recorded for this order. A different order provides this invitation’s hosting entitlement.' },
] as const;
const otherEntitlementOrder = (status: typeof otherEntitlementCases[number]['status']) => ({
  ...order(true), status, entitlementOrderId, duplicateCapture: status === 'paid',
});
type Scenario = { name: string; outcome: string; width: number; ready?: boolean; touch?: boolean; outage?: boolean; moved?: boolean; choose?: boolean; initial?: boolean; retry?: boolean; wrongOwner?: boolean; otherEntitlement?: typeof otherEntitlementCases[number] };
const scenarios: Scenario[] = [
  { name: 'verified pending publication and a keyboard shortcut', outcome: 'paid', width: 320 },
  { name: 'verified publication not started with touch', outcome: 'paid', ready: true, touch: true, width: 390 },
  { name: 'verified payment but publication read unavailable', outcome: 'paid', outage: true, width: 390 },
  { name: 'owner moves focus while verification is held', outcome: 'paid', moved: true, width: 390 },
  { name: 'owner chooses a different invitation after confirmation', outcome: 'paid', choose: true, width: 390 },
  { name: 'order confirmed by first read', outcome: 'paid', initial: true, width: 390 },
  { name: 'operator retries an unconfirmed return', outcome: 'paid', retry: true, width: 390 },
  { name: 'verification remains unconfirmed', outcome: 'active', width: 390 },
  { name: 'return endpoint returns a different order', outcome: 'mismatch', width: 390 },
  { name: 'signed-out order return', outcome: 'signed-out', width: 390 },
  { name: 'unverified account return', outcome: 'unverified', width: 390 },
  { name: 'ordinary paid dashboard', outcome: 'no-return', width: 390 },
  { name: 'ordinary paid dashboard rejects wrong-owner list receipt', outcome: 'no-return', wrongOwner: true, width: 390 },
  ...otherEntitlementCases.flatMap(x => [false, true].map(ready => ({ name: 'existing entitlement through another order: ' + x.status + (ready ? ' (publication not started)' : ' (publication pending)'), outcome: 'other-entitlement', width: 390, initial: true, otherEntitlement: x, ready }))),
];
for (const scenario of scenarios) test('confirmed return publishing shortcut: ' + scenario.name, async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    viewport: { width: scenario.width, height: 844 }, hasTouch: Boolean(scenario.touch), isMobile: Boolean(scenario.touch),
    reducedMotion: 'reduce', baseURL,
  });
  const page = await context.newPage();
  const calls: string[] = [], provider: string[] = [];
  let orderReads = 0, verifying = false, paid = scenario.initial === true || scenario.outcome === 'no-return';
  let releaseVerification!: () => void;
  const held = new Promise<void>(release => { releaseVerification = release; });
  await page.route('**/*', async r => {
    const req = r.request(), u = new URL(req.url()), path = u.pathname, method = req.method();
    if (u.hostname !== '127.0.0.1') { provider.push(u.hostname); return r.abort(); }
    if (!path.startsWith('/api/')) return r.fallback();
    calls.push(method + ' ' + path);
    if (path === orderPath) {
      if (method === 'GET') {
        orderReads++;
        if (scenario.retry && orderReads === 1) return reply(r, { error: 'temporary_failure' }, 503);
        if (scenario.outcome === 'mismatch') return reply(r, { ...order(false), orderId: 'shv_' + 'a'.repeat(32) });
      } else {
        expect(method).toBe('POST');
        verifying = true;
        await held;
        paid = scenario.outcome === 'paid';
      }
      return reply(r, scenario.otherEntitlement ? otherEntitlementOrder(scenario.otherEntitlement.status) : order(paid));
    }
    expect(method).toBe('GET');
    if (path === '/api/auth/capabilities') return reply(r, { password: true });
    if (path === '/api/auth/get-session') {
      if (scenario.outcome === 'signed-out') return reply(r, null);
      return reply(r, { user: { ...owner, emailVerified: scenario.outcome !== 'unverified' }, session: {} });
    }
    if (path === '/api/templates') return reply(r, { templates: [{ id: 'classic-ivory', name: 'Classic Ivory' }], checkoutEnabled: true, sandboxPrice: { amountPaisa: 10000, currency: 'INR' } });
    if (path === '/api/invitations') {
      expect(req.headers()['x-invitation-context']).toBe(encodeURIComponent(owner.id));
      return reply(r, { ownerId: scenario.wrongOwner ? 'synthetic-unrelated-owner' : owner.id, invitations: [invitation, sibling] });
    }
    if (path === '/api/invitations/' + id) return reply(r, invitation);
    if (path === '/api/invitations/' + other) return reply(r, sibling);
    if (path === '/api/invitations/' + id + '/orders') return reply(r, { order: paid ? (scenario.otherEntitlement ? { ...order(true), orderId: entitlementOrderId, entitlementOrderId, duplicateCapture: false } : order(true)) : null });
    if (path === '/api/invitations/' + other + '/orders') return reply(r, { order: null });
    if (path === '/api/invitations/' + other + '/publication') return reply(r, { state: 'not-published', entitled: false, url: null });
    if (path === '/api/invitations/' + id + '/publication') {
      if (scenario.outage) return reply(r, { error: 'temporary_failure' }, 503);
      return reply(r, { state: 'not-published', entitled: paid, url: null, pending: paid && !scenario.ready ? { kind: 'live', work_state: 'queued', generation: 1 } : null });
    }
    return reply(r, {}, 404);
  });
  try {
    const ordinary = scenario.outcome === 'no-return';
    await page.goto('/app/?' + (ordinary ? 'invitation=' + id : 'order_id=' + orderId));
    const shortcut = page.getByRole('link', { name: 'Go to publishing status', exact: true });
    const heading = page.locator('#returned-publishing-heading');
    const account = page.getByRole('button', { name: 'Account', exact: true });
    let callsAtShortcut: string[] = [];
    if (scenario.retry) {
      const retry = page.getByRole('button', { name: 'Check this payment again', exact: true });
      await expect(retry).toBeVisible();
      await expect(shortcut).toBeHidden();
      await retry.focus();
      await retry.press('Enter');
    }
    if (scenario.otherEntitlement) {
      await expect(shortcut).toBeVisible();
      await expect(heading).toHaveText(scenario.otherEntitlement.heading);
      await expect(page.locator('#returned-publishing-note')).toContainText(scenario.otherEntitlement.message);
      await expect(page.locator('#payment-status')).toContainText(scenario.otherEntitlement.message);
      await expect(page.locator('#payment-status')).not.toContainText('Payment confirmed.');
      await expect(page.locator('#returned-publishing-note')).toContainText('Keep this order reference');
      if (scenario.otherEntitlement.status === 'paid') {
        await expect(page.locator('#payment-status')).toContainText('refund status is not confirmed here.');
      }
      await expect(page.locator('#checkout')).toBeHidden();
      await expect(page.locator('#refresh-payment')).toBeHidden();
      await expect(page.locator('#publication-status')).not.toContainText(/payment (?:is )?confirmed/i);
      if (scenario.ready) await expect(page.locator('#publication-status')).toHaveText(scenario.otherEntitlement.status === 'paid'
        ? 'An additional payment is recorded for this order. A different order provides this invitation’s hosting entitlement. You do not need to pay again.'
        : 'This invitation is already paid through another order. This order’s payment is not confirmed. You do not need to pay again.');
      else await expect(page.locator('#publication-status')).toContainText('Your invitation is being published.');
      const target = page.getByRole('button', { name: scenario.ready ? 'Publish invitation' : 'Check publishing status', exact: true });
      await expect(target).toBeVisible();
      callsAtShortcut = [...calls];
      const before = page.url();
      await shortcut.focus();
      await shortcut.press('Enter');
      await expect(target).toBeFocused();
      await expect(page).toHaveURL(before);
      expect(calls).toEqual(callsAtShortcut);
      await page.getByRole('button', { name: 'Another saved invitation' }).click();
      await expect(page.getByLabel('Invitation title')).toHaveValue(sibling.draft.title);
      await expect(shortcut).toBeHidden();
      await expect(page.locator('#payment-status')).toBeHidden();
      expect(calls.filter(c => !c.startsWith('GET '))).toEqual([]);
    } else if (scenario.outcome === 'paid' || scenario.outcome === 'active') {
      if (!scenario.initial) {
        await expect.poll(() => verifying).toBe(true);
        await expect(shortcut).toBeHidden();
        if (scenario.moved) {
          await page.getByRole('link', { name: 'Availability', exact: true }).first().focus();
          await page.keyboard.press('Tab');
          await expect(account).toBeFocused();
        }
        releaseVerification();
      }
      if (scenario.outcome === 'paid') {
        await expect(page.locator('#payment-status')).toContainText('Payment confirmed.');
        if (scenario.moved) await expect(account).toBeFocused();
        await expect(shortcut).toBeVisible();
        await expect(heading).toHaveText('Payment confirmed');
        if (scenario.moved) await expect(account).toBeFocused();
        else if (!scenario.touch) await expect(heading).toBeFocused();
        if (scenario.choose) {
          await page.getByRole('button',{name:'Another saved invitation'}).click();
          await expect(page.getByLabel('Invitation title')).toHaveValue(sibling.draft.title);
          await expect(shortcut).toBeHidden();
        } else {
          const target = page.getByRole('button', { name: scenario.ready ? 'Publish invitation' : 'Check publishing status', exact: true });
          await expect(target).toBeVisible();
          callsAtShortcut = [...calls];
          const before = page.url();
          if (scenario.touch) await shortcut.tap();
          else {
            if (scenario.moved) await shortcut.focus();
            else await page.keyboard.press('Tab');
            await expect(shortcut).toBeFocused();
            await page.keyboard.press('Enter');
          }
          await expect(target).toBeFocused();
          await expect(target).toBeInViewport();
          await expect(page).toHaveURL(before);
          expect(calls).toEqual(callsAtShortcut);
          expect(calls.filter(c => c.startsWith('POST'))).toEqual(scenario.initial ? [] : ['POST ' + orderPath]);
        }
      } else {
        await expect(page.locator('#payment-status')).toContainText('This checkout is for the version saved when it started.');
        await expect(shortcut).toBeHidden();
      }
    } else {
      if (ordinary) await expect(page.locator('#payment-status')).toContainText('Payment confirmed.');
      if (scenario.wrongOwner) {
        await expect(page.getByRole('button', { name: 'Another saved invitation' })).toHaveCount(0);
        expect(calls).not.toContain('GET /api/invitations/' + other);
      }
      if (scenario.outcome === 'mismatch') await expect(page.getByRole('button', { name: 'Check this payment again' })).toBeVisible();
      if (scenario.outcome === 'signed-out') await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
      if (scenario.outcome === 'unverified') await expect(page.locator('#studio-error')).toContainText('Verify your email');
      await expect(shortcut).toBeHidden();
    }
    expect(provider).toEqual([]);
  } finally { releaseVerification(); await context.close().catch(() => {}); }
});
