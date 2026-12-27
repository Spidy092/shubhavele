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
