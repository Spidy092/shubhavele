import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/templates/midnight-groove/edit-feedback.ts',import.meta.url))],bundle:true,write:false,platform:'browser',format:'iife',globalName:'GrooveFeedback'});
test('inert feedback fixture: native and custom corrections, no automatic apply or network',async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width:320,height:568}});const requests=[],errors=[];
  page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
  await page.setContent('<form><label>Host<input name="host" required value="H"></label><label>Title<input name="title" required value="T"></label><label>Date<input name="date" required value="D"></label><label>Message<textarea name="description" required>ORIGINAL_TEXT</textarea></label><button type="submit">Update</button><button type="reset">Reset</button><p role="status"></p><ul hidden></ul></form><output id="preview">T</output>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>{
   const form=document.querySelector('form'), status=form.querySelector('[role=status]'), list=form.querySelector('ul'),preview=document.querySelector('#preview');
   const inspect=()=>{const fields=new FormData(form),value=k=>String(fields.get(k)??'').trim();return {value,scheduleValid:value('date')!=='BAD',blank:[...form.querySelectorAll('[required]')].some(i=>!value(i.name))}};
   const feedback=GrooveFeedback.createGrooveEditFeedback(form,status,list,'Existing generic invalid message',inspect);
   let applies=0;window.fixture={get applies(){return applies}};
   function apply(focus=false){const state=inspect();if(!state.scheduleValid||state.blank||!feedback.checkNativeValidity()){feedback.show(state,focus);return false;}feedback.clear();preview.textContent=state.value('title');applies++;return true;}
   form.addEventListener('input',()=>apply());form.addEventListener('submit',e=>{e.preventDefault();apply(true)});form.addEventListener('reset',()=>{feedback.clear();requestAnimationFrame(()=>apply())});
  });
  const host=page.getByLabel('Host'),title=page.getByLabel('Title'),date=page.getByLabel('Date'),message=page.getByLabel('Message'),list=page.locator('ul'),preview=page.locator('#preview');
  // Native failure first, without input event, so captured invalid must create list without applying.
  await host.evaluate(el=>el.value='');await message.evaluate(el=>el.value='');await page.getByRole('button',{name:'Update'}).click();
  await expect(host).toBeFocused();await expect(list.getByRole('button')).toHaveText(['Host','Message']);await expect(preview).toHaveText('T');assert.equal(await page.evaluate(()=>window.fixture.applies),0);
  await list.getByRole('button',{name:'Message',exact:true}).click();await expect(message).toBeFocused();
  await message.fill('SECRET_ENTERED_TEXT');await expect(list.getByRole('button')).toHaveText(['Host']);await expect(message).toBeFocused();await expect(preview).toHaveText('T');
  // Custom trimmed whitespace and synthetic schedule failure retain exact last valid preview.
  await host.fill(' ');await date.fill('BAD');await title.fill('Different title');await expect(list.getByRole('button')).toHaveText(['Host','Date']);await expect(preview).toHaveText('T');
  await page.getByRole('button',{name:'Update'}).click();await expect(host).toBeFocused();
  await host.fill('New host');await expect(list.getByRole('button')).toHaveText(['Date']);await expect(host).toBeFocused();await expect(preview).toHaveText('T');
  await date.fill('D2');await expect(list).toBeHidden();await expect(preview).toHaveText('Different title');assert.equal(await page.evaluate(()=>window.fixture.applies),1);
  // Deferred native capture from an old attempt must not survive reset.
  await page.evaluate(()=>{const f=document.querySelector('form'),h=f.elements.namedItem('host');h.value='';h.dispatchEvent(new Event('invalid'));f.reset();});
  await expect(preview).toHaveText('T');await expect(list).toBeHidden();assert.equal(await page.evaluate(()=>window.fixture.applies),2);
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
