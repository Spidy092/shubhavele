// Existing Desk UI and native Workerd/D1/R2; no real studio session or image.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {tmpdir}=require('node:os');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {chromium}=require('playwright');
const {digest,png}=require('../../qa/lib.cjs');
const owner='synthetic-existing-owner',workerName='encode-desk-test';
const date='2026-12-22T00:00:00.000Z';
const svc=path.resolve(__dirname,'..');

(async()=>{
 const dir=await fs.mkdtemp(path.join(tmpdir(),'synthetic-encode-'));
 let worker,browser;
 try{
  const modules=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs']
   .map(async name=>({type:'ESModule',path:name,contents:await fs.readFile(path.join(svc,name),'utf8')})));
  worker=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
   {name:workerName,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['PROOFS'],
    bindings:{AUTH_ORIGIN:'https://fixture-identity.invalid'},outboundService:'offline',
    serviceBindings:{IDENTITY(req){
     const signedIn=req.headers.get('cookie')==='fixture-owner=yes';
     return Response.json(signedIn?{user:{id:owner,emailVerified:true},session:{userId:owner,
      expiresAt:new Date(Date.now()+3600000).toISOString()}}:null);
    }}},
   {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'},
  ]}));
  const db=await worker.getD1Database('DB',workerName);
  async function apply(file){
   const sql=await fs.readFile(path.join(svc,'migrations',file),'utf8');
   await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  await apply('0001_photo_studio.sql');await apply('0002_private_review.sql');
  // A previously activated studio is a documented migration case. Seed only
  // disposable local state; onboarding is independently covered.
  await db.batch([
   db.prepare('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)').bind('studio','Fixture Studio','fixture-purchase',owner,'fixture-operator',date),
   db.prepare('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)').bind('studio',owner,'fixture-operator',date),
   db.prepare('INSERT INTO photo_clients VALUES(?,?,?,?)').bind('client','studio','Fictional Client',date),
   db.prepare('INSERT INTO photo_projects VALUES(?,?,?,?,?)').bind('project','studio','client','Fictional Project',date),
   db.prepare('INSERT INTO photo_galleries VALUES(?,?,?,?,?)').bind('gallery','studio','project','Fictional Gallery',date),
  ]);
  await apply('0003_owner_activation.sql');
  const origin=(await worker.ready).origin;
  browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const requests=[],egress=[],errors=[];
  async function context(width,signedIn){
   const c=await browser.newContext({viewport:{width,height:844}});
   if(signedIn)await c.addCookies([{name:'fixture-owner',value:'yes',url:origin}]);
   await c.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin||u.protocol==='blob:'||u.protocol==='data:')return route.continue();
    egress.push(u.origin);return route.abort();
   });
   const p=await c.newPage();p.on('pageerror',err=>errors.push(err.message));return p;
  }
  const desk=await context(393,true);
  desk.on('request',r=>{
   const pathname=new URL(r.url()).pathname;
   if(r.method()==='PUT'&&pathname.includes('/proofs/'))requests.push(pathname);
  });
  const first=png(3),second=png(6),files=[path.join(dir,'first.png'),path.join(dir,'second.png')];
  await fs.writeFile(files[0],first,{mode:0o600});await fs.writeFile(files[1],second,{mode:0o600});
  const rows=async()=> (await db.prepare('SELECT asset_id,storage_key FROM photo_proofs ORDER BY asset_id').all()).results;
  const countRevisions=async()=> (await db.prepare('SELECT COUNT(*) AS n FROM photo_gallery_revisions').first()).n;
  const ended=phrase=>desk.waitForFunction(q=>document.querySelector('#status').textContent.includes(q)&&
   !document.querySelector('#workspace').inert,phrase);
  await desk.goto(origin+'/desk/');
  await ended('Private studio connected.');
  await desk.locator('#files').setInputFiles([files[0]]);
  await desk.getByRole('button',{name:'Import proofs'}).click();await ended('1 proof ready; 1 added');
  const [previous]=await rows();
  assert.equal(previous.asset_id,'sha256:'+digest(first));
  const bucket=await worker.getR2Bucket('PROOFS',workerName);
  const saved=Buffer.from(await (await bucket.get(previous.storage_key)).arrayBuffer());
  await desk.locator('#role').selectOption('couple');
  await desk.getByRole('button',{name:'Create review pass'}).click();await ended('Pass created.');
  const reviewLink=await desk.locator('#out').inputValue();
  const recipient=await context(390,false);
  await recipient.goto(reviewLink);await recipient.locator('.proof img').waitFor();

  await desk.locator('#files').setInputFiles([files[1]]);
  await desk.evaluate(()=>{
   const nativeToBlob=HTMLCanvasElement.prototype.toBlob;
   HTMLCanvasElement.prototype.toBlob=function(callback){
    HTMLCanvasElement.prototype.toBlob=nativeToBlob;
    setTimeout(()=>callback(null),0);
   };
  });
  await desk.getByRole('button',{name:'Import proofs'}).click();await ended('1 file not imported');
  const issue=desk.getByRole('region',{name:'Files to check'});
  const advice=await issue.locator('li').textContent();
  assert.match(advice,/Could not create a PNG preview.*try importing the same file again/i);
  assert.doesNotMatch(advice,/resize/i);
  assert.equal(await desk.locator('#files').evaluate(input=>input.files.length),1);
  assert.equal(requests.length,1);
  assert.equal(await countRevisions(),1);assert.deepEqual(await rows(),[previous]);
  assert.deepEqual(Buffer.from(await (await bucket.get(previous.storage_key)).arrayBuffer()),saved);
  await recipient.goto(reviewLink);await recipient.locator('.proof img').waitFor();

  await desk.getByRole('button',{name:'Import proofs'}).click();await ended('1 proof ready; 1 added');
  assert.equal(await desk.locator('#files').evaluate(input=>input.files.length),0);
  assert.equal(await issue.isVisible(),false);
  assert.equal(requests.length,2);assert.equal(await countRevisions(),2);
  assert.deepEqual((await rows()).map(x=>x.asset_id),[previous.asset_id,'sha256:'+digest(second)].sort());
  assert.deepEqual(Buffer.from(await (await bucket.get(previous.storage_key)).arrayBuffer()),saved);
  assert.equal((await bucket.list()).objects.length,2);
  assert.deepEqual(await fs.readFile(files[0]),first);
  assert.deepEqual(await fs.readFile(files[1]),second);
  assert.deepEqual(egress,[]);assert.deepEqual(errors,[]);
  console.log('PASS: missing PNG output gives retry advice, writes nothing and preserves the private proof; explicit retry imports the unchanged selected file once.');
 }finally{await browser?.close();await worker?.dispose();await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(String(error.stack||error).replace(/ps1_[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1;});
