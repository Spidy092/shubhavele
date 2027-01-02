import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Verification only. Mount the existing ordinary stationery module with
// actual CSS in a blank, inert DOM; all records and save receipts fictional.
// No server, external requests, storage, uploaded media or export actions.
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const designs=moduleURL(read('../studio-source/invites/designs.js'));
const exportsURL=moduleURL(read('../studio-source/invites/exports.js').replace("'./designs.js'",JSON.stringify(designs)));
const editorURL=moduleURL(read('../studio-source/invites/index.js').replace("'./designs.js'",JSON.stringify(designs)).replace("'./exports.js'",JSON.stringify(exportsURL)));
const css=read('../studio-source/invites/invites.css');
const text=async locator=>(await locator.textContent()).trim();
const active=page=>page.evaluate(()=>({act:document.activeElement?.dataset.act,field:document.activeElement?.dataset.field,part:document.activeElement?.dataset.part}));

test('actual local stationery text and programme history is keyboard-usable with per-edition save feedback at three widths',{timeout:120000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use the existing designated GitHub Chromium executable');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false});
   const requests=[],errors=[],downloads=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
   try{
    await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main id="fixture"></main></html>');
    await page.evaluate(async url=>{
     const {mountInvites}=await import(url);
     const values=new Map(),calls=[];window.fixture={calls,failNext:false};
     window.fixture.dispose=mountInvites(document.getElementById('fixture'),{
      project:{},load:(k,fallback)=>values.has(k)?structuredClone(values.get(k)):fallback,
      save:(k,value)=>{const copy=structuredClone(value);calls.push([k,copy]);if(k.startsWith('stationery-document-v1:')&&window.fixture.failNext){window.fixture.failNext=false;throw Error('Fictional save failure')}values.set(k,copy)}
     });
    },editorURL);
    const undo=page.getByRole('button',{name:'Undo text or programme edit',exact:true}),redo=page.getByRole('button',{name:'Redo text or programme edit',exact:true});
    const first=page.getByLabel('First name',{exact:true}),venue=page.getByLabel('Venue (optional)',{exact:true});
    const saveMark=page.locator('.inv-savemark'),notice=page.locator('.inv-status'),readiness=page.locator('.inv-readiness');
    const programme=page.locator('.inv-program'),omission=page.locator('.inv-programme-status'),preview=page.locator('.inv-extra');
    const calls=()=>page.evaluate(()=>window.fixture.calls.filter(([k])=>k.startsWith('stationery-document-v1:')));
    assert.equal(await undo.isDisabled(),true);assert.equal(await redo.isDisabled(),true);
    assert.equal((await calls()).length,0);assert.match(await text(readiness),/Enter a first name/);
    await first.fill('Fictional Mira');assert.equal(await undo.isEnabled(),true);assert.equal(await redo.isDisabled(),true);
    await page.keyboard.press('Shift+Tab');assert.equal((await active(page)).act,'undoEdit');
    await page.keyboard.press('Enter');assert.equal(await first.inputValue(),'');assert.equal(await undo.isDisabled(),true);assert.equal((await active(page)).act,'redoEdit');
    assert.equal(await undo.isDisabled(),true);assert.match(await text(readiness),/Enter a first name/);
    await page.keyboard.press('Enter');assert.equal(await first.inputValue(),'Fictional Mira');assert.equal((await active(page)).act,'undoEdit');
    assert.equal(await redo.isDisabled(),true);assert.match(await text(readiness),/Choose a valid date/);
    assert.equal((await calls()).length,3);
    await programme.locator('summary').focus();await page.keyboard.press('Enter');assert.equal(await programme.evaluate(el=>el.open),true);
    await programme.getByRole('button',{name:'+ Add ceremony',exact:true}).focus();await page.keyboard.press('Enter');assert.equal((await active(page)).part,'title');
    const row=programme.locator('fieldset').first(),title=row.getByLabel('Ceremony name',{exact:true});
    await row.getByLabel('Date and time',{exact:true}).fill('Fictional 9am');await row.getByLabel('Location',{exact:true}).fill('Fictional garden');
    assert.match(await text(omission),/1 unnamed ceremony/);assert.doesNotMatch(await text(preview),/Fictional 9am|Fictional garden/);
    await title.fill('Fictional ceremony');assert.equal(await text(omission),'');assert.match(await text(preview),/Fictional 9am/);
    await undo.focus();await page.keyboard.press('Enter');assert.equal(await title.inputValue(),'');assert.match(await text(omission),/1 unnamed ceremony/);assert.equal(await programme.evaluate(el=>el.open),true);
    await redo.focus();await page.keyboard.press('Enter');assert.equal(await title.inputValue(),'Fictional ceremony');assert.equal(await text(omission),'');assert.match(await text(preview),/Fictional garden/);
    assert.equal((await calls()).length,9);
    await page.evaluate(()=>{window.fixture.failNext=true});
    await venue.fill('Fictional unsaved venue');assert.equal(await text(saveMark),'Not saved');assert.match(await text(notice),/Keep this tab open/);
    await page.locator('[data-mode="date"]').focus();await page.keyboard.press('Enter');assert.equal(await text(saveMark),'Project draft');assert.equal(await undo.isDisabled(),true);
    await page.locator('[data-mode="invitation"]').focus();await page.keyboard.press('Enter');assert.equal(await venue.inputValue(),'Fictional unsaved venue');assert.equal(await text(saveMark),'Not saved');assert.match(await text(notice),/Keep this tab open/);
    assert.equal((await calls()).length,10,'Mode changes do not retry the failed document write');
    await undo.focus();await page.keyboard.press('Enter');assert.equal(await venue.inputValue(),'');assert.equal((await calls()).length,11);assert.equal(await text(saveMark),'Draft saved');assert.equal(await text(notice),'');
    const rect=await undo.boundingBox();assert.ok(rect&&rect.width>0&&rect.height>=40&&rect.x>=0&&rect.x+rect.width<=width+1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'No horizontal page overflow');
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
    await page.evaluate(()=>window.fixture.dispose());
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
