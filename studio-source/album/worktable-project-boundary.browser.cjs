// Two fictional clients, two local albums, and two legitimately downloaded replies with the same name.
// Run: CHROMIUM=/path/to/chromium node --test studio-source/album/worktable-project-boundary.browser.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {chromium}=require('playwright');
const {dl,digest,noOverflow,png,serve}=require('../qa/lib.cjs');

test('Worktable proof media and offline replies stay with the exact client project',{timeout:90000},async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-project-proof-boundary-'));
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const options={executablePath:process.env.CHROMIUM||chromium.executablePath(),
  args:['--no-sandbox','--disable-dev-shm-usage']};
 const errors=[],outgoing=[];
 let worktable,reader;
 try{
  async function watch(ctx){
   await ctx.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'/')||u.startsWith('file:'))return r.continue();
    outgoing.push(u);return r.abort();
   });
  }
  async function openWorktable(route){
   worktable=await chromium.launchPersistentContext(path.join(tmp,'profile'),{
    ...options,viewport:{width:390,height:820},acceptDownloads:true
   });
   await watch(worktable);
   const page=worktable.pages()[0]||await worktable.newPage();
   page.on('pageerror',err=>errors.push(err.message));
   await page.goto(url+'/web/#'+route);
   return page;
  }
  const nav=(p,name)=>p.getByRole('link',{name,exact:true});
  const dialogue=p=>p.getByRole('dialog');
  const picker=p=>p.getByRole('combobox',{name:'Switch project'});
  const act=(p,id)=>p.locator('[data-act="'+id+'"]').first();
  const field=(p,id)=>p.locator('[data-input="'+id+'"]');
  const proofReady=p=>p.waitForFunction(()=>document.querySelector('[data-act=print]')?.disabled===false);
  const status=(p,hasText)=>p.locator('.al-status').filter({hasText});
  const reviewNote=(p,hasText)=>p.locator('.al-feed li').filter({hasText});
  const saved=p=>p.evaluate(()=>Object.entries(localStorage)
   .filter(([k])=>k.endsWith(':album.v1')).sort(([a],[b])=>a.localeCompare(b)));
  const arch=(rows,p)=>JSON.parse(rows.find(([key])=>key.endsWith(':p:'+p.id+':album.v1'))[1]);
  const sameName='same-frame.png';
  const fixtures=[
   {client:'Fictional Client Cedar',title:'Fictional Cedar Album',tag:'cedar',source:png(1),note:'Keep the Cedar margin.'},
   {client:'Fictional Client Jacaranda',title:'Fictional Jacaranda Album',tag:'jacaranda',source:png(7),note:'Confirm the Jacaranda framing.'}
  ];
  const editor=await openWorktable('projects');
  await nav(editor,'Clients').click();
  for(const p of fixtures){
   await editor.getByRole('button',{name:'New client',exact:true}).click();
   await dialogue(editor).getByLabel('Client name',{exact:true}).fill(p.client);
   await dialogue(editor).getByRole('button',{name:'Create client',exact:true}).click();
   await editor.getByRole('heading',{name:p.client,exact:true}).waitFor();
  }
  for(const p of fixtures){
   await nav(editor,'Projects').click();
   await editor.getByRole('button',{name:'New project',exact:true}).click();
   await dialogue(editor).getByLabel('Project title',{exact:true}).fill(p.title);
   await dialogue(editor).locator('select[name=clientId]').selectOption({label:p.client});
   await dialogue(editor).getByRole('button',{name:'Create project',exact:true}).click();
   await editor.getByRole('heading',{name:p.title,exact:true}).waitFor();
   p.id=await picker(editor).inputValue();

   await nav(editor,'Gallery').click();
   await editor.getByLabel('Import ceremony').fill(p.tag+' fictional ceremony');
   await editor.getByLabel('Choose proof photos').setInputFiles({name:sameName,mimeType:'image/png',buffer:p.source});
   const card=editor.locator('.pg-card').filter({hasText:sameName});
   await card.waitFor();
   p.derivative=await card.locator('img').getAttribute('src');
   assert.match(p.derivative,/^data:image\/jpeg;base64,/);
   await editor.getByRole('button',{name:'Couple',exact:true}).click();
   p.photoId=await card.locator('[data-pick]').getAttribute('data-pick');
   await card.locator('[data-pick]').click();
   await editor.getByRole('button',{name:'Review and approve',exact:true}).click();
   await editor.getByRole('button',{name:'Approve 1 proof',exact:true}).click();
   const gallery=await dl(editor,()=>editor.getByRole('button',{name:'Export v1 JSON',exact:true}).click(),path.join(tmp,p.tag));
   const manifest=JSON.parse(gallery.buffer);
   assert.equal(manifest.revision,1);assert.equal(manifest.rows.length,1);
   assert.equal(manifest.rows[0].proof_id,p.photoId);
   assert.equal(manifest.rows[0].original_filename,sameName);
   assert.equal(manifest.rows[0].source_sha256,digest(p.source));

   await nav(editor,'Album').click();
   await field(editor,'photo').locator('option[value="'+p.photoId+'"]').waitFor({state:'attached'});
   assert.deepEqual(await field(editor,'photo').locator('option').evaluateAll(items=>items.map(x=>x.value).filter(Boolean)),[p.photoId]);
   await field(editor,'photo').selectOption(p.photoId);
   await field(editor,'side').selectOption('right');
   await field(editor,'photo').selectOption(p.photoId);
   await act(editor,'freeze').click();await proofReady(editor);
   await editor.getByText(/approved source selection · Gallery v1 · 0\/1 spreads approved/).waitFor();
   p.html=await dl(editor,()=>act(editor,'portable').click(),path.join(tmp,p.tag));
   p.pdf=await dl(editor,()=>act(editor,'print').click(),path.join(tmp,p.tag));
   assert.equal(p.html.name,'album-review-r1.html');assert.equal(p.pdf.name,'album-proof-r1.pdf');
   const proof=arch(await saved(editor),p).proofs[0];
   p.frozen=await editor.evaluate(async ({projectId,proofId,photoId})=>{
    const request=indexedDB.open('shubhavele.album.proof.media.1',1);
    const db=await new Promise((ok,bad)=>{request.onsuccess=()=>ok(request.result);request.onerror=()=>bad(request.error)});
    try{
     const item=db.transaction('proof','readonly').objectStore('proof').get([projectId,proofId,photoId]);
     const blob=await new Promise((ok,bad)=>{item.onsuccess=()=>ok(item.result);item.onerror=()=>bad(item.error)});
     return await new Promise((ok,bad)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>bad(r.error);r.readAsDataURL(blob)});
    }finally{db.close()}
   },{projectId:p.id,proofId:proof.id,photoId:p.photoId});
   assert.ok(p.html.buffer.toString('utf8').includes(p.frozen));
   assert.ok(!p.html.buffer.toString('utf8').includes(sameName),'the offline client file does not contain the photographer’s original filename');
  }

  const [a,b]=fixtures;
  assert.notEqual(a.id,b.id);assert.notEqual(a.photoId,b.photoId);assert.notEqual(a.derivative,b.derivative);
  assert.notEqual(a.frozen,b.frozen);assert.notEqual(a.pdf.sha256,b.pdf.sha256);
  assert.ok(!a.html.buffer.toString('utf8').includes(b.frozen));
  assert.ok(!b.html.buffer.toString('utf8').includes(a.frozen));
  // The proof encoder re-compresses the gallery derivative. Compare stable
  // interior pixel samples to detect source mix-ups without assuming equal bytes.
  const sample=src=>editor.evaluate(async url=>{
   const im=new Image();im.src=url;await im.decode();
   const canvas=document.createElement('canvas');canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;
   const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0);
   return [[16,16],[27,25],[70,43]].flatMap(([x,y])=>[...ctx.getImageData(x,y,1,1).data].slice(0,3));
  },src);
  const distance=(x,y)=>x.reduce((sum,v,i)=>sum+Math.abs(v-y[i]),0);
  for(const [p,other] of [[a,b],[b,a]]){
   const [original,own,foreign]=await Promise.all([
    sample('data:image/png;base64,'+p.source.toString('base64')),sample(p.frozen),sample(other.frozen)
   ]);
   assert.ok(distance(original,own)<distance(original,foreign)&&distance(original,foreign)>100);
  }
  const before=await saved(editor);
  assert.notEqual(arch(before,a).proofs[0].id,arch(before,b).proofs[0].id);
  await noOverflow(editor,'local same-numbered proof handoff');
  console.log('Both albums use their own original digest and frozen media despite identical photo and output names.');

  // Receive both authentic responses in an offline reader. There is no upload
  // to a service and no doctored approval, and both filenames are identical.
  reader=await chromium.launch(options);
  const offline=await reader.newContext({offline:true,viewport:{width:320,height:740},acceptDownloads:true});
  await watch(offline);
  const recipient=await offline.newPage();recipient.on('pageerror',err=>errors.push(err.message));
  for(const [p,decision] of [[a,'changes'],[b,'approved']]){
   if(process.env.STUDIO_OFFLINE_HTML==='memory') await recipient.setContent(await fs.readFile(p.html.path,'utf8'));
   else await recipient.goto(pathToFileURL(p.html.path).href);
   assert.equal(await recipient.locator('article[data-page]').count(),1);
   assert.ok((await recipient.locator('article img').first().getAttribute('src'))===p.frozen);
   await recipient.locator('article select').selectOption(decision);
   await recipient.locator('article textarea').fill(p.note);
   await recipient.getByLabel('Your name',{exact:true}).fill('Fictional '+p.tag+' reviewer');
   assert.equal(await recipient.locator('form').evaluate(form=>form.checkValidity()),true);
   p.reply=await dl(recipient,()=>recipient.getByRole('button',{name:'Download my review'}).click(),path.join(tmp,p.tag));
   assert.equal(p.reply.name,'album-review-r1.json');
   assert.equal(JSON.parse(p.reply.buffer).revision,arch(before,p).proofs[0].id);
  }
  await reader.close();reader=null;

  assert.equal(await picker(editor).inputValue(),b.id);
  await pageSet(editor,a.reply.path);
  await status(editor,/This is not a response to this proof revision/).waitFor();
  assert.deepEqual(await saved(editor),before,'the other client’s genuine response does not change either saved archive');
  const pdfAfter=await dl(editor,()=>act(editor,'print').click(),path.join(tmp,'wrong-reply-readback'));
  assert.equal(pdfAfter.sha256,b.pdf.sha256);
  console.log('The wrong downloaded reply is rejected with both archives and the other album’s PDF unchanged.');

  await pageSet(editor,b.reply.path);
  await status(editor,/Imported offline decisions; reviewer identity is not verified/).waitFor();
  await editor.getByText(/1\/1 spreads approved/).waitFor();
  await reviewNote(editor,b.note).waitFor();
  assert.equal(await reviewNote(editor,a.note).count(),0);

  await picker(editor).selectOption(a.id);
  await act(editor,'proofs').click();await proofReady(editor);
  await pageSet(editor,a.reply.path);
  await status(editor,/Imported offline decisions; reviewer identity is not verified/).waitFor();
  await reviewNote(editor,a.note).waitFor();
  assert.equal(await reviewNote(editor,b.note).count(),0);
  await worktable.close();worktable=null;

  const reopened=await openWorktable('album');
  assert.equal(await picker(reopened).inputValue(),a.id);
  await act(reopened,'proofs').click();await proofReady(reopened);
  await reviewNote(reopened,a.note).waitFor();
  await reopened.locator('.al-proof-index').getByText(/1 spread needs changes/).waitFor();
  await picker(reopened).selectOption(b.id);
  await act(reopened,'proofs').click();await proofReady(reopened);
  await reviewNote(reopened,b.note).waitFor();
  await reopened.getByText(/1\/1 spreads approved/).waitFor();
  assert.equal(await reviewNote(reopened,a.note).count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  console.log('Both correct replies were imported and stayed in their own project after a full browser restart.');
 }finally{
  try{if(worktable)await worktable.close();if(reader)await reader.close();}
  finally{await new Promise(ok=>{server.close(ok);server.closeAllConnections()});await fs.rm(tmp,{recursive:true,force:true});}
 }
});

async function pageSet(page,file){await page.locator('[data-import]').setInputFiles(file);}
