const {test}=require('node:test'),{chromium}=require('playwright');
const {assert,path,serve,noOverflow}=require('../qa/lib.cjs');
test('recording a received brief does not update the project; staff resolve a conflicting field separately on the real worktable',{timeout:50000},async()=>{
 const {server,url}=await serve(path.join(__dirname,'..'));let browser;const errors=[],egress=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({viewport:{width:320,height:800}});ctx.setDefaultTimeout(6500);
  await ctx.route('**/*',r=>{if(r.request().url().startsWith(url+'/'))return r.continue();egress.push(r.request().url());return r.abort()});
  const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));
  const nav=(p,name)=>p.locator('nav [data-nav='+name+']').click();
  const openProject=async title=>{await nav(page,'projects');await page.locator('[data-new]').click();const d=page.getByRole('dialog');await d.getByLabel('Project title').fill(title);await d.getByLabel('Venue',{exact:true}).fill('Old hall');await d.getByRole('button',{name:'Create project'}).click();await page.getByRole('heading',{name:title,exact:true}).waitFor()};
  await page.goto(url+'/web/#projects');await openProject('Synthetic intake A');await page.getByRole('button',{name:'Record a received brief'}).click();
  const d=page.getByRole('dialog');await d.getByLabel('Venue',{exact:true}).fill('Mysuru garden');await d.getByLabel('Partner one',{exact:true}).fill('Fixture name');
  const other=await ctx.newPage();other.on('pageerror',err=>errors.push(err.message));await other.goto(url+'/web/#overview');
  const edit=async venue=>{await other.getByRole('button',{name:'Edit project'}).click();const u=other.getByRole('dialog');await u.getByLabel('Venue',{exact:true}).fill(venue);await u.getByRole('button',{name:'Save project'}).click();await other.locator('.sk-facts').getByText(venue,{exact:true}).waitFor()};
  await edit('Designer hall');await d.getByRole('button',{name:'Save for review'}).click();
  await page.locator('.sk-facts').getByText('Designer hall',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Review received details'}).click();await d.getByText(/When recorded: Old hall · Now: Designer hall · Proposed: Mysuru garden/).waitFor();await d.locator('[name=partnerOne]').selectOption('use');await d.locator('[name=venue]').selectOption('use');
  // Another tab changed the field after staff opened the review. Neither selected change may stick.
  await edit('Newer hall');await d.getByRole('button',{name:'Save decisions'}).click();await d.getByRole('alert').getByText(/Nothing was applied/).waitFor();await d.getByRole('button',{name:'Cancel'}).click();
  await page.getByRole('button',{name:'Review received details'}).click();await d.getByText(/Now: Newer hall/).waitFor();await d.locator('[name=partnerOne]').selectOption('use');await d.locator('[name=venue]').selectOption('keep');await d.getByRole('button',{name:'Save decisions'}).click();
  await page.getByText('Brief 1 · Reviewed',{exact:true}).click();await page.getByText(/Venue: Mysuru garden · Kept current \(was Newer hall\)/).waitFor();
  await page.getByRole('button',{name:'Edit project'}).click();assert.equal(await d.getByLabel('Partner one',{exact:true}).inputValue(),'Fixture name');assert.equal(await d.getByLabel('Venue',{exact:true}).inputValue(),'Newer hall');await d.getByRole('button',{name:'Cancel'}).click();
  for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:800});await noOverflow(page,'brief '+width)}
  await page.reload();await page.getByText('Brief 1 · Reviewed',{exact:true}).waitFor();await openProject('Synthetic intake B');
  assert.equal(await page.getByText(/Mysuru garden|Brief 1 · Reviewed/).count(),0);
  await page.evaluate(()=>Object.defineProperty(navigator,'locks',{value:undefined,configurable:true}));
  await page.getByRole('button',{name:'Record a received brief'}).click();await d.getByLabel('Venue',{exact:true}).fill('Cannot save this');await d.getByRole('button',{name:'Save for review'}).click();
  await d.getByRole('alert').getByText(/cannot safely save/).waitFor();await d.getByRole('button',{name:'Cancel'}).click();assert.equal(await page.locator('.sk-brief-history details').count(),0);
  assert.deepEqual(egress,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok))}
});
