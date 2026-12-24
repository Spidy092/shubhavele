// tests/guest-local-images.chromium.mjs
// Run from repository root: node tests/guest-local-images.chromium.mjs
// Optional CHROMIUM=/absolute/path for a host-installed Chromium.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
const { chromium } = process.env.PLAYWRIGHT_MODULE ?
  await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href) :
  await import('playwright').catch(() => import('playwright-core'));
const runtime = process.env.CHROMIUM_RUNTIME ?
  (await import(pathToFileURL(process.env.CHROMIUM_RUNTIME).href)).default : null;
const modulePath = '/src/studio/local-guest-images.mjs';
const source = await readFile(new URL('..' + modulePath, import.meta.url), 'utf8');
const script = String.raw`
  import { LOCAL_IMAGE_ACCEPT, createLocalImageSelection } from '/src/studio/local-guest-images.mjs';
  const picker = document.querySelector('#files'), list = document.querySelector('#previews');
  const selection = createLocalImageSelection();
  picker.accept = LOCAL_IMAGE_ACCEPT;
  function discard() { picker.value = ''; selection.discard(); list.replaceChildren(); }
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    picker.value = '';
    const result = await selection.select(files);
    if (result.status !== 'selected') return;
    list.replaceChildren(...result.previews.map(p => {
      const img = new Image(); img.src = p.url; img.alt = 'Local preview'; return img;
    }));
  });
  document.querySelector('#discard').addEventListener('click', discard);
  addEventListener('pagehide', discard);
`;
const html = '<link rel="icon" href="data:,"><label for="files">Choose files</label><input id="files" type="file" multiple>' +
  '<button id="discard" type="button">Discard</button><div id="previews"></div><a href="/account">Account</a>' +
  '<script type="module" src="/fixture.mjs"></script>';
const csp = "default-src 'none'; script-src 'self'; img-src blob: data:; connect-src blob:; form-action 'none'; base-uri 'none'";

const fixtures = {
  '/guest': ['text/html; charset=utf-8', html],
  '/account': ['text/html; charset=utf-8', '<link rel="icon" href="data:,"><h1>Account fixture</h1>'],
  '/fixture.mjs': ['text/javascript; charset=utf-8', script],
  [modulePath]: ['text/javascript; charset=utf-8', source],
  '/favicon.ico': ['image/x-icon', '']
};
const server = createServer((req,res)=>{
  const fixture = Object.hasOwn(fixtures,req.url) && fixtures[req.url];
  if (req.method!=='GET'||!fixture) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': fixture[0], 'Content-Security-Policy': csp });
  res.end(fixture[1]);
});
await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser = await chromium.launch(runtime ?
    { executablePath: await runtime.executablePath(), args: runtime.args, headless: true } :
    process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  console.log('Chromium version: ' + browser.version());
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const outgoing = [], rejected = [];
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'blob:' || u.protocol === 'data:') return route.continue();
    outgoing.push([req.method(), req.url(), req.postData()]);
    const mock = Object.hasOwn(fixtures, u.pathname);
    if (u.origin !== origin || u.search || !mock || req.method() !== 'GET' || req.postData() !== null) {
      rejected.push([req.method(), req.url()]);
      return route.abort();
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    window.__guestCheck = { writes: [], revoked: [] };
    for (const [proto, methods] of [[Storage.prototype, ['setItem', 'removeItem', 'clear']],
      [IDBFactory.prototype, ['open', 'deleteDatabase']], [globalThis.CacheStorage?.prototype, ['open', 'delete']]]) {
      if (!proto) continue;
      for (const method of methods) {
        const original = proto[method];
        proto[method] = function(...args) {
          window.__guestCheck.writes.push(method);
          console.debug('LOCAL_IMAGE_STORAGE_WRITE', method);
          return original.apply(this, args);
        };
      }
    }
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    if (cookie?.set) Object.defineProperty(Document.prototype, 'cookie', { ...cookie, set(value) {
      window.__guestCheck.writes.push('cookie');
      console.debug('LOCAL_IMAGE_STORAGE_WRITE', 'cookie');
      return cookie.set.call(this, value);
    }});
    const channel=new BroadcastChannel('fixture-revocations');
    const nativeRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = function(url) {
      window.__guestCheck.revoked.push(url);
      channel.postMessage(url);
      return nativeRevoke.call(this, url);
    };
  });
  const page = await context.newPage();
  // Observe old-document cleanup from a separate same-origin page. Console
  // events may be lost when Chromium replaces the inspected document.
  const observer=await context.newPage();
  await observer.goto(origin+'/account');
  await observer.evaluate(()=>{
    window.receipts=[];
    window.observer=new BroadcastChannel('fixture-revocations');
    window.observer.onmessage=event=>window.receipts.push(event.data);
  });
  page.setDefaultTimeout(8000);
  const errors = [], persistedWrites = [];
  page.on('console', m => { if (m.text().startsWith('LOCAL_IMAGE_STORAGE_WRITE ')) persistedWrites.push(m.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/guest');
  await page.waitForFunction(() => document.querySelector('#files').accept.includes('image/png'));
  // Real Chromium's encoder produces tiny, valid, unidentifiable raster fixtures.
  const inputs = await page.evaluate(() => ['image/jpeg', 'image/png'].map(type => {
    const canvas = document.createElement('canvas');
    canvas.width = 3; canvas.height = 2;
    const c = canvas.getContext('2d');
    c.fillStyle = '#245db5'; c.fillRect(0, 0, 3, 2);
    return [type, canvas.toDataURL(type).split(',')[1]];
  }));
  const files = inputs.map(([mimeType, base64]) => ({
    name: 'synthetic-fixture.' + (mimeType === 'image/jpeg' ? 'jpg' : 'png'),
    mimeType, buffer: Buffer.from(base64, 'base64')
  }));
  const picker = page.locator('#files');
  const previews = page.locator('#previews img');
  const inputCleared = () => picker.evaluate(el => el.value === '' && el.files.length === 0);
  const live = url => page.evaluate(async u => {
    try { return (await fetch(u)).ok; } catch { return false; }
  }, url);
  const add = async () => {
    await picker.setInputFiles(files);
    await page.waitForFunction(() => {
      const a = [...document.querySelectorAll('#previews img')];
      return a.length === 2 && a.every(i => i.complete && i.naturalWidth === 3 && i.naturalHeight === 2);
    });
    assert.equal(await inputCleared(), true);
    return previews.evaluateAll(images => images.map(i => i.src));
  };
  const first = await add();
  for (const url of first) assert.equal(await live(url), true);
  await page.getByRole('button', { name: 'Discard' }).click();
  assert.equal(await previews.count(), 0);
  assert.equal(await inputCleared(), true);
  assert.deepEqual(await page.evaluate(() => window.__guestCheck.revoked), first);
  for (const url of first) assert.equal(await live(url), false);

  const second = await add();
  assert.deepEqual(await page.evaluate(() => window.__guestCheck.writes), []);
  await page.getByRole('link', { name: 'Account' }).click();
  await observer.waitForFunction(()=>window.receipts.length>=4,null,{timeout:5000});
  assert.deepEqual(await observer.evaluate(()=>window.receipts),[...first,...second]);
  await observer.close();
  assert.equal(page.url(), origin + '/account');
  for (const url of second) assert.equal(await live(url), false);
  assert.deepEqual(await page.evaluate(() => ({
    local: localStorage.length, session: sessionStorage.length, state: history.state,
    previews: document.querySelectorAll('img[src^="blob:"]').length,
    writes: window.__guestCheck.writes
  })), { local: 0, session: 0, state: null, previews: 0, writes: [] });
  const persisted = await context.storageState({ indexedDB: true });
  assert.deepEqual(persisted.cookies, []);
  assert(persisted.origins.every(o => !o.localStorage.length && !o.indexedDB?.length));
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('#files').accept.includes('image/png'));
  assert.equal(await previews.count(), 0);
  assert.equal(await inputCleared(), true);
  assert.deepEqual(rejected, []);
  assert(outgoing.every(([method, , body]) => method === 'GET' && body === null));
  assert.deepEqual(persistedWrites, []);
  assert.deepEqual(errors, []);
  console.log('Chromium guest-image fixture passed: JPEG/PNG native previews, discard and pagehide revocation, no HTTP/storage writes or account carryover.');
} finally {
  try { await browser?.close(); } finally { server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); }
}
