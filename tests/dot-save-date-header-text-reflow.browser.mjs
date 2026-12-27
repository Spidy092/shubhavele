import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Actual compiled public collection and a representative detail header, with
// original DOM/CSS/font source only. Never fetch or replace artwork or audio.
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const origin = 'http://127.0.0.1:19992';
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff'};
const routes = [
  {path:'/save-the-date/', label:'Invitation collection', href:'/#collection', listing:true},
  {path:'/save-the-date/rose-post/', label:'All Save the Dates', href:'/save-the-date/', listing:false},
];
const sizes = [320,360,390,768,1440];
const capture = process.env.SAVE_DATE_HEADER_CAPTURE;
const originalCards = ['rose-post','first-flame','monsoon-plume','blossom-passage','wingbeat','silver-tide','golden-coordinates'];

test('Save-Date original header links reflow at enlarged root size without changing catalogue cards or keyboard navigation',{timeout:150000},async()=>{
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  const issues=[], unexpected=[], errors=[];
  try {
    if(capture) await mkdir(capture,{recursive:true});
    for(const route of routes) for(const width of sizes) for(const rootSize of [16,32]) {
      const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
      try {
        await context.route('**/*',async interception=>{
          const req=interception.request(),url=new URL(req.url());
          if(url.origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+url.origin);return interception.abort();}
          if(['image','media'].includes(req.resourceType())||/\.(mp3|wav|ogg|m4a|webp|png|ico|jpg|jpeg|mp4)$/i.test(url.pathname))return interception.abort('blockedbyclient');
          const rel=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
          const file=resolve(dist,'.'+rel), extension=extname(file);
          if(!file.startsWith(resolve(dist)+sep)||!types[extension]){unexpected.push(url.pathname);return interception.abort();}
          if(extension==='.html'&&url.pathname!==route.path){unexpected.push(url.pathname);return interception.abort();}
          return interception.fulfill({status:200,body:await readFile(file),contentType:types[extension]});
        });
        const page=await context.newPage(); page.on('pageerror',error=>errors.push(error.message));
        await page.goto(origin+route.path,{waitUntil:'load'});
        await page.addStyleTag({content:'html{font-size:'+rootSize+'px !important}'});
        await page.evaluate(()=>document.fonts.ready);
        const header=page.locator('.svt-head .svt-wrap');
        const brand=header.getByRole('link',{name:'Shubhavele home',exact:true});
        const navigation=header.getByRole('link',{name:route.label,exact:true});
        await navigation.waitFor();
        assert.equal(await brand.getAttribute('href'),'/');
        assert.equal(await navigation.getAttribute('href'),route.href);
        assert.equal(await brand.locator('img').getAttribute('src'),'/brand/logo-transparent.webp');
        assert.equal(await brand.locator('img').getAttribute('alt'),'Shubhavele');
        assert.equal(await brand.locator('img').getAttribute('width'),'1062');
        assert.equal(await brand.locator('img').getAttribute('height'),'646');
        if(route.listing){
          assert.deepEqual(await page.locator('.svt-card').evaluateAll(cards=>cards.map(card=>card.getAttribute('href'))),originalCards.map(id=>'/save-the-date/'+id+'/'));
          assert.equal(await page.locator('.svt-card:visible').count(),7);
        }
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.activeElement?.textContent?.trim()),'Skip to content');
        await page.keyboard.press('Tab');
        assert.ok(await brand.evaluate(el=>el===document.activeElement&&getComputedStyle(el).outlineStyle!=='none'));
        await page.keyboard.press('Tab');
        assert.ok(await navigation.evaluate(el=>el===document.activeElement&&getComputedStyle(el).outlineStyle!=='none'));
        const result=await page.evaluate(listing=>{
          const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
          const wrap=document.querySelector('.svt-head .svt-wrap'), brand=wrap.querySelector('.brand-lockup'), nav=wrap.querySelector('a:not(.brand-lockup)');
          const result={rootSize:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,doc:document.documentElement.scrollWidth,wrap:rect(wrap),brand:rect(brand),nav:rect(nav),picture:rect(brand.querySelector('picture')),navFont:getComputedStyle(nav).fontSize,font:getComputedStyle(nav).fontFamily};
          const range=document.createRange();range.selectNodeContents(nav);
          result.lines=[...range.getClientRects()].map(r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}));
          result.cards=listing?[...document.querySelectorAll('.svt-card')].map(card=>({card:rect(card),meta:rect(card.querySelector('.svt-card-meta')),metaScroll:card.querySelector('.svt-card-meta').scrollWidth,metaClient:card.querySelector('.svt-card-meta').clientWidth})):[];
          return result;
        },route.listing);
        const within=(inner,outer)=>inner.x>=outer.x-1&&inner.right<=outer.right+1&&inner.y>=outer.y-1&&inner.bottom<=outer.bottom+1;
        const overlaps=(a,b)=>a.x<b.right-1&&a.right>b.x+1&&a.y<b.bottom-1&&a.bottom>b.y+1;
        const failed=[];
        if(result.rootSize!==rootSize) failed.push('root size');
        if(route.listing&&result.doc>width+1) failed.push('listing document overflow');
        for(const key of ['brand','nav']){
          const r=result[key];
          if(!within(r,result.wrap)||r.x<0||r.right>width+1||r.width<44||r.height<44)failed.push(key+' bounds/target');
        }
        if(overlaps(result.brand,result.nav))failed.push('header links overlap');
        if(!result.lines.length||result.lines.some(r=>!within(r,result.nav)))failed.push('nav text bounds');
        for(const [i,card] of result.cards.entries())if(card.card.x<0||card.card.right>width+1||!within(card.meta,card.card)||card.metaScroll>card.metaClient+1)failed.push('card metadata '+i);
        console.log(JSON.stringify({route:route.path,width,rootSize,...result,failed}));
        if(failed.length)issues.push({route:route.path,width,rootSize,failed});
        if(capture) await page.screenshot({path:resolve(capture,(route.listing?'listing':'detail')+'-'+width+'-'+rootSize+'.png')});
      } finally {await context.close();}
    }
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    assert.deepEqual(issues,[]);
  } finally {await browser.close();}
});
