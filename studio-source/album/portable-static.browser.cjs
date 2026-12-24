/* CHROMIUM=/path/to/chromium node --test studio-source/album/portable-static.browser.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{test}=require('node:test'),{chromium}=require('playwright');

test('portable album has a useful 320px static fallback and only offers review after its offline script is available',async t=>{
 const {album,spread,setFrame,freezeProof}=await import('./model.mjs');
 const {portableHTML}=await import('./portable.mjs');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'shubhavele-review-static-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const title='FictionalMalnadWeddingFamilyAlbum'.repeat(4).slice(0,100);
 const secondTitle='SecondDayCourtyardFamilyPortraits'.repeat(4).slice(0,100);
 const a=album(title),art='data:image/svg+xml;charset=utf-8,'+
   encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#b3915f"/></svg>');
 a.spreads.push(spread());a.spreads[0].title='First day';a.spreads[1].title=secondTitle;
 for(const s of a.spreads)for(const side of ['left','right'])setFrame(s[side],0,'photo-a');
 const proof=freezeProof(a,[{id:'photo-a',name:'Fictional studio image',src:art}]);
 const css=await fs.readFile(path.join(__dirname,'style.css'),'utf8');
 const file=path.join(dir,'synthetic-review.html');
 await fs.writeFile(file,portableHTML(proof,()=>'<div class="al-book"><div class="al-page"><div class="al-frame"><img src="'+art+'" alt="Photo on this spread"></div></div></div>',css));
 const url=pathToFileURL(file).href;
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>b.close());
 const outbound=[],errors=[];
 async function open(javaScriptEnabled){
  const ctx=await b.newContext({javaScriptEnabled,offline:true,viewport:{width:320,height:690},acceptDownloads:true});
  await ctx.route('**/*',r=>{if(r.request().url().startsWith('file:'))return r.continue();outbound.push(r.request().url());return r.abort()});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  if(process.env.STUDIO_OFFLINE_HTML==='memory') await page.setContent(await fs.readFile(file,'utf8'));
  else await page.goto(url);
  return page;
 }
 async function fits(page){
  const width=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,
   headings:[...document.querySelectorAll('h1,h2')].map(el=>({client:el.clientWidth,content:el.scrollWidth}))}));
  assert.ok(width.document<=width.viewport&&width.headings.every(x=>x.content<=x.client),
   'Unbroken full-length album title/caption must fit: '+JSON.stringify(width));
 }
 const preview=await open(false);
 assert.equal(await preview.getByRole('heading',{name:title,exact:true}).isVisible(),true);
 assert.equal(await preview.getByRole('heading',{name:secondTitle,exact:true}).isVisible(),true);
 assert.equal(await preview.locator('img').evaluateAll(imgs=>imgs.every(img=>img.complete&&img.naturalWidth>0)),true);
 await fits(preview);
 assert.equal(await preview.getByRole('button',{name:'Download my review'}).count(),0,'a scriptless viewer must not advertise a dead Download action');
 assert.equal(await preview.getByRole('combobox').count(),0);
 assert.equal(await preview.getByText(/Viewing only\. Open this file in a browser with JavaScript enabled/).isVisible(),true);
 const interactive=await open(true);
 await fits(interactive);
 assert.equal(await interactive.getByText(/Viewing only\. Open this file/).isVisible(),false);
 const rows=interactive.locator('[data-page]');
 await rows.nth(0).locator('select').selectOption('approved');
 await rows.nth(1).locator('select').selectOption('changes');
 await rows.nth(1).locator('textarea').fill('Move the portrait left.');
 await interactive.locator('#reviewer').fill('Fictional reviewer');
 const download=interactive.waitForEvent('download');
 await interactive.getByRole('button',{name:'Download my review'}).click();
 const fileOut=await download;
 const response=JSON.parse(await fs.readFile(await fileOut.path(),'utf8'));
 assert.equal(response.revision,proof.id);
 assert.deepEqual(response.spreads.map(x=>x.decision),['approved','changes']);
 assert.equal(response.spreads[1].note,'Move the portrait left.');
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
});
