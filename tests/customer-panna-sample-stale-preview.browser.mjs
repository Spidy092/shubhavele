// Actual compiled ordinary sample consumer; no account, provider, network or publish.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

const dist=resolve(process.env.PUBLIC_SAMPLE_STATIC_DIST||'dist');
const origin='http://127.0.0.1:19875';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2'};

test('actual Panna sample explicitly distinguishes changed fields from the last applied preview', {timeout:120000},async()=>{
 const browser=await chromium.launch(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']}:{args:['--mute-audio']});
 const outside=[],unexpected=[],errors=[];
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 try{
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin){outside.push(url.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(url.pathname))return route.abort();
   if(req.method()!=='GET'||url.pathname.startsWith('/api/')){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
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
  const status=sample.locator('[data-pis-status]'),card=sample.locator('.pis-card');
  const update=sample.getByRole('button',{name:'Update preview'}),restore=sample.getByRole('button',{name:'Restore original sample'});
  const errorsFor=key=>sample.locator('[data-pis-error="'+key+'"]');
  const previewSnapshot=()=>card.evaluate(node=>({
    text:node.innerText,
    title:node.querySelector('[data-pis-preview-title]').textContent,
    datetime:node.querySelector('[data-pis-preview-date]').getAttribute('datetime'),
    venue:node.querySelector('[data-pis-preview-venue]').textContent,
  }));
  const assertNoPrematureErrors=async()=>{
    for(const [key,input] of [['title',title],['date',date],['venue',venue]]){
      await expect(input).not.toHaveAttribute('aria-invalid','true');
      await expect(errorsFor(key)).toBeHidden();
    }
  };
  const original={title:await title.inputValue(),date:await date.inputValue(),venue:await venue.inputValue()};
  const initialPreview=await previewSnapshot();
  const observed={};

  // No rejected submit in this test: previous validation/correction coverage
  // remains separate. Begin with an ordinary valid explicit Update.
  const applied={title:'Fictional applied sample',date:'2028-02-29T06:35',venue:'Fictional applied venue'};
  await title.fill(applied.title);await date.fill(applied.date);await venue.fill(applied.venue);
  await update.click();
  await expect(status).toHaveText('Preview updated · not saved');
  await expect(sample.locator('[data-pis-preview-title]')).toHaveText(applied.title);
  await expect(sample.locator('[data-pis-preview-date]')).toHaveAttribute('datetime',applied.date+':00+05:30');
  await expect(sample.locator('[data-pis-preview-venue]')).toHaveText(applied.venue);
  const appliedPreview=await previewSnapshot();

  // The changed controls are not the rendered card. Keep all previous
  // preview content and explicit-submit validation semantics intact.
  await title.fill('Fictional different title not applied');
  assert.deepEqual(await previewSnapshot(),appliedPreview);
  await assertNoPrematureErrors();
  observed.afterUpdateChangedTitle=await status.innerText();
  // Make another unsent edit; reverting only the title must not say all
  // current values are represented in the card.
  await venue.fill('Fictional different venue not applied');
  await title.fill(applied.title);
  assert.deepEqual(await previewSnapshot(),appliedPreview);
  await assertNoPrematureErrors();
  observed.afterUpdatePartlyReverted=await status.innerText();
  await venue.fill(applied.venue);
  assert.deepEqual(await previewSnapshot(),appliedPreview);
  await assertNoPrematureErrors();
  observed.afterUpdateFullyReverted=await status.innerText();

  // Restore is also an explicit applied card operation. Subsequent edits,
  // including a temporarily invalid required date, have not changed it and
  // must neither imply the card was restored for the new values nor add
  // premature validation errors before an explicit Update.
  await restore.click();
  await expect(status).toHaveText('Original sample restored · not saved');
  assert.deepEqual(await previewSnapshot(),initialPreview);
  await expect(title).toHaveValue(original.title);
  await expect(date).toHaveValue(original.date);
  await expect(venue).toHaveValue(original.venue);
  await date.fill('');
  await expect(date).toHaveValue('');
  await assertNoPrematureErrors();
  assert.deepEqual(await previewSnapshot(),initialPreview);
  observed.afterRestoreChangedDate=await status.innerText();
  await date.fill(original.date);
  await assertNoPrematureErrors();
  assert.deepEqual(await previewSnapshot(),initialPreview);
  observed.afterRestoreFullyReverted=await status.innerText();

  assert.deepEqual(outside,[]);
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
  // Report every actual observed state before the aggregate causal assertion,
  // so a baseline failure cannot obscure the independent Update/Restore cases.
  console.log(JSON.stringify({sample:'panna',original,applied,observed,cardRetained:true,unexpected,outside,errors}));
  const changed='Changes not applied. Update preview to apply them.';
  assert.deepEqual(observed,{
    afterUpdateChangedTitle:changed,
    afterUpdatePartlyReverted:changed,
    afterUpdateFullyReverted:'Preview updated · not saved',
    afterRestoreChangedDate:changed,
    afterRestoreFullyReverted:'Original sample restored · not saved',
  });
 }finally{await context.close();await browser.close();}
});
