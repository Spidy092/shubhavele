import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
test('Chromium sees the selected build metadata, not the serving hostname or campaign query',{timeout:60000},async t=>{
 const target=process.env.SHUBHAVELE_QA_SITE_TARGET;
 if(!['apex','live'].includes(target))throw Error('Set SHUBHAVELE_QA_SITE_TARGET=apex or live and build both static outputs first');
 const brand=target==='live'?'https://live.shubhavele.life':'https://shubhavele.life',dist=resolve(process.env.SHUBHAVELE_QA_STATIC_DIST??('dist-'+target));
 const samples=['/','/invitations/naadu/','/save-the-date/'];
 const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://localhost').pathname;
   if(!samples.includes(p)){res.writeHead(404);return res.end();}
   try{const html=await readFile(resolve(dist,'.'+p,'index.html'));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);}
   catch{res.writeHead(500);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(done=>server.close(done));});
 const actual='http://127.0.0.1:'+server.address().port,b=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});t.after(()=>b.close());
 const ctx=await b.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
 await ctx.route('**/*',route=>route.request().resourceType()==='document'&&new URL(route.request().url()).origin===actual?route.continue():route.abort());
 const page=await ctx.newPage();for(const p of samples){const r=await page.goto(actual+p+'?utm_campaign=fictional-only');
   assert.equal(r.status(),200);assert.equal(await page.locator('head link[rel=canonical]').getAttribute('href'),brand+p);
   assert.equal(await page.locator('head meta[property="og:url"]').getAttribute('content'),brand+p);
   assert.ok((await page.locator('head meta[property="og:image"]').getAttribute('content')).startsWith(brand+'/'));
 }
});
