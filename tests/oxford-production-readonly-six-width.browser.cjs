// NEVER MERGE: isolated actual public read-only Oxford production browser verification.
// Existing revision-ui-qa.cjs fixture adapted only for real HTTPS and artifacts.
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
  const unexpected=[];const failed=[];const seen=[];
  page.on('response',r=>{seen.push({url:r.url(),status:r.status()});if(r.status()>=400)failed.push({url:r.url(),status:r.status()});});
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url()), root=new URL(base);
   const name=u.pathname.slice(root.pathname.length)||'index.html';
   if(!['GET','HEAD'].includes(r.request().method())||u.origin!==root.origin||!u.pathname.startsWith(root.pathname)||u.search||!/^[a-z0-9.-]+$/.test(name)||!fs.existsSync(path.join(dir,name))){unexpected.push({method:r.request().method(),url:u.href});return r.abort();}
   // Real public HTTPS network request to the allowed URL; never follow redirects.
   const liveResponse=await r.fetch({maxRedirects:0});
   if(liveResponse.status()>=300&&liveResponse.status()<400){unexpected.push({redirect:u.href,status:liveResponse.status()});await liveResponse.dispose();return r.abort();}
   return r.fulfill({response:liveResponse});
  });
  await page.addInitScript(()=>{window.qaDraws=[];const p=CanvasRenderingContext2D.prototype,draw=p.drawImage,txt=p.fillText;p.drawImage=function(img,...a){if(this.canvas.id==='card'&&img.src?.endsWith('/brand-symbol.webp'))window.qaDraws.push({type:'logo',args:a});return draw.call(this,img,...a)};p.fillText=function(t,x,y,...a){if(this.canvas.id==='card')window.qaDraws.push({type:'text',t,x,y,align:this.textAlign,w:this.measureText(t).width});return txt.call(this,t,x,y,...a)}})
  const navigation=await page.goto(base);assert.equal(navigation.status(),200);assert.equal(page.url(),base);await page.locator('body[data-scene="0"]').waitFor({state:'attached',timeout:10000});
  await page.locator('#opening').waitFor({state:'detached',timeout:10000});
  const verifyNetwork=()=>{assert.deepEqual(unexpected,[]);assert.deepEqual(failed,[]);assert.ok(seen.some(x=>x.url===base&&x.status===200));};
  return{page,ctx,errors,verifyNetwork};
 }
 async function ticket(page){await page.locator('body[data-scene="7"]').waitFor({state:'attached',timeout:6000});assert.match(await page.locator('main').innerText(),/36th Annual Day Celebration/);assert.match(await page.locator('main').innerText(),/3 January 2027 · 3:30 pm/);assert.equal(await page.getByText('Save the date',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Create a souvenir',exact:true}).count(),1);return await page.locator('main').innerText()}
 async function direct(base,w,h,motion){
  const {page,ctx,errors,verifyNetwork}=await create(base,w,h,motion);
  await page.getByRole('button',{name:'Invitation',exact:true}).click();
  if(motion!=='reduce')await page.getByRole('button',{name:'Invitation',exact:true}).click();
  if(motion!=='reduce'){await page.locator('body[data-scene="6"]').waitFor({state:'attached',timeout:1500});assert.equal(await page.getByRole('button',{name:'Open the curtains'}).count(),0);assert.equal(await page.getByText('It’s almost time.').count(),0)}
  const info=await ticket(page);
  await page.screenshot({path:artifact(base,w,'invitation-direct'),fullPage:true});
  const layout=await page.locator('.ticketActions').evaluate(el=>{const [a,b]=el.querySelectorAll('button');const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return {sameRow:Math.abs(x.top-y.top)<2,inside:[x,y].every(r=>r.left>=0&&r.right<=innerWidth),style:getComputedStyle(b).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth}});
  assert.equal(layout.sameRow,w>=360);assert.equal(layout.inside,true);assert.equal(layout.overflow,false);assert.equal(layout.style,'rgb(20, 56, 91)');
  await page.getByRole('button',{name:'View programme',exact:true}).click();assert.match(await page.locator('main').innerText(),/Programme highlights/);await page.getByRole('button',{name:'Back to invitation',exact:true}).click();assert.equal(await page.locator('body').getAttribute('data-scene'),'7');
  await page.getByRole('button',{name:'Create a souvenir',exact:true}).click();await page.locator('#card').waitFor();await page.getByLabel('First name').fill('QA Guest');
  const downloadP=page.waitForEvent('download',{timeout:10000});await page.getByRole('button',{name:'Save PNG',exact:true}).click();const dl=await downloadP;assert.equal(dl.suggestedFilename(),'Oxford-Crescendo-2027.png');
  const output=artifact(base,w,'souvenir');await dl.saveAs(output);assert.equal(fs.readFileSync(output).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  await page.screenshot({path:artifact(base,w,'souvenir-screen'),fullPage:true});
  const draws=await page.evaluate(()=>window.qaDraws);const heading=draws.filter(x=>x.type==='text'&&x.t==='QA Guest ♥ Oxford').at(-1);const credit=draws.filter(x=>x.type==='text'&&x.t==='Invitation by Shubhavele.life').at(-1);const logo=draws.filter(x=>x.type==='logo').at(-1);
  assert(heading&&credit&&logo);assert.equal(credit.align,'left');assert(credit.x-(logo.args[0]+logo.args[2])>=19.99);assert(credit.x+credit.w<=960);assert(logo.args[0]>=0);
  assert.deepEqual(errors,[]);verifyNetwork();result.push({base,w,h,motion,route:'direct',gap:credit.x-logo.args[0]-logo.args[2],png:fs.statSync(output).size,info,pass:true});await ctx.close();return info
 }
 async function story(base,w,h,motion,drag=false){
  const {page,ctx,errors,verifyNetwork}=await create(base,w,h,motion);
  await page.getByRole('button',{name:'Ring the bell',exact:true}).click();await page.getByRole('button',{name:'Open the classroom'}).click();await page.getByRole('button',{name:'Go to the playground'}).click();await page.getByRole('button',{name:'Visit rehearsal'}).click();await page.getByRole('button',{name:'Open our scrapbook'}).click();await page.getByRole('button',{name:'Go backstage'}).click();
  await page.locator('body[data-scene="6"]').waitFor({state:'attached'});await page.getByRole('button',{name:'Open the curtains',exact:true}).waitFor();assert.match(await page.locator('main').innerText(),/Pull the curtains apart/);
  if(drag){const b=await page.locator('.drape').first().boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2-70,b.y+b.height/2,{steps:8});await page.mouse.up()}else await page.getByRole('button',{name:'Open the curtains',exact:true}).click();
  const info=await ticket(page);await page.screenshot({path:artifact(base,w,drag?'story-drag':'story-button'),fullPage:true});assert.deepEqual(errors,[]);verifyNetwork();result.push({base,w,h,motion,route:drag?'story-drag':'story-button',info,pass:true});await ctx.close();return info;
 }
 for(const base of bases)for(const width of [320,360,390,430,768,1440]){const h=width<768?844:900;const a=await direct(base,width,h,'no-preference');const b=await story(base,width,h,'no-preference',width>=768);assert.equal(a,b)}
 for(const base of bases){const {page,ctx,errors,verifyNetwork}=await create(base,390,844,'reduce');await page.getByRole('button',{name:'Story menu'}).click();await page.locator('nav [data-direct-invite]').click();await ticket(page);await page.screenshot({path:artifact(base,390,'menu-direct-reduced'),fullPage:true});assert.deepEqual(errors,[]);verifyNetwork();await ctx.close();result.push({base,w:390,h:844,motion:'reduce',route:'menu-direct',pass:true})}
 await browser.close();fs.writeFileSync(path.join(out,'production-readonly-report.json'),JSON.stringify(result.map(({info,...x})=>x),null,2));console.log('PASS',result.length,'actual public HTTPS browser cases; both Oxford hosts; 12 downloaded PNGs, nonoverlapping credit/logo.');console.log(JSON.stringify(result.map(({info,...x})=>x)))
})().catch(e=>{fs.writeFileSync(path.join(out,'partial-report.json'),JSON.stringify(result.map(({info,...x})=>x),null,2));console.error(e);process.exit(1)});
