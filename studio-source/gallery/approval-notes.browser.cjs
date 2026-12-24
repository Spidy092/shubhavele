// CHROMIUM=/path/to/chromium node --test studio-source/gallery/approval-notes.browser.cjs
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),path=require('node:path'),os=require('node:os'),fs=require('node:fs/promises');
const {serve,png,dl,digest,noOverflow}=require('../qa/lib.cjs');

for(const width of [320,360,390,768,1440]) test(width+'px Gallery shows the exact retouching note before approval and rejects a note that changed in another tab',{timeout:90000},async()=>{
 const {server,url}=await serve(path.resolve(__dirname,'..'));
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'gallery-approval-notes-')),outgoing=[],errors=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  {
   const ctx=await browser.newContext({viewport:{width,height:820},acceptDownloads:true});
   try{
    ctx.setDefaultTimeout(7000);
    ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    await ctx.route('**/*',r=>{const u=r.request().url();if(u.startsWith(url+'/'))return r.continue();outgoing.push(u);return r.abort()});
    const page=await ctx.newPage(),btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
    const openReview=()=>btn(page,'Review and approve').click();
    const getJSON=async(version,tag)=>dl(page,()=>btn(page,'Export v'+version+' JSON').click(),path.join(tmp,String(width),tag));
    const writeNote=async(p,note)=>{
     await p.getByRole('button',{name:/^Inspect fern\.png/}).click();
     const dialog=p.getByRole('dialog');
     await dialog.getByLabel('Couple’s note for fern.png').fill(note);
     await btn(dialog,'Save note').click();
     await dialog.getByText(/Note saved/).waitFor();
     await btn(dialog,'Close').click();
    };
    await page.goto(url+'/web/#projects');await btn(page,'New project').click();
    await page.getByRole('dialog').getByLabel('Project title',{exact:true}).fill('Fictional retouching review');
    await btn(page,'Create project').click();await page.getByRole('link',{name:'Gallery',exact:true}).click();
    const files=['fern.png','orchid.png'].map((name,i)=>({name,mimeType:'image/png',buffer:png(i+3)}));
    await page.getByLabel('Import ceremony').fill('Fictional ceremony');await page.getByLabel('Choose proof photos').setInputFiles(files);
    await page.locator('[data-gallery-status]').filter({hasText:/Imported 2 proofs/}).waitFor();await btn(page,'Couple').click();
    const pick=page.getByRole('button',{name:/^Select fern\.png/}),id=await pick.getAttribute('data-pick');await pick.click();
    const original='Leave the blue flower in the crop.',newNote='Keep both flowers <and> the ribbon: '+('portrait').repeat(24);
    await writeNote(page,original);await openReview();
    const dialog=page.getByRole('dialog',{name:'Approve the final list?'}),row=dialog.getByRole('listitem');
    assert.equal(await row.count(),1);assert.match(await row.textContent(),/fern\.png/);
    assert.ok((await row.textContent()).includes(original),'The signer must see the saved retouching note on the exact photo they approve.');
    const second=await ctx.newPage();await second.goto(url+'/web/#gallery');await btn(second,'Couple').click();await writeNote(second,newNote);
    // The open confirmation must not change underneath the signer.
    assert.ok((await row.textContent()).includes(original));assert.ok(!(await row.textContent()).includes(newNote));
    await btn(dialog,'Approve 1 proof').click();
    await page.locator('[data-gallery-status]').filter({hasText:/No new approval was saved/}).waitFor();
    assert.equal(await btn(page,'Export v1 JSON').count(),0);
    await openReview();assert.ok((await row.textContent()).includes(newNote));
    assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Long notes remain inside the dialog');
    await noOverflow(page,'updated approval list '+width);
    await btn(dialog,'Approve 1 proof').click();await page.locator('[data-gallery-status]').filter({hasText:/Approved revision 1/}).waitFor();
    const first=await getJSON(1,'before'),frozen=JSON.parse(first.buffer);
    assert.deepEqual(frozen.rows.map(r=>[r.proof_id,r.source_sha256,r.couple_note]),[[id,digest(files[0].buffer),newNote]]);
    // Removing the note creates a revision, not a rewrite of the prior download.
    await writeNote(page,'');await openReview();assert.ok(!(await row.textContent()).includes(newNote));
    await btn(dialog,'Approve 1 proof').click();await page.locator('[data-gallery-status]').filter({hasText:/Approved revision 2/}).waitFor();
    assert.equal((await getJSON(1,'after')).sha256,first.sha256);
    assert.equal(JSON.parse((await getJSON(2,'after')).buffer).rows[0].couple_note,'');
   }finally{await ctx.close()}
  }
  assert.deepEqual(outgoing,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(tmp,{recursive:true,force:true})}
});
