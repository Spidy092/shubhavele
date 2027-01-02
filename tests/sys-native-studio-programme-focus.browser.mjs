import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Verification only: actual local stationery editor, fictional text programme,
// inert save receipts. No actual storage, images, exports, routes or network.
const read=name=>readFileSync(new URL('../studio-source/invites/'+name,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const designs=moduleURL(read('designs.js'));
const exportsURL=moduleURL(read('exports.js').replace("'./designs.js'",JSON.stringify(designs)));
const editorURL=moduleURL(read('index.js').replace("'./designs.js'",JSON.stringify(designs)).replace("'./exports.js'",JSON.stringify(exportsURL)));
const css=read('invites.css');

test('native programme editing retains usable keyboard focus at moves, boundaries and removal',{timeout:120000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Existing designated Chromium executable required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false});
   const requests=[],errors=[],downloads=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
   try{
    for(const count of [3,60]){
     await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main id="fixture"></main></html>');
     await page.evaluate(async ({url,count})=>{
      const {mountInvites}=await import(url);
      const events=Array.from({length:count},(_,i)=>({title:'Fictional '+i,when:'Time '+i,where:'Place '+i}));
      const calls=[];
      window.fixture={calls:()=>structuredClone(calls)};
      window.fixture.dispose=mountInvites(document.getElementById('fixture'),{
       project:{},load:(key,fallback)=>key==='stationery-document-v1:invitation'?{events}:fallback,
       save:(key,value)=>calls.push([key,structuredClone(value)])
      });
     },{url:editorURL,count});
     const programme=page.locator('.inv-program');
     await programme.locator('summary').focus();await page.keyboard.press('Enter');
     assert.equal(await programme.evaluate(e=>e.open),true);
     const button=(act,i)=>programme.locator('[data-act="'+act+'"][data-i="'+i+'"]');
     const title=i=>programme.locator('[data-event="'+i+'"][data-part="title"]');
     const verifyFocus=async locator=>assert.equal(await locator.evaluate(e=>e===document.activeElement&&!e.disabled),true);
     const press=async()=>{await page.keyboard.press('Enter');await page.evaluate(()=>Promise.resolve())};
     const click=async locator=>{await locator.focus();await verifyFocus(locator);await press()};
     const saves=()=>page.evaluate(()=>window.fixture.calls());
     const names=()=>programme.locator('[data-part="title"]').evaluateAll(els=>els.map(e=>e.value));
     assert.equal((await names()).length,count);
     if(count===3){
      await click(button('down',0));await verifyFocus(button('down',1));
      assert.deepEqual(await names(),['Fictional 1','Fictional 0','Fictional 2']);
      await press();await verifyFocus(button('up',2));
      assert.deepEqual(await names(),['Fictional 1','Fictional 2','Fictional 0']);
      await press();await verifyFocus(button('up',1));
      await press();await verifyFocus(button('down',0));
      assert.deepEqual(await names(),['Fictional 0','Fictional 1','Fictional 2']);
      await click(button('removeEvent',1));await verifyFocus(title(1));
      assert.deepEqual(await names(),['Fictional 0','Fictional 2']);
      await click(button('removeEvent',1));await verifyFocus(title(0));
      await click(button('removeEvent',0));await verifyFocus(programme.locator('[data-act=addEvent]'));
      assert.deepEqual(await names(),[]);
      const calls=await saves();assert.equal(calls.length,7);assert.deepEqual(calls.at(-1)[1].events,[]);
     }else{
      await click(button('removeEvent',0));await verifyFocus(title(0));
      assert.equal(await title(0).inputValue(),'Fictional 1');
      await click(button('removeEvent',19));await verifyFocus(title(19));
      assert.equal(await title(19).inputValue(),'Fictional 21');
      await click(button('removeEvent',57));await verifyFocus(title(56));
      assert.equal(await title(56).inputValue(),'Fictional 58');
      const calls=await saves();assert.equal(calls.length,3);
      assert.deepEqual(calls.at(-1)[1].events,Array.from({length:60},(_,i)=>i).filter(i=>![0,20,59].includes(i)).map(i=>({title:'Fictional '+i,when:'Time '+i,where:'Place '+i})));
     }
     assert.ok((await saves()).every(([k])=>k==='stationery-document-v1:invitation'));
     await page.evaluate(()=>window.fixture.dispose());
    }
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
