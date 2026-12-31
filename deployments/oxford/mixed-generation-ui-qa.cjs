const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.join(__dirname,'release');
const oldDir=path.join(__dirname,'generation-3-release');
const bases=['https://shubhavele.life/i/oxford-crescendo-2027/','https://oxford-crescendo-2027.shubhavele.life/'];
const result=[];
let mix='old-html-new-assets';
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--mute-audio']});
 async function create(base,width,height,reducedMotion='no-preference'){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion,acceptDownloads:true});
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url()), root=new URL(base);
   if(u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return r.abort();
   const name=u.pathname.slice(root.pathname.length)||'index.html';
   if(!/^[a-z0-9.-]+$/.test(name)||!fs.existsSync(path.join(dir,name))) return r.fulfill({status:404,body:''});
   const ext=name.split('.').pop(),ct={html:'text/html',js:'text/javascript',css:'text/css',webp:'image/webp',jpeg:'image/jpeg',ttf:'font/ttf',svg:'image/svg+xml',ics:'text/calendar',txt:'text/plain'}[ext];
   return r.fulfill({status:200,contentType:ct,body:fs.readFileSync(path.join((mix==='old-html-new-assets'&&name==='index.html'||mix==='new-html-old-assets'&&['story.js','style.css'].includes(name))?oldDir:dir,name))});
  });
  await page.addInitScript(()=>{window.qaDraws=[];const p=CanvasRenderingContext2D.prototype,draw=p.drawImage,txt=p.fillText;p.drawImage=function(img,...a){if(this.canvas.id==='card'&&img.src?.endsWith('/brand-symbol.webp'))window.qaDraws.push({type:'logo',args:a});return draw.call(this,img,...a)};p.fillText=function(t,x,y,...a){if(this.canvas.id==='card')window.qaDraws.push({type:'text',t,x,y,align:this.textAlign,w:this.measureText(t).width});return txt.call(this,t,x,y,...a)}})
  await page.goto(base);await page.locator('body[data-scene="0"]').waitFor({state:'attached',timeout:10000});
  await page.locator('#opening').waitFor({state:'detached',timeout:10000});
  if(mix==='new-html-old-assets'){
   const metadata=await page.evaluate(()=>({generation:document.querySelector('meta[name="oxford-release-generation"]')?.content,icon:document.querySelector('link[rel="icon"]')?.getAttribute('href'),og:document.querySelector('meta[property="og:image"]')?.content}));
   assert.deepEqual(metadata,{generation:'4',icon:'crest.jpeg',og:'https://shubhavele.life/i/oxford-crescendo-2027/og-social.jpeg'});
   const size=await page.evaluate(async()=>{const img=new Image();img.src=new URL('og-social.jpeg',location.href).href;await img.decode();return [img.naturalWidth,img.naturalHeight]});
   assert.deepEqual(size,[1200,630])
  }

  return{page,ctx,errors};
 }

 async function ticket(page){await page.locator('body[data-scene="7"]').waitFor({state:'attached',timeout:6000});assert.match(await page.locator('main').innerText(),/36th Annual Day Celebration/);assert.match(await page.locator('main').innerText(),/3 January 2027 · 3:30 pm/);return await page.locator('main').innerText()}
 for(const base of bases)for(mix of ['old-html-new-assets','new-html-old-assets'])for(const route of ['direct','normal']){
 const {page,ctx,errors}=await create(base,390,844,'no-preference');
 if(route==='direct'){await page.getByRole('button',{name:'Invitation',exact:true}).click();if(mix==='old-html-new-assets'){await page.locator('body[data-scene="6"]').waitFor();const b=page.getByRole('button',{name:'Open the curtains',exact:true});await b.waitFor();assert(await b.isEnabled());await b.click()}}
 else {await page.getByRole('button',{name:'Ring the bell',exact:true}).click();await page.getByRole('button',{name:'Open the classroom'}).click();await page.getByRole('button',{name:'Go to the playground'}).click();await page.getByRole('button',{name:'Visit rehearsal'}).click();await page.getByRole('button',{name:'Open our scrapbook'}).click();await page.getByRole('button',{name:'Go backstage'}).click();await page.getByRole('button',{name:'Open the curtains',exact:true}).click()}
 await ticket(page);assert.equal(await page.getByText(/Psalm 118:24/).count(),0);await page.getByRole('button',{name:'View programme',exact:true}).click();await page.getByRole('button',{name:'Create a souvenir',exact:true}).click();await page.getByLabel('First name').fill('QA Guest');
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Save PNG',exact:true}).click();assert.equal((await pending).suggestedFilename(),'Oxford-Crescendo-2027.png');assert.deepEqual(errors,[]);result.push({base,mix,route,pass:true});await ctx.close();
 }
 await browser.close();console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exit(1)});
