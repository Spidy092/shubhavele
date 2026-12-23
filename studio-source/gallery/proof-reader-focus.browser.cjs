// CHROMIUM=/path/to/chromium node --test studio-source/gallery/proof-reader-focus.browser.cjs
const assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test'),{chromium}=require('playwright'),{noOverflow,png,serve}=require('../qa/lib.cjs');

test('closing a Gallery proof reader keeps keyboard position after an ordinary selection',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const errors=[],egress=[],outcomes=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:820},hasTouch:width===390});ctx.setDefaultTimeout(11000);
   await ctx.route('**/*',r=>{const dest=r.request().url();if(dest.startsWith(url+'/'))return r.continue();egress.push(dest);return r.abort()});
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   const btn=(surface,name)=>surface.getByRole('button',{name,exact:true});
   const proof=name=>p.getByRole('button',{name:new RegExp('^Inspect '+name+' ·')});
   const addCompare=name=>p.getByRole('button',{name:new RegExp('^Compare '+name+' ·')});
   const choose=()=>p.getByLabel('Filter by selection',{exact:true});
   const dlg=p.getByRole('dialog');
   const focus=el=>el.evaluate(node=>node===document.activeElement);
   const focusTarget=()=>p.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName);
   const row=(surface,name)=>surface.locator('.pg-view-file').filter({has:p.getByRole('heading',{name,exact:true})});
   const results=[];
   async function observed(name,target){
    if(!await focus(target))results.push({name,focused:await focusTarget()});
   }

   await p.goto(url+'/web/#projects');await btn(p,'New project').click();
   await dlg.getByLabel('Project title',{exact:true}).fill('Fictional proof reader '+width);
   await btn(p,'Create project').click();
   await p.getByRole('link',{name:'Gallery',exact:true}).click();
   await p.getByLabel('Import ceremony').fill('Fictional wedding portraits');
   const fern='fern.png',orchid='orchid.png';
   await p.getByLabel('Choose proof photos').setInputFiles([{name:fern,mimeType:'image/png',buffer:png(4)},{name:orchid,mimeType:'image/png',buffer:png(9)}]);
   await p.locator('[data-gallery-status]').filter({hasText:'Imported 2 proofs'}).waitFor();
   await btn(p,'Couple').click();

   // A pick in Inspect redraws the contact sheet. The original opener is
   // detached even though its corresponding photo is still on screen.
   await proof(fern).press('Enter');await dlg.getByRole('heading',{name:'Inspect proof',exact:true}).waitFor();
   await btn(dlg,'Select photo').click();await btn(dlg,'Remove choice').waitFor();
   await p.keyboard.press('Escape');await dlg.waitFor({state:'detached'});
   await observed('Inspect keeps the same photo on Escape',proof(fern));
   assert.equal(await p.getByText('1 couple pick',{exact:true}).count(),1);

   // Selecting the last unpicked photo removes its opener from the filter.
   // Close still needs to put keyboard focus on a usable contact-sheet control.
   await choose().selectOption('unpicked');await proof(orchid).press('Enter');
   await btn(dlg,'Select photo').click();await btn(dlg,'Remove choice').waitFor();
   if(width===390)await btn(dlg,'Close').tap();else await btn(dlg,'Close').press('Enter');
   await dlg.waitFor({state:'detached'});await p.getByText('No matching proofs',{exact:true}).waitFor();
   await observed('Inspect with a filtered-out photo focuses the filter',choose());
   assert.equal(await p.getByText('2 couple picks',{exact:true}).count(),1);

   await choose().selectOption('');
   await addCompare(fern).click();await addCompare(orchid).click();
   const compare=btn(p,'Compare (2/2)');
   await compare.press('Enter');await dlg.getByRole('heading',{name:'Compare two proofs',exact:true}).waitFor();
   const left=row(dlg,fern);
   await btn(left,'Zoom in').press('Enter');await btn(left,'Fit photo').waitFor();
   await btn(left,'Remove choice').press('Enter');await btn(left,'Select photo').waitFor();
   await p.keyboard.press('Escape');await dlg.waitFor({state:'detached'});
   await observed('Compare returns to Compare after an in-dialog pick changes',compare);
   assert.equal(await p.getByText('1 couple pick',{exact:true}).count(),1);
   await noOverflow(p,'proof reader return');
   outcomes.push({width,results});
   await ctx.close();
  }
  assert.deepEqual(outcomes,[320,390].map(width=>({width,results:[]})));
  assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
  console.log('320/390: Inspect returns to the same visible proof or its filter; Compare restores its own action after a legitimate choice and zoom.');
 }finally{
  if(browser)await browser.close();
  await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 }
});
