/* Local browser regression: CHROMIUM=/path/to/chromium node studio-source/album/pdf-revision.browser.cjs [outdir] */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises');
const path=require('node:path'),{chromium}=require('playwright');

const pageHtml='<!doctype html><meta charset="utf-8"><main id="root"></main><script type="module" src="/fixture.js"></script>';
const fixture=`
import {album,spread,setFrame,freezeProof} from '/album/model.mjs';
import {saveProofPixels} from '/album/media.mjs';
import {mountAlbum} from '/album/index.js';
const project={id:'fixture-pdf-snapshot',title:'Frozen album one'}, state=album(project.title);
state.spreads.push(spread());
for (const s of state.spreads) for(const side of ['left','right']) setFrame(s[side],0,'same-photo-id');
function photo(name,color){
 return {id:'same-photo-id',name,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="'+color+'"/></svg>')};
}
const first=photo('Revision one photo','#bb2255'), second=photo('Revision two photo','#229944');
const r1=freezeProof(state,[first]);
state.title='Frozen album two';
const r2=freezeProof(state,[second]);
await saveProofPixels(project.id,r1,[first]);
await saveProofPixels(project.id,r2,[second]);
window.fixtureReady={first:r1.id,second:r2.id};
mountAlbum(document.querySelector('#root'),{project,load:()=>state,save:()=>{}});
`;
const allowed=new Set(['index.js','model.mjs','media.mjs','portable.mjs','pdf.mjs','style.css']);

(async()=>{
 const server=http.createServer(async(req,res)=>{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(pageHtml);}
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');return res.end(fixture);}
  const file=req.url?.startsWith('/album/')?req.url.slice(7):'';
  if(!allowed.has(file))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');return res.end(await fs.readFile(path.join(__dirname,file)));}
  catch{return res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),
   args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:393,height:851}});
  const origin='http://127.0.0.1:'+server.address().port, unexpected=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   if(r.request().url().startsWith(origin+'/'))return r.continue();
   unexpected.push(r.request().url());return r.abort();
  });
  await page.addInitScript(()=>{
   window.proofDraws=[];
   const draw=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
    if(this.canvas.width===1684&&this.canvas.height===1191)window.proofDraws.push(image.alt);
    return draw.call(this,image,...args);
   };
   const encode=HTMLCanvasElement.prototype.toBlob;
   HTMLCanvasElement.prototype.toBlob=function(...args){
    if(this.width===1684&&this.height===1191&&!window.resumeFirstPdfPage){
     window.resumeFirstPdfPage=()=>encode.apply(this,args);return;
    }
    return encode.apply(this,args);
   };
  });
  await page.goto(origin+'/');
  await page.waitForFunction(()=>window.fixtureReady);
  const revisions=await page.evaluate(()=>window.fixtureReady);
  await page.locator('[data-act="proofs"]').click();
  const select=page.locator('[data-input="revision"]');
  await select.selectOption(revisions.first);
  await page.locator('.al-stage img[alt="Revision one photo"]').first().waitFor();
  const download=page.waitForEvent('download');
  await page.locator('[data-act="print"]').click();
  await page.waitForFunction(()=>window.resumeFirstPdfPage);
  await select.selectOption(revisions.second);
  await page.locator('.al-stage img[alt="Revision two photo"]').first().waitFor();
  await page.evaluate(()=>window.resumeFirstPdfPage());
  const result=await download;
  assert.equal(result.suggestedFilename(),'album-proof-r1.pdf');
  const file=await result.path();
  const raw=await fs.readFile(file,'latin1');
  if(process.argv[2]){
   await fs.mkdir(process.argv[2],{recursive:true});
   await result.saveAs(path.join(process.argv[2],'album-proof-r1.pdf'));
  }
  assert.match(raw,/\/Type \/Pages \/Count 2/);
  assert.match(raw,/\/MediaBox \[0 0 841\.89 595\.28\]/);
  assert.deepEqual(await page.evaluate(()=>window.proofDraws),Array(4).fill('Revision one photo'));
  assert.deepEqual(errors,[]);
  assert.deepEqual(unexpected,[]);
  console.log('PASS: switched proof revisions between raster pages; both A4 pages rendered the originally selected frozen image, without external requests.');

  // A failed local stylesheet load leaves the photos decodable but destroys
  // their layout. Do not present an unstyled book as a successful PDF.
  const mobile=await browser.newPage({viewport:{width:320,height:700}});
  let stylesheetBlocked=true;
  const downloads=[],mobileErrors=[];
  mobile.on('download',d=>downloads.push(d.suggestedFilename()));
  mobile.on('pageerror',e=>mobileErrors.push(String(e)));
  await mobile.route('**/*',r=>{
    const url=r.request().url();
    if(!url.startsWith(origin+'/')){unexpected.push(url);return r.abort();}
    return url===origin+'/album/style.css'&&stylesheetBlocked?r.abort():r.continue();
  });
  const openProof=async()=>{
    await mobile.goto(origin+'/');
    await mobile.waitForFunction(()=>window.fixtureReady);
    await mobile.locator('[data-act=proofs]').click();
    await mobile.waitForFunction(()=>!document.querySelector('[data-act=print]')?.disabled&&
      document.querySelectorAll('.al-stage img').length===2);
  };
  await openProof();
  assert.notEqual(await mobile.locator('.al-stage .al-book').evaluate(el=>getComputedStyle(el).display),'grid');
  await mobile.locator('[data-act=print]').click();
  await mobile.waitForFunction(()=>/PDF proof downloaded|Could not lay out this PDF proof/.test(document.querySelector('.al-status').textContent));
  assert.match(await mobile.locator('.al-status').textContent(),/Could not lay out this PDF proof\. Reload the album and try again/);
  assert.deepEqual(downloads,[]);
  stylesheetBlocked=false;
  await openProof();
  assert.equal(await mobile.locator('.al-stage .al-book').evaluate(el=>getComputedStyle(el).display),'grid');
  const downloadRetry=mobile.waitForEvent('download');
  await mobile.locator('[data-act=print]').click();
  const retry=await downloadRetry;
  assert.equal(retry.suggestedFilename(),'album-proof-r2.pdf');
  const retried=await fs.readFile(await retry.path(),'latin1');
  assert.match(retried,/\/Type \/Pages \/Count 2/);
  assert.match(retried,/\/MediaBox \[0 0 841\.89 595\.28\]/);
  assert.deepEqual(downloads,['album-proof-r2.pdf']);
  assert.deepEqual(mobileErrors,[]);
  assert.deepEqual(unexpected,[]);
  console.log('PASS: 320px browser safely refused unstyled PDF; reloading with styles restored produced the expected two A4 pages.');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
