import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('..',import.meta.url)),origin='https://album-source.fixture.invalid';
const sourceId='fictional-verified-photo';
test('actual Album working copy waits for first photo-source verification, preserves exact saved selection and retries without writing',{timeout:60000},async t=>{
 const bundle=await build({stdin:{contents:`
  import {mountAlbum} from './studio-source/album/index.js';
  import {album,setFrame} from './studio-source/album/model.mjs';
  const saved=album('Fictional saved album');setFrame(saved.spreads[0].left,0,'${sourceId}');
  const cv=document.createElement('canvas');cv.width=480;cv.height=320;const c=cv.getContext('2d');c.fillStyle='#b9aa91';c.fillRect(0,0,480,320);c.fillStyle='#314c40';c.fillRect(40,30,400,260);c.fillStyle='#fff';c.font='bold 33px sans-serif';c.fillText('Synthetic source',105,170);
  const state={seed:JSON.stringify(saved),writes:0,requests:[]};window.fixture=state;
  state.resolve=()=>state.requests.at(-1).resolve({approved:[{id:'${sourceId}',name:'Fictional sample.png',src:cv.toDataURL('image/png'),ceremony:'Sample wedding'}],selection:{revision:1,approvedAt:1}});
  state.reject=()=>state.requests.at(-1).reject(Error('Synthetic unavailable source'));
  mountAlbum(document.getElementById('root'),{project:{id:'fictional-source-fixture',title:'Fictional saved album'},load:()=>structuredClone(saved),save:()=>{state.writes++},getAlbumSource:()=>new Promise((resolve,reject)=>state.requests.push({resolve,reject}))});
 `,resolveDir:root},bundle:true,format:'esm',platform:'browser',write:false});
 const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),errors=[],egress=[];
 await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){egress.push(u.origin);return route.abort()}
  if(u.pathname==='/')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Local Album source fixture</title></head><body><main id="root"></main><script type=module src="/fixture.js"></script></body></html>'});
  if(u.pathname==='/fixture.js')return route.fulfill({status:200,contentType:'text/javascript',body:bundle.outputFiles[0].text});
  if(u.pathname==='/style.css')return route.fulfill({status:200,contentType:'text/css',body:readFileSync(join(root,'studio-source/album/style.css'))});
  return route.fulfill({status:404,body:''});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 t.after(()=>{assert.deepEqual(errors,[]);assert.deepEqual(egress,[])});
 await page.goto(origin+'/');await page.waitForFunction(()=>window.fixture?.requests.length===1);
 async function capture(name){const dir=process.env.STUDIO_ALBUM_LOADING_CAPTURES;if(dir){mkdirSync(dir,{recursive:true});await page.screenshot({path:join(dir,name+'.png'),fullPage:true})}}
 await capture('initial-390');
 const saved=await page.evaluate(()=>fixture.seed);
 // Before verification, an unavailable frame/empty selector is not truthful.
 assert.equal(await page.locator('[data-input=photo]').count(),0);
 assert.equal(await page.getByRole('button',{name:'Make proof'}).count(),0);
 await page.getByRole('status').filter({hasText:'Opening project photos'}).waitFor();
 assert.equal(await page.locator('[data-album-source-state=loading][aria-busy=true]').count(),1);
 assert.equal(await page.evaluate(()=>fixture.writes),0);
 await page.evaluate(()=>fixture.reject());
 await page.getByRole('alert').filter({hasText:'Could not verify project photos'}).waitFor();
 const retry=page.getByRole('button',{name:'Retry project photos'});
 await retry.waitFor();assert.equal(await retry.isEnabled(),true);
 for(const w of [320,360,390,768,1440]){
  await page.setViewportSize({width:w,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const box=await retry.boundingBox();assert.ok(box&&box.height>=44&&box.x>=0&&box.x+box.width<=w+1);
  await capture('source-error-'+w);
 }
 await page.setViewportSize({width:390,height:844});await retry.focus();await retry.press('Enter');
 await page.waitForFunction(()=>fixture.requests.length===2);
 await page.getByRole('status').filter({hasText:'Opening project photos'}).waitFor();
 assert.equal(await page.locator('[data-input=photo]').count(),0);assert.equal(await page.evaluate(()=>fixture.writes),0);
 await page.evaluate(()=>fixture.resolve());
 await page.waitForFunction(id=>document.querySelector('[data-input=photo]')?.value===id,sourceId);
 await page.waitForFunction(()=>[...document.querySelectorAll('.al-stage img')].some(i=>i.naturalWidth===480));
 assert.equal(await page.locator('[data-input=photo]').inputValue(),sourceId);
 assert.equal(await page.evaluate(()=>fixture.writes),0);assert.equal(await page.evaluate(()=>fixture.seed),saved);
 assert.equal(await page.getByRole('button',{name:'Make proof'}).isEnabled(),true);
 assert.equal(await page.locator('[data-album-source-state]').count(),0);
 assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'H2');
 await capture('restored-390');
});
