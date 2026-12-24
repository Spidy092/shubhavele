import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {crc32,deflateSync} from 'node:zlib';
import {DESIGNS} from '../src/printable/catalog.mjs';
import {printGeometry,cleanDraft,SAMPLE} from '../src/printable/renderer.mjs';
const root=path.resolve(import.meta.dirname,'..'),sha=b=>createHash('sha256').update(b).digest('hex');
const CAP=process.env.PRINTABLE_CAPTURE_DIR;
function syntheticPhoto(w=600,h=400){
 const chunk=(name,data)=>{const buf=Buffer.concat([Buffer.from(name),data]),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(buf));return Buffer.concat([len,buf,crc]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 const pixels=Buffer.alloc(h*(w*3+1));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(w*3+1)+1+x*3;pixels[i]=45+Math.floor(x/w*180);pixels[i+1]=40+Math.floor(y/h*170);pixels[i+2]=155-Math.floor(x/w*80);}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
test('ten distinct original editions, physical geometry and strict date/crop model',()=>{
 assert.equal(DESIGNS.length,10);assert.equal(new Set(DESIGNS.map(d=>d.id)).size,10);assert.equal(new Set(DESIGNS.map(d=>d.art())).size,10);
 assert.equal(new Set(DESIGNS.map(d=>JSON.stringify(d.layout))).size,10);
 assert.deepEqual(printGeometry(0).media,[0,0,360,504]);assert.equal(printGeometry(0).pixelWidth,1500);assert.equal(printGeometry(0).pixelHeight,2100);
 assert.deepEqual(printGeometry(3).media,[0,0,377.008,521.008]);assert.deepEqual(printGeometry(3).trim,[8.504,8.504,368.504,512.504]);assert.throws(()=>printGeometry(7));
 assert.throws(()=>cleanDraft({...SAMPLE,date:'2027-02-31'}));assert.throws(()=>cleanDraft({...SAMPLE,focusX:101}));assert.throws(()=>cleanDraft({...SAMPLE,photo:{url:'https://remote.example/person',width:10,height:10}}));
});
test('native Chromium customer printable cards: actual 10 artwork exports, mobile, Kannada, RGB PDF geometry and local draft',async t=>{
 const types={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp'};
 const server=createServer(async(req,res)=>{try{
  const p=new URL(req.url,'http://localhost').pathname;
  if(!/^\/(?:src\/printable\/|design\/review\/printable-atelier\/|node_modules\/@fontsource(?:-variable)?\/|public\/brand\/logo-original.webp$)/.test(p))throw Error('denied');
  const file=path.resolve(root,'.'+p);if(!file.startsWith(root+path.sep))throw Error('bad path');
  const bytes=await fs.readFile(file);res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});res.end(bytes);
 }catch{res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;t.after(()=>{server.closeAllConnections();server.close();});
 const require=process.env.PRINTABLE_BROWSER_DEPENDENCIES?createRequire(path.resolve(process.env.PRINTABLE_BROWSER_DEPENDENCIES,'package.json')):createRequire(import.meta.url);
 const {chromium}=require('playwright');const AxeBuilder=require('@axe-core/playwright').default;const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined,args:['--no-sandbox']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});const page=await context.newPage();
 const err=[],external=[];page.on('pageerror',e=>err.push(e.message));
 await page.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){external.push(r.request().url());return r.abort();}return r.continue();});
 await page.goto(origin+'/design/review/printable-atelier/index.html');
 await page.getByText('Preview uses the 5 × 7 in trimmed card.').waitFor();
 assert.equal(await page.locator('.pa-mini svg').count(),10);
 const audit=await new AxeBuilder({page}).include('.pa-app').analyze();assert.deepEqual(audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),[]);assert.equal(await page.locator('.pa-brand').evaluate(img=>img.naturalWidth>0),true);
 if(CAP){await fs.mkdir(CAP,{recursive:true});await page.screenshot({path:path.join(CAP,'atelier-1440.png'),fullPage:true});}
 const download=async(name)=>{const [d]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name,exact:true}).click()]);return fs.readFile(await d.path())};
 const fileDigests=new Set();
 for(const design of DESIGNS){
  await page.getByRole('button',{name:design.name,exact:true}).click();
  await page.getByRole('heading',{name:design.name}).waitFor();
  if(design.layout.namesStyle==='paired')assert.equal(await page.locator('.pa-art svg [data-card-field="Names"]').textContent(),'Ananya & Kiran');else assert.equal(await page.locator('.pa-art svg [data-card-field="First name"]').textContent(),'Ananya');
  const png=await download('PNG');assert.equal(png.readUInt32BE(16),1500);assert.equal(png.readUInt32BE(20),2100);
  fileDigests.add(sha(png));if(CAP)await fs.writeFile(path.join(CAP,design.id+'.png'),png);
  await page.getByLabel(/I understand this is an RGB draft proof/).check();
  const pdf=await download('Download PDF proof');const text=pdf.toString('latin1');
  assert.match(text,/\/MediaBox \[0 0 360 504\] \/TrimBox \[0 0 360 504\] \/BleedBox \[0 0 360 504\]/);assert.match(text,/\/Width 1500 \/Height 2100/);assert.doesNotMatch(text,/\/OutputIntent|PDF\/X/);if(CAP)await fs.writeFile(path.join(CAP,design.id+'.pdf'),pdf);
  await page.getByLabel(/I understand this is an RGB draft proof/).uncheck();
 }
 assert.equal(fileDigests.size,10);
 await page.getByRole('button',{name:'Rain & Roof',exact:true}).click();
 await page.getByLabel('First name',{exact:true}).fill('ಅನನ್ಯ');
 await page.getByLabel('Second name (optional)').fill('ಕಿರಣ');
 await page.getByLabel('Venue (optional)').fill('ಬೆಂಗಳೂರು · ಕಲ್ಪಿತ ಮದುವೆ ಮಂಟಪ');
 await page.getByLabel('Invitation note (optional)').fill('ನಿಮ್ಮ ಉಪಸ್ಥಿತಿ ನಮ್ಮ ಸಂತೋಷ');
 await page.getByLabel('Event title').fill('ಮದುವೆಯ ಆಮಂತ್ರಣ');
 assert.equal(await page.locator('.pa-art svg [data-card-field="First name"]').textContent(),'ಅನನ್ಯ');
 let png=await download('PNG');if(CAP){await fs.writeFile(path.join(CAP,'kannada.png'),png);await page.locator('.pa-art').screenshot({path:path.join(CAP,'kannada-preview.png')});}
 await page.getByLabel('Venue (optional)').fill('<img src=x onerror=alert(1)>');assert.equal(await page.locator('.pa-art svg [data-card-field=Venue]').textContent(),'<img src=x onerror=alert(1)>');assert.equal(await page.locator('.pa-art img').count(),0);
 await page.getByLabel('Venue (optional)').fill('ಬೆಂಗಳೂರು · ಕಲ್ಪಿತ ಮದುವೆ ಮಂಟಪ');
 await page.getByLabel('First name',{exact:true}).fill('ಶ್ರೀಲಕ್ಷ್ಮಿ ವೆಂಕಟಸುಬ್ರಹ್ಮಣ್ಯ ಚಂದ್ರಶೇಖರ್');
 const longValue=await page.getByLabel('First name',{exact:true}).inputValue();assert.match(longValue,/ಚಂದ್ರಶೇಖರ್/);
 if(await page.getByRole('button',{name:'PNG',exact:true}).isDisabled())assert.match(await page.locator('.pa-preview-note').textContent(),/too long/);else assert.match(await page.locator('.pa-art svg [data-card-field="First name"]').textContent(),/ಚಂದ್ರಶೇಖರ್/);
 await page.getByLabel('First name',{exact:true}).fill('ಅನನ್ಯ');
 await page.getByLabel('Date',{exact:true}).fill('');assert.equal(await page.getByRole('button',{name:'PNG',exact:true}).isDisabled(),true);
 await page.getByLabel('Date',{exact:true}).fill('2027-02-14');
 await page.getByText('Portrait & crop',{exact:true}).click();
 await page.getByLabel('Add or replace portrait').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:syntheticPhoto()});
 await page.getByText('Portrait added. Adjust focus or zoom if necessary.').waitFor();
 // Every design must fit actual Kannada glyph bounding boxes and portrait without overlap.
 for(const design of DESIGNS){
  await page.getByRole('button',{name:design.name,exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'PNG',exact:true}).isDisabled(),false,design.id+' blocked ordinary Kannada');
  const overlap=await page.locator('.pa-art svg').evaluate(svg=>{
   const b=[...svg.querySelectorAll('[data-card-field]')].map(e=>({key:e.getAttribute('data-card-field'),r:e.getBBox()}));
   const photo=svg.querySelector('#portrait-clip rect');if(photo)b.push({key:'portrait',r:photo.getBBox()});
   const hit=[];for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++){const a=b[i].r,c=b[j].r;if(Math.min(a.x+a.width,c.x+c.width)-Math.max(a.x,c.x)>1&&Math.min(a.y+a.height,c.y+c.height)-Math.max(a.y,c.y)>1)hit.push([b[i].key,b[j].key,Math.min(a.y+a.height,c.y+c.height)-Math.max(a.y,c.y),{a:[a.x,a.y,a.width,a.height],c:[c.x,c.y,c.width,c.height]}]);}return hit;
  });
  if(overlap.length&&CAP)await page.locator('.pa-art').screenshot({path:path.join(CAP,'collision-'+design.id+'.png')});assert.deepEqual(overlap,[],design.id+' text/portrait collision');
 }
 await page.getByRole('button',{name:'Rain & Roof',exact:true}).click();
 await page.getByLabel('Margin guide',{exact:true}).check();
 await page.getByLabel('Working margin guide (mm)').fill('7');
 assert.equal(await page.locator('.pa-safe').isVisible(),true);
 await page.getByLabel('Margin guide',{exact:true}).uncheck();
 await page.getByLabel('Add or replace portrait').setInputFiles({name:'fake.jpg',mimeType:'image/jpeg',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.invalid/private"/></svg>')});await page.getByText('File content does not match the selected image format.').waitFor();
 // Force actual browser raster decode to remain pending while a newer portrait is also pending.
 // No fake renderer/export blob: hold only native decode resolutions and release them deterministically.
 const oldPhoto=await page.locator('.pa-art svg image').getAttribute('href'),preRace=await download('PNG');
 await page.evaluate(()=>{
  const originalDecode=HTMLImageElement.prototype.decode,originalObjectURL=URL.createObjectURL;
  const types=new Map(),held={};window.__portraitRace={held,release:key=>held[key]?.(),restore:()=>{HTMLImageElement.prototype.decode=originalDecode;URL.createObjectURL=originalObjectURL}};
  URL.createObjectURL=function(blob){const u=originalObjectURL.call(URL,blob);types.set(u,blob.type);return u;};
  HTMLImageElement.prototype.decode=async function(){await originalDecode.call(this);const mime=types.get(this.src);const key=mime?.startsWith('image/svg+xml')?'output':mime==='image/png'?'portrait':null;if(key)await new Promise(resolve=>{held[key]=resolve});};
 });
 let staleDownloads=0;const staleListener=()=>staleDownloads++;page.on('download',staleListener);
 await page.getByRole('button',{name:'PNG',exact:true}).click();await page.waitForFunction(()=>typeof window.__portraitRace.held.output==='function');
 await page.getByLabel('Add or replace portrait').setInputFiles({name:'new-photo.png',mimeType:'image/png',buffer:syntheticPhoto(1100,350)});
 await page.waitForFunction(()=>typeof window.__portraitRace.held.portrait==='function');
 assert.equal(await page.getByRole('button',{name:'PNG',exact:true}).isDisabled(),true);
 await page.evaluate(()=>window.__portraitRace.release('output'));
 await page.getByText('The card changed during export. Review the current design and try again.').waitFor();
 assert.equal(staleDownloads,0);assert.equal(await page.getByRole('button',{name:'PNG',exact:true}).isDisabled(),true);
 await page.evaluate(()=>{window.__portraitRace.release('portrait');window.__portraitRace.restore();});
 await page.getByText('Portrait added. Adjust focus or zoom if necessary.').waitFor();
 assert.notEqual(await page.locator('.pa-art svg image').getAttribute('href'),oldPhoto);
 page.off('download',staleListener);const replacementProof=await download('PNG');assert.notEqual(sha(replacementProof),sha(preRace));
 const before=await download('PNG');await page.locator('[data-crop=focusX]').fill('0');await page.locator('[data-crop=zoom]').fill('150');
 const after=await download('PNG');assert.notEqual(sha(before),sha(after));
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(CAP)await page.screenshot({path:path.join(CAP,'personalized-'+width+'.png'),fullPage:true});
 }
 const desktop=await download('PNG');await page.setViewportSize({width:390,height:850});const mobile=await download('PNG');assert.equal(sha(desktop),sha(mobile));
 await page.getByLabel('Outer bleed (mm; confirm with your printer)').fill('3');
 await page.getByLabel(/I understand this is an RGB draft proof/).check();
 const bleed=await download('Download PDF proof');assert.match(bleed.toString('latin1'),/\/MediaBox \[0 0 377.008 521.008\] \/TrimBox \[8.504 8.504 368.504 512.504\] \/BleedBox \[0 0 377.008 521.008\]/);assert.match(bleed.toString('latin1'),/\/Width 1571 \/Height 2171/);
 if(CAP)await fs.writeFile(path.join(CAP,'kannada-bleed.pdf'),bleed);
 const jpg=await download('JPG');assert.deepEqual([...jpg.subarray(0,2)],[255,216]);if(CAP)await fs.writeFile(path.join(CAP,'kannada-sharing.jpg'),jpg);
 await page.getByLabel('Add or replace portrait').setInputFiles({name:'tiny.png',mimeType:'image/png',buffer:syntheticPhoto(16,16)});await page.getByText(/effective PPI at print size/).waitFor();
 await page.getByRole('button',{name:'Remove portrait'}).click();
 await page.getByRole('button',{name:'Save on this device'}).click();await page.getByText('Saved on this device only.').waitFor();
 await page.reload();await page.getByText('Device draft restored.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'ಅನನ್ಯ');await page.getByText('Preview uses the 5 × 7 in trimmed card.').waitFor();
 page.once('dialog',async d=>d.accept());await page.getByRole('button',{name:'Clear local draft'}).click();await page.getByText('Device draft removed. Fictional sample restored.').waitFor();assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Ananya');
 assert.equal(await page.evaluate(()=>localStorage.getItem('shv-printable-draft-v1')),null);
 assert.deepEqual(err,[]);assert.deepEqual(external,[]);
});
