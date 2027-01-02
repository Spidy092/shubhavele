import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Native textarea parsing and actual ordinary local stationery module only.
// Fictional text + inert callbacks; no actual storage, imagery, export or network.
const read=name=>readFileSync(new URL('../studio-source/invites/'+name,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const designs=moduleURL(read('designs.js'));
const exportsURL=moduleURL(read('exports.js').replace("'./designs.js'",JSON.stringify(designs)));
const editorURL=moduleURL(read('index.js').replace("'./designs.js'",JSON.stringify(designs)).replace("'./exports.js'",JSON.stringify(exportsURL)));
const css=read('invites.css');
const initial={
 invitation:'\nFictional welcome <tag> & "quote"',
 date:'\n\nFictional date note\nSecond line',
 card:'Fictional card note\nSecond line'
};

test('native guest-note textarea retains exact leading newlines through stationery edition reentry',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Existing designated Chromium executable required');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false});
   const requests=[],errors=[],downloads=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
   try{
    await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main id="fixture"></main></html>');
    await page.evaluate(async ({url,initial})=>{
     const {mountInvites}=await import(url);
     const calls=[];
     window.fixture={calls:()=>structuredClone(calls)};
     window.fixture.dispose=mountInvites(document.getElementById('fixture'),{
      project:{},load:(key,fallback)=>{
       const prefix='stationery-document-v1:';
       return key.startsWith(prefix)&&Object.hasOwn(initial,key.slice(prefix.length))?{message:initial[key.slice(prefix.length)]}:fallback
      },
      save:(key,value)=>{calls.push([key,structuredClone(value)])}
     });
    },{url:editorURL,initial});
    const message=page.locator('textarea[data-field="message"]');
    const calls=()=>page.evaluate(()=>window.fixture.calls());
    const check=async value=>assert.equal(await message.inputValue(),value);
    const show=async mode=>{await page.locator('[data-mode="'+mode+'"]').focus();await page.keyboard.press('Enter')};
    await check(initial.invitation);
    // Escaped literal text is editor data, not a new element.
    assert.equal(await page.locator('#fixture tag').count(),0);
    assert.deepEqual(await calls(),[]);
    await show('date');await check(initial.date);
    await show('card');await check(initial.card);
    await show('invitation');await check(initial.invitation);
    await show('date');await check(initial.date);
    // A multiline fill can generate several native input events, each of
    // which legitimately invokes the existing save handler. Exercise one
    // deliberate insertion into the exact existing multiline value instead.
    const suffix=' — Third fictional line',edited=initial.date+suffix;
    await message.evaluate(el=>{
     const inputValues=[];
     window.fixture.inputValues=()=>[...inputValues];
     el.addEventListener('input',event=>inputValues.push({value:el.value,isTrusted:event.isTrusted}));
    });
    await message.focus();await page.keyboard.press('Control+End');
    assert.deepEqual(await message.evaluate(el=>[el.selectionStart,el.selectionEnd]),[initial.date.length,initial.date.length]);
    assert.equal((await calls()).length,4);
    assert.deepEqual(await page.evaluate(()=>window.fixture.inputValues()),[]);
    await page.keyboard.insertText(suffix);await check(edited);
    assert.deepEqual(await page.evaluate(()=>window.fixture.inputValues()),[{value:edited,isTrusted:true}]);
    const afterEdit=await calls();
    assert.deepEqual(afterEdit.slice(0,4),[
     ['stationery-mode-v1','date'],['stationery-mode-v1','card'],
     ['stationery-mode-v1','invitation'],['stationery-mode-v1','date']
    ]);
    assert.equal(afterEdit.length,5);assert.equal(afterEdit[4][0],'stationery-document-v1:date');assert.equal(afterEdit[4][1].message,edited);
    await show('invitation');await check(initial.invitation);
    await show('date');await check(edited);
    assert.equal((await calls()).filter(([key])=>key.startsWith('stationery-document-v1:')).length,1);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
    await page.evaluate(()=>window.fixture.dispose());
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
