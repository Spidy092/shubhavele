import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, mkdirSync} from 'node:fs';
import {resolve, sep, extname, join} from 'node:path';
import {chromium} from '@playwright/test';
import {live, manifest, rehearsal} from './fixtures/approved-public-legal.synthetic.mjs';
import {loadApprovedPublicLegal} from '../src/lib/approved-public-legal.mjs';

// Read only prebuilt local artifacts. Create locked and explicitly fictional
// local-rehearsal builds as described in the evidence note; never visit live.
const widths=[320,360,390,768,1440];
const routes=['/privacy/','/terms/','/contact/'];
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};
const legal=loadApprovedPublicLegal(rehearsal);
const envDir=(key)=>{assert.ok(process.env[key],key+' must point at a local built artifact');return resolve(process.env[key]);};
const get=(dir,path)=>readFileSync(join(dir,path));
const sizes=async(page)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal page overflow');
async function focusVisible(link){
 const result=await link.evaluate(el=>{
  const r=el.getBoundingClientRect(),s=getComputedStyle(el);
  return {focused:el===document.activeElement,visible:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1,outline:s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0};
 });
 assert.deepEqual(result,{focused:true,visible:true,outline:true});
}
async function followKeyboard(page,links){
 assert.ok(await links.count()>0);
 await links.first().focus();
 // Actual keyboard order, including after reflow or increased text.
 await page.keyboard.press('Shift+Tab');
 await page.keyboard.press('Tab');
 for(let i=0;i<await links.count();i++){
   if(i)await page.keyboard.press('Tab');
   await focusVisible(links.nth(i));
 }
}
async function screenshot(page,locator,name){
 const dir=process.env.SHUBHAVELE_PUBLIC_PRESENTATION_SCREENSHOTS;
 if(dir){mkdirSync(dir,{recursive:true});await (locator?locator.screenshot({path:join(dir,name+'.png')}):page.screenshot({path:join(dir,name+'.png')}));}
}
test('locked and fictional legal-rehearsal artifacts retain keyboard-direct public navigation and contact at five widths and 200% text',{timeout:180000},async()=>{
 const locked=envDir('SHUBHAVELE_PUBLIC_LEGAL_LOCKED_DIST'),fixture=envDir('SHUBHAVELE_PUBLIC_LEGAL_REHEARSAL_DIST');
 for(const route of routes){
  const relative=route.slice(1)+'index.html';
  assert.equal(existsSync(join(locked,relative)),false,'locked legal route absent');
  assert.equal(get(fixture,relative).toString('utf8'),legal.pages[route],'exact existing renderer bytes');
 }
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const [mode,dir] of [['locked',locked],['rehearsal',fixture]]){
   const outside=[];
   const context=await browser.newContext({javaScriptEnabled:false,reducedMotion:'reduce'});
   await context.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==live){outside.push(u.origin);return route.abort();}
    const file=resolve(dir,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(dir+sep))return route.fulfill({status:404,body:'Not found'});
    try{return route.fulfill({status:200,contentType:types[extname(file)]||'application/octet-stream',body:readFileSync(file)});}
    catch{return route.fulfill({status:404,body:'Not found'});}
   });
   try{
    const page=await context.newPage();
    for(const width of widths){
     await page.setViewportSize({width,height:860});
     await page.goto(live+'/');
     const nav=page.getByRole('navigation',{name:'Main navigation'});
     assert.deepEqual(await nav.getByRole('link').evaluateAll(ls=>ls.map(l=>[l.textContent.trim(),l.getAttribute('href')])),[['Collection','#collection'],['Save the Date','/save-the-date/'],['How it works','#how'],['Sign in',live+'/app/']]);
     const footer=page.locator('footer.site-footer');
     const brand=footer.getByRole('link',{name:'Shubhavele home'});
     assert.equal(await brand.getAttribute('href'),'/');
     assert.ok(await brand.getByRole('img',{name:'Shubhavele'}).evaluate(async img=>{await img.decode();const r=img.getBoundingClientRect();return Math.abs(r.width/r.height-img.naturalWidth/img.naturalHeight)<.02}));
     const contact=mode==='locked'?'invitation@bhaivatech.com':manifest.supportEmail;
     assert.equal(await footer.getByRole('link',{name:contact,exact:true}).getAttribute('href'),'mailto:'+contact);
     assert.equal(await footer.locator('a[href^="tel:"]').count(),mode==='locked'?1:0);
     const aside=page.getByRole('complementary',{name:'Approved public legal details'});
     assert.equal(await aside.count(),mode==='locked'?0:1);
     await sizes(page);
     for(const zoom of [100,200]){
      await page.evaluate(zoom=>document.documentElement.style.fontSize=zoom+'%',zoom);
      await sizes(page);
      await followKeyboard(page,footer.getByRole('link'));
      if(zoom===200)await screenshot(page,footer,mode+'-footer-'+width+'-200');
      if(mode==='locked')continue;
      assert.equal(await aside.getByRole('status').textContent(),'Synthetic local legal-page rehearsal; not published terms.');
      const links=aside.getByRole('link');
      assert.deepEqual(await links.evaluateAll(ls=>ls.map(l=>l.getAttribute('href'))),[live+'/privacy/',live+'/contact/',live+'/terms/']);
      await followKeyboard(page,links);
      // Keyboard activation of the terms link, then footer navigation to the
      // two other exact pages, and the header brand link returns home.
      await Promise.all([page.waitForURL(live+'/terms/'),page.keyboard.press('Enter')]);assert.equal(page.url(),live+'/terms/');
      for(const [title,route,next] of [['Terms','/terms/','Privacy'],['Privacy','/privacy/','Contact'],['Contact','/contact/',null]]){
       await page.evaluate(zoom=>document.documentElement.style.fontSize=zoom+'%',zoom);
       assert.equal(page.url(),live+route);
       assert.equal(await page.getByRole('heading',{level:1}).textContent(),title);
       assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex,nofollow');
       await sizes(page);
       const policyLinks=page.getByRole('navigation',{name:'Policy pages'}).getByRole('link');
       await followKeyboard(page,policyLinks);
       if(title==='Contact'){
        for(const mail of [manifest.supportEmail,manifest.salesEmail,manifest.grievanceEmail]){
         const link=page.getByRole('link',{name:mail,exact:true});
         assert.equal(await link.getAttribute('href'),'mailto:'+mail);
         await link.focus();await focusVisible(link);
        }
       }
       if(zoom===200)await screenshot(page,null,'rehearsal-'+title.toLowerCase()+'-'+width+'-200');
       if(next){const nextLink=page.getByRole('navigation',{name:'Policy pages'}).getByRole('link',{name:next,exact:true});await nextLink.focus();await Promise.all([page.waitForURL(live+'/'+next.toLowerCase()+'/'),page.keyboard.press('Enter')]);}
       else{const home=page.getByRole('banner').getByRole('link',{name:'Shubhavele',exact:true});await home.focus();await Promise.all([page.waitForURL(live+'/'),page.keyboard.press('Enter')]);assert.equal(page.url(),live+'/');}
     }
    }
    }
    assert.deepEqual(outside,[]);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
});
