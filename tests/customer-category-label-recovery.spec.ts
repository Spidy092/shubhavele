import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { stat } from 'node:fs/promises';

// Disposable static browser presentation: every API response is fictional,
// with no worker, account, guest, publication or payment operation.
test('Selected category labels recover when the catalogue is retried', async ({ page }) => {
  const origin = 'http://127.0.0.1:4322';
  const dist = resolve(process.env.CUSTOMER_DIST ?? 'dist');
  const user = { id: 'owner-fixture', email: 'owner@example.invalid', emailVerified: true };
  const designs = [
    { id: 'nam-mane', name: 'Nam Mane', category: 'housewarming' },
    { id: 'little-moon', name: 'Little Moon', category: 'baby-shower' }
  ];
  const invitations = designs.map((design, i) => ({ id: 'draft-category-' + i, version: 3 + i, draft: {
    templateId: design.id, title: 'Fictional invitation ' + (i + 1), celebrants: i ? 'Fictional family' : 'Fictional hosts',
    description: 'Fictional wording ' + i, eventDate: '2028-02-29', eventTime: '10:30', venue: 'Fictional hall',
    address: 'Fictional address', mapUrl: '', coverImageAlt: '', sections: []
  } }));
  const before = JSON.stringify(invitations);
  let catalogueRequests = 0;
  const detailReads: string[] = [], writes: string[] = [], outside: string[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== origin) { outside.push(u.origin); return route.abort(); }
    if (['image', 'media'].includes(req.resourceType())) return route.abort();
    if (req.method() !== 'GET' && req.method() !== 'HEAD') { writes.push(req.method() + ' ' + u.pathname); return route.abort(); }
    if (u.pathname.startsWith('/api/')) {
      if (u.pathname === '/api/auth/capabilities') return route.fulfill({ json: { password: true, google: false } });
      if (u.pathname === '/api/auth/get-session') return route.fulfill({ json: { user } });
      if (u.pathname === '/api/templates') {
        catalogueRequests++;
        if (catalogueRequests === 1) return route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } });
        return route.fulfill({ json: { templates: designs, invitationCreateIntentVersion: 1 } });
      }
      if (u.pathname === '/api/invitations') return route.fulfill({ json: { ownerId: user.id, invitations, pageCursor: null, nextCursor: null } });
      for (const invitation of invitations) {
        const detail = '/api/invitations/' + invitation.id;
        if (u.pathname === detail) { detailReads.push(invitation.id); return route.fulfill({ json: { invitation } }); }
        if (u.pathname === detail + '/previews') return route.fulfill({ json: { previews: [] } });
        if (u.pathname === detail + '/publication') return route.fulfill({ json: { publication: { state: 'not-published' } } });
        if (u.pathname === detail + '/orders') return route.fulfill({ json: { order: null } });
      }
      return route.fulfill({ status: 404, json: { error: 'not_found' } });
    }
    if (!/^\/(?:app\/(?:[a-z-]+\.(?:js|css))?|_astro\/[\w.-]+\.(?:js|css|woff2))$/.test(u.pathname)) return route.abort();
    let file = resolve(dist, '.' + u.pathname);
    if (!file.startsWith(dist + '/')) return route.abort();
    try { if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html'); return route.fulfill({ path: file }); }
    catch { return route.fulfill({ status: 404 }); }
  });
  await page.goto(origin + '/app/');
  const retry = page.getByRole('button', { name: 'Retry loading designs', exact: true });
  await expect(retry).toBeVisible();
  await page.locator('[data-action="open-invite"][data-id="draft-category-0"]').click();
  const form = page.locator('#draft-form'), heading = page.locator('#chosen-template');
  const names = form.locator('[name="celebrants"]');
  await expect(form).toBeVisible();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(heading).toHaveText('nam-mane');
  await expect(names).toHaveAccessibleName('Who are we celebrating?');
  const expectFields = async (i: number) => {
    for (const [field, value] of Object.entries(invitations[i].draft)) {
      if (field === 'templateId' || field === 'sections') continue;
      await expect(form.locator(`[name="${field}"]`)).toHaveValue(String(value));
    }
    await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version ' + invitations[i].version);
  };
  await expectFields(0);
  expect(catalogueRequests).toBe(1);
  await retry.click();
  await expect(retry).toBeHidden();
  await expect(page.locator('#template-select option[value="nam-mane"]')).toHaveCount(1);
  expect(catalogueRequests).toBe(2);
  // These invariant observations precede the causal label oracle.
  await expectFields(0);
  expect(detailReads).toEqual(['draft-category-0']);
  expect(writes).toEqual([]);
  expect(JSON.stringify(invitations)).toEqual(before);
  console.log('Recovered catalogue: selected heading', await heading.textContent(), 'names label', await page.locator('#draft-celebrants-label').textContent());
  await expect(heading).toHaveText('Nam Mane · Housewarming');
  await expect(names).toHaveAccessibleName('Housewarming host names (optional)');
  await page.locator('[data-action="open-invite"][data-id="draft-category-1"]').click();
  await expectFields(1);
  await expect(heading).toHaveText('Little Moon · Baby shower');
  await expect(names).toHaveAccessibleName('Who are we celebrating?');
  expect(detailReads).toEqual(['draft-category-0', 'draft-category-1']);
  expect(writes).toEqual([]); expect(outside).toEqual([]); expect(errors).toEqual([]);
  expect(JSON.stringify(invitations)).toEqual(before);
});

test('Held catalogue retry preserves a dirty field and its ordinary autosave', async ({ page }) => {
  const origin = 'http://127.0.0.1:4322';
  const dist = resolve(process.env.CUSTOMER_DIST ?? 'dist');
  const user = { id: 'owner-fixture', email: 'owner@example.invalid', emailVerified: true };
  const designs = [
    { id: 'nam-mane', name: 'Nam Mane', category: 'housewarming' },
    { id: 'little-moon', name: 'Little Moon', category: 'baby-shower' }
  ];
  const invitations = designs.map((design, i) => ({ id: 'draft-category-' + i, version: 3 + i, draft: {
    templateId: design.id, title: 'Fictional invitation ' + (i + 1), celebrants: i ? 'Fictional family' : 'Fictional hosts',
    description: 'Fictional wording ' + i, eventDate: '2028-02-29', eventTime: '10:30', venue: 'Fictional hall',
    address: 'Fictional address', mapUrl: '', coverImageAlt: '', sections: []
  } }));
  const before = JSON.stringify(invitations);
  let catalogueRequests = 0;
  let releaseCatalogue!: () => void, releaseSave!: () => void;
  const heldCatalogue = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  const heldSave = new Promise<void>(resolve => { releaseSave = resolve; });
  const expectedNames = 'Fictional hosts edited during retry';
  const expectedDraft = { ...invitations[0].draft, celebrants: expectedNames };
  const savedRequests: unknown[] = [];
  const detailReads: string[] = [], writes: string[] = [], outside: string[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== origin) { outside.push(u.origin); return route.abort(); }
    if (['image', 'media'].includes(req.resourceType())) return route.abort();
    if (req.method() === 'PUT' && u.pathname === '/api/invitations/' + invitations[0].id) {
      const payload = req.postDataJSON();
      savedRequests.push(payload);
      if (savedRequests.length !== 1 || payload.version !== 3) return route.fulfill({ status: 409, json: { error: 'version_conflict' } });
      await heldSave;
      invitations[0].draft = payload.draft;
      invitations[0].version += 1;
      return route.fulfill({ json: { invitation: invitations[0] } });
    }
    if (req.method() !== 'GET' && req.method() !== 'HEAD') { writes.push(req.method() + ' ' + u.pathname); return route.abort(); }
    if (u.pathname.startsWith('/api/')) {
      if (u.pathname === '/api/auth/capabilities') return route.fulfill({ json: { password: true, google: false } });
      if (u.pathname === '/api/auth/get-session') return route.fulfill({ json: { user } });
      if (u.pathname === '/api/templates') {
        catalogueRequests++;
        if (catalogueRequests === 1) return route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } });
        await heldCatalogue;
        return route.fulfill({ json: { templates: designs, invitationCreateIntentVersion: 1 } });
      }
      if (u.pathname === '/api/invitations') return route.fulfill({ json: { ownerId: user.id, invitations, pageCursor: null, nextCursor: null } });
      for (const invitation of invitations) {
        const detail = '/api/invitations/' + invitation.id;
        if (u.pathname === detail) { detailReads.push(invitation.id); return route.fulfill({ json: { invitation } }); }
        if (u.pathname === detail + '/previews') return route.fulfill({ json: { previews: [] } });
        if (u.pathname === detail + '/publication') return route.fulfill({ json: { publication: { state: 'not-published' } } });
        if (u.pathname === detail + '/orders') return route.fulfill({ json: { order: null } });
      }
      return route.fulfill({ status: 404, json: { error: 'not_found' } });
    }
    if (!/^\/(?:app\/(?:[a-z-]+\.(?:js|css))?|_astro\/[\w.-]+\.(?:js|css|woff2))$/.test(u.pathname)) return route.abort();
    let file = resolve(dist, '.' + u.pathname);
    if (!file.startsWith(dist + '/')) return route.abort();
    try { if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html'); return route.fulfill({ path: file }); }
    catch { return route.fulfill({ status: 404 }); }
  });
  try {
    await page.goto(origin + '/app/');
    const retry = page.getByRole('button', { name: 'Retry loading designs', exact: true });
    await expect(retry).toBeVisible();
    await page.locator('[data-action="open-invite"][data-id="draft-category-0"]').click();
    const form = page.locator('#draft-form'), heading = page.locator('#chosen-template');
    const names = form.locator('[name="celebrants"]');
    await expect(form).toBeVisible();
    await expect(page.locator('#save-state')).toHaveText('Saved');
    await expect(heading).toHaveText('nam-mane');
    await expect(names).toHaveAccessibleName('Who are we celebrating?');
    await retry.click();
    await expect.poll(() => catalogueRequests).toBe(2);
    await expect(retry).toBeDisabled();
    await names.fill(expectedNames);
    await expect(names).toBeFocused();
    // Hold the ordinary autosave ACK so the dirty-value preservation is observed
    // independently from server readback. The retry retains its existing focus policy.
    await expect.poll(() => savedRequests.length).toBe(1);
    expect(savedRequests).toEqual([{ version: 3, draft: expectedDraft }]);
    expect(JSON.stringify(invitations)).toEqual(before);
    releaseCatalogue();
    await expect(retry).toBeHidden();
    await expect(page.locator('#template-select')).toBeFocused();
    await expect(heading).toHaveText('Nam Mane · Housewarming');
    await expect(names).toHaveAccessibleName('Housewarming host names (optional)');
    await expect(names).toHaveValue(expectedNames);
    await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
    expect(detailReads).toEqual(['draft-category-0']);
    expect(JSON.stringify(invitations)).toEqual(before);
    releaseSave();
    await expect(page.locator('#save-state')).toHaveText('Saved');
    await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 4');
    await expect(names).toHaveValue(expectedNames);
    for (const [field, value] of Object.entries(expectedDraft)) {
      if (field === 'templateId' || field === 'sections') continue;
      await expect(form.locator(`[name="${field}"]`)).toHaveValue(String(value));
    }
    expect(savedRequests).toEqual([{ version: 3, draft: expectedDraft }]);
    expect(invitations[0]).toEqual({ id: 'draft-category-0', version: 4, draft: expectedDraft });
    expect(invitations[1]).toEqual(JSON.parse(before)[1]);
    expect(detailReads).toEqual(['draft-category-0']);
    expect(writes).toEqual([]); expect(outside).toEqual([]); expect(errors).toEqual([]);
  } finally { releaseCatalogue(); releaseSave(); }
});
