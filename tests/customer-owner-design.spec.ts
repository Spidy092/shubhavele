import { test, expect, type Page } from '@playwright/test';

const origin = 'http://127.0.0.1:4322';
const stage = process.env.CUSTOMER_CAPTURE;
const viewports = [[320, 740], [360, 800], [390, 844], [768, 1024], [1440, 900]] as const;

async function ownerFixture(page: Page, failFirstSave = false) {
  const user = { id: 'owner-fixture', email: 'owner@example.invalid', emailVerified: true };
  const design = { id: 'mysuru-royal', name: 'Mysuru Royal', category: 'wedding' };
  const invitation = {
    id: 'draft-mysuru', version: 1,
    draft: {
      templateId: design.id, title: 'Mysuru Royal', celebrants: 'Aarav & Meera',
      description: 'Together with our families, we invite you to celebrate our wedding.',
      eventDate: '2027-02-14', eventTime: '10:30', venue: 'Lalitha Mahal Palace',
      address: 'Mysuru, Karnataka', sections: []
    }
  };
  const detail = '/api/invitations/' + invitation.id;
  const reads: Record<string, unknown> = {
    '/api/auth/capabilities': { password: true, google: false },
    '/api/auth/get-session': { user },
    '/api/templates': { templates: [design,
      { id: 'naadu', name: 'Naadu', category: 'wedding' },
      { id: 'lotus-lights', name: 'Lotus Lights', category: 'wedding' },
      { id: 'mallige-morning', name: 'Mallige Morning', category: 'wedding' },
      { id: 'marigold-courtyard', name: 'Marigold Courtyard', category: 'wedding' },
      { id: 'little-moon', name: 'Little Moon', category: 'baby-shower' }
    ], invitationCreateIntentVersion: 1 },
    '/api/invitations': { ownerId: user.id, invitations: [invitation], pageCursor: null, nextCursor: null },
    [detail]: { invitation },
    [detail + '/previews']: { previews: [] },
    [detail + '/publication']: { publication: { state: 'not-published' } },
    [detail + '/orders']: { order: null }
  };
  let signedIn = true;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.method() === 'POST' && url.pathname === '/api/auth/sign-out') {
      signedIn = false;
      return route.fulfill({ json: { success: true } });
    }
    if (!signedIn && url.pathname.startsWith('/api/invitations')) {
      return route.fulfill({ status: 401, json: { error: 'unauthorized' } });
    }
    if (request.method() === 'GET') {
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname === '/api/auth/get-session' && !signedIn) {
        return route.fulfill({ contentType: 'application/json', body: 'null' });
      }
      if (url.pathname in reads) return route.fulfill({ json: reads[url.pathname] });
      return route.fulfill({ status: 404, json: { error: 'not_found' } });
    }
    if (request.method() === 'PUT' && url.pathname === detail) {
      if (failFirstSave) {
        failFirstSave = false;
        return route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } });
      }
      const body = request.postDataJSON();
      if (body.version !== invitation.version) return route.fulfill({ status: 409, json: { error: 'version_conflict' } });
      invitation.draft = body.draft;
      invitation.version++;
      return route.fulfill({ json: { invitation } });
    }
    return route.abort();
  });
  return invitation;
}

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
for (const [width, height] of viewports) {
  test('Owner opens, edits and saves Mysuru Royal at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const invitation = await ownerFixture(page);
    const capture = async (name: string) => {
      if (stage !== 'before' && stage !== 'after') return;
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: '/tmp/customer-' + stage + '/' + name + '-' + width + '.png', animations: 'disabled' });
    };
    await page.goto(origin + '/app/');
    const open = page.locator('[data-action="open-invite"][data-id="draft-mysuru"]');
    await expect(open).toBeVisible();
    await capture('dashboard');
    await open.press('Enter');
    const form = page.locator('#draft-form');
    await expect(form).toBeVisible();
    await expect(page.locator('#chosen-template')).toContainText('Mysuru Royal');
    const names = form.locator('[name="celebrants"]');
    await expect(names).toHaveValue('Aarav & Meera');
    const proof = page.locator('.customer-proof');
    if (stage !== 'before') await expect(proof).toBeVisible();
    await capture('editor');
    if (stage !== 'before') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await names.fill('Tara & Dev');
    if (stage !== 'before') await expect(proof).toContainText('Tara & Dev');
    const save = stage === 'before' ? form.locator('button[type="submit"]') : page.locator('#draft-save-primary');
    if (stage !== 'before') await expect(save).toHaveAttribute('form', 'draft-form');
    await save.click();
    await expect(page.locator('#save-state')).toContainText('Saved');
    expect(invitation.draft.celebrants).toBe('Tara & Dev');
    expect(invitation.version).toBe(2);
    expect(errors).toEqual([]);
  });
}

test('At doubled text size, recover a failed owner save without losing the edit', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const invitation = await ownerFixture(page, true);
  await page.goto(origin + '/app/');
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
  await page.locator('[data-action="open-invite"][data-id="draft-mysuru"]').press('Enter');
  const venue = page.locator('#draft-form [name="venue"]');
  await venue.fill('Sample Hall');
  await expect(page.locator('#draft-save-failure')).toBeVisible();
  if (stage !== 'before') await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'error');
  await expect(venue).toHaveValue('Sample Hall');
  expect(invitation.version).toBe(1);
  await page.locator('#draft-save-retry').press('Enter');
  await expect(page.locator('#draft-save-failure')).toBeHidden();
  await expect(page.locator('#save-state')).toContainText('Saved');
  expect(invitation.draft.venue).toBe('Sample Hall');
  expect(invitation.version).toBe(2);
  if (stage !== 'before') {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

test.describe('Owner wording and private preview', () => {
  test.skip(stage === 'before', 'The original editor has no wording panel.');
  test.use({ viewport: { width: 390, height: 844 } });

  async function openEditor(page: Page) {
    await page.goto(origin + '/app/');
    await page.locator('[data-action="open-invite"][data-id="draft-mysuru"]').press('Enter');
    await expect(page.locator('#editor-title')).toBeFocused();
    await expect(page.locator('#draft-form')).toBeVisible();
  }

  test('Keyboard expands and collapses the mobile wording with the selected artwork', async ({ page }) => {
    await ownerFixture(page);
    await openEditor(page);
    const toggle = page.locator('.customer-proof button');
    const paper = page.locator('#customer-paper');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(paper).toBeHidden();
    await toggle.press('Space');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName(/Hide draft wording/);
    await expect(paper).toBeVisible();
    await expect(paper).toContainText('Aarav & Meera');
    await expect(paper).toContainText('14 February 2027');
    const art = paper.locator('img');
    await expect(art).toBeVisible();
    await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(art).toHaveAttribute('src', await page.locator('.customer-proof').evaluate(node =>
      JSON.parse(node.getAttribute('data-artwork')!)['mysuru-royal']));
    await page.keyboard.press('Enter');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(paper).toBeHidden();
  });

  test('An unrecognised template shows its wording without borrowed artwork', async ({ page }) => {
    const invitation = await ownerFixture(page);
    invitation.draft.templateId = 'fixture-without-art';
    invitation.draft.title = 'Family celebration';
    await openEditor(page);
    await page.locator('.customer-proof button').press('Enter');
    await expect(page.locator('#customer-paper')).toBeVisible();
    await expect(page.locator('#customer-paper')).toContainText('Family celebration');
    await expect(page.locator('.customer-proof img[src]')).toHaveCount(0);
  });

  test('Keyboard preview waits for a confirmed save before navigating to the local private link', async ({ page, context }) => {
    const invitation = await ownerFixture(page);
    const url = origin + '/preview/' + invitation.id + '/';
    const requestedVersions: number[] = [];
    // The first navigation in a popup is intercepted at context level.
    await context.route(url, async route => {
      requestedVersions.push(invitation.version);
      await route.fulfill({ contentType: 'text/plain', body: invitation.draft.title });
    });
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route(origin + '/api/invitations/' + invitation.id, async route => {
      if (route.request().method() === 'PUT') await gate;
      await route.fallback();
    });
    await openEditor(page);
    const preview = page.locator('#private-preview');
    await expect(preview).toHaveAttribute('href', '/preview/' + invitation.id + '/');
    await expect(preview).toHaveAttribute('rel', /noopener/);
    await page.locator('#draft-form [name="title"]').fill('Private sample event');
    // Reverse through the real form rather than assigning focus to the link.
    const save = page.locator('#draft-save-primary');
    for (let i = 0; i < 12 && !(await save.evaluate(el => document.activeElement === el)); i++) {
      await page.keyboard.press('Shift+Tab');
    }
    await expect(save).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(preview).toBeFocused();
    const popupPromise = page.waitForEvent('popup');
    try {
      await page.keyboard.press('Enter');
      await expect(preview).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('#private-preview-feedback')).toBeVisible();
      expect(requestedVersions).toEqual([]);
    } finally {
      release();
    }
    const popup = await popupPromise;
    await expect(popup).toHaveURL(url);
    await expect(popup.locator('body')).toHaveText('Private sample event');
    expect(requestedVersions).toEqual([2]);
    expect(await popup.evaluate(() => window.opener === null)).toBe(true);
    await popup.close();
    await expect(preview).not.toHaveAttribute('aria-busy', 'true');
  });

  test('Signing out clears the draft, wording and private link on the signed-out page', async ({ page }) => {
    const invitation = await ownerFixture(page);
    await openEditor(page);
    await page.locator('.customer-proof button').press('Enter');
    await expect(page.locator('#customer-paper')).toContainText(invitation.draft.celebrants);
    await page.locator('#sign-out').press('Enter');
    await expect(page.locator('#auth')).toBeVisible();
    await expect(page.locator('#workspace')).toBeHidden();
    await expect(page.locator('.customer-proof')).toBeHidden();
    await expect(page.locator('.customer-proof img[src]')).toHaveCount(0);
    await expect(page.locator('#draft-form [name="celebrants"]')).toHaveValue('');
    await expect(page.locator('body')).not.toContainText(invitation.draft.celebrants);
    await expect(page.locator('#private-preview')).not.toHaveAttribute('href', /draft-mysuru/);
  });
});

test('Filter and select a design without creating a draft', async ({ page }) => {
  test.skip(stage === 'before', 'The original dashboard has no visual picker.');
  await ownerFixture(page);
  const writes: string[] = [];
  page.on('request', request => {
    if (request.method() !== 'GET') writes.push(request.url());
  });
  await page.goto(origin + '/app/');
  const options = page.locator('.customer-options');
  await page.getByRole('button', { name: 'Baby shower', exact: true }).press('Enter');
  await expect(options.locator('button:visible')).toHaveCount(1);
  await options.getByRole('button', { name: 'Little Moon' }).press('Space');
  await expect(page.locator('#template-select')).toHaveValue('little-moon');
  await page.locator('#template-select').selectOption('naadu');
  await expect(options.getByRole('button', { name: 'Naadu' })).toHaveAttribute('aria-pressed','true');
  expect(writes).toEqual([]);
});


// Native browser font preference changes rem media thresholds as well as text.
// No CSS root override; the original screenshot mock is not a native owner test.
test.describe('True enlarged browser text, failed artwork and visible editor actions', () => {
  test.skip(stage === 'before', 'Correction applies to the redesigned editor.');
  test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=32'] } });
  for (const width of [320, 390]) {
    test('Private editor reflows at native 32px default ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('about:blank');
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(32);
      const invitation = await ownerFixture(page);
      invitation.draft.celebrants = 'Fictional Ananya and Kiran ಕುಟುಂಬ celebration family gathering and friends';
      invitation.draft.venue = 'Fictional celebration hall with a long venue name and address';
      await page.route('**/art/**', route => route.abort('blockedbyclient'));
      await page.goto(origin + '/app/');
      await page.locator('[data-action="open-invite"][data-id="draft-mysuru"]').press('Enter');
      await expect(page.locator('#editor-title')).toBeFocused();
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(32);
      const preview = page.locator('#private-preview');
      await expect(preview).toBeVisible();
      const rect = await preview.boundingBox();
      expect(rect && rect.y >= 0 && rect.y + rect.height <= 844).toBeTruthy();
      const toggle = page.locator('.customer-proof button');
      await toggle.press('Enter');
      await expect(toggle).toHaveAccessibleName('Hide draft wording');
      const paper = page.locator('#customer-paper');
      await expect(paper).toBeVisible();
      await expect(paper).toContainText(invitation.draft.celebrants);
      await expect(paper).toContainText(invitation.draft.venue);
      await expect(paper.locator('img')).toBeHidden();
      expect(await paper.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      const labelLines = await toggle.locator('span').evaluate(e => {const r=document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].filter(x=>x.width>0).length;});
      expect(labelLines).toBeLessThanOrEqual(3);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole('link', { name: 'Sharing status', exact: true }).press('Enter');
      await expect(page.locator('#sharing-title')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('#formal-sharing-panel a[href="#editor-title"]')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#editor-title')).toBeFocused();
    });
  }
});
