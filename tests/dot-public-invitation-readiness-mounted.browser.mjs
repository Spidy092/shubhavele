// Actual compiled ordinary sample consumer; no account, provider, network or publish.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {wirePublicInvitationSamplePreview} from '../src/lib/public-invitation-sample-preview.mjs';
import {projectPublicSampleReadiness} from '../src/lib/public-invitation-readiness.mjs';

const dist=resolve(process.env.PUBLIC_SAMPLE_STATIC_DIST||'dist');
const origin='http://127.0.0.1:19875';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2'};

test('actual local sample guidance shows independent field states without applying the card', {timeout:120000},async()=>{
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
  const guidance=sample.locator('[data-pis-readiness]'),field=key=>guidance.locator('[data-pis-readiness-field="'+key+'"]');
  const title=sample.getByLabel('Names or event title'),date=sample.getByLabel('Date and time in India'),venue=sample.getByLabel('Venue (optional)');
  const titleError=sample.locator('[data-pis-error="title"]'),dateError=sample.locator('[data-pis-error="date"]');
  const card=sample.locator('.pis-card'),status=sample.locator('[data-pis-status]'),update=sample.getByRole('button',{name:'Update preview'});
  const original=await card.innerText(),originalTitle=await title.inputValue(),originalDate=await date.inputValue(),originalVenue=await venue.inputValue();
  const states=async(a,b,c)=>{await expect(guidance).toHaveAttribute('data-state','checked');for(const [key,state] of [['title',a],['date',b],['venue',c]])await expect(field(key)).toHaveAttribute('data-state',state);};
  const originalVenueState=originalVenue.trim()?'same-as-example':'optional-empty';
  await expect(guidance).toBeVisible();await expect(guidance.getByRole('heading',{name:'Sample field guidance'})).toBeVisible();
  await expect(guidance.getByText('These checks only describe the temporary sample fields. They do not establish readiness to publish.')).toBeVisible();
  await states('same-as-example','same-as-example',originalVenueState);
  await expect(field('title')).toHaveText('Same as the original fictional sample. Review this detail.');
  await title.fill('Fictional advisory correction');await date.fill('');await venue.fill('');
  await states('checked-value','error','optional-empty');
  await expect(field('date')).toHaveText('Enter a valid date and time in India.');await expect(field('venue')).toHaveText('Venue is optional for this sample.');
  await expect(dateError).toBeHidden();await expect(date).not.toHaveAttribute('aria-invalid','true');await expect(card).toHaveText(original,{useInnerText:true});
  await update.click();await expect(date).toBeFocused();await expect(dateError).toBeVisible();await expect(card).toHaveText(original,{useInnerText:true});
  await title.fill('');await states('error','error','optional-empty');await expect(titleError).toBeVisible();
  const changedDate=originalDate==='2028-02-29T06:35'?'2028-03-01T06:35':'2028-02-29T06:35';
  await date.fill(changedDate);await states('error','checked-value','optional-empty');await expect(dateError).toBeHidden();await expect(titleError).toBeVisible();
  await title.fill('Fictional advisory correction');await states('checked-value','checked-value','optional-empty');
  await expect(status).toHaveText('Fields corrected. Update preview to apply changes.');await expect(card).toHaveText(original,{useInnerText:true});
  await update.click();await expect(status).toHaveText('Preview updated · not saved');
  await expect(sample.locator('[data-pis-preview-title]')).toHaveText('Fictional advisory correction');
  await expect(sample.locator('[data-pis-preview-date]')).toHaveAttribute('datetime',changedDate+':00+05:30');
  await expect(sample.locator('[data-pis-preview-venue]')).toHaveText('Venue to be announced');
  await sample.getByRole('button',{name:'Restore original sample'}).click();
  await states('same-as-example','same-as-example',originalVenueState);
  await expect(title).toHaveValue(originalTitle);await expect(date).toHaveValue(originalDate);await expect(venue).toHaveValue(originalVenue);
  await expect(card).toHaveText(original,{useInnerText:true});await expect(titleError).toBeHidden();await expect(dateError).toBeHidden();
  assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});

// Direct actual wiring fallback: injected malformed/throwing advisory output must
// not change validation, preview or explicit actions. This is not native DOM.
test('malformed advisory projection falls back to unknown without controlling the existing card',()=>{
 const el=value=>({value,textContent:'',hidden:true,attrs:new Map(),listeners:new Map(),
  setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},
  addEventListener(k,f){this.listeners.set(k,f);},focus(){this.focused=true;},fire(k){this.listeners.get(k)?.({preventDefault(){}});}});
 const selectors=new Map();
 for(const name of ['form','reset','status','preview-title','preview-date','preview-venue','readiness'])selectors.set('[data-pis-'+name+']',el());
 const get=name=>selectors.get('[data-pis-'+name+']');
 for(const [key,value] of Object.entries({title:'Example title',date:'2028-02-29T09:00',venue:'Example venue'})){
  selectors.set('[data-pis-input="'+key+'"]',el(value));
  selectors.set('[data-pis-error="'+key+'"]',el());
  selectors.set('[data-pis-readiness-field="'+key+'"]',el());
 }
 const root={hidden:true,querySelector:key=>selectors.get(key)},input=key=>selectors.get('[data-pis-input="'+key+'"]');
 const advice=key=>selectors.get('[data-pis-readiness-field="'+key+'"]');
 let mode='malformed';
 const project=x=>{if(mode==='throws')throw Error('fictional advisory unavailable');if(mode==='malformed')return {status:'checked',fields:[]};return projectPublicSampleReadiness(x);};
 assert.equal(wirePublicInvitationSamplePreview(root,x=>x,x=>x,project),true);
 const unknown=()=>{assert.equal(get('readiness').attrs.get('data-state'),'unknown');for(const k of ['title','date','venue'])assert.equal(advice(k).attrs.get('data-state'),'unknown');};
 unknown();assert.equal(get('preview-title').textContent,'Example title');
 input('title').value='Fictional changed';mode='throws';get('form').fire('input');unknown();assert.equal(get('preview-title').textContent,'Example title');
 get('form').fire('submit');unknown();assert.equal(get('preview-title').textContent,'Fictional changed');
 mode='valid';get('reset').fire('click');assert.equal(get('readiness').attrs.get('data-state'),'checked');
 assert.equal(advice('title').attrs.get('data-state'),'same-as-example');assert.equal(get('preview-title').textContent,'Example title');
});
