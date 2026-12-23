import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from '@playwright/test';
import {renderApprovedPolicy} from '../tools/rehearsal/public-policy-preflight.mjs';
import {origin,fixture,commercial,approve} from './fixtures/public-policy.synthetic.mjs';

test('no-JS signed-out browser can navigate Google and Cashfree materials at five widths without external requests',async()=>{
 const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_CHROMIUM_PATH || undefined,args:['--disable-dev-shm-usage']});
 try{
  for(const profile of ['google','cashfree']){
   const m={...fixture,commerce:commercial}, result=renderApprovedPolicy(profile,m,approve(profile,m));
   assert.equal(result.status,'local-bundle-only');
   const pages={'/':'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><main>'+result.pages['homepage-fragment.html']+'</main></html>'};
   for(const [name,html] of Object.entries(result.pages))if(name.endsWith('/index.html'))pages['/'+name.replace(/index\.html$/,'')]=html;
   const context=await browser.newContext({javaScriptEnabled:false}), otherRequests=[];
   try{
    await context.route('**/*',async route=>{
     const u=new URL(route.request().url());
     if(u.origin!==origin || !pages[u.pathname]){otherRequests.push(u.href);return route.abort();}
     return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:pages[u.pathname]});
    });
    const page=await context.newPage();
    for(const width of [320,360,390,768,1440]){
     await page.setViewportSize({width,height:740}); await page.goto(origin);
     const link=page.getByRole('link',{name:'Privacy',exact:true});
     assert.equal(await link.getAttribute('href'),m.consentPrivacyUrl);
     await link.click(); assert.equal(page.url(),m.consentPrivacyUrl);
     assert.equal(await page.getByRole('heading',{level:1}).textContent(),'Privacy');
     assert.ok(await page.getByText(m.googleDataUse,{exact:true}).isVisible());
     for(const key of Object.keys(pages).filter(k=>k!=='/')){
      await page.goto(origin+key);
      assert.ok(await page.getByRole('main').isVisible());
      assert.equal(await page.locator('h1').count(),1);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,profile+' '+width+' '+key);
      assert.equal(await page.locator('script,iframe,form').count(),0);
     }
    }
    assert.deepEqual(otherRequests,[]);
   } finally {await context.close();}
  }
 } finally {await browser.close();}
});
