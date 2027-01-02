import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Native blank lab planning controls only. No actual file, frame, media,
// preference storage, printing, export, approval, route or app mount.
const source=readFileSync(new URL('../studio-source/album/lab.mjs',import.meta.url),'utf8');
function take(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'existing ordinary planning source anchors');
 return source.slice(a,b);
}
const specSource=take('const measurements','export function estimate').replace('export function readSpec','function readSpec');
const clearSource=take('  function clear()','  const observer');
const reportSource=take('  form.onsubmit = (e) => {','\n  return () => {');
const executable=process.env.LOCAL_CHROMIUM;
const notice='Lab profile could not be remembered on this device. The current check can continue.';
const guidance='Dashed boxes show safe areas. Bleed lies outside the trim. Estimates allow for 0 mm of outer bleed.';
const input=(name,value)=>'<label>'+name+' <input name="'+name+'" type="number" required min="0" step="any" value="'+value+'"></label>';
const markup='<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<style>.al-book{position:relative;width:200px;height:100px}</style><main>'+
 '<form>'+[['width',10],['height',10],['bleed',0],['margin',1],['gutter',1],['ppi',300]].map(([name,value])=>input(name,value)).join('')+
 '<label>Colour <input name="colour" required maxlength="100" value="Fictional"></label>'+
 '<label>Output <input name="output" required maxlength="100" value="Fictional"></label></form>'+
 '<div id="output" role="status"></div><div id="editor"><div class="al-host"><div class="al-work"><div class="al-stage"><div class="al-book"></div></div></div></div></div></main>';
test('native blank planning report retains guidance on optional preference failure', {timeout:60000},async()=>{
 assert.ok(executable,'Use the existing designated Chromium executable');
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:320,height:800},reducedMotion:'reduce'}),requests=[];
  await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
  for(const c of [
   {fail:true,invalid:false,messages:[notice,guidance],guides:2,writes:1},
   {fail:false,invalid:false,messages:[guidance],guides:2,writes:1},
   {fail:false,invalid:true,messages:['Check Trimmed page width (mm)'],guides:0,writes:0}
  ]){
   const page=await context.newPage();
   try{
    await page.setContent(markup);
    if(c.invalid)await page.locator('[name=width]').fill('');
    const state=await page.evaluate(({specSource,clearSource,reportSource,fail})=>{
     const form=document.querySelector('form'),output=document.querySelector('#output'),editor=document.querySelector('#editor'),writes=[];
     const fakeStorage={setItem(key,value){writes.push([key,value]);if(fail)throw Error('Fictional optional profile unavailable.')}};
     Function('form','output','editor','localStorage','storage','estimate',
      specSource+'\n'+clearSource+'\n'+reportSource)(
       form,output,editor,fakeStorage,'fictional-profile',()=>{throw Error('No media measurement in this fixture.')});
     const nativeValid=form.checkValidity();
     // Invoke existing JS validation with an inert cancelled submit event;
     // no button, form action, navigation or actual preference write.
     const event=new Event('submit',{cancelable:true,bubbles:true});
     form.dispatchEvent(event);
     const rect=editor.querySelector('.al-book').getBoundingClientRect();
     return {nativeValid,prevented:event.defaultPrevented,ratio:rect.width/rect.height,
      messages:[...output.children].map(p=>p.textContent),
      guides:[...editor.querySelectorAll('[data-guide]')].map(g=>({hidden:g.getAttribute('aria-hidden'),pointer:g.style.pointerEvents})),writes};
    },{specSource,clearSource,reportSource,fail:c.fail});
    assert.equal(state.nativeValid,!c.invalid);
    assert.equal(state.prevented,true);assert.equal(state.ratio,2);
    assert.deepEqual(state.messages,c.messages);assert.equal(state.guides.length,c.guides);
    assert.ok(state.guides.every(g=>g.hidden==='true'&&g.pointer==='none'));
    assert.equal(state.writes.length,c.writes);
    if(c.writes){assert.equal(state.writes[0][0],'fictional-profile');assert.equal(JSON.parse(state.writes[0][1]).colour,'Fictional');}
   }finally{await page.close();}
  }
  assert.deepEqual(requests,[]);await context.close();
 }finally{await browser.close();}
});
