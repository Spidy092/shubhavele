// Ordinary operator session changes against a disposable local Workerd/D1.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {test}=require('node:test');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {chromium}=require('playwright');

const subject='fixture-team-operator',owner='fixture-verified-studio-owner',purchase='fixture-verified-purchase';
const label='Fixture Purchased Studio',name='fixture-team-access',svc=path.resolve(__dirname,'..');
test('Team Desk clears old purchase context and checks access again without replaying a refused issue',{
 timeout:90000,
},async()=>{
 let worker,browser;
 try{
  const modules=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs']
   .map(async p=>({type:'ESModule',path:p,contents:await fs.readFile(path.join(svc,p),'utf8')})));
  worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
   {name,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['PROOFS'],
    bindings:{AUTH_ORIGIN:'https://team-identity.fixture.invalid'},outboundService:'offline',serviceBindings:{IDENTITY(req){
     const authorized=req.headers.get('cookie')==='fixture-team=yes';
     return Response.json(authorized?{user:{id:subject,emailVerified:true},session:{userId:subject,
      expiresAt:new Date(Date.now()+3600000).toISOString()}}:null);
    }}},
   {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'},
  ]}));
  const db=await worker.getD1Database('DB',name);
  for(const file of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']){
   const sql=await fs.readFile(path.join(svc,'migrations',file),'utf8');
   const statements=sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(line=>line.trim()).filter(Boolean);
   await db.batch(statements.map(sql=>db.prepare(sql)));
  }
  await db.batch([
   db.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind(subject),
   db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(purchase,owner),
  ]);
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,
   args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
  const ctx=await browser.newContext({viewport:{width:320,height:760}});
  const egress=[],mutations=[],failures=[];
  await ctx.addCookies([{name:'fixture-team',value:'yes',url:origin}]);
  await ctx.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===origin)return route.continue();
   egress.push(url.origin);return route.abort();
  });
  const page=await ctx.newPage();page.on('pageerror',e=>failures.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')mutations.push(new URL(r.url()).pathname);});
  const team=page.locator('#team'),retry=page.getByRole('button',{name:'Retry access'});
  const input=page.getByLabel('Studio name'),result=page.getByRole('status');
  const awaitStatus=s=>page.waitForFunction(prefix=>document.getElementById('result').textContent.startsWith(prefix),s);
  await page.goto(origin+'/activate/team/');
  await awaitStatus('Enter the verified purchase details.');
  await input.fill(label);await page.getByLabel('Purchase reference').fill(purchase);
  await page.getByLabel('Verified owner account ID').fill(owner);
  await page.getByRole('button',{name:'Prepare purchased studio'}).click();
  await awaitStatus('Purchase checked.');
  const before=await db.prepare('SELECT studio_id,generation,token_digest FROM photo_owner_activations').first();
  assert.equal(before.generation,0);assert.equal(before.token_digest,null);
  assert.equal(await page.locator('#heading').textContent(),label);

  // Change only the synthetic backing operator assignment. The next deliberate
  // action runs the real Worker and is refused, with no activated authority.
  await db.prepare('UPDATE photo_team_operators SET active=0 WHERE subject=?').bind(subject).run();
  const refused=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/activation'));
  await page.getByRole('button',{name:'Issue 24-hour link'}).click();
  assert.equal((await refused).status(),403);
  await awaitStatus('Your team access could not be confirmed.');
  assert.equal(await team.isVisible(),false);
  assert.equal(await retry.isVisible(),true,'Offer the existing team access check instead of requiring a full reload');
  assert.match(await result.textContent(),/choose Retry access/);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'retry-access');
  assert.deepEqual(await page.locator('#prepare input').evaluateAll(nodes=>nodes.map(input=>input.value)),['','','']);
  assert.equal(await page.locator('#heading').textContent(),'');
  assert.equal(await page.locator('#summary').textContent(),'');
  assert.equal(await page.locator('#link').inputValue(),'');
  assert.deepEqual(await db.prepare('SELECT studio_id,generation,token_digest FROM photo_owner_activations').first(),before);
  assert.deepEqual(mutations,['/api/team/studios','/api/team/studios/'+before.studio_id+'/activation']);

  await db.prepare('UPDATE photo_team_operators SET active=1 WHERE subject=?').bind(subject).run();
  const checked=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname==='/api/session');
  await retry.press('Enter');assert.equal((await checked).status(),200);
  await awaitStatus('Enter the verified purchase details.');
  assert.equal(await input.inputValue(),'');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'name');
  assert.equal(await page.locator('#action').isVisible(),false);
  assert.equal(mutations.length,2,'Retry access may not re-prepare or issue a link');
  assert.deepEqual(await db.prepare('SELECT studio_id,generation,token_digest FROM photo_owner_activations').first(),before);
  // The parallel session-expiry case must offer the same harmless fallback.
  await input.fill(label);await page.getByLabel('Purchase reference').fill(purchase);
  await page.getByLabel('Verified owner account ID').fill(owner);
  await ctx.clearCookies();
  const signedOut=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/team/studios');
  await page.getByRole('button',{name:'Prepare purchased studio'}).click();
  assert.equal((await signedOut).status(),401);
  await awaitStatus('Your team access could not be confirmed.');
  assert.match(await result.textContent(),/Sign in with your verified team account/);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'retry-access');
  assert.equal(await team.isVisible(),false);
  const stillSignedOut=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname==='/api/session');
  await retry.press('Enter');assert.equal((await stillSignedOut).status(),401);
  await awaitStatus('Sign in with your verified team account');
  assert.equal(await retry.isVisible(),true);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'retry-access');
  assert.equal(mutations.length,3,'Retry access never performs a purchase or activation write');
  assert.deepEqual(await db.prepare('SELECT studio_id,generation,token_digest FROM photo_owner_activations').first(),before);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(egress,[]);assert.deepEqual(failures,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
