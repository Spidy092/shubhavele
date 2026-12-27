import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4322';
const stage = process.env.CUSTOMER_CAPTURE;
test.use({ serviceWorkers: "block", reducedMotion: "reduce" });

for (const [width, height] of [[320,740], [360,800], [390,844], [768,1024], [1440,900]]) {
  for (const scale of [1, 2]) {
    test('Signed-out customer and Naadu preview ' + width + ' at ' + scale + 'x text', async ({ page }) => {
      await page.setViewportSize({ width, height });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin || request.method() !== 'GET') return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/auth/capabilities') return route.fulfill({ json: { password: true, google: false } });
        if (url.pathname === '/api/auth/get-session') return route.fulfill({ json: null });
        return route.fulfill({ status: 404, json: { error: 'not_found' } });
      });
      const visit = async (query: string) => {
        await page.goto(origin + '/app/' + query);
        if (scale === 2) await page.addStyleTag({ content: 'html {font-size: 200% !important}' });
      };
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        if (stage === 'before' || stage === 'after') await page.screenshot({
          path: '/tmp/entry-' + stage + '/' + name + '-' + width + '-' + scale + 'x.png',
          fullPage: true, animations: 'disabled'
        });
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
      };
      await visit('');
      const email = page.locator('#email-field input');
      await expect(page.locator('#password-field input')).toBeVisible();
      await capture('auth');
      await email.fill('example.invalid');
      await page.locator('#auth-submit').press('Enter');
      await expect(email).toBeFocused();
      await expect(email).toHaveValue('example.invalid');
      await page.locator('[data-auth-mode="forgot"]').press('Enter');
      await expect(page.locator('#password-field input')).toBeHidden();
      await capture('recovery');
      if (stage === 'before') await visit('?template=naadu');
      else {
        await expect(page.locator('#customer-trial')).toBeHidden();
        await page.locator('[data-auth-mode=signin]').press('Enter');
        await page.locator('#customer-trial a').press('Enter');
        await page.waitForURL('**/app/?template=naadu');
        if (scale === 2) await page.addStyleTag({content: 'html {font-size:200% !important}'});
      }
      const title = page.locator('#guest-title');
      await expect(title).toBeVisible();
      await capture('guest');
      await title.fill('Our wedding');
      await page.locator('#guest-celebrants').fill('Meera & Ravi');
      await page.locator('#guest-open-preview').press('Enter');
      await expect(page.locator('#guest-preview-heading')).toBeFocused();
      await expect(page.frameLocator('#guest-preview').locator('body')).toContainText('Meera & Ravi');
      await capture('preview');
      await page.locator('#guest-back-to-edit').press('Enter');
      await expect(title).toBeFocused();
      await expect(title).toHaveValue('Our wedding');
      await expect(page.locator('#guest-celebrants')).toHaveValue('Meera & Ravi');
      expect(errors).toEqual([]);
    });
  }
}


// Dashboard-only: actual compiled controls, deliberately intercepted fictional
// owner/catalogue records. This does not exercise native authorization or writes.
for (const width of [320, 390]) {
  test('Dashboard duplicate titles and unavailable artwork remain usable at ' + width + ' enlarged text', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const owner = { id: 'dashboard-owner-fixture', email: 'dashboard@example.invalid', emailVerified: true };
    const name = 'Fictional ಕುಟುಂಬ celebration — a very long saved invitation title';
    const one = { id: 'a1111111-1111-4111-8111-111111111111', templateId: 'mysuru-royal', version: 2, updatedAt: 1798350000000,
      draft: { templateId: 'mysuru-royal', title: name, sections: [] } };
    const two = { id: 'b2222222-2222-4222-8222-222222222222', templateId: 'fictional-design-no-art', version: 3, updatedAt: 1798350060000,
      draft: { templateId: 'fictional-design-no-art', title: name, sections: [] } };
    const errors: string[] = [], writes: string[] = [], outside: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) { outside.push(url.origin); return route.abort(); }
      if (request.method() !== 'GET') { writes.push(url.pathname); return route.abort(); }
      if (url.pathname.startsWith('/art/')) return route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname === '/api/auth/capabilities') return route.fulfill({ json: { password: true, google: false } });
      if (url.pathname === '/api/auth/get-session') return route.fulfill({ json: { user: owner } });
      if (url.pathname === '/api/templates') return route.fulfill({ json: { invitationCreateIntentVersion: 1, templates: [
        { id: 'mysuru-royal', name: 'Mysuru Royal', category: 'wedding' },
        { id: 'fictional-design-no-art', name: 'Fictional design without artwork', category: 'other' }
      ] } });
      if (url.pathname === '/api/invitations') return route.fulfill({ json: { ownerId: owner.id, invitations: [one, two], pageCursor: null, nextCursor: null } });
      return route.fulfill({ status: 404, json: { error: 'not_found' } });
    });
    await page.goto(origin + '/app/');
    await page.addStyleTag({ content: 'html {font-size: 200% !important}' });
    for (const row of [one, two]) {
      const button = page.locator('#invite-list button[data-id="' + row.id + '"]');
      await expect(button).toBeVisible();
      await expect(button.locator('.draft-title')).toHaveText(name);
      await expect(button).toHaveAccessibleName(name);
      await expect(button.locator('..')).toContainText('Saved draft version ' + row.version);
      const metadata = button.locator('..').locator('.studio-small');
      await expect(button).toHaveAttribute('aria-describedby', (await metadata.getAttribute('id'))!);
      await expect(button).toHaveAccessibleDescription((await metadata.innerText()).trim());
    }
    const descriptions = await page.locator('#invite-list li .studio-small').allTextContents();
    expect(descriptions).toHaveLength(2);
    expect(descriptions[0]).not.toEqual(descriptions[1]);
    await expect(page.locator('#invite-list li').nth(0)).toContainText('Mysuru Royal');
    await expect(page.locator('#invite-list li').nth(1)).toContainText('Fictional design without artwork');
    const known = page.locator('#customer-designs button[value="mysuru-royal"]');
    await known.scrollIntoViewIfNeeded();
    await expect(known.locator('.design-art-fallback')).toBeVisible();
    await expect(known.locator('img')).toHaveCount(0);
    const unknown = page.locator('#customer-designs button[value="fictional-design-no-art"]');
    await expect(unknown.locator('.design-art-fallback')).toBeVisible();
    await expect(unknown).toHaveAccessibleName('Fictional design without artwork');
    await unknown.focus(); await unknown.press('Enter');
    await expect(page.locator('#template-select')).toHaveValue('fictional-design-no-art');
    await expect(unknown).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#create-submit')).toBeEnabled();
    expect(writes).toEqual([]); // choosing a tile is not creating a draft.
    const geometry = await page.evaluate(() => {
      const elements = [...document.querySelectorAll<HTMLElement>('#invite-list button, #invite-list .draft-title, #invite-list .draft-action, #customer-designs .customer-options button, #create-submit')];
      return { root: parseFloat(getComputedStyle(document.documentElement).fontSize), document: document.documentElement.scrollWidth,
        overflowed: elements.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => e.className),
        overflowDetails: elements.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => {
          const r = e.getBoundingClientRect();
          return { id: e.id, tag: e.tagName, className: e.className, text: (e.textContent || '').trim(),
            bounds: { x: r.x, y: r.y, width: r.width, height: r.height, left: r.left, right: r.right },
            scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, viewport: { width: innerWidth, height: innerHeight } };
        }),
        small: elements.filter(e => e.matches('button') && e.getBoundingClientRect().height < 44).map(e => e.className) };
    });
    expect(geometry.root).toBe(32);
    expect(geometry.document).toBeLessThanOrEqual(width);
    expect(geometry.overflowed, JSON.stringify(geometry.overflowDetails, null, 2)).toEqual([]);
    expect(geometry.small).toEqual([]);
    expect(outside).toEqual([]);
    expect(errors).toEqual([]);
  });
}
