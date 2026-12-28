// Ordinary operator session changes against a disposable local Workerd/D1.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {test}=require('node:test');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {chromium}=require('playwright');

const subject='fixture-team-operator',owner='fixture-verified-studio-owner',purchase='fixture-verified-purchase';
const label='Fixture Purchased Studio',name='fixture-team-access',svc=path.resolve(__dirname,'..');
test('Team Desk retains explicit activation and keeps issued links private across close and reopen',{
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
  ctx.on('request',r=>{if(r.method()==='POST')mutations.push(new URL(r.url()).pathname);});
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
  // Recover the existing synthetic session and exercise an ordinary lost
  // reply AFTER the actual one-use activation issue committed locally.
  await ctx.addCookies([{name:'fixture-team',value:'yes',url:origin}]);
  await retry.press('Enter');await awaitStatus('Enter the verified purchase details.');
  await input.fill(label);await page.getByLabel('Purchase reference').fill(purchase);
  await page.getByLabel('Verified owner account ID').fill(owner);
  const prepare=page.getByRole('button',{name:'Prepare purchased studio'});
  await prepare.click();await awaitStatus('Purchase checked.');
  const issueURL=origin+'/api/team/studios/'+before.studio_id+'/activation';
  let issuedStatus;
  await page.route(issueURL,async route=>{
   const upstream=await route.fetch();issuedStatus=upstream.status();
   await upstream.dispose(); // Do not retain or inspect the secret response.
   await route.abort('failed');
  },{times:1});
  const activation=()=>db.prepare('SELECT generation,token_digest IS NOT NULL AS has_link,used_at FROM photo_owner_activations WHERE studio_id=?')
   .bind(before.studio_id).first();
  const events=async()=>(await db.prepare('SELECT generation,kind FROM photo_owner_activation_events WHERE studio_id=? ORDER BY generation,kind')
   .bind(before.studio_id).all()).results;
  const writesBeforeLost=mutations.length;
  await page.getByRole('button',{name:'Issue 24-hour link'}).click();
  await awaitStatus('The result could not be confirmed.');
  assert.equal(issuedStatus,201);
  assert.deepEqual(await activation(),{generation:1,has_link:1,used_at:null});
  assert.deepEqual(await events(),[{generation:1,kind:'issued'}]);
  assert.equal(mutations.length,writesBeforeLost+1);
  assert.equal(await page.locator('#link').inputValue(),'');
  assert.equal(await page.locator('#action').isVisible(),false);
  assert.equal(await input.inputValue(),label,'the verified selection is still available for a manual status recovery');

  await prepare.click();await awaitStatus('Purchase checked.');
  assert.match(await page.locator('#summary').textContent(),/A link has already been issued/);
  assert.ok((await page.locator('#summary').textContent()).includes('Issuing a link does not activate the owner’s Studio access.'));
  const replace=page.getByRole('button',{name:'Replace previous link'});
  assert.equal(await replace.isDisabled(),true);
  assert.equal(await page.locator('#link').inputValue(),'','re-reading status cannot recover a raw activation link');
  assert.deepEqual(await events(),[{generation:1,kind:'issued'}]);
  assert.equal(mutations.length,writesBeforeLost+2);
  await page.getByRole('checkbox',{name:'I understand the previous link will stop working.'}).check();
  assert.equal(await replace.isEnabled(),true);
  await replace.click();await awaitStatus('Link ready.');
  assert.deepEqual(await activation(),{generation:2,has_link:1,used_at:null});
  assert.deepEqual(await events(),[{generation:1,kind:'issued'},{generation:2,kind:'issued'}]);
  assert.equal(mutations.length,writesBeforeLost+3);
  const activeMembers=await db.prepare('SELECT COUNT(*) AS n FROM photo_studio_memberships WHERE studio_id=?')
   .bind(before.studio_id).first('n');
  assert.equal(activeMembers,0,'issue/recovery never confers studio membership');
  // Close a real tab while the synthetic link is still visible, rather than
  // asking the test to hide it or reading the raw token. Cookies stay in the
  // same context, but the new Team Desk page has no copied form or link state.
  assert.equal(await page.getByRole('button',{name:'Hide link'}).isVisible(),true);
  assert.equal(await page.locator('#link').evaluate(input=>input.value.length>0),true);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  const timing=()=>db.prepare('SELECT generation,issued_at,expires_at FROM photo_owner_activations WHERE studio_id=?')
   .bind(before.studio_id).first();
  const originalTiming=await timing(),writesBeforeReopen=mutations.length;
  assert.equal(originalTiming.generation,2);
  assert.equal(originalTiming.expires_at-originalTiming.issued_at,86400);
  await page.close();
  assert.equal(page.isClosed(),true);

  async function reopenTeamDesk(){
   const reopened=await ctx.newPage();reopened.on('pageerror',e=>failures.push(e.message));
   await reopened.goto(origin+'/activate/team/');
   await reopened.waitForFunction(()=>document.getElementById('result').textContent==='Enter the verified purchase details.');
   assert.deepEqual(await reopened.locator('#prepare input').evaluateAll(fields=>fields.map(field=>field.value)),['','','']);
   assert.equal(await reopened.locator('#action').isVisible(),false);
   await noRawLink(reopened);
   return reopened;
  }
  async function noRawLink(view){
   assert.equal(await view.locator('#delivery').isVisible(),false);
   assert.equal(await view.locator('#link').evaluate(input=>input.value.length),0);
   assert.equal(/sa1_[a-f0-9]{64}/.test(await view.content()),false);
  }
  async function checkRecordedPurchase(view){
   await view.getByLabel('Studio name').fill(label);
   await view.getByLabel('Purchase reference').fill(purchase);
   await view.getByLabel('Verified owner account ID').fill(owner);
   await view.getByRole('button',{name:'Prepare purchased studio'}).click();
   await view.waitForFunction(()=>document.getElementById('result').textContent==='Purchase checked.');
   await noRawLink(view);
   assert.equal(await view.getByRole('button',{name:'Replace previous link'}).isDisabled(),true);
  }

  const reopened=await reopenTeamDesk();
  assert.equal(mutations.length,writesBeforeReopen);
  assert.deepEqual(await timing(),originalTiming);
  await checkRecordedPurchase(reopened);
  const expiryText=await reopened.evaluate(seconds=>new Date(seconds*1000).toLocaleString(),originalTiming.expires_at);
  assert.equal(await reopened.locator('#summary').textContent(),'A link has already been issued. Expires '+expiryText+'. Issuing a link does not activate the owner’s Studio access.');
  assert.equal(mutations.length,writesBeforeReopen+1); // One deliberate idempotent check.
  assert.deepEqual(await timing(),originalTiming);
  assert.deepEqual(await events(),[{generation:1,kind:'issued'},{generation:2,kind:'issued'}]);
  assert.equal(await reopened.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await reopened.close();

  // Advance only this disposable fixture's issue/expiry ages. This is a
  // closed-window metadata check, not a 24-hour wait or access policy change.
  const elapsed=await db.prepare(`UPDATE photo_owner_activations SET issued_at=unixepoch()-86401,
   expires_at=unixepoch()-1 WHERE studio_id=? AND generation=2
   RETURNING generation,issued_at,expires_at`).bind(before.studio_id).first();
  assert.equal(elapsed.expires_at-elapsed.issued_at,86400);
  const afterExpiry=await reopenTeamDesk();
  assert.equal(mutations.length,writesBeforeReopen+1);
  await checkRecordedPurchase(afterExpiry);
  assert.equal(await afterExpiry.locator('#summary').textContent(),'The previous link has expired.');
  assert.equal(mutations.length,writesBeforeReopen+2);
  assert.deepEqual(await timing(),elapsed);
  assert.deepEqual(await events(),[{generation:1,kind:'issued'},{generation:2,kind:'issued'}]);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM photo_studio_memberships WHERE studio_id=?')
   .bind(before.studio_id).first('n'),0);
  assert.deepEqual(egress,[]);assert.deepEqual(failures,[]);
 }finally{await browser?.close();await worker?.dispose();}
});
