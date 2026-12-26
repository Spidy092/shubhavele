// Actual compiled ordinary Panna sample component. Local text bundles only;
// every image/audio/media/other request is blocked, no real account/network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

const dist=resolve(process.env.PUBLIC_SAMPLE_STATIC_DIST||'dist');
const captureDir=process.env.PUBLIC_SAMPLE_CAPTURE_DIR;
const origin='http://127.0.0.1:19875';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
test('actual sample validation clears corrected field feedback without applying the card before explicit Update',{timeout:120000},async()=>{
 const browser=await chromium.launch(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']}:{args:['--mute-audio']});
 const outside=[],unexpected=[],errors=[];
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 try{
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin){outside.push(url.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(url.pathname))return route.abort();
   if(req.method()!=='GET'){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
   try{
    let path=resolve(dist,'.'+decodeURIComponent(url.pathname));assert.ok(path.startsWith(dist+sep));
    if((await stat(path)).isDirectory())path=resolve(path,'index.html');
    if(!mime[extname(path)])return route.abort();
    return route.fulfill({status:200,contentType:mime[extname(path)],body:await readFile(path)});
   }catch{return route.fulfill({status:404,body:''});}
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/invitations/panna/',{waitUntil:'load',timeout:30000});
  const sample=page.locator('[data-public-invitation-sample]');await expect(sample).toBeVisible();
  const title=sample.getByLabel('Names or event title'),date=sample.getByLabel('Date and time in India'),venue=sample.getByLabel('Venue (optional)');
  const titleError=sample.locator('[data-pis-error="title"]'),dateError=sample.locator('[data-pis-error="date"]');
  const status=sample.locator('[data-pis-status]'),card=sample.locator('.pis-card'),update=sample.getByRole('button',{name:'Update preview'});
  const original=await card.innerText(),originalTitle=await title.inputValue(),originalDate=await date.inputValue();
  await title.fill('');await date.fill('');
  // Before any attempted submit: editing is not an unsolicited error or preview update.
  await expect(titleError).toBeHidden();await expect(dateError).toBeHidden();
  await expect(title).not.toHaveAttribute('aria-invalid','true');await expect(date).not.toHaveAttribute('aria-invalid','true');
  await expect(card).toHaveText(original,{useInnerText:true});
  await update.click();await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid','true');await expect(date).toHaveAttribute('aria-invalid','true');
  await expect(titleError).toBeVisible();await expect(dateError).toBeVisible();await expect(status).toHaveText('Correct the highlighted fields. The preview has not changed.');
  await title.fill('Fictional corrected sample');
  if(captureDir){await mkdir(resolve(captureDir),{recursive:true});await sample.screenshot({path:resolve(captureDir,'after-title-input.png')});}
  // This is the causal regression: correcting one field must update only its
  // feedback, never apply the draft or clear the other still-invalid field.
  await expect(title).not.toHaveAttribute('aria-invalid','true');await expect(titleError).toBeHidden();
  await expect(date).toHaveAttribute('aria-invalid','true');await expect(dateError).toBeVisible();
  await expect(card).toHaveText(original,{useInnerText:true});
  await date.fill('2028-02-29T06:35');await expect(date).not.toHaveAttribute('aria-invalid','true');await expect(dateError).toBeHidden();
  await expect(status).toHaveText('Fields corrected. Update preview to apply changes.');await expect(card).toHaveText(original,{useInnerText:true});
  // Another edit after the failed attempt gets accurate error feedback again.
  await title.fill('');await expect(title).toHaveAttribute('aria-invalid','true');await expect(titleError).toBeVisible();
  await expect(status).toHaveText('Correct the highlighted fields. The preview has not changed.');
  await title.fill('Fictional corrected sample');await venue.fill('Fictional corrected venue');
  await expect(card).toHaveText(original,{useInnerText:true});
  await update.click();await expect(status).toHaveText('Preview updated · not saved');
  await expect(sample.locator('[data-pis-preview-title]')).toHaveText('Fictional corrected sample');
  await expect(sample.locator('[data-pis-preview-date]')).toHaveAttribute('datetime','2028-02-29T06:35:00+05:30');
  await expect(sample.locator('[data-pis-preview-venue]')).toHaveText('Fictional corrected venue');
  const applied=await card.innerText();
  await title.fill('');await expect(title).not.toHaveAttribute('aria-invalid','true');await expect(titleError).toBeHidden();
  await expect(card).toHaveText(applied,{useInnerText:true});
  await update.click();await expect(titleError).toBeVisible();
  await sample.getByRole('button',{name:'Restore original sample'}).click();
  await expect(title).toHaveValue(originalTitle);await expect(date).toHaveValue(originalDate);await expect(titleError).toBeHidden();await expect(card).toHaveText(original,{useInnerText:true});
  await title.fill('');await expect(titleError).toBeHidden();await expect(title).not.toHaveAttribute('aria-invalid','true');
  assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});
