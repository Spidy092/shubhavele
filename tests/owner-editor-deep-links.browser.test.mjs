import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { chromium, expect } from '@playwright/test';

const root=fileURLToPath(new URL('../',import.meta.url));
const dist=path.join(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp'};
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const older=id(1), missing=id(999);
const olderTitle='An older private fixture';
const message='This invitation couldn’t be opened. Check the link or choose one from your list.';
const actor=raw=>/(?:^|;\s*)owner-deep-fixture=(owner-a|owner-b)(?:;|$)/.exec(raw ?? '')?.[1];

test('the owner can reopen a saved draft beyond the recent list; another account and a missing ID look identical', {timeout:90_000}, async t=>{
  await fs.access(path.join(dist,'app/index.html'));
  const srv=http.createServer();
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+srv.address().port;
  let mf,browser;
  t.after(async()=>{
    await browser?.close();
    await mf?.dispose();
    await new Promise(resolve=>srv.close(resolve));
  });

  const bundled=await build({
    stdin:{resolveDir:root,contents:`
      import {createApp} from './workers/application/index.mjs';
      const actor=${actor.toString()};
      globalThis.fetch=async()=>{throw Error('No external network in this fixture');};
      export default createApp({getIdentity:async request=>{
        const id=actor(request.headers.get('Cookie'));
        return id ? {id,email:id+'@example.test',emailVerified:true,membershipEmailVerified:true} : null;
      }});`},
    write:false,bundle:true,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*'],
  });
  mf=new Miniflare(convertV4MiniflareOptions({workers:[{
    name:'owner-link-fixture',compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],
    modules:[{type:'ESModule',path:'app.mjs',contents:bundled.outputFiles[0].text}],
    bindings:{APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true'},
    d1Databases:{DB:'owner-link-fixture-db'},
    r2Buckets:{DRAFTS:'owner-link-drafts',PUBLISHED_HTML:'owner-link-html',PUBLIC_ASSETS:'owner-link-assets'},
  }]}));
  const worker=await mf.getWorker('owner-link-fixture');
  const db=await mf.getD1Database('DB','owner-link-fixture');
  const migrationDir=path.join(root,'workers/application/migrations');
  for(const m of (await fs.readdir(migrationDir)).sort()){
    const sql=(await fs.readFile(path.join(migrationDir,m),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
  }
  const add=(n,owner,title)=>db.prepare(
    'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,?,?)'
  ).bind(id(n),owner,'public-'+n,'classic-ivory',JSON.stringify({templateId:'classic-ivory',title,sections:[]}),n,n);
  const rows=[add(1,'owner-a',olderTitle),...Array.from({length:100},(_,i)=>add(i+2,'owner-a','Recent private fixture '+(i+1))),add(900,'owner-b','Separate account workspace')];
  for(let i=0;i<rows.length;i+=25)await db.batch(rows.slice(i,i+25));

  const observed=[], writes=[], outside=[];
  srv.on('request',async(req,res)=>{
    const url=new URL(req.url,origin);
    try{
      if(url.origin!==origin)return res.writeHead(404).end();
      if(url.pathname==='/api/auth/capabilities'||url.pathname==='/api/auth/get-session'){
        // Use a synthetic session for the shell; invitation reads really use the local Worker/D1.
        const a=actor(req.headers.cookie);
        const payload=url.pathname.endsWith('/capabilities') ? {google:false,password:true}
          : a ? {user:{id:a,email:a+'@example.test',emailVerified:true},session:{}} : null;
        return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(payload));
      }
      if(url.pathname.startsWith('/api/')){
        if(req.method!=='GET'){writes.push(url.pathname);return res.writeHead(405).end();}
        const response=await worker.fetch(url,{method:'GET',headers:req.headers});
        observed.push({actor:actor(req.headers.cookie),url:url.pathname,status:response.status});
        return res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
      }
      const file=path.resolve(dist,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
      if(!file.startsWith(dist+path.sep))return res.writeHead(404).end();
      const bytes=await fs.readFile(file);
      return res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);
    }catch(error){return res.writeHead(error.code==='ENOENT'?404:500).end();}
  });
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  browser=await chromium.launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
  async function context(owner){
    const c=await browser.newContext({viewport:{width:390,height:844}});
    await c.addCookies([{name:'owner-deep-fixture',value:owner,url:origin}]);
    await c.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/')||/^(data:|blob:|about:)/.test(url))return route.continue();
      outside.push(url);
      return route.abort();
    });
    return c;
  }

  const owner=await context('owner-a'), ownUrl=origin+'/api/invitations/'+older;
  const list=await (await owner.request.get(origin+'/api/invitations')).json();
  assert.equal(list.invitations.length,100);
  assert.equal(list.invitations.some(x=>x.id===older),false);
  const ownRead=await owner.request.get(ownUrl);
  assert.equal(ownRead.status(),200);
  assert.equal((await ownRead.json()).draft.title,olderTitle);
  const ownerPage=await owner.newPage();
  const readStart=observed.length;
  await ownerPage.goto(origin+'/app/?invitation='+older);
  await expect(ownerPage.getByLabel('Invitation title')).toHaveValue(olderTitle,{timeout:12000});
  await expect(ownerPage.getByRole('button',{name:olderTitle,exact:true})).toHaveAttribute('aria-current','true');
  await expect(ownerPage.locator('#studio-error')).toBeHidden();
  assert.equal(observed.slice(readStart).filter(r=>r.actor==='owner-a'&&r.url.endsWith('/'+older)&&r.status===200).length,1);

  const other=await context('owner-b');
  const foreignRead=await other.request.get(ownUrl);
  const missingRead=await other.request.get(origin+'/api/invitations/'+missing);
  assert.equal(foreignRead.status(),404);
  assert.equal(missingRead.status(),404);
  assert.deepEqual(await foreignRead.json(),await missingRead.json());
  const otherPage=await other.newPage();
  for(const target of [older,missing]){
    await otherPage.goto(origin+'/app/?invitation='+target);
    await expect(otherPage.locator('#studio-error')).toHaveText(message);
    await expect(otherPage.locator('#editor')).toBeHidden();
    await expect(otherPage.getByRole('button',{name:olderTitle,exact:true})).toHaveCount(0);
    await expect(otherPage.getByRole('button',{name:'Separate account workspace',exact:true})).toBeVisible();
  }
  assert.deepEqual(observed.filter(r=>r.status>=500),[]);
  assert.deepEqual(writes,[]);
  assert.deepEqual(outside,[]);
});
