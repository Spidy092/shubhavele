// Actual Directory page/scripts and CSS, local fictional GET-only HTTP
// fixture. No real account, identity, private Worker, role or PUT. A real
// partial response body tests that the deadline includes response.json().
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {test}=require('node:test'),{chromium}=require('playwright'),{createServer}=require('node:http');
const {pathToFileURL}=require('node:url');
const svc=path.resolve(__dirname,'..');
const names=Array.from({length:22},(_,i)=>({id:'p'+String(i+1).padStart(2,'0'),name:'Fictional project '+(i+1),client:'Fictional family ಕನ್ನಡ',stage:'Planning'}));
const timeoutMessage='Directory read timed out. Retry the action or refresh access.';
test('ordinary Directory stalled session, detail body and page GET release controls without losing applied scope or draft',{timeout:150000},async()=>{
 const {directoryPilot}=await import(pathToFileURL(path.join(svc,'directory-pilot.mjs')).href);
 const {deskPage}=await import(pathToFileURL(path.join(svc,'desk.mjs')).href);
 const seen=[],unexpected=[],errors=[],closed=[],timings=[];let holdSession=true,holdDetail=false,holdMore=false,deny=0;
 let origin;
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,origin);
  if(req.method!=='GET'){unexpected.push(req.method+' '+url.pathname);res.writeHead(404);res.end();return;}
  const rendered=directoryPilot.page(url.pathname,false)||deskPage(new Request(url),url.pathname,true,false,false,true);
  if(rendered){res.writeHead(rendered.status,Object.fromEntries(rendered.headers));res.end(await rendered.text());return;}
  let data,status=200;
  const held=(label,partial=false)=>{
   seen.push(label);
   res.on('close',()=>closed.push(label));
   if(partial){res.writeHead(200,{'content-type':'application/json'});res.write('{"name":"Fictional project 2');}
  };
  if(url.pathname==='/api/session'){
   if(holdSession){holdSession=false;held('session');return;}
   data={subject:'fictional-owner',teamAdmin:false,studios:[{id:'studio',name:'Fictional Studio'}]};
  }else if(url.pathname==='/api/directory')data=[{id:'studio',name:'Fictional Studio'}];
  else if(url.pathname==='/api/directory/studio/project'){
   const q=url.searchParams.get('q'),after=url.searchParams.get('after'),filter=url.searchParams.get('filter');
   seen.push({q,after,filter});
   if(after&&holdMore){holdMore=false;held('more');return;}
   const matching=names.filter(row=>row.id>(after||'')&&row.name.toLowerCase().includes((q||'').toLowerCase())&&(!filter||row.stage===filter));
   data={items:matching.slice(0,20),next:matching.length>20?matching[19].id:null};
  }else if(/^\/api\/directory\/studio\/project\/p\d\d$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   if(id==='p02'&&holdDetail){holdDetail=false;held('detail-body',true);return;}
   if(id==='p02'&&deny){status=deny;deny=0;data={error:'unavailable'};}
   else data={name:names.find(r=>r.id===id).name,revision:0,details:{}};
  }else if(['/brand/brand-symbol.webp','/favicon.ico'].includes(url.pathname)){res.writeHead(404);res.end();return;}
  else{unexpected.push(req.method+' '+url.pathname);res.writeHead(404);res.end();return;}
  res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2','--mute-audio']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await context.route('**/*',route=>{
   const req=route.request();if(new URL(req.url()).origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+req.url());return route.abort();}
   return route.continue();
  });
  const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
  const retry=p.getByRole('button',{name:'Refresh access',exact:true}),status=p.locator('#directory-status');
  const first=p.getByRole('button',{name:'Fictional project 1',exact:true}),second=p.getByRole('button',{name:'Fictional project 2',exact:true});
  const more=p.getByRole('button',{name:'More records',exact:true}),notes=p.getByLabel('Internal notes');
  const settled=()=>p.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
  const timeout=async(label,start)=>{
   await p.waitForFunction(message=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled&&document.querySelector('#directory-status').textContent===message,timeoutMessage,{timeout:16000});
   timings.push([label,Date.now()-start]);
   assert.ok(timings[timings.length-1][1]>=9000&&timings[timings.length-1][1]<18000);
   for(let i=0;i<40&&!closed.includes(label);i++)await new Promise(r=>setTimeout(r,50));
   assert.ok(closed.includes(label),'Browser aborted stalled '+label+' transport');
  };
  const capture=process.env.DIRECTORY_READ_RECOVERY_CAPTURE;
  const start=Date.now();await p.goto(origin+'/desk/directory/',{waitUntil:'load'});
  await p.waitForFunction(()=>document.querySelector('#directory').inert);
  await timeout('session',start);
  assert.equal(await p.locator('.directory-editor').count(),0);assert.equal(await retry.isEnabled(),true);
  for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:844});
   assert.ok(await status.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;}));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if(capture){await fs.mkdir(capture,{recursive:true});await p.screenshot({path:path.join(capture,'session-timeout-'+width+'.png')});}
  }
  await p.setViewportSize({width:390,height:844});
  await retry.click();await first.waitFor();await settled();
  await first.click();await notes.waitFor();await settled();
  await notes.fill('Unsaved fictional notes');
  holdDetail=true;
  const discard=p.waitForEvent('dialog').then(d=>{assert.match(d.message(),/unsaved/i);return d.accept();});
  const detailStart=Date.now();await second.click();await discard;
  await p.waitForFunction(()=>document.querySelector('#directory').inert);
  await timeout('detail-body',detailStart);
  assert.equal(await p.locator('.directory-editor h2').textContent(),'Fictional project 1');
  assert.equal(await notes.inputValue(),'Unsaved fictional notes');
  assert.equal(await p.locator('[data-record-id="p01"]').getAttribute('aria-current'),'true');
  if(capture)await p.screenshot({path:path.join(capture,'detail-timeout-390.png'),fullPage:true});
  const accept=p.waitForEvent('dialog').then(d=>d.accept());
  await second.click();await accept;await p.locator('.directory-editor h2').getByText('Fictional project 2',{exact:true}).waitFor();await settled();
  await notes.fill('Selected project draft');
  holdMore=true;
  const before=await p.locator('[data-record-id]').count();assert.equal(before,20);
  const pageStart=Date.now();await more.focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('#directory').inert);await timeout('more',pageStart);
  assert.equal(await p.locator('[data-record-id]').count(),20);
  assert.equal(await notes.inputValue(),'Selected project draft');
  assert.equal(await p.locator('[data-record-id="p02"]').getAttribute('aria-current'),'true');
  await more.click();await settled();
  assert.equal(await p.locator('[data-record-id]').count(),22);
  assert.equal(await notes.inputValue(),'Selected project draft');
  assert.deepEqual(seen.filter(x=>typeof x==='object'&&x.after),[{q:'',after:'p20',filter:''},{q:'',after:'p20',filter:''}]);
  await notes.fill('');
  for(const code of [401,403,404]){
   deny=code;await second.click();await settled();
   assert.equal(await p.locator('.directory-editor').count(),0);
   assert.equal(await p.locator('#directory-sign-in').isVisible(),code===401);
   assert.equal(await retry.isEnabled(),true);
   await retry.click();await first.waitFor();await settled();
  }
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  console.log('Actual GET deadlines (ms)',JSON.stringify(timings));
  await context.close();
 }finally{
  await browser.close();
  server.closeAllConnections();await new Promise(r=>server.close(r));
 }
});
