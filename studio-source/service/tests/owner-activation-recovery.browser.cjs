// Functional owner recovery using a disposable studio, test identity adapter and native D1.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('node:test');
const { Miniflare, convertV4MiniflareOptions } = require('miniflare');
const { chromium } = require('playwright');

test('owner checks Desk with the keyboard after a committed activation reply is lost', { timeout:60_000 }, async () => {
  const svc=path.resolve(__dirname,'..');
  const operator='fixture-verified-fulfilment', owner='fixture-verified-owner';
  const name='Fictional owner recovery', purchase='fixture-verified-purchase-recovery';
  const requests=[], outside=[], pageErrors=[];
  const worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{
    name:'owner-recovery',compatibilityDate:'2026-12-10',
    modules:await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs']
      .map(async p=>({type:'ESModule',path:p,contents:await fs.readFile(path.join(svc,p),'utf8')}))),
    d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{AUTH_ORIGIN:'https://identity.fixture.invalid'},
    serviceBindings:{IDENTITY(request){
      assert.equal(new URL(request.url).pathname,'/api/auth/get-session');
      const subject={'fixture-auth=operator':operator,'fixture-auth=owner':owner}[request.headers.get('cookie')];
      if(!subject)return Response.json(null,{status:401});
      return Response.json({user:{id:subject,emailVerified:true},
        session:{userId:subject,expiresAt:new Date(Date.now()+600000).toISOString()}});
    }},outboundService:'deny-egress',
  },{
    name:'deny-egress',compatibilityDate:'2026-12-10',modules:true,
    script:'export default {fetch(r,env){return env.RECORD.fetch(r)}}',
    serviceBindings:{RECORD(r){outside.push(new URL(r.url).origin);return new Response(null,{status:502});}},
  }]}));
  let browser;
  try {
    const origin=(await worker.ready).origin, db=await worker.getD1Database('DB','owner-recovery');
    for(const file of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql']){
      const sql=await fs.readFile(path.join(svc,'migrations',file),'utf8');
      await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/)
        .map(l=>l.trim()).filter(Boolean).map(l=>db.prepare(l)));
    }
    await db.batch([
      db.prepare('INSERT INTO photo_team_operators VALUES(?,1)').bind(operator),
      db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(purchase,owner),
    ]);
    async function teamPOST(endpoint,body){
      const response=await worker.dispatchFetch(origin+endpoint,{method:'POST',headers:{Origin:origin,
        cookie:'fixture-auth=operator','Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(response.status,201,endpoint);
      return response.json();
    }
    const studio=await teamPOST('/api/team/studios',{name,purchaseReference:purchase,ownerSubject:owner});
    const issued=await teamPOST('/api/team/studios/'+studio.id+'/activation',{expectedGeneration:0});
    browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,
      args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
    const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
    await ctx.addCookies([{name:'fixture-auth',value:'owner',url:origin,httpOnly:true}]);
    await ctx.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin){outside.push(url.origin);return route.abort();}
      return route.continue();
    });
    const page=await ctx.newPage();
    page.on('pageerror',error=>pageErrors.push(error.name));
    page.on('request',r=>requests.push([r.method(),new URL(r.url()).pathname]));
    let committed;
    await page.route(origin+'/api/studio-activation/consume',async route=>{
      const upstream=await route.fetch();
      committed=upstream.status();
      await upstream.dispose(); // Discard the successful reply, not the completed action.
      await route.abort('failed');
    },{times:1});

    await page.goto(origin+issued.activationPath);
    assert.equal(Boolean(new URL(page.url()).hash),false);
    const activate=page.getByRole('button',{name:'Activate my studio'});
    await activate.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Connection interrupted.'));
    assert.equal(committed,200);
    assert.equal(await page.locator('#status').textContent().then(s=>s.includes('Your Photo Studio is active')),false);
    assert.match(await page.locator('#status').textContent(),/studio desk/i);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'desk',
      'After an uncertain result, the keyboard should be at the safe next step');

    await page.keyboard.press('Enter');
    await page.waitForURL(origin+'/desk/');
    await page.waitForFunction(id=>!document.getElementById('workspace').hidden
      && document.getElementById('studio').value===id,studio.id);
    assert.equal(await page.getByRole('heading',{name:'Gallery delivery'}).isVisible(),true);
    assert.equal(await page.getByRole('link',{name:'Manage studio owner activation'}).isVisible(),false);
    assert.deepEqual(requests.filter(([method])=>method!=='GET'),[['POST','/api/studio-activation/consume']]);
    const members=(await db.prepare('SELECT studio_id,subject,active FROM photo_studio_memberships').all()).results;
    assert.deepEqual(members,[{studio_id:studio.id,subject:owner,active:1}]);
    const audit=(await db.prepare('SELECT generation,kind,actor FROM photo_owner_activation_events WHERE studio_id=? ORDER BY kind DESC')
      .bind(studio.id).all()).results;
    assert.deepEqual(audit,[{generation:1,kind:'issued',actor:operator},{generation:1,kind:'consumed',actor:owner}]);
    assert.equal(await db.prepare('SELECT token_digest IS NULL FROM photo_owner_activations WHERE studio_id=?')
      .bind(studio.id).first('token_digest IS NULL'),1);
    assert.deepEqual(outside,[]);
    assert.deepEqual(pageErrors,[]);
  } finally {
    await browser?.close();
    await worker.dispose();
  }
});
