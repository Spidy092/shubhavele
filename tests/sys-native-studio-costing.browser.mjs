import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Inert actual costing presentation helpers, real browser controls, fictional
// strings only. Do not load the Worker, application route, or real rate data.
const source=readFileSync(process.env.COSTING_SOURCE_FILE||new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const take=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);};
const css=source.match(/const css = `([\s\S]*?)\n`;/)?.[1];
assert.ok(css,'exact ordinary costing style');
async function browserPage(t,width){
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844}});
 const network=[];await ctx.route('**/*',route=>{network.push(route.request().url());return route.abort()});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 t.after(()=>{assert.deepEqual(network,[]);assert.deepEqual(errors,[])});
 return page;
}
test('native incomplete number retains badInput and keyboard focus when mode switch is refused',async t=>{
 const page=await browserPage(t,390);
 await page.setContent('<style>'+css+'</style><main><form id="planner"><fieldset id="rates"><input name="currency" value="INR"><div id="rate-groups"></div></fieldset><button type="button" id="mode"></button><span id="mode-description"></span><p id="mode-help"></p><input id="workspace"><p id="status"></p></form></main>');
 const el=take('  function el(parent,tag,text,cls)','  function renderWorkspaceName()');
 const field=take('  function field(parent,name,label,type,','  for(const [name,label,type] of metaFields)');
 const controls=take('  function toMicros(value,mode=unitMode)','  function refreshEvents()');
 const input=source.match(/  form\.addEventListener\("input",event=>\{[^\n]+\}\);/)?.[0];
 assert.ok(input,'exact ordinary input handler');
 await page.evaluate(({el,field,controls,input})=>Function(`
   const $=id=>document.getElementById(id),form=$('planner'),rates=$('rates'),workspace=$('workspace');
   const max=Number.MAX_SAFE_INTEGER;let fieldId=0,unitMode='micros',formDirty=false;
   const calls=[];const invalidate=()=>calls.push('invalidate');
   const say=(message,tone='ready')=>{ $('status').textContent=message;$('status').dataset.tone=tone; };
   `+el+field+`
   const rate=field($('rate-groups'),'fictional-rate','Fictional unit','number',{help:true});rate.id='rate-input';
   const rateInputs=new Map([['fictional-rate',rate]]);
   `+controls+input+`
   applyMode('micros');globalThis.viewCosting=()=>({mode:unitMode,value:rate.value,badInput:rate.validity.badInput,hint:$('rate-help-fictional-rate').textContent,status:$('status').textContent,tone:$('status').dataset.tone,active:document.activeElement?.id,invalidations:calls.length});
 `)(),{el,field,controls,input});
 const rate=page.locator('#rate-input'),mode=page.locator('#mode');
 const view=()=>page.evaluate(()=>globalThis.viewCosting());
 let before;
 for(const typed of ['1e','-']){
  await rate.fill('');await rate.focus();await rate.pressSequentially(typed);before=await view();
  if(before.value===''&&before.badInput===true)break;
 }
 assert.equal(before.value,'','native malformed buffer exposes no value');
 assert.equal(before.badInput,true,'Chromium must actually report badInput');
 const initialHint=before.hint;
 await mode.click();const after=await view();
 t.diagnostic('Native number before/after: '+JSON.stringify({before,after}));
 assert.equal(initialHint,'Enter a valid nonnegative rate.');
 assert.equal(after.mode,'micros');assert.equal(after.badInput,true);assert.equal(after.active,'rate-input');
 assert.equal(after.status,'Correct the invalid rate before switching units.');
 assert.equal(after.tone,'error');assert.equal(after.invalidations,before.invalidations);
 // Actual genuine clearing and ordinary fixture-only integer round trip.
 await rate.fill('');assert.equal((await view()).badInput,false);await mode.click();
 assert.equal((await view()).mode,'currency');assert.equal((await view()).value,'');
 await rate.fill('1.234567');await mode.click();assert.equal((await view()).value,'1234567');
 await mode.click();assert.equal((await view()).value,'1.234567');
});
test('native selected workspace label shows complete wrapped bilingual names at narrow widths',async t=>{
 const page=await browserPage(t,320);
 const workspaceMarkup=source.match(/<div class="workspace"><div>[\s\S]*?<\/div><\/div>/)?.[0];
 const helper=source.match(/  function renderWorkspaceName\(\)\{[\s\S]*?\n  \}/)?.[0];
 assert.ok(workspaceMarkup,'exact workspace markup');
 await page.setContent('<style>'+css+'</style><main><form id="planner">'+workspaceMarkup+'</form></main>');
 const name1='Fictional Studio '+ 'ಕನ್ನಡ '.repeat(20)+'A final name',name2='Fictional Studio '+ 'ಕನ್ನಡ '.repeat(20)+'B final name';
 await page.evaluate(({name1,name2})=>{
  document.getElementById('workspace').replaceChildren(new Option('Choose a workspace',''),new Option(name1,'fictional-a'),new Option(name2,'fictional-b'));
 },{name1,name2});
 const label=page.locator('#workspace-name'),workspace=page.locator('#workspace');
 assert.equal(await label.count(),1,'actual workspace must offer passive full label');
 assert.ok(helper,'exact workspace name presenter');
 await page.evaluate(helper=>Function(`
  const $=id=>document.getElementById(id),form=$('planner'),workspace=$('workspace');
  `+helper+`
  workspace.addEventListener('change',renderWorkspaceName);
  globalThis.renderWorkspaceFixture=renderWorkspaceName;
 `)(),helper);
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});await workspace.selectOption('fictional-a');
  assert.equal(await label.textContent(),'Selected workspace: '+name1);
  assert.equal(await label.isVisible(),true);
  const geometry=await label.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {left:r.left,right:r.right,height:r.height,lineHeight:parseFloat(s.lineHeight),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,viewport:innerWidth,docWidth:document.documentElement.scrollWidth}});
  t.diagnostic('Selected-name geometry '+width+': '+JSON.stringify(geometry));
  assert.ok(geometry.height>geometry.lineHeight*1.5,'full text wraps to multiple lines');
  assert.ok(geometry.left>=0&&geometry.right<=geometry.viewport+1&&geometry.scrollWidth<=geometry.clientWidth+1&&geometry.docWidth<=geometry.viewport+1,'wrapped label and page remain inside viewport');
  await workspace.selectOption('fictional-b');assert.equal(await label.textContent(),'Selected workspace: '+name2);
 }
 await workspace.selectOption('');assert.equal(await label.isVisible(),false);assert.equal(await label.textContent(),'');
 await workspace.selectOption('fictional-a');
 await page.evaluate(()=>{document.getElementById('planner').hidden=true;globalThis.renderWorkspaceFixture()});
 assert.equal(await label.textContent(),'');assert.equal(await label.isVisible(),false);
});
