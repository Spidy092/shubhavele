import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Verification only: actual ordinary stationery module and CSS, blank DOM,
// deferred fictional EMPTY list or rejection only. No real approval lookup,
// images, decode, selection, storage, export, provider or network.
const read=name=>readFileSync(new URL('../studio-source/invites/'+name,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const designs=moduleURL(read('designs.js'));
const exportsURL=moduleURL(read('exports.js').replace("'./designs.js'",JSON.stringify(designs)));
const editorURL=moduleURL(read('index.js').replace("'./designs.js'",JSON.stringify(designs)).replace("'./exports.js'",JSON.stringify(exportsURL)));
const css=read('invites.css');
const empty='No couple-approved photos in this project yet. You can upload a portrait instead.';
const unavailable='The approved list could not be opened.';

test('actual stationery native optional-list display ignores obsolete empty and failed fictional results',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Existing designated Chromium executable required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false});
   const requests=[],errors=[],downloads=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
   try{
    await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main id="fixture"></main></html>');
    await page.evaluate(async url=>{
     const {mountInvites}=await import(url);
     const pending=[],notes=[],calls=[];
     window.fixture={count:()=>pending.length,notes:()=>[...notes],calls:()=>structuredClone(calls),
      settle(i,ok){const p=pending[i];if(!p)throw Error('Missing fictional request');if(ok)p.resolve([]);else p.reject(Error('Fictional list failure'))}};
     window.fixture.dispose=mountInvites(document.getElementById('fixture'),{
      project:{},load:(_,fallback)=>fallback,save:(k,v)=>{calls.push([k,structuredClone(v)])},
      announce:message=>notes.push(message),getApprovedPhotos:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))
     });
    },editorURL);
    const status=()=>page.locator('.inv-status').textContent();
    const notes=()=>page.evaluate(()=>window.fixture.notes());
    const show=async mode=>{await page.locator('[data-mode="'+mode+'"]').focus();await page.keyboard.press('Enter')};
    const request=async count=>{
     const disclosure=page.locator('.inv-opt:has([data-act=approved])');
     if(!await disclosure.evaluate(el=>el.open)){await disclosure.locator('summary').focus();await page.keyboard.press('Enter')}
     const button=disclosure.getByRole('button',{name:'Choose approved photo',exact:true});
     await button.focus();await page.keyboard.press('Enter');
     await page.waitForFunction(n=>window.fixture.count()===n,count);
    };
    const settle=async (i,ok)=>{await page.evaluate(({i,ok})=>window.fixture.settle(i,ok),{i,ok});await page.evaluate(()=>Promise.resolve())};
    // Leaving and reopening the same edition invalidates an earlier list.
    await request(1);await show('date');await show('invitation');await settle(0,true);
    assert.equal(await status(),'');assert.deepEqual(await notes(),[]);
    // A late failure from a different edition must also be silent.
    await request(2);await show('date');await settle(1,false);
    assert.equal(await status(),'');assert.deepEqual(await notes(),[]);
    await show('invitation');
    // Newest empty result remains visible after the earlier rejected result.
    await request(3);await request(4);await settle(3,true);
    assert.equal(await status(),empty);await settle(2,false);
    assert.equal(await status(),empty);assert.deepEqual(await notes(),[empty]);
    // Newest failure remains visible after an older empty result.
    await request(5);await request(6);await settle(5,false);
    assert.equal(await status(),unavailable);await settle(4,true);
    assert.equal(await status(),unavailable);assert.deepEqual(await notes(),[empty,unavailable]);
    assert.equal(await page.evaluate(()=>window.fixture.count()),6);
    assert.equal(await page.locator('.inv-approved button').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.fixture.calls()),[
     ['stationery-mode-v1','date'],['stationery-mode-v1','invitation'],
     ['stationery-mode-v1','date'],['stationery-mode-v1','invitation']
    ],'Only existing in-memory mode preference callbacks; no document saves');
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
    await page.evaluate(()=>window.fixture.dispose());
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
