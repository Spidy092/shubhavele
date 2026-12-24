import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const root=path.resolve(import.meta.dirname,'..'),origin='https://ivory-visual-fixture.invalid',capture=process.env.IVORY_VISUAL_CAPTURE;
async function platformFonts(session,selector){
 const {root}=await session.send('DOM.getDocument');const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector});assert.ok(nodeId,selector);return (await session.send('CSS.getPlatformFontsForNode',{nodeId})).fonts;
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
test('Ivory Editorial renders its loaded typefaces with responsive full names and still reduced-motion cover',{timeout:60000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});t.after(()=>browser.close());
 const results=[],outside=[],audio=[],errors=[];
 for(const width of [320,390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:width===1440?900:844},reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(['data:','blob:','about:'].includes(u.protocol))return route.continue();if(u.pathname.startsWith('/audio/')){audio.push(u.pathname);return route.abort()}if(u.origin!==origin){outside.push(u.href);return route.abort()}const filename=path.resolve(root,'dist','.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));if(!filename.startsWith(path.join(root,'dist')+path.sep))return route.abort();try{return route.fulfill({body:await fs.readFile(filename),contentType:types[path.extname(filename)]||'application/octet-stream'})}catch{return route.fulfill({status:404,body:''})}});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/invitations/ivory-editorial/');await page.evaluate(()=>document.fonts.ready);await page.locator('[data-iv-edit-open]').waitFor();
  const session=await ctx.newCDPSession(page);await session.send('DOM.enable');await session.send('CSS.enable');
  const heading=await platformFonts(session,'#iv-title'),body=await platformFonts(session,'.iv-top span:first-child');
  const box=async()=>page.evaluate(()=>{const h=document.querySelector('#iv-title'),b=h.getBoundingClientRect(),hero=document.querySelector('.iv-hero').getBoundingClientRect(),content=document.querySelector('.iv-cover-content').getBoundingClientRect(),art=document.querySelector('.iv-art').getBoundingClientRect();return {viewport:innerWidth,doc:document.documentElement.scrollWidth,h1Width:h.clientWidth,h1Scroll:h.scrollWidth,h1X:b.x,h1Right:b.right,lines:b.height/parseFloat(getComputedStyle(h).lineHeight),insideHero:b.top>=hero.top&&b.bottom<=hero.bottom&&content.bottom<=hero.bottom,artHeight:art.height,leaf:getComputedStyle(document.querySelector('[data-leaf]')).display,page:getComputedStyle(document.querySelector('[data-page]')).display,ticker:getComputedStyle(document.querySelector('[data-ticker]')).animationName}});
  const initial=await box();
  if(capture){await fs.mkdir(capture,{recursive:true});await page.locator('.iv-hero').screenshot({path:path.join(capture,'ivory-default-'+width+'.png')})}
  await page.locator('[data-iv-edit-open]').click();const dialog=page.locator('[data-iv-dialog]');await dialog.waitFor();
  await dialog.locator('[name=first]').fill('ಅನನ್ಯಾಶ್ರೀ ವಿಜಯಲಕ್ಷ್ಮಿ');await dialog.locator('[name=second]').fill('Kiran Anand Chandrashekhar');
  await dialog.getByRole('button',{name:'Update preview'}).click();await dialog.waitFor({state:'hidden'});await page.evaluate(()=>document.fonts.ready);
  assert.match(await page.locator('#iv-title').textContent(),/ಅನನ್ಯಾಶ್ರೀ ವಿಜಯಲಕ್ಷ್ಮಿ/);assert.match(await page.locator('#iv-title').textContent(),/Kiran Anand Chandrashekhar/);
  const kannada=await platformFonts(session,'[data-iv-first]'),latin=await platformFonts(session,'[data-iv-second]'),long=await box();
  if(capture)await page.locator('.iv-hero').screenshot({path:path.join(capture,'ivory-long-'+width+'.png')});
  results.push({width,heading,body,kannada,latin,initial,long});await ctx.close();
 }
 t.diagnostic(JSON.stringify(results));
 const custom=(fonts,match)=>fonts.some(f=>f.isCustomFont&&match.test(f.familyName)&&f.glyphCount>0);
 for(const result of results){const {width,heading,body,kannada,latin,initial,long}=result;assert.ok(custom(heading,/Cormorant Garamond/i),width+' default heading rendered with fallback font');assert.ok(custom(body,/DM Sans/i),width+' masthead labels rendered with fallback font');assert.ok(custom(kannada,/Noto Sans Kannada/i),width+' Kannada names rendered without intended bundled fallback');assert.ok(custom(latin,/Cormorant Garamond/i),width+' long Latin name rendered with fallback font');if(width<=390)assert.ok(initial.lines<=3.05,width+' original names exceed three lines');for(const x of [initial,long]){assert.ok(x.doc<=width&&x.h1Scroll<=x.h1Width+1&&x.h1X>=0&&x.h1Right<=width+1&&x.insideHero&&x.artHeight>=270,width+' title layout overflow');assert.equal(x.leaf,'none');assert.equal(x.page,'none');assert.equal(x.ticker,'none')}}
 assert.deepEqual(outside,[]);assert.deepEqual(audio,[]);assert.deepEqual(errors,[]);
});
