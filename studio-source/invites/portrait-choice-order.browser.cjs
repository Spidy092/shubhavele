// CHROMIUM=/path/to/chromium node --test studio-source/invites/portrait-choice-order.browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {test}=require('node:test'),{chromium}=require('playwright'),{dl,noOverflow,png,serve}=require('../qa/lib.cjs');

test('Stationery preview, saved draft and exported card retain the last portrait choice',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'stationery-portrait-order-'));
 const errors=[],egress=[],outcomes=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:820},acceptDownloads:true});ctx.setDefaultTimeout(12000);
   await ctx.route('**/*',r=>{const u=r.request().url();if(u.startsWith(url+'/'))return r.continue();egress.push(u);return r.abort()});
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   const btn=name=>p.getByRole('button',{name,exact:true});
   const nav=name=>p.getByRole('link',{name,exact:true}).click();
   const file=(name,id)=>({name,mimeType:'image/png',buffer:png(id)});
   const image=p.locator('.inv-art svg image'),upload=p.getByLabel('Upload portrait',{exact:true});
   const portrait=async()=>await image.count()?image.getAttribute('href'):'';
   const status=text=>p.locator('.inv-status').filter({hasText:text}).waitFor();
   const pngOut=tag=>dl(p,()=>btn('Download PNG').click(),path.join(dir,String(width),tag));
   const title='Fictional stationery '+width;
   await p.goto(url+'/web/#projects');await btn('New project').click();
   const creation=p.getByRole('dialog');
   await creation.getByLabel('Project title',{exact:true}).fill(title);
   await creation.getByLabel('Partner one',{exact:true}).fill('Fictional Mira');
   await creation.getByLabel('Event date',{exact:true}).fill('2028-02-05');
   await btn('Create project').click();
   await p.getByRole('heading',{name:title,exact:true}).waitFor();
   const id=await p.getByRole('combobox',{name:'Switch project'}).inputValue();
   const saved=()=>p.evaluate(project=>{
    const v=localStorage.getItem('shubhavele.photo.desk.v1:p:'+project+':stationery-document-v1:card');
    return v?JSON.parse(v).photo:'';
   },id);
   if(width===390){
    await nav('Gallery');await p.getByLabel('Import ceremony').fill('Fictional garden portraits');
    await p.getByLabel('Choose proof photos').setInputFiles(file('approved-garden.png',8));
    await p.locator('[data-gallery-status]').filter({hasText:'Imported 1 proof'}).waitFor();
    await btn('Couple').click();await p.getByRole('button',{name:/^Select approved-garden\.png/}).click();
    await btn('Review and approve').click();await btn('Approve 1 proof').click();
    await p.locator('[data-gallery-status]').filter({hasText:'Approved revision 1'}).waitFor();
   }
   await nav('Invitations');await p.locator('[data-mode=card]').click();
   await p.getByText('Portrait & artwork',{exact:true}).click();
   await p.evaluate(()=>{
    const decode=Image.prototype.decode;
    Image.prototype.decode=function(){
     if(this.src.startsWith('blob:')&&window.pauseNextFixturePortrait){
      window.pauseNextFixturePortrait=false;
      return new Promise((resolve,reject)=>{
       window.releaseFixturePortrait=()=>decode.call(this).then(resolve,reject);
      });
     }
     return decode.call(this);
    };
   });
   async function startSlow(name,id){
    await p.evaluate(()=>{window.pauseNextFixturePortrait=true;delete window.releaseFixturePortrait});
    await upload.setInputFiles(file(name,id));
    await p.waitForFunction(()=>typeof window.releaseFixturePortrait==='function');
   }
   const finishSlow=()=>p.evaluate(async()=>{
    await window.releaseFixturePortrait();
    await new Promise(resolve=>setTimeout(resolve,0));
   });

   await startSlow('first-slow-portrait.png',2);
   if(width===320){
    await upload.setInputFiles(file('second-portrait.png',7));await status('Portrait added to this design.');
   }else{
    await btn('Choose approved photo').click();
    await p.locator('.inv-approved').getByRole('button',{name:/approved-garden\.png/}).click();await status('Approved portrait added.');
   }
   const chosen=await portrait();
   assert.match(chosen,/^data:image\/jpeg;base64,/);
   assert.equal(await saved(),chosen);
   const before=await pngOut('before-older-catch-up');
   assert.match(before.name,/-card\.png$/);
   await finishSlow();
   const after=await pngOut('after-older-catch-up');
   const latestChoiceKept=(await portrait())===chosen&&(await saved())===chosen&&before.sha256===after.sha256;

   await startSlow('pending-before-remove.png',11);
   await btn('Remove portrait').click();await status('Portrait removed.');
   assert.equal(await portrait(),'');assert.equal(await saved(),'');
   await finishSlow();
   const removalKept=(await portrait())===''&&(await saved())==='';
   await p.reload();await p.getByRole('heading',{name:'Stationery desk',exact:true}).waitFor();
   const removalAfterReload=await portrait()==='';
   await noOverflow(p,'Stationery final card after reload');
   outcomes.push({width,latestChoiceKept,removalKept,removalAfterReload});
   await ctx.close();
  }
  assert.deepEqual(outcomes,[320,390].map(width=>({width,latestChoiceKept:true,removalKept:true,removalAfterReload:true})));
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
  console.log('320/390: later upload/approved Gallery pick keeps the same actual card PNG and local draft; Remove stays removed across late decode and reload.');
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
  await fs.rm(dir,{recursive:true,force:true});
 }
});
