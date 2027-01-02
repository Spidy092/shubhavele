import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Actual local skip and Projects directory renderer, native focus/fragment
// behavior, fictional in-memory rows only. No app boot, storage, identity,
// child editor, live route, network or real records.
const read=path=>readFileSync(new URL('../studio-source/web/'+path,import.meta.url),'utf8');
const source=read('app.js'),index=read('index.html'),css=read('app.css');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style/i);
function take(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
function line(prefix){const found=source.split('\n').filter(l=>l.startsWith(prefix));assert.equal(found.length,1,prefix);return found[0]}
const skip=index.match(/<a class="sk-skip" href="#studio-main">Skip to workspace<\/a>/)?.[0];
const main=index.match(/<main id="studio-main"[^>]*>/)?.[0];
assert.ok(skip&&main);assert.match(main,/tabindex="-1"/);
const callbacks=take("document.addEventListener('click',event=>{","// Refresh the existing local queue");
const routePieces=[line('const labels='),line('const mayLeave='),take('function openRoute(tab,scroll=true){','function choose('),callbacks].join('\n');
const recordsPieces=[line('const e='),take('const lines=','document.querySelectorAll('),line('const labels='),line('const formatDate='),line('const stageOf='),line('function stageLabel('),line('const projectFilters='),line('const searchText='),take('function records(kind){','const loaders=')].join('\n');
const html=(body)=>'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body>'+body+'</body></html>';
const executable=process.env.LOCAL_CHROMIUM;
async function browserFixture(fn){
 assert.ok(executable,'Use the existing designated Chromium executable');
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{await fn(browser)}finally{await browser.close()}
}
async function withPage(browser,width,fn){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false});
 const requests=[],errors=[],downloads=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
 try{await fn(page);assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[])}finally{await context.close()}
}
const focused=locator=>locator.evaluate(el=>el===document.activeElement);

test('native skip stays on current worktable, ordinary keyboard and guarded keyboard/pointer activation',{timeout:90000},async()=>browserFixture(async browser=>{
 for(const width of [320,1440])for(const [initial,method,guard] of [['projects','keyboard',null],['album','keyboard',false],['album','pointer',true]])await withPage(browser,width,async page=>{
  // The literal anchor/main and current local fragment; the typed field is an
  // inert stand-in for an already-mounted worktable, not a child editor.
  await page.setContent(html(skip+'<div aria-hidden="true" style="height:1200px"></div>'+main+'<label>Fictional current note <input id="working" value="Fictional unsaved note"></label></main><div aria-hidden="true" style="height:1200px"></div>'));
  await page.evaluate(async hash=>{
   await new Promise(resolve=>{window.addEventListener('hashchange',resolve,{once:true});location.hash=hash});
  },'#'+initial);
  await page.evaluate(({pieces,initial,guard})=>{
   const body="const main=document.getElementById('studio-main'),calls=[],draws=[];let route=initial;const cleanup=guard===null?null:{mayLeave:destination=>{calls.push(destination);return guard}};const draw=()=>{draws.push(location.hash);route=location.hash.slice(1);main.replaceChildren()};"+pieces+"\nreturn ()=>({route,calls:[...calls],draws:[...draws],hash:location.hash});";
   window.fixture=Function('initial','guard',body)(initial,guard);
   // Scroll position is a real browser measurement; the main starts below fold.
   window.scrollTo(0,0);
  },{pieces:routePieces,initial,guard});
  const anchor=page.getByRole('link',{name:'Skip to workspace',exact:true}),workspace=page.locator('#studio-main'),working=page.locator('#working');
  const old=await working.elementHandle();
  assert.ok(await workspace.evaluate(el=>el.getBoundingClientRect().top>innerHeight));
  await page.keyboard.press('Tab');assert.equal(await focused(anchor),true);
  if(method==='keyboard')await page.keyboard.press('Enter');else await anchor.click();
  // A fragment navigation would deliver its hashchange on another task.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await focused(workspace),true);assert.equal(await old.evaluate(el=>el.isConnected),true);
  assert.equal(await working.inputValue(),'Fictional unsaved note');
  assert.equal(await workspace.evaluate(el=>Math.abs(el.getBoundingClientRect().top)<=1),true);
  assert.deepEqual(await page.evaluate(()=>window.fixture()),{route:initial,calls:[],draws:[],hash:'#'+initial});
 });
}));

test('native Projects empty/populated refresh preserves New project or related focus, never steals outsider focus',{timeout:90000},async()=>browserFixture(async browser=>{
 for(const width of [320,1440])await withPage(browser,width,async page=>{
  for(const [initialEmpty,kind] of [[true,'new'],[true,'outside'],[false,'new'],[false,'query'],[false,'stage'],[false,'reset'],[false,'action'],[false,'outside']]){
   await page.setContent(html('<button type="button" id="outside">Outside fixture</button>'+main+'</main>'));
   await page.evaluate(({pieces,initialEmpty})=>{
    const body="const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),stages=['Planning'];let rows=initialEmpty?[]:[{id:'fictional-project',title:'Fictional project',stage:'Planning',venue:'Fictional venue'}],draws=0,refreshProjectQueue=null;const projects=()=>rows.map(x=>({...x})),clients=()=>[];const unexpected=()=>{throw Error('Unexpected fixture action')};const projectForm=unexpected,clientForm=unexpected,deleteRecord=unexpected,choose=unexpected;const draw=()=>{draws++;refreshProjectQueue=null;records('projects')};"+pieces+"\ndraw();draws=0;return {transition(){rows=initialEmpty?[{id:'fictional-project',title:'Fictional project',stage:'Planning'}]:[];refreshProjectQueue()},evidence:()=>({draws,rows:rows.length})};";
    window.fixture=Function('initialEmpty',body)(initialEmpty);
   },{pieces:recordsPieces,initialEmpty});
   const target=page.locator(({new:'[data-new]',query:'#sk-project-query',stage:'#sk-project-stage',reset:'[data-reset]',action:'[data-project] [data-edit]',outside:'#outside'})[kind]);
   const old=await target.elementHandle(),newProject=page.getByRole('button',{name:'New project',exact:true});
   assert.equal(await page.getByRole('heading',{name:'No projects yet'}).count(),initialEmpty?1:0);
   assert.equal(await page.locator('[data-project]').count(),initialEmpty?0:1);
   await target.focus();assert.equal(await focused(target),true);
   await page.evaluate(()=>window.fixture.transition());
   assert.equal(await old.evaluate(el=>el.isConnected),kind==='outside');
   assert.equal(await focused(kind==='outside'?page.locator('#outside'):newProject),true);
   assert.equal(await page.getByRole('heading',{name:'No projects yet'}).count(),initialEmpty?0:1);
   assert.equal(await page.locator('[data-project]').count(),initialEmpty?1:0);
   assert.equal(await page.getByRole('search',{name:'Project directory'}).count(),initialEmpty?1:0);
   assert.deepEqual(await page.evaluate(()=>window.fixture.evidence()),{draws:1,rows:initialEmpty?1:0});
  }
 });
}));
