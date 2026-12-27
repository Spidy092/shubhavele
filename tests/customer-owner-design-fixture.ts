import type { Page } from '@playwright/test';

const origin = 'http://127.0.0.1:4322';

export async function ownerFixture(page: Page, failFirstSave = false) {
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
