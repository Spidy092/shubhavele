/* Run: node album/browser.test.cjs [output-directory]. Needs Playwright + Chromium, no paid services. */
const assert=require('node:assert/strict'), http=require('node:http'), fs=require('node:fs'), fsp=fs.promises, os=require('node:os'),path=require('node:path'), {chromium}=require('playwright');
(async()=>{const out=process.argv[2]||await fsp.mkdtemp(path.join(os.tmpdir(),'album-qa-'));await fsp.mkdir(out,{recursive:true});const base=path.resolve(__dirname,'..');
const server=http.createServer(async(q,r)=>{try{if(q.url==='/'){r.setHeader('Content-Type','text/html');return r.end('<meta name="viewport" content="width=device-width,initial-scale=1"><main id="root"></main><script type="module">import {mountAlbum} from "/album/index.js"; import {init,projects,makeContext} from "/web/store.js";await init();const c=makeContext(projects()[0],()=>{});window.cleaned=mountAlbum(document.getElementById("root"),c);</script>');}const file=path.resolve(base,'.'+decodeURIComponent(new URL(q.url,'http://localhost').pathname));if(!file.startsWith(base+path.sep))return r.writeHead(404).end();r.setHeader('Content-Type',file.endsWith('.js')||file.endsWith('.mjs')?'text/javascript':file.endsWith('.css')?'text/css':'image/jpeg');r.end(await fsp.readFile(file));}catch{r.writeHead(404).end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let br;try{br=await chromium.launch({executablePath:process.env.CHROMIUM||process.env.CHROME_BINARY||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await br.newPage({viewport:{width:393,height:851}});const errs=[];page.on('pageerror',e=>errs.push(String(e)));const f=id=>page.locator('[data-input="'+id+'"]'),act=id=>page.locator('[data-act="'+id+'"]');await page.goto('http://127.0.0.1:'+server.address().port);await f('photo').locator('option[value="proof-1"]').waitFor({state:'attached'});const noOver=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);assert(await noOver());const widths=await page.locator('.al-stage .al-page').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().width));assert(Math.abs(widths[0]-widths[1])<1,'equal width book leaves even with different mats');await act('freeze').click();await page.getByText(/Spread 1: choose an available photo/).waitFor();
 await f('photo').selectOption('proof-1');await f('side').selectOption('right');await f('photo').selectOption('proof-2');await f('rotation').selectOption('90');
 await f('zoom').selectOption('150');
 await act('undo').click();assert.equal(await f('zoom').inputValue(),'100');
 await act('redo').click();assert.equal(await f('zoom').inputValue(),'150');
 const cover=img=>{const r=img.getBoundingClientRect(),b=img.parentElement.getBoundingClientRect();return Math.abs(r.width/b.width-1.5)<0.01&&Math.abs(r.height/b.height-1.5)<0.01};
 assert.ok(await page.locator('.al-stage img[data-turn="90"]').evaluate(cover));
 await f('x').fill('25');await f('x').dispatchEvent('change');await f('spreadtitle').fill('Ceremony');await f('spreadtitle').press('Tab');await act('add').click();await f('mode').selectOption('panorama');await f('layout').selectOption('diptych');await f('photo').selectOption('proof-3');await f('frame').selectOption('1');await f('photo').selectOption('proof-4');
 await page.setViewportSize({width:1280,height:900});await page.screenshot({path:path.join(out,'layout-desktop.png')});await page.setViewportSize({width:320,height:700});assert(await noOver());await act('freeze').click();await act('approve').waitFor();await page.waitForFunction(()=>!document.querySelector('[data-act=approve]').disabled);await page.screenshot({path:path.join(out,'proof-phone.png')});assert(await noOver());
 await act('note').click();await page.getByText(/Add a note so the studio/).waitFor();await f('reviewer').fill('Office');await f('comment').fill('Looks good');await act('approve').click();await page.getByText(/1\/2 spreads approved/).waitFor();
 const download=async (page,click,file)=>{const dl=page.waitForEvent('download');await click();const d=await dl;await d.saveAs(path.join(out,file));};await download(page,()=>act('print').click(),'proof.pdf');assert.match(await fsp.readFile(path.join(out,'proof.pdf'),'latin1'),/\/Type \/Pages \/Count 2/);await download(page,()=>act('portable').click(),'review.html');const offline=await br.newPage({viewport:{width:360,height:760}});if(process.env.STUDIO_OFFLINE_HTML==='memory')await offline.setContent(await fsp.readFile(path.join(out,'review.html'),'utf8'));else await offline.goto('file://'+path.join(out,'review.html'));
 assert.ok(await offline.locator('img[data-turn="90"]').first().evaluate(cover));const rows=offline.locator('[data-page]');assert.equal(await rows.count(),2);assert.equal(await offline.locator('img').count(),4);assert.ok(await offline.locator('img').evaluateAll(imgs=>imgs.every(img=>img.complete&&img.naturalWidth>0)));
 // The first exported A4 JPEG contains a 1572 × 786 square-page spread.
 // Compare the full right page against the separately rendered offline frame.
 const preview=await offline.locator('img[data-turn="90"]').first().locator('..').screenshot();
 const pdf=await fsp.readFile(path.join(out,'proof.pdf'));
 const start=pdf.indexOf(Buffer.from([255,216,255])),end=pdf.indexOf(Buffer.from([255,217]),start);
 assert.ok(start>0&&end>start);
 const error=await page.evaluate(async([screen,jpeg])=>{
   async function samples(src,region){
     const img=new Image();img.src=src;await img.decode();
     const canvas=document.createElement('canvas');canvas.width=canvas.height=48;
     const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
     ctx.drawImage(img,...region,0,0,48,48);
     return ctx.getImageData(4,4,40,40).data;
   }
   const a=await samples(screen,[]),b=await samples(jpeg,[842,201,786,786]);
   return a.reduce((n,x,i)=>n+Math.abs(x-b[i]),0)/(40*40*3);
 },['data:image/png;base64,'+preview.toString('base64'),'data:image/jpeg;base64,'+pdf.subarray(start,end+2).toString('base64')]);
 console.log('Rotated, zoomed offline frame vs embedded PDF, mean absolute RGB difference:',error);
 assert.ok(error<10);
 await rows.nth(0).locator('select').selectOption('approved');await rows.nth(1).locator('select').selectOption('changes');await rows.nth(1).locator('textarea').fill('Crop the right side tighter.');await offline.locator('#reviewer').fill('Couple test');await download(offline,()=>offline.getByRole('button',{name:'Download my review'}).click(),'response.json');await page.locator('[data-import]').setInputFiles(path.join(out,'response.json'));await page.getByText(/Imported offline decisions/).waitFor();await act('rnext').click();await page.getByText('Crop the right side tighter.').waitFor();await page.locator('[data-import]').setInputFiles(path.join(out,'response.json'));await page.getByText(/already imported/).waitFor();
 await page.reload();await act('proofs').click();await page.waitForFunction(()=>document.querySelectorAll('.al-stage img').length===2);assert(await noOver());await act('edit').click();await f('side').selectOption('right');assert.equal(await f('x').inputValue(),'25');assert.equal(await f('photo').inputValue(),'proof-2');await f('photo').selectOption('proof-5');await act('freeze').click();await page.getByText('Proof 2',{exact:true}).waitFor();await page.getByText(/0\/2 spreads approved/).waitFor();const options=await f('revision').locator('option').evaluateAll(els=>els.map(el=>el.value));await f('revision').selectOption(options[0]);await page.getByText(/1\/2 spreads approved/).waitFor();page.once('dialog',d=>d.accept());await act('restore-layout').click();
 await f('side').selectOption('right');assert.equal(await f('photo').inputValue(),'proof-2');
 assert.equal(await f('rotation').inputValue(),'90');assert.equal(await f('zoom').inputValue(),'150');
 await act('undo').click();assert.equal(await f('photo').inputValue(),'proof-5');
 await act('proofs').click();assert.equal(await f('revision').locator('option').count(),2);
 await f('revision').selectOption(options[0]);await page.getByText(/1\/2 spreads approved/).waitFor();
 assert.deepEqual(errs,[]);console.log('PASS: 320/393/1280 screens, required frames, independent page/spread designs, crop persistence, two frozen revisions, comments, PDF pages, mobile offline approval/change-request return and replay rejection, zero browser errors. Output:',out);
 }finally{if(br)await br.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
