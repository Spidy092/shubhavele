import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {renderSaveDateEditorV1,editorCsp} from '../workers/application/save-date/editor-v1.mjs';
import {SAVE_DATE_V1_PINS} from '../src/lib/save-date-draft-contract.mjs';

// This offline browser fixture serves the real guarded editor HTML and hashed
// script. All API responses and names are synthetic; no provider or account calls.
const origin='https://fixture.invalid', route='/api/save-date/editor/rose-post/';
const id='12345678-1234-4123-8123-123456789abc', otherId='87654321-1234-4123-8123-123456789abc', ownerId='fixture-owner';
const sample={first:'Anika',second:'Neel',date:'2027-02-14',city:''};
const draft={first:'ಮೀರಾ',second:'Arun Fictional Long Name',date:'2028-02-29',city:'Fictional city'};
const row=(content=draft,version=1,draftId=id)=>({id:draftId,templateId:'rose-post',version,pins:SAVE_DATE_V1_PINS,draft:content});
const cap=owner=>({ownerId:owner,email:owner?'fictional@example.invalid':null,privateDrafts:true,sharedPreviewAvailable:false,checkoutAvailable:false,mode:'local-development',pins:SAVE_DATE_V1_PINS,templates:['rose-post'],artwork:{'rose-post':'a'.repeat(64)}});
async function fixture(t){
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:320,height:568},reducedMotion:'reduce'}),page=await context.newPage();
 const state={owner:null,record:null,nextRead:null,readReply:null,nextPut:null,reads:0,missingReads:0,missingReply:null,puts:0,claims:0,freezes:0,requests:[]};
 const html=renderSaveDateEditorV1('rose-post'),csp=await editorCsp(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url()),method=r.request().method();
  if(u.origin!==origin)return r.abort();
  state.requests.push([u.pathname,method]);
  if(u.pathname===route)return r.fulfill({contentType:'text/html',headers:{'content-security-policy':csp},body:html});
  if(u.pathname==='/api/save-date/capabilities')return r.fulfill({json:cap(state.owner)});
  if(u.pathname==='/api/save-date/drafts')return r.fulfill({json:{ownerId:state.owner,drafts:state.record?[state.record]:[]}});
  if(u.pathname==='/api/save-date/drafts/claim'&&method==='POST'){
   state.claims++;const body=r.request().postDataJSON();
   assert.equal(body.expectedOwnerId,ownerId);assert.equal(state.owner,ownerId);assert.equal(body.templateId,'rose-post');
   state.record=row(body.draft,1);
   return r.fulfill({json:state.record});
  }
  if(u.pathname==='/api/save-date/drafts/'+otherId&&method==='GET'){state.missingReads++;return r.fulfill(state.missingReply||{status:404,json:{error:'not_found'}});}
  if(u.pathname==='/api/save-date/drafts/'+id&&method==='GET'){
   state.reads++;if(state.readReply)return r.fulfill(state.readReply);if(state.nextRead){const reply=state.nextRead;state.nextRead=null;return r.fulfill(reply);}
   return r.fulfill(state.record?{json:state.record}:{status:404,json:{error:'not_found'}});
  }
  if(u.pathname==='/api/save-date/drafts/'+id&&method==='PUT'){
   state.puts++;const body=r.request().postDataJSON();assert.equal(body.expectedOwnerId,ownerId);assert.equal(state.owner,ownerId);
   if(state.nextPut){const reply=state.nextPut;state.nextPut=null;return r.fulfill(reply);}
   if(body.version!==state.record?.version)return r.fulfill({status:409,json:{error:'draft_version_changed'}});
   const version=body.version+(JSON.stringify(body.draft)===JSON.stringify(state.record.draft)?0:1);
   state.record=row(body.draft,version);return r.fulfill({json:state.record});
  }
  if(u.pathname==='/api/save-date/drafts/'+id+'/freeze'&&method==='POST'){
   state.freezes++;const body=r.request().postDataJSON();assert.equal(body.expectedOwnerId,ownerId);assert.equal(body.version,state.record.version);
   return r.fulfill({json:{privatePreviewUrl:'/preview/save-date/'+id+'/'+body.version+'/',version:body.version,pins:SAVE_DATE_V1_PINS}});
  }
  // Artwork/font files are deliberately unavailable in this source-only route
  // fixture. Layout assertions concern the actual editor, not artwork parity.
  return r.fulfill({status:404,body:''});
 });
 const root=page.locator('[data-date-editor]'),settled=()=>page.waitForFunction(()=>document.querySelector('[data-date-editor]')?.getAttribute('aria-busy')==='false');
 const status=async text=>{await page.getByText(text,{exact:true}).waitFor();await settled();};
 const input=k=>root.locator('[name="'+k+'"]');
 const setFields=async value=>{for(const [k,v] of Object.entries(value))await input(k).fill(v);};
 const go=async suffix=>{await page.goto(origin+route+(suffix||''));await settled();};
 const focusAccount=async()=>{const capResponse=page.waitForResponse(r=>r.url()===origin+'/api/save-date/capabilities');await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await capResponse;await settled();};
 const currentName=()=>page.locator('#wedding-date').innerText();
 const assertErrors=()=>assert.deepEqual(errors,[]);
 return {page,state,root,settled,status,input,setFields,go,focusAccount,currentName,assertErrors};
}
test('real Save-Date editor validates, recovers tab values, saves/claims, retries account writes and keeps frozen version explicit', {timeout:120000},async t=>{
 const f=await fixture(t),{page,state,root,input,status,setFields,settled,currentName}=f;
 await f.go();
 const save=root.locator('[data-editor-save]'),error=root.locator('[data-editor-error]');
 await input('first').fill(' ');await input('second').fill('');await input('date').fill('');
 await save.click();
 assert.equal(await input('first').evaluate(e=>document.activeElement===e),true);
 assert.equal(await input('first').getAttribute('aria-invalid'),'true');
 assert.equal(await root.locator('#editor-first-error').innerText(),'Enter the first name.');
 assert.equal(await root.locator('#editor-date-error').innerText(),'Enter a valid calendar date.');
 assert((await error.innerText()).includes('3 highlighted fields'));
 assert.equal(await currentName(),'Anika & Neel');
 await input('city').fill('Fictional city');
 assert.equal(await error.isVisible(),true);
 await input('first').fill(draft.first);
 assert.equal(await root.locator('#editor-first-error').isVisible(),false);
 await save.click();assert.equal(await input('second').evaluate(e=>document.activeElement===e),true);
 assert.equal(await input('city').inputValue(),draft.city);
 for(const w of [320,360,390,768,1440]){
  await page.setViewportSize({width:w,height:568});
  await save.click();
  const b=await input('second').boundingBox();
  assert(b&&b.y>=0&&b.y+b.height<=568+1&&b.x>=0&&b.x+b.width<=w+1,'focused field in viewport '+w);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if([320,1440].includes(w)&&process.env.SAVE_DATE_EDITOR_CAPTURE_DIR){await mkdir(process.env.SAVE_DATE_EDITOR_CAPTURE_DIR,{recursive:true});await root.screenshot({path:join(process.env.SAVE_DATE_EDITOR_CAPTURE_DIR,'invalid-editor-'+w+'.png')});}
 }
 const axeInvalid=await new AxeBuilder({page}).include('[data-date-editor]').analyze();assert.deepEqual(axeInvalid.violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>n.target)})),[]);
 await setFields(draft);assert.equal(await error.isVisible(),false);
 await save.click();await status('Saved only on this tab. Sign in to keep it in your account.');
 assert.equal(await currentName(),draft.first+' & '+draft.second);
 await page.reload();await status('Recovered draft in this tab.');
 for(const [k,v] of Object.entries(draft))assert.equal(await input(k).inputValue(),v);
 state.owner=ownerId;await f.focusAccount();await root.locator('[data-editor-claim]').click();await status('Saved to your account.');
 assert.equal(state.claims,1);assert.equal(state.record.version,1);
 assert.equal(await save.innerText(),'Save to account');
 const changed={...draft,city:'Changed fictional city'};
 await input('city').fill(changed.city);
 state.nextPut={status:503,json:{error:'fixture_unavailable'}};
 await save.click();await status('Not confirmed.');
 assert.equal(await input('city').inputValue(),changed.city);assert.equal(state.record.version,1);
 state.nextPut={json:row(changed,2,otherId)};
 await save.click();await status('Not confirmed.');
 assert.equal(await input('city').inputValue(),changed.city);assert.equal(state.record.id,id);assert.equal(state.record.version,1);
 await save.click();await status('Saved to your account.');
 assert.equal(state.record.version,2);assert.deepEqual(state.record.draft,changed);
 await root.locator('[data-editor-freeze]').click();await status('Private preview saved. Later edits do not change this version.');
 assert.equal(await root.locator('[data-editor-preview]').getAttribute('href'),'/preview/save-date/'+id+'/2/');
 assert.equal(state.freezes,1);
 await input('city').fill('Unsaved newer city');
 assert.equal(await root.locator('[data-editor-preview]').getAttribute('href'),null);
 assert.equal(await root.locator('[data-editor-freeze]').isDisabled(),true);
 state.record=row({...changed,city:'Another saved revision'},3);
 await save.click();await status('A newer version is saved.');
 assert.equal(await input('city').inputValue(),'Unsaved newer city');
 assert.equal(await root.locator('[data-editor-reload]').isVisible(),true);
 page.once('dialog',d=>d.dismiss());await root.locator('[data-editor-reload]').click();
 assert.equal(await input('city').inputValue(),'Unsaved newer city');
 page.once('dialog',d=>d.accept());await root.locator('[data-editor-reload]').click();await status('Current account draft loaded.');
 assert.equal(await input('city').inputValue(),'Another saved revision');
 assert.equal(state.claims,1);assert.equal(state.freezes,1);
 f.assertErrors();
});

test('requested saved card remains exact and retryable through a transient read or wrong receipt', {timeout:60000},async t=>{
 const f=await fixture(t),{page,state,root,input,status,currentName}=f;
 state.owner=ownerId;state.record=row(draft,3);state.readReply={status:503,json:{error:'fixture_unavailable'}};
 await f.go('?draft='+id);await status('Saved draft not loaded.');
 assert.equal(new URL(page.url()).search,'?draft='+id);
 assert.equal(await input('first').isDisabled(),true);
 assert.equal(await currentName(),'Anika & Neel');
 const retry=root.locator('[data-editor-retry-requested]');
 assert.equal(await retry.isVisible(),true);assert(state.reads>=1);
 const firstReads=state.reads;
 state.readReply={json:row({...draft,first:'Wrong card'},3,otherId)};
 let readResponse=page.waitForResponse(r=>r.url()===origin+'/api/save-date/drafts/'+id);
 await retry.focus();await retry.press('Enter');await readResponse;await status('Saved draft not loaded.');
 assert(state.reads>firstReads);assert.equal(await retry.evaluate(e=>document.activeElement===e),true);
 assert.equal(new URL(page.url()).search,'?draft='+id);assert.equal(await currentName(),'Anika & Neel');
 const wrongReads=state.reads;state.readReply=null;readResponse=page.waitForResponse(r=>r.url()===origin+'/api/save-date/drafts/'+id);
 await retry.press('Enter');await readResponse;await status('Recovered saved account draft.');
 assert.equal(new URL(page.url()).search,'');assert(state.reads>wrongReads);assert.equal(await input('first').evaluate(e=>document.activeElement===e),true);
 assert.equal(await input('first').inputValue(),draft.first);
 assert.equal(await currentName(),draft.first+' & '+draft.second);
 assert.equal(await retry.isVisible(),false);
 assert.equal(await input('first').isEnabled(),true);
 assert.equal(state.puts,0);assert.equal(state.claims,0);f.assertErrors();
});

test('unclaimed tab edit wins over a requested saved card until explicit confirmation', {timeout:60000},async t=>{
 const f=await fixture(t),{page,state,root,input,status,setFields,currentName}=f;
 await f.go();const localDraft={...draft,first:'Local Fictional Name'};
 await setFields(localDraft);await root.locator('[data-editor-save]').click();await status('Saved only on this tab. Sign in to keep it in your account.');
 state.owner=ownerId;state.record=row(draft,3);
 await f.go('?draft='+id);
 await root.getByRole('button',{name:/Open .* \(v3\)/}).waitFor();await f.settled();
 assert.equal(new URL(page.url()).search,'');assert.equal(state.reads,0);
 assert.equal(await input('first').inputValue(),localDraft.first);assert.equal(await currentName(),localDraft.first+' & '+localDraft.second);
 const open=root.getByRole('button',{name:/Open .* \(v3\)/});
 page.once('dialog',d=>d.dismiss());await open.click();
 assert.equal(state.reads,0);assert.equal(await input('first').inputValue(),localDraft.first);
 page.once('dialog',d=>d.accept());await open.click();await status('Recovered saved account draft.');
 assert.equal(state.reads,1);assert.equal(await currentName(),draft.first+' & '+draft.second);
 assert.equal(state.puts,0);assert.equal(state.claims,0);f.assertErrors();
});

test('missing alternate requested card cannot replace previously confirmed claimed marker', {timeout:60000},async t=>{
 const f=await fixture(t),{page,state,root,input,status,currentName}=f;
 state.owner=ownerId;state.record=row(draft,3);
 await f.go('?draft='+id);await status('Recovered saved account draft.');
 const key='shubhavele:save-date:v1:rose-post';
 const marker=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),key);
 assert.equal(marker.claimed,id);
 state.missingReply={status:503,json:{error:'fixture_unavailable'}};
 await f.go('?draft='+otherId);await status('Saved draft not loaded.');
 assert.equal(await input('first').isDisabled(),true);assert.equal(new URL(page.url()).search,'?draft='+otherId);
 const beforeMissing=state.missingReads;state.missingReply=null;state.readReply={status:503,json:{error:'fixture_unavailable'}};
 const retry=root.locator('[data-editor-retry-requested]');await retry.focus();await retry.press('Enter');
 await status('Previous saved draft not loaded.');assert(state.missingReads>beforeMissing);
 assert.equal((await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),key)).claimed,id);
 assert.equal(await input('first').isDisabled(),true);assert.equal(await retry.isVisible(),true);
 state.readReply=null;await retry.press('Enter');await status('Recovered saved account draft.');
 assert.equal((await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),key)).claimed,id);
 assert.equal(await input('first').inputValue(),draft.first);
 assert.equal(await currentName(),draft.first+' & '+draft.second);
 assert.equal(await root.locator('[data-editor-save]').innerText(),'Save to account');
 assert((await root.locator('[data-editor-error]').innerText()).includes('Requested saved card unavailable'));
 assert.equal(new URL(page.url()).search,'');
 f.assertErrors();
});
