import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/pages/app/index.astro',import.meta.url),'utf8');
const script=readFileSync(new URL('../src/studio/trial-applicant-entry.mjs',import.meta.url),'utf8');
const start=source.indexOf('<section id="trial-receipt-lookup"'),end=source.indexOf('<section id="locked-local-entry"',start);
assert.ok(start>=0&&end>start);const panel=source.slice(start,end);
const label=panel.match(/<label for="trial-lookup-id">[^<]+<\/label>/)?.[0];
const input=panel.match(/<input id="trial-lookup-id"[^>]*\/>/)?.[0];
const help=panel.match(/<p id="trial-lookup-help"[^>]*>[^<]*<\/p>/)?.[0];
const error=panel.match(/<p id="trial-lookup-error"[^>]*hidden><\/p>/)?.[0];
assert.ok(label&&input&&help&&error);
const say=script.match(/const sayError=value=>\{error\.textContent=value;error\.hidden=!value;\};/)?.[0];
assert.ok(say&&script.includes("sayError('');")&&script.includes("input.addEventListener('input',reset);"));
const helper='Sign in with the verified account that owns the receipt.';
const fictional='Fictional request check failed. Check the ID and try again.';
const executable=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
test('static trial field exposes current description and clears stale error', {timeout:60000},async()=>{
 assert.ok(executable,'Use designated existing Chromium executable');
 const {chromium}=await import('playwright');const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const context=await browser.newContext({viewport:{width:320,height:800}}),requests=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
 const page=await context.newPage();await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><main>'+label+input+help+error+'</main></html>');
 const cdp=await context.newCDPSession(page);await cdp.send('Accessibility.enable');
 async function description(){const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#trial-lookup-id'});const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});const node=nodes.find(n=>n.role?.value==='textbox'&&!n.ignored);assert.ok(node);assert.equal(node.name?.value,'Request ID');return (node.description?.value??'').replace(/\s+/g,' ').trim()}
 async function simulateError(value){await page.evaluate(({say,value})=>Function('error','value',say+'sayError(value);')(document.getElementById('trial-lookup-error'),value),{say,value});}
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'trial-lookup-id');
 assert.equal(await description(),helper);assert.equal(await page.locator('#trial-lookup-error').isHidden(),true);
 await simulateError(fictional);assert.equal(await description(),helper+' '+fictional);assert.equal(await page.locator('#trial-lookup-error').isHidden(),false);assert.equal(await page.evaluate(()=>document.activeElement.id),'trial-lookup-id');
 await simulateError('');assert.equal(await description(),helper);assert.equal(await page.locator('#trial-lookup-error').isHidden(),true);assert.equal(await page.locator('#trial-lookup-error').textContent(),'');assert.deepEqual(requests,[]);
 await context.close();}finally{await browser.close();}
});
