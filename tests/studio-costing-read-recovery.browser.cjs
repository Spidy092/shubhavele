const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),origin='http://127.0.0.1:19889';

async function actualPresentation(){
 const source=await fs.readFile(path.join(root,'studio-source/service/costing-pilot.mjs'),'utf8');
 // Extract ONLY the exact existing page, CSS and browser client; never import
 // the server API, commerce module, protected worker or actual identity.
 const fields=source.slice(source.indexOf('const eventFields = {'),source.indexOf('async function api('));
 const presentation=source.slice(source.indexOf('const css = '),source.indexOf('export const costingPilot='));
 const client=source.slice(source.indexOf('function client(eventFields,rateFields)'));
 assert.ok(fields.includes('const rateFields')&&presentation.includes('function page(path)')&&client.startsWith('function client'));
 const {ownerPilotDraft,projectPilotDraft}=await import(pathToFileURL(path.join(root,'tools/rehearsal/studio-pilot-configuration-draft.mjs')).href);
 return Function('ownerPilotDraft','projectPilotDraft',fields+'\n'+presentation+'\n'+client+'\nreturn page;')(ownerPilotDraft,projectPilotDraft);
}

test('stalled session and workspace GETs recover with honest retry; retained input keeps only same verified owner/workspace',{timeout:90000},async()=>{
 const render=await actualPresentation(),requests=[],unexpected=[],pageErrors=[];
 let stallSession=true,stallWorkspaces=false,actor='fictional-owner-a',browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
   args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.method()!=='GET'||u.origin!==origin){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
   const rendered=render(u.pathname);
   if(rendered)return route.fulfill({status:rendered.status,headers:Object.fromEntries(rendered.headers),body:await rendered.text()});
   if(u.pathname==='/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',path:path.join(root,'public/brand/brand-symbol.webp')});
   if(u.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});
   requests.push(u.pathname);
   if(u.pathname==='/api/session'){
    if(stallSession)return; // Deliberate unanswered GET; no server operation.
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({subject:actor})});
   }
   if(u.pathname==='/api/costing'){
    assert.equal(req.headers()['x-studio-context'],actor);
    if(stallWorkspaces)return;
    const suffix=actor.endsWith('-a')?'a':'b';
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'studio-'+suffix,name:'Fictional Workspace '+suffix}])});
   }
   unexpected.push(req.method()+' '+u.pathname);return route.abort();
  });
  const page=await ctx.newPage();page.on('pageerror',error=>pageErrors.push(error.message));
  const retry=page.locator('#retry'),planner=page.locator('#planner'),photos=page.locator('#events [name=photos]'),sheet=page.locator('#rate-meta [name=source]');
  const waitForFailure=()=>page.waitForFunction(()=>{
   const retry=document.getElementById('retry'),actions=document.getElementById('access-actions');
   return !retry.disabled&&!actions.hidden&&document.getElementById('planner').hidden&&
    document.getElementById('status').textContent.includes('Could not check workspace access.');
  },null,{timeout:12500});
  const waitForWorkspace=id=>page.waitForFunction(id=>!document.getElementById('planner').hidden&&document.getElementById('workspace').value===id,id,{timeout:5000});
  const capture=async name=>{
   if(process.env.COSTING_READ_CAPTURE_DIR)await page.screenshot({path:path.join(process.env.COSTING_READ_CAPTURE_DIR,name+'.png'),fullPage:true});
  };
  await page.goto(origin+'/desk/costing/');
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Checking workspace access…');
  try{await waitForFailure();}catch(e){await capture('initial-hung-baseline');throw e;}
  await capture('initial-retry-390');
  assert.equal(await retry.isVisible(),true);assert.equal(await retry.isEnabled(),true);assert.equal(await planner.isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  stallSession=false;await retry.click();await waitForWorkspace('studio-a');
  await photos.fill('100');await sheet.fill('Fictional rate sheet');
  stallWorkspaces=true;await page.locator('#refresh').click();await waitForFailure();
  await capture('workspace-read-retry-390');
  stallWorkspaces=false;await retry.click();await waitForWorkspace('studio-a');
  assert.equal(await photos.inputValue(),'100');assert.equal(await sheet.inputValue(),'Fictional rate sheet');
  await capture('retained-inputs-390');
  actor='fictional-owner-b';await page.locator('#refresh').click();await waitForWorkspace('studio-b');
  assert.equal(await photos.inputValue(),'');assert.equal(await sheet.inputValue(),'');
  assert.ok(requests.filter(p=>p==='/api/session').length>=4);
  assert.ok(requests.filter(p=>p==='/api/costing').length>=3);
  assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 }finally{await browser?.close();}
});
