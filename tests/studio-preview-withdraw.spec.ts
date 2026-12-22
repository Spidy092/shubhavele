import { expect, test, type Route } from '@playwright/test';

const inv = '00000000-0000-4000-8000-000000000001';
const a = '00000000-0000-4000-8000-000000000002';
const b = '00000000-0000-4000-8000-000000000003';
const expired = '00000000-0000-4000-8000-000000000004';
const root = '/api/invitations/' + inv;
const listPath = root + '/previews';
const fixed = Date.UTC(2030, 0, 1);
const fixture = { id: inv, version: 1, draft: { templateId: 'classic-ivory', title: 'A synthetic private invitation', sections: [] } };
const reply = (r: Route, json: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
const grant = (id: string, expiresAt = fixed + 3600000, revokedAt: number | null = null) => ({
  id, url: '/share-preview/' + id + '/', issuedAt: expiresAt - 3600000, expiresAt, revokedAt, recipients: [],
});

for (const enabled of [true, false]) test('preview withdrawal stays scoped to a confirmed owner action, sharing enabled: ' + enabled, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.clock.setFixedTime(new Date(fixed));
  const unexpected: string[] = [], deletes: string[] = [];
  let committed = false, firstReadback = true, readbackStarted = false;
  let releaseReadback!: () => void;
  const readbackHeld = new Promise<void>(resolve => { releaseReadback = resolve; });
  await page.route('**/*', r => {
    const req = r.request(), u = new URL(req.url());
    if (u.hostname !== '127.0.0.1') { unexpected.push(u.hostname); return r.abort(); }
    if (!u.pathname.startsWith('/api/')) return r.fallback();
    const path = u.pathname, method = req.method();
    if (method === 'GET') {
      if (path === '/api/auth/capabilities') return reply(r, { password: true });
      if (path === '/api/auth/get-session') return reply(r, { user: { id: 'synthetic-owner', name: 'Synthetic', email: 'example@example.test', emailVerified: true }, session: {} });
      if (path === '/api/templates') return reply(r, { templates: [{ id: 'classic-ivory', name: 'Classic Ivory' }], sharedPreviewsEnabled: enabled });
      if (path === '/api/invitations') return reply(r, { invitations: [fixture] });
      if (path === root) return reply(r, fixture);
      if (path === root + '/publication') return reply(r, { state: 'not-published', entitled: false, url: null });
      if (path === root + '/orders') return reply(r, { order: null });
      if (path === listPath) {
        if (!deletes.length) return reply(r, { previews: [grant(a), grant(b), grant(expired, fixed)] });
        if (firstReadback) {
          firstReadback = false;
          readbackStarted = true;
          return readbackHeld.then(() => reply(r, { previews: [grant(a), grant(b, fixed + 3600000, fixed), grant(expired, fixed)] }));
        }
        return reply(r, { previews: [grant(a, fixed + 3600000, committed ? fixed : null), grant(b), grant(expired, fixed)] });
      }
    }
    if (path === listPath + '/' + a && method === 'DELETE') {
      deletes.push(path);
      if (deletes.length === 1) return reply(r, { revoked: 'not-a-valid-acknowledgement' });
      committed = true;
      return r.abort('failed');
    }
    unexpected.push(method + ' ' + path);
    return reply(r, {}, 404);
  });
  try {
    await page.goto('/app/?invitation=' + inv);
    await expect(page.getByRole('heading', { name: 'Edit invitation' })).toBeVisible();
    if (!enabled) {
      await expect(page.getByText('Shareable previews aren’t enabled here yet.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Withdraw link' })).toHaveCount(0);
      expect(deletes).toEqual([]);
      expect(unexpected).toEqual([]);
      return;
    }
    const row = (id: string) => page.locator('#preview-list li[data-preview-id="' + id + '"]');
    const withdraw = row(a).getByRole('button', { name: 'Withdraw link' });
    await expect(withdraw).toBeVisible();
    await expect(row(expired)).toContainText('Preview expired.');
    await expect(row(expired).getByRole('button')).toHaveCount(0);
    async function confirm(accept: boolean) {
      await withdraw.focus();
      const dialog = page.waitForEvent('dialog');
      const press = withdraw.press('Enter');
      const shown = await dialog;
      expect(shown.type()).toBe('confirm');
      expect(shown.message()).toContain('Withdraw this preview link?');
      if (accept) await shown.accept(); else await shown.dismiss();
      await press;
    }
    await confirm(false);
    expect(deletes).toEqual([]);
    await expect(withdraw).toBeFocused();
    await confirm(true);
    await expect.poll(() => readbackStarted).toBe(true);
    await expect(row(a)).not.toContainText('Preview withdrawn.');
    await expect(withdraw).toBeDisabled();
    await expect(row(b).getByRole('button', { name: 'Withdraw link' })).toBeEnabled();
    releaseReadback();
    await expect(row(a)).toContainText('Couldn’t confirm withdrawal');
    await expect(withdraw).toBeFocused();
    await expect(row(a).getByRole('link', { name: 'Open shareable preview' })).toBeVisible();
    expect(deletes).toEqual([listPath + '/' + a]);
    await confirm(true);
    await expect(row(a)).toContainText('Preview withdrawn.');
    await expect(row(a)).toBeFocused();
    await expect(row(a).getByRole('button')).toHaveCount(0);
    await expect(row(a).getByRole('link')).toHaveCount(0);
    await expect(row(b).getByRole('button', { name: 'Withdraw link' })).toBeEnabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(deletes).toEqual([listPath + '/' + a, listPath + '/' + a]);
    expect(unexpected).toEqual([]);
  } finally { releaseReadback(); }
});
