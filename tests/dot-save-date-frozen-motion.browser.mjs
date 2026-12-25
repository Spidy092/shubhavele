import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {SAVE_DATE_IDS,freezeSaveDate,dateLabel} from '../src/lib/save-date-draft-contract.mjs';
import {renderSaveDateV1,MOTION_SCRIPT,saveDateAssetManifest} from '../workers/application/save-date/renderer-v1.mjs';

const names={first:'ಶ್ರೀಲಕ್ಷ್ಮಿ ವೆಂಕಟಸುಬ್ರಹ್ಮಣ್ಯ',second:'उत्सव Fictional second name',date:'2028-07-15',city:'Fictional city'};
const htmlFor=(id,draft=names)=>renderSaveDateV1(freezeSaveDate(id,draft),{assetUrl:sha=>'/assets/'+sha,privatePreview:true});
const sceneMatch=html=>html.match(/<article[^>]*data-save-date-scene[^>]*>/)?.[0];
const widths=[320,360,390,768,1440];

test('seven frozen scenes retain exact scriptless primary details, native skip and omitted optional city',()=>{
  for(const id of SAVE_DATE_IDS){
    const html=htmlFor(id);
    assert.ok(sceneMatch(html),id);
    assert.ok(html.includes(names.first+' <em>&amp;</em> '+names.second),id);
    assert.match(html,/<h2 id="wedding-date" tabindex="-1">/);
    assert.match(html,/<time datetime="2028-07-15" data-svt-preview-date>15 July 2028<\/time>/);
    assert.match(html,/<p class="svt-preview-city" data-svt-preview-city\s*>Fictional city<\/p>/);
    assert.match(html,/<button[^>]+data-svt-play[^>]+ hidden>/);
    assert.match(html,/<a[^>]+href="#wedding-date"[^>]+data-svt-skip>Skip to date<\/a>/);
    assert.match(html,/<p[^>]+role="status"[^>]+data-svt-status><\/p>/);
    assert.ok(html.includes('<script>'+MOTION_SCRIPT+'</script>'),id);
    assert.equal((html.match(/id="wedding-date"/g)||[]).length,1,id);
    const revised=htmlFor(id,{...names,date:'2028-08-16',city:''});
    assert.match(revised,/<p class="svt-preview-city" data-svt-preview-city hidden><\/p>/);
    assert.ok(revised.includes('16 August 2028'),id);
    assert.ok(!revised.includes('Fictional city'),id);
    assert.equal(htmlFor(id),html,id+' prior frozen bytes changed');
    assert.equal(saveDateAssetManifest(id).length,15);
  }
});

// Exercise the exact script in a deterministic fake DOM. This is NOT a browser
// or proof of CSS, focus visibility, actual artwork, fonts or physical devices.
function runFixture(id,{reduced=false}={}){
  const html=htmlFor(id),opening=html.match(/data-opening="([^"]+)"/)?.[1];
  const callbacks=new Map(),timers=new Map();let next=1,focused=false,scrolled=false;
  const element=()=>({textContent:'',hidden:false,dataset:{},handlers:{},addEventListener(k,f){this.handlers[k]=f;}});
  const play=element(),skip=element(),date=element(),status=element(),artNames=element();
  play.hidden=true;play.textContent=opening;play.dataset.opening=opening;skip.textContent='Skip to date';
  date.focus=()=>{focused=true};date.scrollIntoView=()=>{scrolled=true};
  artNames.parentElement={parentElement:{getBoundingClientRect:()=>({width:0})}};
  const flags=new Set(),scene={dataset:{duration:sceneMatch(html).match(/data-duration="(\d+)"/)[1]},
    classList:{add:(...x)=>x.forEach(y=>flags.add(y)),remove:(...x)=>x.forEach(y=>flags.delete(y)),contains:x=>flags.has(x)},
    querySelector:s=>({'[data-svt-play]':play,'[data-svt-skip]':skip,'#wedding-date':date,'[data-svt-status]':status,'[data-svt-art-names]':artNames}[s]||{}),
    removeAttribute(){}};
  const reduce={matches:reduced,addEventListener(){}};
  vm.runInNewContext(MOTION_SCRIPT,{document:{querySelector:()=>scene},matchMedia:()=>reduce,
    requestAnimationFrame:f=>{const k=next++;callbacks.set(k,f);return k},cancelAnimationFrame:k=>callbacks.delete(k),
    setTimeout:(f,ms)=>{const k=next++;timers.set(k,{f,ms});return k},clearTimeout:k=>timers.delete(k),addEventListener(){}});
  const tick=()=>{for(const [k,f] of [...callbacks]){callbacks.delete(k);f();}};
  const click=()=>play.handlers.click();
  const skipClick=()=>{let prevented=false;skip.handlers.click({preventDefault(){prevented=true;}});assert.equal(prevented,true);};
  return {play,skip,status,flags,timers,tick,click,skipClick,get focused(){return focused},get scrolled(){return scrolled}};
}

test('exact motion script: no automatic reveal, explicit play/skip/replay and quiet reduced-motion still for every scene',()=>{
  for(const id of SAVE_DATE_IDS){
    const f=runFixture(id);assert.equal(f.play.hidden,false,id);
    f.tick();assert.equal(f.flags.has('revealed'),false,id);assert.equal(f.timers.size,0,id);
    f.click();f.tick();f.tick();assert.ok(f.flags.has('revealed'),id);assert.equal(f.skip.textContent,'Skip motion');assert.equal(f.timers.size,1,id);
    f.skipClick();assert.ok(f.flags.has('instant'),id);assert.equal(f.status.textContent,'Date revealed.');assert.ok(f.focused&&f.scrolled,id);assert.equal(f.timers.size,0,id);
    f.click();f.tick();f.tick();assert.equal(f.flags.has('instant'),false,id);assert.equal(f.timers.size,1,id);
    const timer=[...f.timers.values()][0];assert.ok(timer.ms>0,id);timer.f();assert.ok(f.flags.has('instant'),id);assert.equal(f.timers.size,0,id);
    const q=runFixture(id,{reduced:true});q.tick();assert.equal(q.play.textContent,'Show still');assert.equal(q.flags.has('revealed'),false,id);q.click();assert.ok(q.flags.has('instant'),id);assert.equal(q.timers.size,0,id);
  }
});

// Opt-in real Chromium. The intercepted local synthetic origin serves only
// exact frozen HTML; deliberately omit retained image/font bytes. No live route.
if(process.env.DOT_FROZEN_BROWSER==='1')test('Chromium seven-scene static and interactive frozen renderer',async()=>{
  const {chromium}=await import('playwright');
  const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
  const origin='https://frozen-fixture.invalid';
  try{
    for(const javaScriptEnabled of [false,true]){
      const context=await browser.newContext({javaScriptEnabled,reducedMotion:'no-preference'});
      let html;await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin&&url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
        return route.abort();
      });
      const page=await context.newPage();
      for(const id of SAVE_DATE_IDS){
        html=htmlFor(id,{...names,city:''});
        for(const width of widths){
          await page.setViewportSize({width,height:850});await page.goto(origin+'/');
          const heading=page.locator('#wedding-date'),skip=page.locator('[data-svt-skip]'),play=page.locator('[data-svt-play]');
          const scene=page.locator('[data-save-date-scene]');
          assert.equal(await heading.innerText(),names.first+' & '+names.second,id);
          assert.equal(await page.locator('[data-svt-preview-date]').innerText(),dateLabel(names.date),id);
          assert.equal(await page.locator('[data-svt-preview-city]').isVisible(),false,id);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+' '+width);
          if(javaScriptEnabled){
            assert.equal(await scene.evaluate(e=>e.classList.contains('revealed')),false,id);
            await play.focus();await page.keyboard.press('Enter');
            await page.waitForFunction(()=>document.querySelector('[data-save-date-scene]').classList.contains('revealed'));
            await skip.focus();await page.keyboard.press('Enter');
            assert.equal(await scene.evaluate(e=>e.classList.contains('instant')),true,id);
            assert.equal(await heading.evaluate(e=>e===document.activeElement),true,id);
            await play.focus();await page.keyboard.press('Enter');
            await page.waitForFunction(()=>document.querySelector('[data-save-date-scene]').classList.contains('revealed'));
            assert.equal(await scene.evaluate(e=>e.classList.contains('instant')),false,id);
          }else{
            assert.equal(await play.isVisible(),false,id);await skip.focus();await page.keyboard.press('Enter');
            assert.equal(await heading.evaluate(e=>e===document.activeElement),true,id);
          }
        }
      }
      await context.close();
    }
  }finally{await browser.close();}
});
