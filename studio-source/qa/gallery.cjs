const {assert,png,digest,csv,dl,noOverflow}=require('./lib.cjs');
module.exports=async function gallery(t){const {page:p,record,art}=t, btn=n=>p.getByRole('button',{name:n,exact:true}), main=p.locator('.pg-shell'), photos=[], ceremonies=['Mehendi','Archana','Reception'], chosen=new Set;
 await t.gotoArea('Gallery');await main.waitFor();assert.equal(await main.locator('.pg-tally b').innerText(),'00');
 for(const [i,g] of ceremonies.entries()){
  let files=[];for(let j=0;j<(i===2?28:26);j++){const name=j===0?'SHARED_FRAME.png':i===1&&j===1?'Frame, "a".png':g+'_'+String(j).padStart(2,'0')+'.png',buffer=png(i*28+j+1);files.push({name,mimeType:'image/png',buffer});photos.push({name,ceremony:g,sha256:digest(buffer)})}
  await p.getByLabel('Import ceremony').fill(g);await p.getByLabel('Choose proof photos').setInputFiles(files);
  const total=photos.length;await p.waitForFunction(n=>Number(document.querySelector('.pg-tally b')?.textContent)===n,total,{timeout:60000});
 }
 record('Imported 80 generated PNGs in three ceremonies from the browser, no real photos',80);
 await p.getByLabel('Filter by ceremony').selectOption('Reception');assert.match(await main.locator('.pg-pages').innerText(),/Page 1 of 2/); await main.getByRole('button',{name:'Next',exact:true}).click();assert.equal(await main.locator('.pg-card').count(),4);
 record('Contact sheet paginates 28-event collection (24 then 4)',true);
 await btn('Family').click();await p.getByLabel('Filter by ceremony').selectOption('Mehendi');
 async function choose(f,role){const card=main.locator('.pg-card').filter({has:p.getByText(f.name,{exact:true})}), b=card.locator('[data-pick]');const id=await b.getAttribute('data-pick');await b.click();await p.waitForFunction(id=>document.querySelector('[data-pick="'+id+'"]')?.getAttribute('aria-pressed')==='true',id);f.id=id;return id}
 const declined=photos.find(x=>x.name==='Mehendi_05.png');await choose(declined,'family');await choose(photos[0],'family');
 await btn('Couple').click();assert.match(await main.locator('.pg-numbers').innerText(),/0 couple picks/);
 const expected=[];
 for(const [i,g] of ceremonies.entries()){await p.getByLabel('Filter by ceremony').selectOption(g);const batch=photos.filter(x=>x.ceremony===g);for(let j=0;j<(i===2?2:3);j++){chosen.add(await choose(batch[j],'couple'));expected.push(batch[j])}}
 assert.equal(chosen.size,8);assert(!chosen.has(declined.id));await p.reload();await t.gotoArea('Gallery');await main.waitFor();assert.match(await main.locator('.pg-numbers').innerText(),/2 family suggestions/);assert.match(await main.locator('.pg-numbers').innerText(),/8 couple picks/);
 await btn('Couple').click();await p.getByLabel('Filter by ceremony').selectOption('Archana');let replaced=expected.find(x=>x.name==='Archana_02.png');await main.locator('[data-pick="'+replaced.id+'"]').click();await p.waitForFunction(()=>document.querySelector('.pg-numbers')?.innerText.includes('7 couple picks'));chosen.delete(replaced.id);expected.splice(expected.indexOf(replaced),1);let extra=photos.find(x=>x.name==='Archana_07.png');chosen.add(await choose(extra,'couple'));expected.push(extra);
 record('Family suggestions and eight couple choices survive reload; couple replaced one without losing the others',{family:2,approved:8,replaced:replaced.name});
 await btn('Review and approve').click();await btn('Approve 8 proofs').click();await btn('Export v1 CSV').waitFor();
 const d=await dl(p,()=>btn('Export v1 CSV').click(),art), [head,...body]=csv(d.buffer.toString('utf8'));const rows=body.map(row=>Object.fromEntries(head.map((h,i)=>[h,row[i]])));
 assert.deepEqual(rows.map(r=>r.proof_id).sort(),[...chosen].sort());for(const f of expected){const r=rows.find(r=>r.proof_id===f.id);assert.equal(r.original_filename,f.name);assert.equal(r.ceremony,f.ceremony);assert.equal(r.source_sha256,f.sha256);assert.equal(r.revision,'1')}
 assert.equal(rows.filter(r=>r.original_filename==='SHARED_FRAME.png').length,3);assert.equal(new Set(rows.filter(r=>r.original_filename==='SHARED_FRAME.png').map(r=>r.source_sha256)).size,3);assert(!rows.some(r=>r.proof_id===declined.id));assert(!rows.some(r=>r.proof_id===replaced.id));
 record('Approved v1 CSV maps exact original fingerprints, opaque IDs, punctuation, three different files named SHARED_FRAME.png, rejects excluded family-only proof',{rows:rows.length,sha256:d.sha256,duplicateBasename:3});
 // Subsequent unapproved selection must not rewrite an earlier handoff.
 await p.getByLabel('Filter by ceremony').selectOption('Mehendi');await main.locator('[data-pick="'+expected[0].id+'"]').click();await p.waitForFunction(()=>document.querySelector('.pg-numbers')?.innerText.includes('7 couple picks'));const d2=await dl(p,()=>btn('Export v1 CSV').click(),art);assert.equal(d.sha256,d2.sha256);
 record('Frozen handoff remains byte-identical after a later change to couple working picks',d2.sha256);
 record('Phone contact sheet layout',await noOverflow(p,'phone gallery')); await p.screenshot({path:require('path').join(art,'gallery-390.png')});
 return {expected,declined,rows};
}
