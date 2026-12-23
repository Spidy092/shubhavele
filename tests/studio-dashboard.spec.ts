import { expect, test, type Page, type Route } from '@playwright/test';

const demoId = 'demo-invitation';
const path = '/api/invitations/' + demoId;
type FixtureDraft = { templateId: string; title: string; sections: Array<{ title: string; enabled: boolean }>; coverImageAssetId?: string };
const initial: FixtureDraft = { templateId: 'classic-ivory', title: 'Sample invitation', sections: [] };
const user = { id: 'demo-user', name: 'Example Host', email: 'host@example.test', emailVerified: true };
const reply = (route: Route, json: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });

function samplePage(page: Page, options: { signedIn?: boolean; gate?: boolean; empty?: boolean; failFirst?: boolean } = {}) {
  let signedIn = options.signedIn ?? true;
  let created = !options.empty;
  let version = 1;
  let draft = structuredClone(initial);
  let failedOnce = false;
  let snapshots = 0;
  let state = 'active';
  let checkoutCreated = false;
  let live = false;
  const requests: { path: string; method: string; data?: any }[] = [];
  const order = () => ({ orderId: 'test-order-id', invitationId: demoId, status: state, amountPaisa: 10000, currency: 'INR', entitled: state === 'paid', paymentSessionId: 'sandbox-fixture', paymentMode: 'sandbox' });
  const operation = page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    let data;
    try { data = req.postDataJSON(); } catch { data = null; }
    requests.push({ path: p, method, data });
    if (p === '/api/templates') return reply(route, {
      templates: [{ id: 'classic-ivory', name: 'Classic Ivory' }], sharedPreviewsEnabled: !!options.gate,
      checkoutEnabled: !!options.gate, sandboxPrice: options.gate ? { amountPaisa: 10000, currency: 'INR' } : null,
    });
    if (p === '/api/auth/capabilities') return reply(route, { google: true, password: true });
    if (p === '/api/auth/get-session') return reply(route, signedIn ? { user, session: {} } : null);
    if (p === '/api/auth/sign-in/email') { signedIn = true; return reply(route, { user }); }
    if (p === '/api/auth/sign-in/social') return reply(route, { url: 'https://accounts.google.com/o/oauth2/v2/auth' });
    if (p === '/api/auth/reset-password' || p === '/api/auth/request-password-reset') return reply(route, { status: true });
    if (p === '/api/invitations' && method === 'GET') return reply(route, { invitations: created ? [{ id: demoId, version, draft }] : [] });
    if (p === '/api/invitations' && method === 'POST') { created = true; return reply(route, { id: demoId, version, draft }, 201); }
    if (p === path && method === 'GET') return reply(route, { id: demoId, version, draft });
    if (p === path && method === 'PUT') {
      if (options.failFirst && !failedOnce) {
        failedOnce = true;
        version += 1;
        draft = { ...draft, title: 'Saved from another tab' };
        return reply(route, { error: 'version_conflict', id: demoId, version, draft }, 409);
      }
      expect(data.version).toBe(version);
      draft = data.draft;
      version += 1;
      return reply(route, { id: demoId, version, draft });
    }
    if (p === path + '/uploads') return reply(route, { id: 'demo-asset-one', url: path + '/uploads/demo-asset-one' }, 201);
    if (p === path + '/publication') return reply(route, { state: live ? 'live' : 'not-published', entitled: state === 'paid', url: live ? '/i/example-permalink/' : null, pending: null });
    if (p === path + '/previews' && method === 'POST') {
      snapshots += 1;
      return reply(route, { id: 'example-preview-link', url: '/share-preview/example-preview-link/', expiresAt: Date.now() + 3600000, recipients: data.memberEmails }, 201);
    }
    if (p === path + '/previews') return reply(route, { previews: snapshots ? [{ id: 'example-preview-link', url: '/share-preview/example-preview-link/', expiresAt: Date.now() + 3600000 }] : [] });
    if (p === path + '/orders') {
      if (method === 'GET') return reply(route, {order:checkoutCreated ? {...order(), paymentSessionId:undefined} : null});
      checkoutCreated=true;
      return reply(route, order());
    }
    if (p === '/api/orders/test-order-id') { if (method === 'POST') state = 'paid'; return reply(route, order()); }
    if (p === path + '/publish') { live = true; return reply(route, { generation: 1 }, 202); }
    return reply(route, { error: 'not_found' }, 404);
  });
  return { operation, requests, draft: () => draft };
}

test('signed-out studio offers configured sign-in methods and email can open the dashboard', async ({ page }) => {
  const api = samplePage(page, { signedIn: false, empty: true });
  await api.operation;
  await page.goto('/app/');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('host@example.test');
  await page.getByLabel('Password', { exact: true }).fill('long-sample-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your invitations' })).toBeVisible();
  await expect(page.getByText('No invitations yet.')).toBeVisible();
});

test('creates an invitation, autosaves upload and ordered sections, and hides disabled sharing and checkout', async ({ page }, testInfo) => {
  const api = samplePage(page, { empty: true });
  await api.operation;
  await page.goto('/app/?template=classic-ivory');
  await expect(page.getByLabel('Invitation template')).toHaveValue('classic-ivory');
  await page.getByRole('button', { name: 'Create a draft' }).click();
  await expect(page.getByRole('heading', { name: 'Edit invitation' })).toBeVisible();
  await page.getByLabel('Invitation title').fill('Garden celebration');
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByLabel('Section 1 title').fill('Custom message');
  await page.getByLabel('Section type').selectOption('schedule');
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByLabel('Section 2 title').fill('Lunch schedule');
  await page.getByRole('button', { name: 'Move up' }).filter({ visible: true }).last().click();
  await page.getByLabel('Show this section').last().uncheck();
  await page.getByLabel('Upload a cover image').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from('fixture') });
  await expect(page.getByText('Cover image attached.')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  expect(api.draft().title).toBe('Garden celebration');
  expect(api.draft().sections.map((s) => [s.title,s.enabled])).toEqual([['Lunch schedule',true],['Custom message',false]]);
  expect(api.draft().coverImageAssetId).toBe('demo-asset-one');
  await expect(page.getByRole('button', { name: 'Create shareable preview' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Continue to checkout' })).toBeHidden();
  for (const width of [1440,768,390,360,320]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.STUDIO_CAPTURE === '1' && width > 320) {
      await testInfo.attach('studio-' + width, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    }
  }
});

test('preserves conflicting local edits until the user chooses a resolution', async ({ page }) => {
  const api = samplePage(page, { failFirst: true });
  await api.operation;
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Sample invitation' }).click();
  await page.getByLabel('Invitation title').fill('Still my local edit');
  await expect(page.locator('#conflict')).toBeVisible();
  await expect(page.getByLabel('Invitation title')).toHaveValue('Still my local edit');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Use saved version' }).click();
  await expect(page.getByLabel('Invitation title')).toHaveValue('Saved from another tab');
  await expect(page.locator('#conflict')).toBeHidden();
});

test('gated sandbox workflow uses the configured amount and waits for server proof before publishing', async ({ page }) => {
  const api = samplePage(page, { gate: true });
  await api.operation;
  await page.route('https://sdk.cashfree.com/js/v3/cashfree.js', route => route.fulfill({
    contentType: 'text/javascript', body: 'window.Cashfree = (options) => ({ checkout: async (params) => { window.testCheckout = { options, params }; return {}; } });',
  }));
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Sample invitation' }).click();
  await page.getByLabel('Recipient emails').fill('guest@example.test');
  await page.getByRole('button', { name: 'Create shareable preview' }).click();
  await expect(page.getByRole('link', { name: 'Open shareable preview' })).toHaveAttribute('href', /\/share-preview\/example-preview-link\/$/);
  const previewRequest = api.requests.find((r) => r.path === path + '/previews' && r.method === 'POST');
  expect(previewRequest?.data.memberEmails).toEqual(['guest@example.test']);
  await expect(page.getByText('Sandbox test only:', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish invitation' })).toBeHidden();
  await page.getByLabel('Customer phone').fill('9000000000');
  await page.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).testCheckout?.options.mode)).toBe('sandbox');
  await page.getByRole('button', { name: 'Check payment status' }).click();
  await page.getByRole('button', { name: 'Publish invitation' }).click();
  await expect(page.getByRole('link', { name: 'Open permanent invitation' })).toHaveAttribute('href', /\/i\/example-permalink\/$/);
  await expect(page.getByRole('button', { name: 'Republish saved changes' })).toBeVisible();
});

test('removes reset token from the URL and passes it only to the reset request', async ({ page }) => {
  const api = samplePage(page, { signedIn: false });
  await api.operation;
  await page.goto('/app/?mode=reset&token=synthetic-reset-test-token');
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await expect(page).not.toHaveURL(/token=/);
  await page.getByLabel('Password', { exact: true }).fill('test-new-password-123');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('Password updated. Sign in with your new password.')).toBeVisible();
  expect(api.requests.find((r) => r.path === '/api/auth/reset-password')?.data.token).toBe('synthetic-reset-test-token');
  await expect(page).toHaveURL(/\/app\/$/);
});

test('password recovery keeps only a recognized checkout reference on a fixed app route', async ({ page }) => {
  const api = samplePage(page, { signedIn: false });
  await api.operation;
  const valid = 'shv_0123456789abcdef0123456789abcdef';
  for (const [field, reference, expected] of [
    ['order_id', 'not-an-order', '/app/?mode=reset'],
    ['orderId', valid, '/app/?mode=reset&order_id=' + valid],
  ]) {
    const query = new URLSearchParams({ [field]: reference, next: 'https://example.invalid/app/' });
    await page.goto('/app/?' + query);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email', { exact: true }).fill('host@example.test');
    await page.getByRole('button', { name: 'Send recovery email' }).click();
    await expect(page.locator('#auth-result')).toContainText('check your inbox');
    const request = api.requests.filter(r => r.path === '/api/auth/request-password-reset').at(-1);
    expect(request?.data).toEqual({ email: 'host@example.test', redirectTo: expected });
  }
  expect(api.requests.filter(r => r.path.startsWith('/api/orders/'))).toEqual([]);
});

test('test release does not collect credentials when Pages serves its HTML fallback for API routes', async ({ page }) => {
  const apiPaths: string[] = [];
  await page.route('**/api/**', (route) => {
    apiPaths.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Pages fallback</title>' });
  });
  await page.goto('/app/');
  await expect(page.getByText('This test site is online. Account setup is not connected here yet, so editing and checkout are unavailable.')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeHidden();
  expect(apiPaths).toEqual(['/api/auth/capabilities']);
});

test('paid republish retry uses the existing generation and keeps the existing guest link', async ({page}) => {
  let retried=false;
  const writes:{path:string,body:any}[]=[];
  await page.route('**/api/**',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname,method=req.method();
    if(method!=='GET'&&method!=='HEAD')writes.push({path:p,body:req.postDataJSON()});
    if(p==='/api/auth/capabilities')return reply(route,{google:false,password:true});
    if(p==='/api/auth/get-session')return reply(route,{user,session:{}});
    if(p==='/api/templates')return reply(route,{templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:true,sandboxPrice:{amountPaisa:10000,currency:'INR'}});
    if(p==='/api/invitations')return reply(route,{invitations:[{id:demoId,version:1,draft:initial}]});
    if(p===path)return reply(route,{id:demoId,version:1,draft:initial});
    if(p===path+'/previews')return reply(route,{previews:[]});
    if(p===path+'/publication'){
      if(method==='POST')retried=true;
      return reply(route,{state:'live',entitled:true,url:'/i/sample-link/',liveGeneration:retried?2:1,pending:retried?null:{kind:'live',work_state:'retry',generation:2}});
    }
    return reply(route,{error:'not_found'},404);
  });
  await page.goto('/app/?invitation='+demoId);
  const link=page.getByRole('link',{name:'Open permanent invitation'});
  await expect(link).toHaveAttribute('href',/\/i\/sample-link\/$/);
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  await expect(page.locator('#publication-status')).toContainText('last published version');
  await page.getByRole('button',{name:'Retry publishing (no extra payment)'}).click();
  await expect(page.locator('#studio-status')).toContainText('same link');
  await expect(link).toHaveAttribute('href',/\/i\/sample-link\/$/);
  expect(writes).toEqual([{path:path+'/publication',body:{generation:2}}]);
});

function publicationRetryBoundary(page: Page, handleRetry: (route: Route) => Promise<void>, readLive: () => number | null) {
  const fixture = samplePage(page, {gate:true});
  const retries: unknown[] = [];
  const guestPath = '/i/sample-link/';
  const operation = (async () => {
    await fixture.operation;
    await page.route('**'+path+'/publication', route => {
      if (route.request().method() === 'POST') {
        retries.push(route.request().postDataJSON());
        return handleRetry(route);
      }
      const generation = readLive();
      if (generation === null) return reply(route, {error:'temporary_failure'}, 503);
      return reply(route, {state:'live',entitled:true,url:guestPath,liveGeneration:generation,
        pending:generation===1 ? {kind:'live',work_state:'retry',generation:2} : null});
    });
  })();
  return {operation, retries, guestPath, otherWrites:() => fixture.requests.filter(row =>
    row.method==='POST' && (row.path.endsWith('/orders') || row.path.endsWith('/publish')))};
}

test('lost publication retry response reports success only after the exact generation is read back',async({page})=>{
  let generation = 1;
  const fixture = publicationRetryBoundary(page,route=>{generation=2;return route.abort('timedout');},()=>generation);
  await fixture.operation;
  await page.goto('/app/?invitation='+demoId);
  const retry=page.getByRole('button',{name:'Retry publishing (no extra payment)'});
  await retry.click();
  await expect(page.locator('#studio-status')).toContainText('The new version is published at the same link.');
  await expect(page.locator('#studio-error')).toBeHidden();
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  await expect(retry).toBeHidden();
  expect(fixture.retries).toEqual([{generation:2}]);
  expect(fixture.otherWrites()).toEqual([]);
});

test('ambiguous publication retry holds another write and labels the old guest link until status recovers',async({page})=>{
  let generation: number | null = 1;
  const fixture = publicationRetryBoundary(page,route=>{generation=null;return route.abort('timedout');},()=>generation);
  await fixture.operation;
  await page.goto('/app/?invitation='+demoId);
  const retry=page.getByRole('button',{name:'Retry publishing (no extra payment)'});
  await retry.click();
  await expect(page.locator('#publication-status')).toContainText('publishing status is not confirmed');
  await expect(retry).toBeHidden();
  await expect(page.getByRole('button',{name:'Republish saved changes'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toBeHidden();
  await expect(page.getByRole('link',{name:'Open last known guest link'})).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  const check=page.getByRole('button',{name:'Check publishing status'});
  await expect(check).toBeFocused();
  await check.click();
  await expect(page.locator('#studio-error')).toContainText('Check again before sharing or retrying');
  generation=2;
  await check.click();
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  expect(fixture.retries).toEqual([{generation:2}]);
  expect(fixture.otherWrites()).toEqual([]);
});

test('publication retry does not report the selected version live when it was superseded',async({page})=>{
  const fixture = publicationRetryBoundary(page,route=>reply(route,{state:'live',entitled:true,url:'/i/sample-link/',liveGeneration:3,pending:null}),()=>1);
  await fixture.operation;
  await page.goto('/app/?invitation='+demoId);
  await page.getByRole('button',{name:'Retry publishing (no extra payment)'}).click();
  await expect(page.locator('#studio-status')).toContainText('A later version is already published at this link.');
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  expect(fixture.retries).toEqual([{generation:2}]);
  expect(fixture.otherWrites()).toEqual([]);
});

test('paid missing photo recovery offers both private previews and requires separate version confirmation',async({page})=>{
  const fixture=samplePage(page,{gate:true});
  await fixture.operation;
  const writes:Record<string,unknown>[]=[];
  let queued=false, live=false;
  const purchasedOrder='shv_'+'6'.repeat(32);
  const uidPath='/i/fixed-paid-link/';
  await page.route('**'+path+'/publication',route=>reply(route,{
    state:live?'live':'not-published',url:live?uidPath:null,entitled:true,liveGeneration:live?2:0,
    checkoutOrderId:queued?undefined:purchasedOrder,
    pending:live?null:queued?{generation:2,kind:'live',work_state:'queued'}:{
      generation:1,kind:'live',work_state:'retry',last_error:'publication-media-unavailable',replaceable:true},
  }));
  await page.route('**'+path+'/publish',route=>{
    writes.push(route.request().postDataJSON());
    queued=true;
    return reply(route,{generation:2,kind:'live'},202);
  });
  await page.goto('/app/?invitation='+demoId);
  const review=page.getByRole('button',{name:'Review a corrected version'});
  const confirm=page.getByRole('button',{name:'Publish this corrected version'});
  const original=page.getByRole('link',{name:'Preview purchased version (private)'});
  const corrected=page.getByRole('link',{name:'Preview corrected version (private)'});
  const title=page.getByLabel('Invitation title');
  await expect(page.locator('#publication-status')).toContainText('A photo in the purchased version is unavailable');
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Retry publishing (no extra payment)'})).toBeVisible();
  await title.fill('Corrected saved fixture');
  await review.click();
  await expect(page.getByRole('heading',{name:'Choose what guests will see'})).toBeFocused();
  await expect(original).toHaveAttribute('href','/preview/'+demoId+'/checkout/'+purchasedOrder+'/');
  await expect(corrected).toHaveAttribute('href','/preview/'+demoId+'/?correction=2');
  expect(writes).toEqual([]);
  await page.getByRole('button',{name:'Keep purchased version'}).click();
  await expect(confirm).toBeHidden();
  await expect(review).toBeFocused();
  await review.click();
  await title.fill('An edited correction needs another review');
  await expect(confirm).toBeHidden();
  await review.click();
  await expect(corrected).toHaveAttribute('href','/preview/'+demoId+'/?correction=3');
  await confirm.click();
  await expect(page.locator('#publication-status')).toContainText('is being published');
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toBeHidden();
  expect(writes).toEqual([{idempotencyKey:expect.any(String),replacesFailedGeneration:1,draftVersion:3}]);
  expect(fixture.requests.filter(row=>row.method==='POST'&&row.path.endsWith('/orders'))).toEqual([]);
  live=true;
  await page.getByRole('button',{name:'Check publishing status'}).click();
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toHaveAttribute('href',new RegExp(uidPath+'$'));
  await expect(review).toBeHidden();
});

for (const ending of ['stale', 'superseded'] as const) {
  test('paid correction handles a '+ending+' confirmation without claiming the requested version is live',async({page})=>{
    const fixture=samplePage(page,{gate:true});
    await fixture.operation;
    const paidOrderId='shv_'+'7'.repeat(32);
    let submitted=false;
    let posts=0;
    const latest={version:3,draft:{...initial,title:'Saved later in another tab'}};
    await page.route('**'+path,async r=>{
      if (r.request().method()==='GET'&&submitted&&ending==='stale')return reply(r,{id:demoId,...latest});
      await r.fallback();
    });
    await page.route('**'+path+'/publication',r=>{
      if (submitted&&ending==='superseded')return reply(r,{state:'live',liveGeneration:3,entitled:true,url:'/i/fixed-paid-link/',pending:null});
      return reply(r,{state:'not-published',liveGeneration:0,entitled:true,url:null,checkoutOrderId:paidOrderId,
        pending:{kind:'live',generation:1,work_state:'retry',replaceable:true}});
    });
    await page.route('**'+path+'/publish',r=>{
      submitted=true;
      posts++;
      return ending==='stale'?reply(r,{error:'publication-correction-changed'},409):reply(r,{generation:2},202);
    });
    await page.goto('/app/?invitation='+demoId);
    const title=page.getByLabel('Invitation title');
    const review=page.getByRole('button',{name:'Review a corrected version'});
    const confirm=page.getByRole('button',{name:'Publish this corrected version'});
    await title.fill('Local reviewed draft');
    await review.click();
    await confirm.click();
    await expect(confirm).toBeHidden();
    if(ending==='stale'){
      await expect(page.locator('#studio-error')).toContainText('The saved draft or publishing status changed');
      await expect(page.getByRole('button',{name:'Check publishing status'})).toBeFocused();
      await review.click();
      await expect(page.locator('#studio-error')).toContainText('The saved draft or publishing status changed');
      await expect(confirm).toBeHidden();
      await expect(title).toHaveValue('Local reviewed draft');
    }else{
      await expect(page.locator('#studio-status')).toContainText('A later version is already published at this link.');
      await expect(page.locator('#studio-status')).not.toContainText('Your permanent invitation link is ready.');
      await expect(page.getByRole('link',{name:'Open permanent invitation'})).toBeVisible();
    }
    expect(posts).toBe(1);
    expect(fixture.requests.filter(row=>row.method==='POST'&&row.path.endsWith('/orders'))).toEqual([]);
  });
}

const checkFirstCheckout = 'Checkout hasn’t been confirmed. Check the existing payment before trying again.';
const missingCheckoutPhoto = 'A photo in this saved invitation isn’t available. Replace or remove it, save your changes, then try checkout again.';
const mediaOrder = {
  invitationId: demoId, orderId: 'shv_' + '4'.repeat(32), status: 'active', amountPaisa: 10000, currency: 'INR',
};
const mediaCases = [
  { name: 'confirmed empty readback', failure: 409, code: 'CHECKOUT_MEDIA_UNAVAILABLE', read: { order: null }, guidance: true },
  { name: 'newly recorded order', failure: 409, code: 'CHECKOUT_MEDIA_UNAVAILABLE', read: { order: mediaOrder } },
  { name: 'unavailable readback', failure: 409, code: 'CHECKOUT_MEDIA_UNAVAILABLE', unavailable: true },
  { name: 'malformed readback', failure: 409, code: 'CHECKOUT_MEDIA_UNAVAILABLE', read: { order: false } },
  { name: 'resumed order', failure: 409, code: 'CHECKOUT_MEDIA_UNAVAILABLE', prior: mediaOrder, read: { order: null } },
  { name: 'transient storage failure', failure: 503, code: 'temporary_failure', read: { order: null } },
  { name: 'unrelated conflict', failure: 409, code: 'other_conflict', read: { order: null } },
  { name: 'wrong status for media code', failure: 503, code: 'CHECKOUT_MEDIA_UNAVAILABLE', read: { order: null } },
];
for (const scenario of mediaCases) test('checkout media guidance: ' + scenario.name, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const outside: string[] = [];
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.fallback();
    outside.push(u.hostname);
    return route.abort();
  });
  await samplePage(page, { gate: true }).operation;
  let current = { id: demoId, version: 1, draft: { ...initial, coverImageAssetId: 'demo-asset-one' } as FixtureDraft };
  await page.route('**' + path, route => {
    const request = route.request();
    if (request.method() === 'GET') return reply(route, current);
    const update = request.postDataJSON();
    expect(request.method()).toBe('PUT');
    expect(update.version).toBe(current.version);
    current = { id: demoId, version: current.version + 1, draft: update.draft };
    return reply(route, current);
  });
  const posts: unknown[] = [];
  let reads = 0, confirmReadback!: () => void;
  const readbackHeld = new Promise<void>(r => { confirmReadback = r; });
  await page.route('**' + path + '/orders', async route => {
    if (route.request().method() === 'GET') {
      reads++;
      if (posts.length === 0) return reply(route, { order: scenario.prior ?? null });
      await readbackHeld;
      if (scenario.unavailable) return reply(route, { error: 'temporary_failure' }, 503);
      return reply(route, scenario.read);
    }
    posts.push(route.request().postDataJSON());
    if (posts.length === 2 && scenario.guidance) {
      expect(current.version).toBe(2);
      expect(current.draft.coverImageAssetId).toBe('');
      return reply(route, { ...mediaOrder, paymentMode: 'sandbox', paymentSessionId: null });
    }
    return reply(route, { error: scenario.code }, scenario.failure);
  });
  try {
    await page.goto('/app/?invitation=' + demoId);
    await expect(page.getByText('Cover image attached.')).toBeVisible();
    const start = page.getByRole('button', { name: scenario.prior ? 'Resume existing checkout' : 'Continue to checkout' });
    await expect(start).toBeVisible();
    if (!scenario.prior) await page.getByLabel('Customer phone').fill('9000000000');
    await start.click();
    const notice = page.locator('#studio-error');
    await expect.poll(() => reads).toBe(2);
    await expect(notice).toBeHidden();
    await expect(page.getByRole('button', { name: 'Check payment status' })).toBeVisible();
    expect(posts).toEqual([scenario.prior ? { customerPhone: '', resumeOrderId: mediaOrder.orderId } : { customerPhone: '9000000000' }]);
    confirmReadback();
    await expect(notice).toHaveText(scenario.guidance ? missingCheckoutPhoto : checkFirstCheckout);
    expect(posts).toHaveLength(1);
    if (scenario.unavailable || scenario.name === 'malformed readback') {
      await expect(start).toBeHidden();
      await expect(page.getByRole('button', { name: 'Check payment status' })).toBeVisible();
    }
    if (scenario.guidance) {
      await page.getByRole('button', { name: 'Remove cover image' }).click();
      await expect(page.locator('#save-state')).toHaveText('Saved');
      await expect(page.getByText('No cover image attached.')).toBeVisible();
      await start.click();
      await expect(page.locator('#studio-status')).toContainText('Checkout isn’t ready');
      expect(posts).toEqual([{ customerPhone: '9000000000' }, { customerPhone: '9000000000' }]);
    }
    expect(outside).toEqual([]);
  } finally {
    confirmReadback();
  }
});

test('lost checkout response recovers immutable paid order across reload during publication outage', async ({page})=>{
  const api=samplePage(page,{gate:true});
  await api.operation;
  const posts:any[]=[];
  let created=false, paid=false, outage=false, sdkCalls=0;
  await page.route('https://sdk.cashfree.com/js/v3/cashfree.js', route=>{
    sdkCalls++;
    return route.abort('blockedbyclient');
  });
  const o={invitationId:demoId,orderId:'persistent-order-fixture',status:'active',amountPaisa:10000,currency:'INR',revisionId:'captured-revision'};
  await page.route('**'+path+'/orders', async route=>{
    const req=route.request();
    if(req.method()==='GET')return reply(route,{order:created?{...o,status:paid?'paid':'active',entitled:paid}:null});
    const data=req.postDataJSON();posts.push(data);
    if(!created){created=true;return reply(route,{error:'temporary_failure'},503);}
    expect(data.resumeOrderId).toBe(o.orderId);
    paid=true;
    return reply(route,{...o,status:'paid',entitled:true,paymentSessionId:null,paymentMode:'sandbox'});
  });
  await page.route('**'+path+'/publication', route=>{
    if(outage)return reply(route,{error:'temporary_failure'},503);
    return reply(route,{state:'not-published',entitled:false,url:null,pending:null});
  });
  await page.goto('/app/?invitation='+demoId);
  await page.getByLabel('Customer phone').fill('9000000000');
  await page.getByRole('button',{name:'Continue to checkout'}).click();
  await expect(page.locator('#studio-error')).toContainText('Check the existing payment');
  await expect(page.getByRole('button',{name:'Resume existing checkout'})).toBeVisible();
  outage=true;
  await page.reload();
  await expect(page.locator('#payment-status')).toContainText('version saved');
  await page.getByRole('button',{name:'Resume existing checkout'}).click();
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed');
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  await expect(page.getByRole('link',{name:'Open permanent invitation'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Check publishing status'})).toBeVisible();
  expect(posts).toEqual([{customerPhone:'9000000000'},{customerPhone:'',resumeOrderId:o.orderId}]);
  expect(sdkCalls).toBe(0);
});

test('a changed sandbox quote must be reviewed; reload and resume keep the order amount, not the catalogue price', async ({page})=>{
  const api=samplePage(page,{gate:true}); await api.operation;
  const posts:any[]=[];
  const id='shv_'+'1'.repeat(32);
  const frozen={orderId:id,invitationId:demoId,status:'active',currency:'INR',amountPaisa:6250,entitled:false};
  let opened=0;
  await page.exposeFunction('countSyntheticCheckout',()=>{opened++;});
  await page.route('https://sdk.cashfree.com/js/v3/cashfree.js',route=>route.fulfill({
    contentType:'text/javascript',body:'window.Cashfree=()=>({checkout:async()=>{await window.countSyntheticCheckout();return {}}});'
  }));
  await page.route('**'+path+'/orders',async route=>{
    const request=route.request();
    if(request.method()==='GET') return reply(route,{order:posts.length ? frozen : null});
    posts.push(request.postDataJSON());
    return reply(route,{...frozen,paymentSessionId:'fictional-session',paymentMode:'sandbox'});
  });
  await page.route('**/api/orders/'+id,route=>reply(route,frozen));
  await page.goto('/app/?invitation='+demoId);
  await expect(page.locator('#sandbox-price')).toContainText('₹100.00');
  await page.getByLabel('Customer phone').fill('9000000000');
  await page.getByRole('button',{name:'Continue to checkout'}).click();
  await expect(page.locator('#studio-status')).toContainText('amount changed');
  expect(opened).toBe(0);
  await page.reload();
  await expect(page.locator('#sandbox-price')).toHaveText('Existing checkout: ₹62.50. No real charge.');
  expect(opened).toBe(0);
  await page.getByRole('button',{name:'Resume existing checkout'}).click();
  await expect.poll(()=>opened).toBe(1);
  expect(posts).toEqual([{customerPhone:'9000000000'},{customerPhone:'',resumeOrderId:id}]);
});

test('missing frozen amount does not fall back to the catalogue or open the provider', async ({page})=>{
  const api=samplePage(page,{gate:true});await api.operation;
  let posts=0, sdk=0;
  await page.route('https://sdk.cashfree.com/**',route=>{sdk++;return route.abort();});
  await page.route('**'+path+'/orders',route=>{
    if(route.request().method()==='POST') posts++;
    return reply(route,{order:{invitationId:demoId,orderId:'shv_'+'2'.repeat(32),status:'active',currency:'INR'}});
  });
  await page.goto('/app/?invitation='+demoId);
  await expect(page.locator('#sandbox-price')).toContainText('saved price is unavailable');
  await page.getByRole('button',{name:'Resume existing checkout'}).click();
  await expect(page.locator('#studio-error')).toContainText('amount is unavailable');
  await expect(page.getByRole('button',{name:'Check payment status'})).toBeVisible();
  expect(posts).toBe(0);expect(sdk).toBe(0);
});

function republishBoundary(page: Page, replyLost: boolean) {
  const api=samplePage(page,{gate:true});
  const guestPath='/i/sample-link/';
  const publishRequests: Array<{idempotencyKey:string}>=[];
  let latest:'old'|'queued'|'unavailable'|'new'='old';
  let reads=0, paymentWrites=0;
  page.on('request',request=>{
    if(request.method()==='POST' && new URL(request.url()).pathname===path+'/orders')paymentWrites++;
  });
  const operation=(async()=>{
    await api.operation;
    await page.route('**'+path+'/publication',route=>{
      expect(route.request().method()).toBe('GET');
      reads++;
      if(latest==='unavailable')return reply(route,{error:'temporary_failure'},503);
      return reply(route,{
        state:'live',entitled:true,url:guestPath,liveGeneration:latest==='new'?2:1,
        pending:latest==='queued'?{kind:'live',work_state:'queued',generation:2}:null,
      });
    });
    await page.route('**'+path+'/publish',route=>{
      expect(route.request().method()).toBe('POST');
      publishRequests.push(route.request().postDataJSON());
      latest=replyLost?'queued':'unavailable';
      // The server already accepted generation 2 in either scenario.
      return replyLost?route.abort('timedout'):reply(route,{generation:2,kind:'live'},202);
    });
  })();
  return {operation,guestPath,publishRequests,readCount:()=>reads,paymentWrites:()=>paymentWrites,
    recover:()=>{latest='new';}};
}

test('lost republish response checks the pending generation without another publish or payment',async({page})=>{
  const fixture=republishBoundary(page,true);await fixture.operation;
  await page.goto('/app/?invitation='+demoId);
  const guest=page.getByRole('link',{name:'Open permanent invitation'});
  await expect(guest).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  await page.getByRole('button',{name:'Republish saved changes'}).click();
  await expect(page.locator('#publication-status')).toContainText('new version is being published');
  await expect(guest).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  await expect(page.getByRole('button',{name:'Republish saved changes'})).toBeHidden();
  expect(fixture.readCount()).toBe(2);
  expect(fixture.publishRequests).toHaveLength(1);
  expect(fixture.paymentWrites()).toBe(0);
});

test('accepted republish with status unavailable shows the last known link and waits for a fresh check',async({page})=>{
  const fixture=republishBoundary(page,false);await fixture.operation;
  await page.goto('/app/?invitation='+demoId);
  const guest=page.getByRole('link',{name:'Open permanent invitation'});
  await expect(guest).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  await page.getByRole('button',{name:'Republish saved changes'}).click();
  await expect(page.locator('#publication-status')).toContainText('publishing status is not confirmed');
  await expect(guest).toBeHidden();
  await expect(page.getByRole('link',{name:'Open last known guest link'})).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  await expect(page.getByRole('button',{name:'Republish saved changes'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  const check=page.getByRole('button',{name:'Check publishing status'});
  await expect(check).toBeFocused();
  await check.click();
  await expect(page.locator('#studio-error')).toContainText('Check again before sharing or retrying');
  fixture.recover();
  await check.click();
  await expect(guest).toHaveAttribute('href',new RegExp(fixture.guestPath+'$'));
  await expect(page.getByRole('button',{name:'Republish saved changes'})).toBeVisible();
  expect(fixture.readCount()).toBe(4);
  expect(fixture.publishRequests).toHaveLength(1);
  expect(fixture.paymentWrites()).toBe(0);
});

for(const hold of ['all new checkouts','this frozen order'] as const)test('an existing order can still be verified when checkout is blocked for '+hold,async({page})=>{
  const fixture=samplePage(page,{gate:true});
  await fixture.operation;
  const original='shv_'+'8'.repeat(32);
  const calls:string[]=[];
  let confirmations=0,sdkRequests=0;
  const newCheckoutAllowed=hold==='this frozen order';
  await page.route('**/api/templates',route=>reply(route,{
    templates:[{id:'classic-ivory',name:'Classic Ivory'}],
    checkoutEnabled:newCheckoutAllowed,sandboxPrice:newCheckoutAllowed?{amountPaisa:10000,currency:'INR'}:null,
    paymentCheckEnabled:true,sharedPreviewsEnabled:false,
  }));
  await page.route('**/api/orders/'+original,route=>{
    const method=route.request().method();
    calls.push(method);
    if(method==='POST')confirmations++;
    const paid=confirmations===2;
    return reply(route,{orderId:original,invitationId:demoId,status:paid?'paid':'active',
      amountPaisa:10000,currency:'INR',entitled:paid,...(newCheckoutAllowed&&!paid?{resumeBlocked:true}:{})});
  });
  await page.route('https://sdk.cashfree.com/js/v3/cashfree.js',route=>{sdkRequests++;return route.abort();});
  await page.goto('/app/?order_id='+original);
  await expect.poll(()=>[...calls]).toEqual(['GET','POST']);
  if(newCheckoutAllowed)await expect(page.locator('#payment-status')).toContainText('Checkout for this order is unavailable.');
  await expect(page.getByRole('button',{name:'Resume existing checkout'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  await page.getByRole('button',{name:'Check payment status'}).click();
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed. You do not need to pay again.');
  expect(calls).toEqual(['GET','POST','POST']);
  expect(fixture.requests.filter(row=>row.method==='POST'&&row.path.endsWith('/orders'))).toEqual([]);
  expect(sdkRequests).toBe(0);
});

test('a transient first payment return read can retry that exact older order without opening checkout',async({page})=>{
  const fixture=samplePage(page,{gate:true});
  await fixture.operation;
  const original='shv_'+'9'.repeat(32);
  const orderStatusPath='/api/orders/'+original;
  const methodSequence:string[]=[];
  let sdkRequests=0;
  await page.route('**/api/invitations',route=>reply(route,{invitations:[
    {id:'newer-listed-invite',version:2,draft:{...initial,title:'Newer saved invitation'}},
  ]}));
  await page.route('**'+orderStatusPath,route=>{
    const method=route.request().method();
    methodSequence.push(method);
    if(methodSequence.length===1)return reply(route,{error:'temporary_failure'},503);
    return reply(route,{orderId:original,invitationId:demoId,status:method==='POST'?'paid':'active',
      amountPaisa:10000,currency:'INR',entitled:method==='POST'});
  });
  await page.route('https://sdk.cashfree.com/js/v3/cashfree.js',route=>{sdkRequests++;return route.abort();});
  await page.goto('/app/?order_id='+original);
  const retry=page.getByRole('button',{name:'Check this payment again'});
  await expect(retry).toBeVisible();
  await expect(retry).toBeFocused();
  await expect(page.getByLabel('Invitation title')).toBeHidden();
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  expect(methodSequence).toEqual(['GET']);
  await retry.click();
  await expect(page.getByLabel('Invitation title')).toHaveValue(initial.title);
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed. You do not need to pay again.');
  await expect(retry).toBeHidden();
  await expect(page.getByRole('button',{name:'Resume existing checkout'})).toBeHidden();
  expect(methodSequence).toEqual(['GET','GET','POST']);
  expect(fixture.requests.filter(row=>row.method==='POST'&&row.path.endsWith('/orders'))).toEqual([]);
  expect(sdkRequests).toBe(0);
});

test('a late initial return read does not switch away from a deliberately selected invitation',async({page})=>{
  const fixture=samplePage(page,{gate:true});
  await fixture.operation;
  const original='shv_'+'a'.repeat(32);
  const other='different-private-invitation';
  const orderPath='/api/orders/'+original;
  const calls:string[]=[];
  let release=()=>{};
  const paused=new Promise<void>(resolve=>{release=resolve;});
  const alternate={id:other,version:1,draft:{...initial,title:'Different saved invitation'}};
  await page.route('**/api/invitations',route=>reply(route,{invitations:[alternate]}));
  await page.route('**/api/invitations/'+other,route=>reply(route,alternate));
  await page.route('**/api/invitations/'+other+'/publication',route=>reply(route,{state:'not-published',entitled:false,url:null,pending:null}));
  await page.route('**/api/invitations/'+other+'/orders',route=>reply(route,{order:null}));
  await page.route('**'+orderPath,async route=>{
    const method=route.request().method();
    calls.push(method);
    if(calls.length===1)await paused;
    return reply(route,{orderId:original,invitationId:demoId,status:method==='POST'?'paid':'active',
      amountPaisa:10000,currency:'INR',entitled:method==='POST'});
  });
  await page.goto('/app/?order_id='+original);
  await expect.poll(()=>[...calls]).toEqual(['GET']);
  await page.getByRole('button',{name:'Different saved invitation'}).click();
  await expect(page.getByLabel('Invitation title')).toHaveValue('Different saved invitation');
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  release();
  const retry=page.getByRole('button',{name:'Check this payment again'});
  await expect(retry).toBeVisible();
  await expect(retry).not.toBeFocused();
  await expect(page.getByLabel('Invitation title')).toHaveValue('Different saved invitation');
  expect(calls).toEqual(['GET']);
  await retry.click();
  await expect(page.getByLabel('Invitation title')).toHaveValue(initial.title);
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed');
  expect(calls).toEqual(['GET','GET','POST']);
  expect(fixture.requests.filter(row=>row.method==='POST'&&row.path.endsWith('/orders'))).toEqual([]);
});

test('a returned order mismatch does not open an invitation or POST for payment verification',async({page})=>{
  const fixture=samplePage(page,{gate:true});
  await fixture.operation;
  const original='shv_'+'b'.repeat(32);
  const calls:string[]=[];
  await page.route('**/api/orders/'+original,route=>{
    calls.push(route.request().method());
    return calls.length===1
      ? reply(route,{orderId:'shv_'+'c'.repeat(32),invitationId:demoId,status:'active',amountPaisa:10000,currency:'INR'})
      : reply(route,{error:'PAYMENT_ORDER_NOT_FOUND'},404);
  });
  await page.goto('/app/?order_id='+original);
  const retry=page.getByRole('button',{name:'Check this payment again'});
  await expect(retry).toBeVisible();
  await expect(page.getByLabel('Invitation title')).toBeHidden();
  await retry.click();
  await expect(page.locator('#studio-error')).toContainText('This payment link couldn’t be opened.');
  await expect(retry).toBeHidden();
  expect(calls).toEqual(['GET','GET']);
  expect(fixture.requests.filter(row=>row.path===path||row.path===path+'/orders')).toEqual([]);
});

test('payment return checks the original owned order even when its invitation is outside the latest list',async({page})=>{
  const api=samplePage(page,{gate:true});await api.operation;
  const chosen='shv_'+'3'.repeat(32);
  const checkPath='/api/orders/'+chosen;
  let paid=false, sdkCalls=0, orderCreates=0, latestSummaryReads=0;
  const orderReads:string[]=[];
  const order=()=>({orderId:chosen,invitationId:demoId,status:paid?'paid':'active',entitled:paid,
    amountPaisa:10000,currency:'INR'});
  await page.route('**/api/invitations',route=>reply(route,{invitations:[
    {id:'newer-invite-fixture',version:3,draft:{...initial,title:'More recent invitation'}},
  ]}));
  await page.route('**'+path+'/orders',route=>{
    if(route.request().method()==='POST')orderCreates++;
    else latestSummaryReads++;
    return reply(route,{order:{...order(),orderId:'shv_'+'4'.repeat(32)}});
  });
  await page.route('**'+checkPath,route=>{
    const req=route.request();
    orderReads.push(req.method());
    if(req.method()==='POST'){
      expect(req.postDataJSON()).toEqual({});
      paid=true; // Simulated capture recovered by the existing order check, not by the return URL.
    }
    return reply(route,order());
  });
  await page.route('**'+path+'/publication',route=>reply(route,{
    state:'not-published',entitled:paid,pending:paid?{kind:'live',work_state:'queued',generation:1}:null,url:null,
  }));
  await page.route('https://sdk.cashfree.com/**',route=>{sdkCalls++;return route.abort();});
  await page.goto('/app/?order_id='+chosen);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Sample invitation'})).toHaveAttribute('aria-current','true');
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed');
  await expect(page.locator('#publication-status')).toContainText('Your invitation is being published');
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeHidden();
  expect(orderReads).toEqual(['GET','POST']);
  expect(latestSummaryReads).toBe(0);
  expect(orderCreates).toBe(0);expect(sdkCalls).toBe(0);
});

function paymentStatusReadback(page: Page, rejection: 429 | 503) {
  const api=samplePage(page,{gate:true});
  const id='shv_'+'5'.repeat(32);
  const requests:string[]=[];
  let state='active', attempts=0, creates=0, sdkLoads=0;
  let releaseInitialPublication: () => void = () => {};
  const initialPublication = rejection===503 ? new Promise<void>(resolve=>{releaseInitialPublication=resolve;}) : Promise.resolve();
  const summary=()=>({orderId:id,invitationId:demoId,status:state,entitled:state==='paid',
    amountPaisa:10000,currency:'INR'});
  const ready=(async()=>{
    await api.operation;
    await page.route('**/api/orders/'+id,route=>{
      const method=route.request().method();
      requests.push(method);
      if(method==='POST'){
        attempts++;
        if(attempts===1){
          state=rejection===429?'paid':'expired';
          return reply(route,{error:rejection===429?'payment_check_cooldown':'CASHFREE_UNREACHABLE'},rejection);
        }
        state='paid';
      }
      return reply(route,summary());
    });
    await page.route('**'+path+'/orders',route=>{
      if(route.request().method()==='POST') creates++;
      return reply(route,{order:summary()});
    });
    await page.route('**'+path+'/publication',async route=>{
      if(attempts===0) await initialPublication;
      return reply(route,{state:'not-published',entitled:state==='paid',url:null,
        pending:state==='paid'?{kind:'live',work_state:'queued',generation:1}:null});
    });
    await page.route('https://sdk.cashfree.com/**',route=>{sdkLoads++;return route.abort();});
  })();
  return {ready,entry:'/app/?order_id='+id,requests,releaseInitialPublication,creates:()=>creates,sdkLoads:()=>sdkLoads};
}

test('a payment check cooldown reads already confirmed payment without restarting checkout',async({page})=>{
  const f=paymentStatusReadback(page,429);await f.ready;
  await page.goto(f.entry);
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed',{timeout:15000});
  await expect(page.locator('#publication-status')).toContainText('Your invitation is being published');
  await expect(page.locator('#studio-error')).toBeHidden();
  await expect(page.locator('#checkout')).toBeHidden();
  expect(f.requests).toEqual(['GET','POST','GET']);
  expect(f.creates()).toBe(0);expect(f.sdkLoads()).toBe(0);
});

test('an unavailable provider check cannot reopen checkout before the status of the same order is confirmed',async({page})=>{
  const f=paymentStatusReadback(page,503);await f.ready;
  try {
    await page.goto(f.entry);
    // The initial publication read is deliberately blocked: no provider POST can yet occur.
    await expect(page.locator('#payment-status')).toContainText('Payment isn’t confirmed yet',{timeout:15000});
    await expect(page.locator('#checkout')).toBeHidden();
    expect(f.requests).toEqual(['GET']);
  } finally { f.releaseInitialPublication(); }
  await expect(page.locator('#studio-error')).toContainText('Payment status couldn’t be confirmed',{timeout:15000});
  await expect(page.locator('#payment-status')).toContainText('Payment isn’t confirmed yet');
  await expect(page.locator('#checkout')).toBeHidden();
  await page.getByRole('button',{name:'Check payment status'}).click();
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed');
  await expect(page.locator('#checkout')).toBeHidden();
  expect(f.requests).toEqual(['GET','POST','GET','POST']);
  expect(f.creates()).toBe(0);expect(f.sdkLoads()).toBe(0);
});

test('an unfinished return check cannot withhold checkout or set a warning on a different invitation',async({page})=>{
  const api=samplePage(page,{gate:true});await api.operation;
  const otherId='second-demo-invitation';
  const otherPath='/api/invitations/'+otherId;
  const other={id:otherId,version:1,draft:{...initial,title:'The other invitation'}};
  const id='shv_'+'6'.repeat(32);
  const orderPath='/api/orders/'+id;
  const original={orderId:id,invitationId:demoId,status:'active',entitled:false,amountPaisa:10000,currency:'INR'};
  const methods:string[]=[];
  let release: () => void = () => {};
  const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/invitations',route=>reply(route,{invitations:[{id:demoId,version:1,draft:initial},other]}));
  await page.route('**'+otherPath+'**',route=>{
    const target=new URL(route.request().url()).pathname;
    if(target===otherPath+'/previews')return reply(route,{previews:[]});
    if(target===otherPath+'/publication')return reply(route,{state:'not-published',entitled:false,url:null,pending:null});
    if(target===otherPath+'/orders')return reply(route,{order:null});
    return reply(route,other);
  });
  await page.route('**'+orderPath,async route=>{
    const method=route.request().method();methods.push(method);
    if(method==='POST'){await held;return reply(route,{error:'CASHFREE_UNREACHABLE'},503);}
    return reply(route,original);
  });
  let response;
  try {
    await page.goto('/app/?order_id='+id);
    await expect.poll(()=>methods,{timeout:15000}).toEqual(['GET','POST']);
    await expect(page.locator('#checkout')).toBeHidden();
    await page.getByRole('button',{name:'The other invitation'}).click();
    await expect(page.getByLabel('Invitation title')).toHaveValue('The other invitation');
    await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeVisible();
    response=page.waitForResponse(r=>new URL(r.url()).pathname===orderPath && r.request().method()==='POST');
  } finally { release(); }
  expect((await response).status()).toBe(503);
  await expect(page.getByRole('button',{name:'Continue to checkout'})).toBeVisible();
  await expect(page.locator('#studio-error')).toBeHidden();
  expect(methods).toEqual(['GET','POST']);
});
