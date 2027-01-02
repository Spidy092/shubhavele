import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Real DOM of existing ordinary blank working copy, deferred fictional receipts only.
// No real storage, image/asset, proof, approval, export, network or protected route.
const origin='https://album-fixture.invalid';
const files=new Map();
for(const name of ['index.js','model.mjs','portable.mjs','pdf.mjs','media.mjs','style.css']){
 files.set('/album/'+name,{contentType:name.endsWith('.css')?'text/css':'text/javascript',body:await readFile(new URL('../studio-source/album/'+name,import.meta.url),'utf8')});
}
const fixture=`
import {mountAlbum} from '/album/index.js';
import {album,spread} from '/album/model.mjs';
const initial=album('Fictional album');
initial.spreads[0].title='Fictional first';
for(const title of ['Fictional second','Fictional third']){const row=spread();row.title=title;initial.spreads.push(row)}
let saved=structuredClone(initial);const pending=[],writes=[];
const dispose=mountAlbum(document.querySelector('main'),{
 project:{id:'fictional-album',title:'Fictional album'},
 load:()=>structuredClone(saved),
 getAlbumSource:async()=>({approved:[],photos:[]}),listPhotos:async()=>[],
 save:(_,value)=>{const snapshot=structuredClone(value);writes.push(snapshot);return new Promise((resolve,reject)=>pending.push({snapshot,resolve,reject}))}
});
window.fixture={count:()=>writes.length,writes:()=>structuredClone(writes),saved:()=>structuredClone(saved),
 settle(i,ok){const item=pending[i];if(!item)throw Error('Missing fictional write');if(ok){saved=structuredClone(item.snapshot);item.resolve()}else item.reject(Error('Fictional write failure'));}
};
document.querySelector('#leave').addEventListener('click',()=>{
 document.querySelector('#leave-result').textContent=dispose.mayLeave('Projects')?'allowed':'kept';
});`;
const shell='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><button id="leave" type="button">Try leaving (fixture only)</button><output id="leave-result"></output><main></main><script type="module" src="/fixture.js"></script>';
for(const width of [320,1440])test('ordinary Album real DOM focus and failed/pending leave guards at '+width,{timeout:30000},async t=>{
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.CHROMIUM;
 assert.ok(executablePath,'Existing designated Chromium required');
 const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width,height:760}}),page=await context.newPage();
 const blocked=[],errors=[],dialogs=[];let accept=false;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{dialogs.push({type:d.type(),message:d.message()});if(accept)await d.accept();else await d.dismiss()});
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===origin&&route.request().method()==='GET'){
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:shell});
   if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:fixture});
   if(url.pathname==='/favicon.ico')return route.fulfill({status:204,body:''});
   if(files.has(url.pathname))return route.fulfill(files.get(url.pathname));
  }
  blocked.push(route.request().url());await route.abort();
 });
 await page.goto(origin+'/');
 const act=name=>page.locator('[data-act="'+name+'"]'),title=page.locator('[data-input="title"]');
 const strip=i=>page.locator('[data-act="go"][data-i="'+i+'"]');
 const active=()=>page.evaluate(()=>({act:document.activeElement?.dataset.act,i:document.activeElement?.dataset.i}));
 const selected=async i=>{assert.equal(await strip(i).getAttribute('aria-current'),'true')};
 await act('next').waitFor();await selected(0);
 await act('next').focus();await page.keyboard.press('Enter');await selected(1);
 assert.equal((await active()).act,'next');
 await page.keyboard.press('Enter');await selected(2);
 assert.equal(await act('next').isDisabled(),true);assert.equal((await active()).act,'prev');
 await page.keyboard.press('Enter');await selected(1);assert.equal((await active()).act,'prev');
 await page.keyboard.press('Enter');await selected(0);assert.equal((await active()).act,'next');
 await strip(2).focus();await page.keyboard.press('Space');await selected(2);
 assert.deepEqual(await active(),{act:'go',i:'2'});
 await page.locator('#leave').focus();await page.evaluate(()=>document.querySelector('[data-act="prev"]').click());await selected(1);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'leave');
 assert.equal(await page.evaluate(()=>window.fixture.count()),0);
 assert.equal(await page.locator('img').count(),0);
 await title.fill('Fictional unsaved title');await title.press('Tab');
 await page.waitForFunction(()=>window.fixture.count()===1);
 await page.locator('#leave').click();assert.equal(await page.locator('#leave-result').textContent(),'kept');assert.deepEqual(dialogs,[]);
 assert.match(await page.locator('.al-status').textContent(),/Wait for the current album action/);
 await page.evaluate(()=>window.fixture.settle(0,false));
 await page.waitForFunction(()=>/Could not save this album/.test(document.querySelector('.al-status').textContent));
 await page.locator('#leave').click();assert.equal(await page.locator('#leave-result').textContent(),'kept');
 assert.equal(dialogs.length,1);assert.equal(dialogs[0].type,'confirm');assert.match(dialogs[0].message,/latest save failed/);
 assert.equal(await title.inputValue(),'Fictional unsaved title');assert.equal(await page.evaluate(()=>window.fixture.count()),1);
 accept=true;await page.locator('#leave').click();assert.equal(await page.locator('#leave-result').textContent(),'allowed');assert.equal(dialogs.length,2);
 // Consent only reports the leave decision; this fixture never actually discards or navigates.
 assert.equal(await title.inputValue(),'Fictional unsaved title');
 accept=false;await page.locator('#leave').click();assert.equal(await page.locator('#leave-result').textContent(),'kept');assert.equal(dialogs.length,3);
 await title.fill('Fictional corrected title');await title.press('Tab');await page.waitForFunction(()=>window.fixture.count()===2);
 await page.evaluate(()=>window.fixture.settle(1,true));await page.waitForFunction(()=>document.querySelector('.al-status').textContent==='Album draft saved.');
 await page.locator('#leave').click();assert.equal(await page.locator('#leave-result').textContent(),'allowed');assert.equal(dialogs.length,3);
 assert.deepEqual(await page.evaluate(()=>window.fixture.writes().map(x=>[x.title,x.proofs.length])),[['Fictional unsaved title',0],['Fictional corrected title',0]]);
 assert.equal(await page.evaluate(()=>window.fixture.saved().title),'Fictional corrected title');
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
});
