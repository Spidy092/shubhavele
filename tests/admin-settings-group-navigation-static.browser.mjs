import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../workers/application/admin-customer-settings.mjs',import.meta.url),'utf8');
const groups=[['planning','Planning modules',15],['suggestions','Optional AI suggestions',3],['registrationDraft','Registration drafts',15]];
const nav=source.match(/<nav class="settings-nav" aria-label="Jump to a settings group">[\s\S]*?<\/nav>/)?.[0]??'';
const wrapper=`'<div class="settings-group" id="settings-'+groups[index][0]+'"'+(group.available?' role="region" aria-label="'+esc(groups[index][1])+'"':'')+' tabindex="-1">'+group.html+'</div>'`;

const wrapped=source.includes(wrapper);
const css=source.match(/<title>Customer settings<\/title><style>([\s\S]*?)<\/style>/)?.[1]?.replace(/\$\{heading\.style\.(wordBreak|overflowWrap|hyphens)\}/g,(_,k)=>({wordBreak:'normal',overflowWrap:'normal',hyphens:'none'}[k]));
test('actual settings shell has unique internal group links and focusable presentation wrappers',()=>{
 assert.ok(css&&nav&&wrapped);
 assert.doesNotMatch(css,/@import|url\s*\(|\$\{|<\/style|<script/i);
 assert.deepEqual([...nav.matchAll(/<a href="#settings-([^"]+)">([^<]+)<\/a>/g)].map(m=>m.slice(1)),groups.map(([key,title])=>[key,title]));
 assert.equal(new Set(groups.map(([key])=>key)).size,3);
 assert.match(source,/\.settings-group>section\[aria-label\]/);
 assert.doesNotMatch(source,/main>section\[aria-label\]/);
 assert.match(css,/\.settings-nav a:focus-visible,\.settings-group:focus-visible\{outline:3px solid/);
});
function html(useNav,unavailable=[]){
 return '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main><a href="#fixture-end" id="fixture-back">Back to dashboard fixture</a><h1>Customer settings</h1><p>Save each group separately.</p>'+(useNav?nav:'')+'<section id="invitation-access-reference"><h2>Invitation preview and publishing rules</h2><p>Fictional reference.</p></section>'+groups.map(([key,title,n])=>{
 const inner=unavailable.includes(key)?'<section aria-label="'+title+' unavailable"><h2>'+title+'</h2><p>These settings could not be loaded.</p></section>':'<form data-policy="'+key+'"><fieldset><legend>'+title+'</legend>'+Array.from({length:n},(_,i)=>'<label>Fictional '+key+' '+(i+1)+'<input data-field="'+key+'-'+i+'" value="fictional"></label>').join('')+'</fieldset><button type="button" data-fixture-button="'+key+'">Fixture button</button><output aria-live="polite"></output></form>';
 return useNav&&wrapped?'<div class="settings-group" id="settings-'+key+'"'+(!unavailable.includes(key)?' role="region" aria-label="'+title+'"':'')+' tabindex="-1">'+inner+'</div>':inner;
 }).join('')+'<a href="#fixture-back" id="fixture-end">End fixture</a></main></html>';
}
test('inert group keyboard jump bypasses preceding fields and preserves onward focus at desktop and mobile',{timeout:120000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use the existing designated Chromium executable');
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,1440])for(const scale of [100,200]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});const requests=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   const makePage=async(useNav,unavailable=[])=>{const page=await context.newPage();await page.setContent(html(useNav,unavailable));if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});return page;};
   const active=page=>page.evaluate(()=>{const a=document.activeElement;return {id:a.id,href:a.getAttribute('href'),field:a.getAttribute('data-field'),rect:a.getBoundingClientRect().toJSON(),outline:getComputedStyle(a).outlineStyle}});
   try{
    const baseline=await makePage(false);let count=0;
    try{for(let i=0;i<26;i++){await baseline.keyboard.press('Tab');count++;if((await active(baseline)).field==='registrationDraft-0')break;}assert.equal((await active(baseline)).field,'registrationDraft-0');assert.equal(count,22);}finally{await baseline.close();}
    for(const unavailable of [[],['planning'],['suggestions'],['registrationDraft']])for(const [index,[key,title]] of groups.entries()){
     const page=await makePage(true,unavailable);
     try{
      const ids=await page.locator('[id]').evaluateAll(es=>es.map(e=>e.id));assert.equal(ids.length,new Set(ids).size);
      assert.equal(await page.getByRole('navigation',{name:'Jump to a settings group'}).getByRole('link').count(),3);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      for(let i=0;i<index+2;i++)await page.keyboard.press('Tab');
      let a=await active(page);assert.equal(a.href,'#settings-'+key);assert.ok(a.rect.width>0&&a.rect.height>=44&&a.rect.left>=0&&a.rect.right<=width+1);
      await page.keyboard.press('Enter');await page.waitForFunction(id=>document.activeElement?.id===id&&location.hash==='#'+id,'settings-'+key);
      a=await active(page);assert.equal(a.id,'settings-'+key);assert.equal(a.outline,'solid');
      if(unavailable.includes(key)){
       assert.equal(await page.getByRole('region',{name:title,exact:true}).count(),0);
       assert.equal(await page.getByRole('region',{name:title+' unavailable',exact:true}).count(),1);
       assert.equal(await page.getByRole('heading',{name:title,exact:true}).count(),1);
       assert.equal(await page.locator('#settings-'+key).getAttribute('role'),null);
      }else{
       assert.equal(await page.getByRole('region',{name:title,exact:true}).count(),1);
       assert.equal(await page.getByRole('region',{name:title+' unavailable',exact:true}).count(),0);
      }
      await page.keyboard.press('Tab');a=await active(page);const next=groups.slice(index).find(([k])=>!unavailable.includes(k));assert.equal(next?a.field:a.id,next?next[0]+'-0':'fixture-end');
      if(!unavailable.includes(key)){await page.keyboard.press('Tab');assert.equal((await active(page)).field,key+'-1');}
     }finally{await page.close();}
    }
    assert.deepEqual(requests,[]);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
});
