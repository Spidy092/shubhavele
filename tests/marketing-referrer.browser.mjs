import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require('playwright');
const {Miniflare}=require(process.env.SHUBHAVELE_MINIFLARE_PATH||'miniflare');
const root=fileURLToPath(new URL('..',import.meta.url));
test('Local Cloudflare static assets: copied acquisition query never becomes a subresource Referer on marketing entry pages',{timeout:65000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shv-referrer-')), www=join(dir,'public');
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/qa-static.css"><title>Fictional catalogue</title></head><body><h1>Catalogue fixture</h1><img alt="" src="/qa-static.svg"></body></html>';
 let mf,server,b;
 try{
   for(const path of ['','save-the-date','invitations/fictional','qa-fixture-control']){await mkdir(join(www,path),{recursive:true});await writeFile(join(www,path,'index.html'),html);}
   await writeFile(join(www,'qa-static.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
   await writeFile(join(www,'qa-static.css'),'body{color:black}');
   // Absence of the file is a genuine baseline (red); do not synthesize its content.
   const h=await readFile(join(root,'public/_headers'),'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e});
   if(h)await writeFile(join(www,'_headers'),h);
   mf=new Miniflare({telemetry:{enabled:false},workers:[{config:{name:'landing',compatibilityDate:'2026-12-10',
     assets:{directory:www,hasUserWorker:false},manifest:{mainModule:'unused.js',modules:{'unused.js':{type:'esm',contents:"export default {fetch(){return new Response('unexpected worker',{status:500})}}"}}}}}]});
   await mf.ready;
   // Pass through actual asset service headers unchanged. The loopback HTTP adapter
   // does not modify, supply or normalize any Referer headers from Chromium.
   server=createServer(async(req,res)=>{try{
      const upstream=await mf.dispatchFetch('http://localhost'+req.url,{method:req.method,headers:req.headers,redirect:'manual'});
      res.writeHead(upstream.status,Object.fromEntries(upstream.headers));res.end(Buffer.from(await upstream.arrayBuffer()));
    }catch{res.writeHead(500);res.end();}});
   server.listen(0,'127.0.0.1');await once(server,'listening');
   const origin='http://127.0.0.1:'+server.address().port;
   b=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,args:['--no-sandbox']});
   const cases=[['/',true],['/save-the-date/',true],['/invitations/fictional/',true],['/qa-fixture-control/',false]];
   for (const [path,protectedLanding] of cases){
     const ctx=await b.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
     try{
       const page=await ctx.newPage(),probe=[],off=[];
       await ctx.route('**/*',async route=>{
         const req=route.request(),uri=new URL(req.url());if(uri.origin!==origin){off.push(uri.origin);return route.abort();}
         if(uri.pathname==='/qa-static.css'||uri.pathname==='/qa-static.svg')probe.push((await req.allHeaders()).referer||'');
         await route.continue();
       });
       const redacted='FICTIONAL-ATTRIBUTION-DO-NOT-PROPAGATE';
       const url=origin+path+'?utm_campaign='+redacted+'&gclid='+redacted;
       const response=await page.goto(url,{waitUntil:'networkidle'});
       assert.equal(response.status(),200,path);assert.equal(probe.length,2,path);
       if(protectedLanding){
         assert.equal(await response.headerValue('referrer-policy'),'strict-origin',path);
         for(const referer of probe)assert.equal(referer,origin+'/',path+' sent its campaign query or path with a static asset');
       }else{
         // Control proves a test that read only request.url, stripped headers in a proxy,
         // or universally injected the policy would not falsely produce a pass.
         assert.ok(probe.some(x=>x.includes(redacted)),'untouched control unexpectedly strips its Referer');
       }
       assert.deepEqual(off,[]);
     }finally{await ctx.close();}
   }
 }finally{
   if(b)await b.close();
   if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
   if(mf)await mf.dispose();
   await rm(dir,{recursive:true,force:true});
 }
});
