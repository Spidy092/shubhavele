import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {album,setLayout} from '../studio-source/album/model.mjs';

// Exact mounted inspector handler and generated five existing select expressions.
// Blank fictional model; real Chromium DOM, keyboard events and activeElement.
// No app mount, actual media, storage, approval, print, export, route or network.
const source=readFileSync(new URL('../studio-source/album/index.js',import.meta.url),'utf8');
const model=readFileSync(new URL('../studio-source/album/model.mjs',import.meta.url),'utf8');
function take(text,start,end){
 const a=text.indexOf(start),b=text.indexOf(end,a);
 assert.ok(a>=0&&b>a,'existing ordinary inspector source anchors');
 return text.slice(a,b);
}
const handler=take(source,' function changed(){persist();draw();}',' function paintCrop(input)');
const renderSource=take(source,'const E=','\nconst nice=')+'\n'+
 take(source,'const select=','\nconst field=')+'\n'+take(source,'const labels=','\nconst reviewLabels=');
const selectMarkup=take(source,"select('mode'","select('photo'")+
 take(source,"select('format'","+'</div><div class=\"al-bar\"><div><h3>Reuse");
const pureModel=take(model,'export const LAYOUTS','export function setFrame').replace(/^export /gm,'');
const cases=[
 {name:'side',key:'ArrowDown',initial:'left',value:'right',side:'right',which:0,format:'square',mode:'pages',layout:'contact',writes:0,after:'right'},
 {name:'frame',key:'ArrowDown',initial:'1',value:'2',side:'left',which:2,format:'square',mode:'pages',layout:'contact',writes:0,after:'2'},
 {name:'format',key:'ArrowDown',initial:'square',value:'portrait',side:'left',which:1,format:'portrait',mode:'pages',layout:'contact',writes:1,after:'portrait'},
 {name:'mode',key:'ArrowDown',initial:'pages',value:'panorama',side:'panorama',which:0,format:'square',mode:'panorama',layout:'contact',writes:1,after:'panorama'},
 {name:'layout',key:'ArrowUp',initial:'contact',value:'trio',side:'left',which:0,format:'square',mode:'pages',layout:'trio',writes:1,after:'trio'}
];
const executable=process.env.LOCAL_CHROMIUM;
test('native existing inspector select keyboard focus survives redraw without extra draft writes',{timeout:90000},async()=>{
 assert.ok(executable,'Use existing designated Chromium executable');
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:320,height:800},reducedMotion:'reduce'}),requests=[];
  await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
  for(const c of cases){
   for(const focused of [true,false]){
    const page=await context.newPage();
    try{
     await page.setContent('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><main><button id="outside">Unrelated focus</button><div id="host"></div></main>');
     const state=album('Fictional blank album');setLayout(state.spreads[0],'left','contact');
     await page.evaluate(({state,handler,renderSource,selectMarkup,pureModel})=>{
      const host=document.querySelector('#host');
      // Only existing five select expressions are rendered. This inert draw
      // replaces real DOM descendants like the ordinary editor redraw.
      window.inspectFixture=Function('state','host',pureModel+'\n'+renderSource+
       "\nlet cur=0,side='left',which=1,draws=-1;const writes=[],changes=[];"+
       'function draw(){draws++;const s=state.spreads[cur];host.innerHTML='+selectMarkup+';}'+
       'function persist(){writes.push(JSON.stringify(state));}'+handler+
       "host.addEventListener('change',e=>{changes.push([e.target.dataset.input,e.target.value]);setValue(e.target)});draw();"+
       'return ()=>({side,which,format:state.format,mode:state.spreads[cur].mode,layout:state.spreads[cur].left.layout,draws,writes,changes,finalState:JSON.stringify(state),focus:document.activeElement.dataset.input||document.activeElement.id});')(state,host);
     },{state,handler,renderSource,selectMarkup,pureModel});
     const control=page.locator('[data-input="'+c.name+'"]');
     assert.equal(await control.inputValue(),c.initial);
     if(focused){
      await control.focus();
      assert.equal(await control.evaluate(el=>el===document.activeElement),true);
      await page.keyboard.press(c.key);
     }else{
      await page.locator('#outside').focus();
      await control.selectOption(c.value);
     }
     const actual=await page.evaluate(()=>window.inspectFixture());
     assert.deepEqual(actual.changes,[[c.name,c.value]],'one native change');
     for(const key of ['side','which','format','mode','layout'])assert.equal(actual[key],c[key],key);
     assert.equal(actual.draws,1);
     assert.equal(actual.writes.length,c.writes);
     if(c.writes)assert.equal(actual.writes[0],actual.finalState);
     assert.equal(await control.inputValue(),c.after);
     assert.equal(actual.focus,focused?c.name:'outside');
     assert.equal(await control.evaluate(el=>el===document.activeElement),focused);
    }finally{await page.close();}
   }
  }
  assert.deepEqual(requests,[]);await context.close();
 }finally{await browser.close();}
});
