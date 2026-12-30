import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const modulePaths = new Set([
  '/src/lib/application-localization.mjs',
  '/workers/shared/application-localization.mjs',
  '/workers/shared/application-message-inventory.mjs',
  '/workers/shared/locales.mjs',
]);
const bilingualName = 'ಆರ್ಯ ಶ್ರೀನಿವಾಸ · अनया प्रकाश · Alex Morgan–Fictional Guest';
const pageHTML = role => `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>D03 isolated ${role} locale fixture</title>
<style>
*{box-sizing:border-box}html{font-size:16px}body{margin:0;font:1rem/1.5 system-ui,"Noto Sans Kannada","Noto Sans Devanagari",sans-serif;color:#f6f2eb;background:#17121a}
main{max-width:46rem;margin:auto;padding:1rem}section{border:1px solid #927486;padding:1rem;margin-block:1rem}
h1{font-size:1.5rem}h2{font-size:1.25rem}label{display:block;margin-block:.5rem}
input,select,button{max-width:100%;min-height:44px;font:inherit;padding:.3rem;overflow-wrap:anywhere}
input,select{width:100%;min-width:0}p{overflow-wrap:anywhere}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #efad61;outline-offset:2px}
</style></head><body><main>
<h1>D03 synthetic ${role} fixture</h1>
<label for="locale">Device language choice (fixture)</label><select id="locale"></select>
<p id="locale-state" role="status">Fixture preference status</p>
<section><h2 data-app-locale-key="${role==='customer'?'customer.draft.create':'studio.event.new'}" id="task">Original task</h2>
<button id="action" data-app-locale-key="${role==='customer'?'customer.draft.save':'studio.event.all'}">Original action</button>
<p id="error" role="status" data-app-locale-key="${role==='customer'?'customer.draft.save_failed':'studio.event.create_unconfirmed'}">Original error</p>
<p id="registry" data-app-locale-key="auth.sign_in">Original registry label</p>
<p id="missing" data-app-locale-key="not.present">Existing host label</p>
<button id="with-child" data-app-locale-key="customer.draft.save"><span>Existing icon</span> Existing complex control</button>
<p id="unmarked">Existing personal text</p>
<label for="name">Fictional customer name</label><input id="name" dir="auto" value="${bilingualName}">
<p id="host-name" dir="auto">${bilingualName}</p>
<label for="function">Current event function (fixture)</label><select id="function"><option value="welcome">Welcome</option><option value="ceremony" selected>Ceremony</option></select>
<time id="day" datetime="2028-02-29"></time><br><time id="wall" datetime="00:15"></time><br>
<time id="instant" datetime="2027-12-31T20:00:00Z"></time>
</section></main><script type="module">
import { createBrowserApplicationLocaleSession, mountApplicationLocale } from '/src/lib/application-localization.mjs';
const session=createBrowserApplicationLocaleSession({settings:{launch:['en','kn','hi'],additional:['pt-BR']}});
const bindings=[...document.querySelectorAll('[data-app-locale-key]')].map(node=>({node,key:node.dataset.appLocaleKey}));
bindings.push({node:document.querySelector('#name'),key:'customer.draft.save'},{node:document.querySelector('#unmarked'),key:'customer.draft.save'});
function supplement(){
  document.querySelector('#locale-state').textContent = session.selection.status;
  for(const [id,result] of [
    ['day',session.calendarDate('2028-02-29')],
    ['wall',session.wallTime('00:15')],
    ['instant',session.instant('2027-12-31T20:00:00Z','Asia/Kolkata')]]){
      const e=document.getElementById(id);e.textContent=result.text;e.lang=result.lang;
    }
}
window.fixture=mountApplicationLocale({select:document.querySelector('#locale'),bindings,session,onChange:supplement});
window.localeSession=session;
window.fixtureBindings=bindings;
supplement();
</script></body></html>`;

async function startFixture(t) {
  const root = new URL('../',import.meta.url);
  const server=createServer(async (request,response)=>{
    try {
      const path=new URL(request.url,'http://127.0.0.1').pathname;
      if (path==='/customer'||path==='/studio') {
        response.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
        response.end(pageHTML(path.slice(1)));return;
      }
      if (!modulePaths.has(path)) {response.writeHead(404).end();return;}
      const source=await readFile(new URL(path.slice(1),root));
      response.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});response.end(source);
    } catch {response.writeHead(500).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return 'http://127.0.0.1:'+server.address().port;
}
async function openBrowser(t){
  const configured=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser=await chromium.launch({headless:true,
    ...(configured?{executablePath:configured,args:['--no-sandbox','--disable-dev-shm-usage']}:{}),
  });
  t.after(()=>browser.close());
  return browser;
}
async function initial(page,url){
  await page.goto(url);
  await page.waitForFunction(()=>Boolean(window.fixture));
}
async function assertTask(page,expected){
  assert.equal(await page.locator('#task').innerText(),expected);
  for(const id of ['#task','#action','#error','#registry']) assert.equal(await page.locator(id).getAttribute('lang'),'en');
  assert.equal(await page.locator('#missing').innerText(),'Existing host label');
  assert.equal(await page.locator('#with-child span').innerText(),'Existing icon');
  assert.equal(await page.locator('#unmarked').innerText(),'Existing personal text');
  assert.equal(await page.locator('#host-name').innerText(),bilingualName);
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
}
test('D03 actual isolated browser: native language choice, honest English fallback, local preference across Customer/Studio, mixed-script values and focus intact',async t=>{
  t.setTimeout?.(120000);
  const origin=await startFixture(t),browser=await openBrowser(t),page=await browser.newPage({viewport:{width:320,height:768}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await initial(page,origin+'/customer');
  const select=page.locator('#locale');
  assert.deepEqual(await select.locator('option').evaluateAll(xs=>xs.map(x=>[x.value,x.textContent,x.getAttribute('lang')])),[
    ['en','English','en'],['kn','ಕನ್ನಡ','kn'],['hi','हिन्दी','hi'],['pt-BR','pt-BR',null],
  ]);
  const input=page.locator('#name');await input.fill(bilingualName+' · Edited');
  await page.locator('#function').selectOption('welcome');
  await select.focus();await page.keyboard.press('ArrowDown');
  assert.equal(await select.inputValue(),'kn');
  assert.equal(await documentFocused(select),true);
  await assertTask(page,'Create a draft');
  assert.equal(await input.inputValue(),bilingualName+' · Edited');
  assert.equal(await page.locator('#function').inputValue(),'welcome');
  assert.equal(page.url(),origin+'/customer');
  assert.equal(await page.locator('#day').getAttribute('lang'),'kn');
  const state=await page.evaluate(()=>window.fixture.refresh());
  assert(state.fallbackKeys.some(row=>row.key==='customer.draft.create'&&row.reason==='translation-missing'));
  assert(state.unresolvedKeys.includes('not.present'));
  // A route owner can rebind its explicit dynamic status on state change
  // without introducing global string rewriting or touching customer values.
  await page.evaluate(()=>{
    const status=document.querySelector('#error');
    status.dataset.appLocaleKey='customer.draft.saving';
    window.fixtureBindings=window.fixtureBindings.map(b=>b.node===status?{node:status,key:'customer.draft.saving'}:b);
    window.fixture.refresh(window.fixtureBindings);
  });
  assert.equal(await page.locator('#error').innerText(),'Saving…');
  await page.evaluate(()=>{
    const status=document.querySelector('#error');
    status.dataset.appLocaleKey='customer.draft.save_failed';
    window.fixtureBindings=window.fixtureBindings.map(b=>b.node===status?{node:status,key:'customer.draft.save_failed'}:b);
    window.fixture.refresh(window.fixtureBindings);
  });
  assert.equal(await input.inputValue(),bilingualName+' · Edited');
  assert.equal(await page.locator('#day').getAttribute('datetime'),'2028-02-29');
  assert.equal(await page.locator('#wall').getAttribute('datetime'),'00:15');
  assert.equal(await page.locator('#instant').getAttribute('datetime'),'2027-12-31T20:00:00Z');
  const captureDir=process.env.APP_LOCALIZATION_CAPTURE_DIR;
  if(captureDir) await mkdir(captureDir,{recursive:true});
  for(const width of [320,360,390,768,1440]){
    await page.setViewportSize({width,height:768});
    await assertTask(page,'Create a draft');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Customer overflow '+width);
    assert((await select.boundingBox()).height>=44);
    if(captureDir)await page.screenshot({path:join(captureDir,'customer-kn-'+width+'.png'),fullPage:true});
  }
  console.log('Customer kn actual browser fonts:',JSON.stringify(await platformFonts(page)));
  const stored=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,JSON.parse(localStorage.getItem(k))])));
  assert.deepEqual(stored,{'shubhavele:application-locale:v1':{version:1,locale:'kn'}});
  await page.reload();await page.waitForFunction(()=>Boolean(window.fixture));
  assert.equal(await select.inputValue(),'kn');
  await initial(page,origin+'/studio');
  assert.equal(await select.inputValue(),'kn');
  await assertTask(page,'New event');
  await select.focus();await page.keyboard.press('ArrowDown');
  assert.equal(await select.inputValue(),'hi');
  assert.equal(await documentFocused(select),true);
  assert.equal(await page.locator('#day').getAttribute('lang'),'hi');
  for(const width of [320,360,390,768,1440]){
    await page.setViewportSize({width,height:768});
    await assertTask(page,'New event');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'overflow '+width);
    const selectRect=await select.boundingBox();
    assert(selectRect.height>=44);
    const fonts=await page.locator('#host-name').evaluate(el=>getComputedStyle(el).fontFamily);
    assert.ok(fonts.includes('system-ui'));
    if(captureDir)await page.screenshot({path:join(captureDir,'studio-hi-'+width+'.png'),fullPage:true});
  }
  console.log('Studio hi actual browser fonts:',JSON.stringify(await platformFonts(page)));
  await page.setViewportSize({width:320,height:768});
  await page.addStyleTag({content:'html{font-size:200%}'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'200% text overflow');
  if(captureDir)await page.screenshot({path:join(captureDir,'studio-hi-320-text200.png'),fullPage:true});
  await input.focus();await page.evaluate(()=>window.fixture.refresh());
  assert.equal(await documentFocused(input),true);
  assert.equal(await input.inputValue(),bilingualName);
  assert.equal(await page.locator('#locale-state').innerText(),'stored');
  assert.deepEqual(errors,[]);
});
async function documentFocused(locator){return locator.evaluate(el=>document.activeElement===el);}
async function platformFonts(page) {
  const cdp=await page.context().newCDPSession(page);
  try{
    await cdp.send('DOM.enable');await cdp.send('CSS.enable');
    const {root}=await cdp.send('DOM.getDocument');
    const result={};
    for(const selector of ['#host-name','#day','#instant']){
      const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector});
      const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
      assert(fonts.some(font=>font.glyphCount>0));
      result[selector]=fonts.map(({familyName,glyphCount,isCustomFont})=>({familyName,glyphCount,isCustomFont}));
    }
    return result;
  }finally{await cdp.detach();}
}

test('D03 blocked browser preference storage remains session-only and never falsely reports persistence',async t=>{
  const origin=await startFixture(t),browser=await openBrowser(t),page=await browser.newPage({viewport:{width:390,height:768}});
  await page.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('fixture denied','QuotaExceededError')}});
  await initial(page,origin+'/customer');
  const select=page.locator('#locale');
  await select.selectOption('hi');
  assert.equal(await select.inputValue(),'hi');
  assert.equal(await page.locator('#locale-state').innerText(),'session-only');
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await assertTask(page,'Create a draft');
  await page.reload();await page.waitForFunction(()=>Boolean(window.fixture));
  assert.equal(await select.inputValue(),'en');
  assert.equal(await page.locator('#locale-state').innerText(),'not-set');
});
