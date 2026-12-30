// NEVER MERGE: isolated actual public read-only Oxford production browser verification.
// Remaining two reduced-motion menu cases only. Preserve original run 52686798448 / artifact 18214423439.
// No repeated standard journeys; await allowed pending fetches before closing contexts.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.join(__dirname,'../deployments/oxford/release');
const out=process.env.OXFORD_QA_OUTPUT;
assert.ok(out,'isolated artifact output required');fs.mkdirSync(out,{recursive:true});
const hostTag=base=>base.includes('/i/')?'apex':'sub';
const artifact=(base,w,kind,ext='png')=>path.join(out,hostTag(base)+'-'+w+'-'+kind+'.'+ext);
const bases=['https://shubhavele.life/i/oxford-crescendo-2027/','https://oxford-crescendo-2027.shubhavele.life/'];
const result=[];
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--mute-audio']});
 async function create(base,width,height,reducedMotion='no-preference'){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion,acceptDownloads:true,serviceWorkers:'block'});
  assert.deepEqual(await ctx.cookies(),[]);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const unexpected=[];const failed=[];const seen=[];const routeErrors=[];let active=0;let closing=false;
  page.on('response',r=>{seen.push({url:r.url(),status:r.status()});if(r.status()>=400)failed.push({url:r.url(),status:r.status()});});
  await ctx.route('**/*',async r=>{
   if(closing){try{await r.abort();}catch{}return;}
   active++;
   try{
   const u=new URL(r.request().url()), root=new URL(base);
   const name=u.pathname.slice(root.pathname.length)||'index.html';
   if(!['GET','HEAD'].includes(r.request().method())||u.origin!==root.origin||!u.pathname.startsWith(root.pathname)||u.search||!/^[a-z0-9.-]+$/.test(name)||!fs.existsSync(path.join(dir,name))){unexpected.push({method:r.request().method(),url:u.href});await r.abort();return;}
   // Real public HTTPS network request to the allowed URL; never follow redirects.
   const liveResponse=await r.fetch({maxRedirects:0});
   if(liveResponse.status()>=300&&liveResponse.status()<400){unexpected.push({redirect:u.href,status:liveResponse.status()});await liveResponse.dispose();await r.abort();return;}
   await r.fulfill({response:liveResponse});await liveResponse.dispose();
   }catch(e){routeErrors.push(String(e));try{await r.abort();}catch{}}finally{active--;}
  });
  const navigation=await page.goto(base);assert.equal(navigation.status(),200);assert.equal(page.url(),base);await page.locator('body[data-scene="0"]').waitFor({state:'attached',timeout:10000});
  await page.locator('#opening').waitFor({state:'detached',timeout:10000});
  const verifyNetwork=()=>{assert.deepEqual(unexpected,[]);assert.deepEqual(failed,[]);assert.deepEqual(routeErrors,[]);assert.ok(seen.some(x=>x.url===base&&x.status===200));};
  const drainAndClose=async()=>{await page.waitForLoadState('networkidle',{timeout:15000});const deadline=Date.now()+10000;while(active>0&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));assert.equal(active,0,'all allowed real HTTPS requests settled before closing');verifyNetwork();closing=true;await ctx.close();};
  return{page,ctx,errors,verifyNetwork,drainAndClose};
 }
 async function ticket(page){await page.locator('body[data-scene="7"]').waitFor({state:'attached',timeout:6000});assert.match(await page.locator('main').innerText(),/36th Annual Day Celebration/);assert.match(await page.locator('main').innerText(),/3 January 2027 · 3:30 pm/);assert.equal(await page.getByText('Save the date',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Create a souvenir',exact:true}).count(),1);return await page.locator('main').innerText()}
 for(const base of bases){const {page,ctx,errors,drainAndClose}=await create(base,390,844,'reduce');await page.getByRole('button',{name:'Story menu'}).click();await page.locator('nav [data-direct-invite]').click();await ticket(page);await page.screenshot({path:artifact(base,390,'menu-direct-reduced'),fullPage:true});assert.deepEqual(errors,[]);await drainAndClose();result.push({base,w:390,h:844,motion:'reduce',route:'menu-direct',pass:true});console.log('PASS remaining reduced-motion menu',base);fs.writeFileSync(path.join(out,'production-readonly-report.json'),JSON.stringify(result,null,2))}
 await browser.close();fs.writeFileSync(path.join(out,'production-readonly-report.json'),JSON.stringify(result.map(({info,...x})=>x),null,2));console.log('PASS',result.length,'remaining actual public HTTPS reduced-motion cases only; prior 24 standard cases and 12 PNGs retained in run 52686798448 artifact 18214423439.');console.log(JSON.stringify(result.map(({info,...x})=>x)))
})().catch(e=>{fs.writeFileSync(path.join(out,'partial-report.json'),JSON.stringify(result.map(({info,...x})=>x),null,2));console.error(e);process.exit(1)});
