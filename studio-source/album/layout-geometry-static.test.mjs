import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const css = await readFile(new URL('./style.css', import.meta.url), 'utf8');
const layouts = [['hero',1],['mat',1],['diptych',2],['stack',2],['trio',3],['contact',4]];
const leaf = (layout,n) => `<div class="al-page al-${layout}">${Array.from({length:n},(_,i)=>`<span class="al-frame"><span>${String.fromCharCode(65+i)}</span></span>`).join('')}</div>`;
const spread = (layout,n) => `<div class="al-book" aria-label="Sample ${layout} spread">${leaf('hero',1)}${leaf(layout,n)}</div>`;
const executable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

test('fictional blank album layouts preserve binding, frame geometry, and local thumbnail scrolling',
  {skip:!executable?'Set PLAYWRIGHT_CHROMIUM_EXECUTABLE for the static Chromium fixture':false}, async t=>{
    const {chromium} = await import('playwright');
    const browser = await chromium.launch({executablePath:executable,args:['--no-sandbox','--disable-dev-shm-usage']});
    t.after(()=>browser.close());
    const page = await browser.newPage({viewport:{width:320,height:900},reducedMotion:'reduce'});
    await page.route('**/*',route=>route.abort());
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:16px;background:#fcf9f4} ${css}</style>
    <main class="al-entry al-host"><h1>Fictional blank layout fixture</h1>
      ${layouts.map(([name,n])=>`<section class="al-work"><div class="al-table"><div class="al-stage">${spread(name,n)}</div></div>
        <aside class="al-inspect"><h3>${name} layout</h3><label class="al-ctrl"><span>Sample title</span><input value="Sample"></label></aside></section>`).join('')}
      <div class="al-strip" aria-label="Sample layout thumbnails">${Array.from({length:12},(_,i)=>`<button class="al-swatch">${spread(...layouts[i%layouts.length])}<span>Sample ${i+1}</span></button>`).join('')}</div>
    </main></html>`);
    const epsilon=1;
    for(const width of [320,360,390,768,1440]){
      await page.setViewportSize({width,height:900});
      const result=await page.evaluate(()=>{
        const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
        const variants=[...document.querySelectorAll('.al-work .al-book')].map(book=>({
          book:box(book),leaves:[...book.children].map(leaf=>({box:box(leaf),frames:[...leaf.children].map(frame=>({box:box(frame),label:box(frame.firstElementChild),text:frame.textContent.trim()}))}))
        }));
        const strip=document.querySelector('.al-strip');strip.scrollLeft=0;const first=strip.scrollLeft;
        strip.scrollLeft=strip.scrollWidth;const last=strip.scrollLeft;
        const control=document.querySelector('.al-swatch'), style=getComputedStyle(control);
        return {variants,overflow:document.documentElement.scrollWidth>innerWidth,
          strip:{scrollWidth:strip.scrollWidth,clientWidth:strip.clientWidth,first,last,overflowX:getComputedStyle(strip).overflowX},
          reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,transition:style.transitionProperty,scroll:style.scrollBehavior};
      });
      assert.equal(result.overflow,false,`no page overflow at ${width}`);
      assert.equal(result.variants.length,layouts.length);
      for(const [i,{book,leaves}] of result.variants.entries()){
        const label=`${layouts[i][0]} at ${width}`;
        const [left,right]=leaves;
        assert.ok(book.width>0&&book.height>0,label+' book geometry');
        assert.ok(Math.abs(book.width/book.height-2)<0.03,label+' aspect ratio');
        assert.equal(leaves.length,2);
        assert.ok(Math.abs(left.box.right-(book.x+book.width/2))<=epsilon,label+' centred binding');
        assert.ok(Math.abs(left.box.width-right.box.width)<=epsilon,label+' equal leaves');
        assert.equal(left.frames.length,1); assert.equal(right.frames.length,layouts[i][1]);
        const frames=right.frames.map(f=>f.box), [a,b,c,d]=frames;
        const near=(x,y)=>Math.abs(x-y)<=epsilon;
        if(i===0) assert.ok(near(a.width,right.box.width)&&near(a.height,right.box.height),label+' hero fills leaf');
        if(i===1) assert.ok(a.x>right.box.x&&a.y>right.box.y&&a.right<right.box.right&&a.bottom<right.box.bottom,label+' mat retains margins');
        if(i===2) assert.ok(a.right<b.x&&near(a.y,b.y)&&near(a.height,b.height),label+' diptych columns');
        if(i===3) assert.ok(a.bottom<b.y&&near(a.x,b.x)&&near(a.width,b.width),label+' stack rows');
        if(i===4) assert.ok(a.right<b.x&&near(b.x,c.x)&&b.bottom<c.y&&near(a.y,b.y)&&near(a.bottom,c.bottom),label+' trio tall frame and stacked pair');
        if(i===5) assert.ok(a.right<b.x&&a.bottom<c.y&&near(a.x,c.x)&&near(b.x,d.x)&&near(a.y,b.y)&&near(c.y,d.y),label+' contact grid');
        for(const leaf of leaves){
          for(const [j,frame] of leaf.frames.entries()){
            const r=frame.box,p=leaf.box;
            assert.ok(r.width>0&&r.height>0,label+' positive frame');
            assert.ok(r.x>=p.x-epsilon&&r.y>=p.y-epsilon&&r.right<=p.right+epsilon&&r.bottom<=p.bottom+epsilon,label+' frame inside leaf');
            assert.ok(frame.label.x>=r.x-epsilon&&frame.label.y>=r.y-epsilon&&frame.label.right<=r.right+epsilon&&frame.label.bottom<=r.bottom+epsilon,label+' placeholder inside frame');
            assert.match(frame.text,/^[A-D]$/);
            for(const other of leaf.frames.slice(0,j)){
              const s=other.box,ox=Math.min(r.right,s.right)-Math.max(r.x,s.x),oy=Math.min(r.bottom,s.bottom)-Math.max(r.y,s.y);
              assert.ok(ox<=epsilon||oy<=epsilon,label+' no overlapping frames');
            }
          }
        }
      }
      assert.equal(result.strip.overflowX,'auto');
      if(width<=768) assert.ok(result.strip.scrollWidth>result.strip.clientWidth+epsilon,`thumbnail strip deliberately overfills at ${width}`);
      if(result.strip.scrollWidth>result.strip.clientWidth+epsilon){
        assert.equal(result.strip.first,0);
        assert.ok(result.strip.last>0,`local strip scrolls at ${width}`);
        assert.ok(Math.abs(result.strip.last-(result.strip.scrollWidth-result.strip.clientWidth))<=epsilon);
      }
      assert.equal(result.reduced,true);
      assert.equal(result.transition,'none');
      assert.equal(result.scroll,'auto');
    }
    // Native Tab reaches the first and last thumbnail; no synthetic frame spans become focusable.
    await page.setViewportSize({width:320,height:900});
    await page.locator('.al-ctrl input').last().focus();
    const thumbnails=page.locator('.al-swatch');
    for(const button of await thumbnails.all()){
      await page.keyboard.press('Tab');
      assert.equal(await button.evaluate(el=>el===document.activeElement),true);
    }
    assert.equal(await page.locator('.al-frame').evaluateAll(els=>els.some(el=>el.tabIndex>=0)),false);
  });
