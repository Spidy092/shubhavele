import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Existing local stationery native date input, actual mounted module and CSS.
// Fictional dates and inert callbacks only; no real records/storage, media,
// export, server or network.
const read=name=>readFileSync(new URL('../studio-source/invites/'+name,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const designs=moduleURL(read('designs.js'));
const exportsURL=moduleURL(read('exports.js').replace("'./designs.js'",JSON.stringify(designs)));
const editorURL=moduleURL(read('index.js').replace("'./designs.js'",JSON.stringify(designs)).replace("'./exports.js'",JSON.stringify(exportsURL)));
const css=read('invites.css');
const warning='Choose a date with a four-digit year. Your draft date has not changed.';
const key='stationery-document-v1:';

test('native stationery date value rejection retains prior or blank date and exact normal save/reentry',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use the existing designated Chromium executable');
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
     const {mountInvites}=await import(url),root=document.getElementById('fixture'),calls=[],inputs=[];
     // Read the actual native field value before the existing bubbling handler.
     root.addEventListener('input',event=>{const el=event.target;if(el.matches('input[data-field="date"]'))inputs.push({type:el.type,value:el.value})},true);
     window.fixture={calls:()=>structuredClone(calls),inputs:()=>structuredClone(inputs)};
     window.fixture.dispose=mountInvites(root,{project:{},load:(k,fallback)=>k==='stationery-document-v1:invitation'?{one:'Fictional',date:'2028-02-29'}:fallback,save:(k,v)=>calls.push([k,structuredClone(v)])});
    },editorURL);
    const date=page.locator('input[data-field="date"]'),status=page.locator('.inv-status');
    const calls=()=>page.evaluate(()=>window.fixture.calls());
    const docs=async()=> (await calls()).filter(([k])=>k.startsWith(key));
    const inputs=()=>page.evaluate(()=>window.fixture.inputs());
    const show=async mode=>{await page.locator('[data-mode="'+mode+'"]').focus();await page.keyboard.press('Enter')};
    const check=async value=>assert.equal(await date.inputValue(),value);
    const reject=async (attempt,retained)=>{
     const before=await inputs(),prior=await docs();
     assert.equal(await date.getAttribute('type'),'date');
     // Playwright fills the actual Chromium date control. The capturing
     // listener proves the native control exposes the extended value before
     // the actual existing module handles it; do not claim a trusted gesture.
     await date.fill(attempt);
     assert.deepEqual((await inputs()).slice(before.length),[{type:'date',value:attempt}]);
     await check(retained);assert.equal(await status.textContent(),warning);
     assert.deepEqual(await docs(),prior);
    };
    await check('2028-02-29');assert.deepEqual(await docs(),[]);
    await reject('10000-01-01','2028-02-29');
    assert.equal(await page.locator('[data-act=undoEdit]').isDisabled(),true);
    await show('date');await check('');
    await reject('12345-12-01','');
    assert.equal(await page.locator('[data-act=undoEdit]').isDisabled(),true);
    await date.fill('2028-02-29');await check('2028-02-29');assert.equal(await status.textContent(),'');
    const first=await docs();assert.equal(first.length,1);assert.equal(first[0][0],key+'date');assert.equal(first[0][1].date,'2028-02-29');
    await reject('100000-01-01','2028-02-29');
    await date.fill('');await check('');assert.equal(await status.textContent(),'');
    const second=await docs();assert.equal(second.length,2);assert.equal(second[1][0],key+'date');assert.equal(second[1][1].date,'');
    await show('invitation');await check('2028-02-29');await show('date');await check('');
    assert.equal((await docs()).length,2);
    assert.deepEqual((await inputs()).map(x=>x.value),['10000-01-01','12345-12-01','2028-02-29','100000-01-01','']);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
    await page.evaluate(()=>window.fixture.dispose());
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
