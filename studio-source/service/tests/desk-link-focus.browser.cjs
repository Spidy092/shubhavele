/** Isolated locality-only Desk check. Uses gallery metadata, no media or clipboard permissions. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {chromium}=require('playwright');

(async()=>{
 const svc=path.resolve(__dirname,'..'),name='local-desk-link-focus',identityOrigin='https://identity.example.test';
 let mf,browser,front;
 const errors=[],outgoing=[];
 try{
  const modules=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async file=>({
   type:'ESModule',path:file,contents:await fs.readFile(path.join(svc,file),'utf8')
  })));
  mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
   {name,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],bindings:{AUTH_ORIGIN:identityOrigin},outboundService:'local-no-egress',
    serviceBindings:{IDENTITY(req){
     assert.equal(req.url,identityOrigin+'/api/auth/get-session');
     const id={'test=team':'fixture-operator','test=owner':'fixture-owner'}[req.headers.get('cookie')];
     return Response.json(id?{user:{id,emailVerified:true},session:{userId:id,expiresAt:'2099-01-01T00:00:00Z'}}:null);
    }}},
   {name:'local-no-egress',compatibilityDate:'2026-12-01',modules:true,
    script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',
    serviceBindings:{DENY(req){outgoing.push(new URL(req.url).origin);return new Response(null,{status:502})}}}
  ]}));
  const db=await mf.getD1Database('DB',name);
  for(const file of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']){
   const sql=await fs.readFile(path.join(svc,'migrations',file),'utf8');
   await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  await db.prepare('INSERT INTO photo_team_operators VALUES (?,1)').bind('fixture-operator').run();
  await db.prepare('INSERT INTO photo_verified_purchases VALUES (?,?,1)').bind('fixture-sale','fixture-owner').run();
  front=http.createServer(async(req,res)=>{
   try{
    const parts=[];for await(const chunk of req)parts.push(chunk);const body=Buffer.concat(parts);
    const response=await mf.dispatchFetch('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})});
    res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
   }catch(error){errors.push(error.message);res.writeHead(500).end('Local fixture transport failed');}
  });
  await new Promise(resolve=>front.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+front.address().port;
  async function post(path,body,actor='owner',status=201){
   const r=await fetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'test='+actor},body:JSON.stringify(body)});
   assert.equal(r.status,status,path);
   return r.json();
  }
  const team='/api/team/studios',studio=await post(team,{name:'Example Studio',purchaseReference:'fixture-sale',ownerSubject:'fixture-owner'},'team');
  const activation=await post(team+'/'+studio.id+'/activation',{expectedGeneration:0},'team');
  const token=new URLSearchParams(activation.activationPath.split('#')[1]).get('activation');
  await post('/api/studio-activation/consume',{token},'owner',200);
  const scope='/api/studios/'+studio.id,client=await post(scope+'/clients',{name:'Example family'});
  const project=await post(scope+'/projects',{clientId:client.id,name:'Keyboard fixture'});
  const gallery=await post(scope+'/galleries',{projectId:project.id,name:'Private link exercise'});
  await post(scope+'/galleries/'+gallery.id+'/revisions',{expectedVersion:0,items:[{assetId:'example-metadata-only',fileName:'placeholder.png'}]});
  browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:390,height:800}});
  await context.addCookies([{name:'test',value:'owner',url:origin,httpOnly:true,sameSite:'Strict'}]);
  await context.route('**/*',route=>{
   const dest=new URL(route.request().url());if(dest.origin===origin)return route.continue();
   outgoing.push(dest.origin);return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin+'/desk/');
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Private studio connected.'&&!document.querySelector('#workspace').inert);
  await page.locator('#issue').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Pass created.')&&!document.querySelector('#workspace').inert);
  const state=await page.locator('#out').evaluate(input=>({active:document.activeElement===input,all:input.selectionStart===0&&input.selectionEnd===input.value.length,length:input.value.length}));
  assert.ok(state.active,'The new private link should receive keyboard focus after issuance');
  assert.ok(state.all&&state.length>0,'The new private link should be fully selected for deliberate copying');
  const href=new URL(await page.locator('#out').inputValue());
  assert.ok(href.origin===origin&&href.pathname==='/review/'&&/^#review=ps1_[a-f0-9]{64}$/.test(href.hash),'A private link is same-origin and uses only a fragment');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_review_grants').first()).n,1);
  await page.getByRole('button',{name:'Refresh studio access'}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Private studio connected.'&&!document.querySelector('#workspace').inert);
  assert.equal(await page.locator('#out').inputValue(),'');
  assert.equal(await page.locator('#outlabel').isVisible(),false);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_review_grants').first()).n,1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_proofs').first()).n,0);
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  console.log('PASS 390px Desk: keyboard-issue once; focus and full selection on same-origin private link; reconnect hides and clears it without changing grant count. No media, clipboard or outbound requests.');
 }finally{
  if(browser)await browser.close();
  if(front){front.closeAllConnections();await new Promise(resolve=>front.close(resolve));}
  if(mf)await mf.dispose();
 }
})().catch(error=>{
 console.error(String(error.stack||error).replace(/(?:ps1_|psa_)[a-f0-9]{64}/g,'[redacted]'));
 process.exitCode=1;
});
