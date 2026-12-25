const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const AxeBuilder=require('@axe-core/playwright').default;
const {once}=require('node:events');

async function applySql(db,p){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(p,'utf8')).split(/\r?\n/)){
  const l=line.trim();if(!l||l.startsWith('--'))continue;
  buf+=line+'\n';if(/^CREATE TRIGGER\b/i.test(l))trigger=true;
  if(l.endsWith(';')&&(!trigger||/\bEND;$/i.test(l))){await db.prepare(buf).run();buf='';trigger=false;}
 }
 assert.equal(buf,'');
}
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const v1='1'.repeat(64),v2='2'.repeat(64);
const studio={studioId:'studio-fixture',projectId:'project-fixture',designatedCustomerId:'customer-fixture',actorId:'staff-fixture'};
const customer={actorId:studio.designatedCustomerId};
/* This loopback-only fixture mounts the otherwise unmounted fragment and calls
   the real handover module/D1. Not a real Customer or Studio app route, grant,
   auth system, proof renderer, publication flow or support case. */
test('D13 local connected review panel: real native state, keyboard and responsive widths',async t=>{
 const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');
 const api=await import('../workers/application/handover-approval.mjs');
 const ui=await import('../workers/application/handover-review-view.mjs');
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'handover-browser',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','handover-browser');
 await applySql(db,'workers/application/optional-migrations/handover-approval/0001.sql');
 let clock=1766600000000;
 const submitted=await api.submitDeliverableRevision(db,{...studio,contentDigest:v1,note:'Studio internal preparation note'},++clock);
 assert.equal(submitted.ok,true);
 const context=audience=>({deliverableId:submitted.id,studioId:studio.studioId,projectId:studio.projectId,
  designatedCustomerId:studio.designatedCustomerId,actorId:audience==='studio'?studio.actorId:customer.actorId,audience,
  invitationLabel:'Asha and Dev Fictional Celebration · ಕನ್ನಡ ವಿವಾಹ · हिन्दी समारोह',
  reviewerLabel:'Asha Fictional Reviewer With a Long Family Name · ಆಶಾ · आशा'});
 const routes={approve:'/fixture/customer/approve',requestChanges:'/fixture/customer/changes',
  revise:'/fixture/studio/prepare',recordDelivery:'/fixture/studio/deliver',support:'/fixture/support'};
 let currentContextAvailable=true;
 const pageHtml=(body)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local invitation review fixture</title><style>body{margin:0;padding:12px;color:#243730;background:#fff}main{max-width:70rem;margin:auto}h1{font:1.25rem/1.3 system-ui,sans-serif}'+ui.handoverReviewStyles+'</style></head><body><main><h1>Local invitation handover fixture</h1>'+body+'</main></body></html>';
 const send=(res,code,body)=>{res.writeHead(code,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(pageHtml(body));};
 const redirect=(res,url)=>{res.writeHead(303,{location:url,'cache-control':'no-store'});res.end();};
 async function show(res,audience,code=200,error=null,correctionValue=''){
   const viewer=await ui.readHandoverReview(db,currentContextAvailable?context(audience):null);
   send(res,code,ui.renderHandoverReviewPanel(viewer,{routes,error,correctionValue}));
 }
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),p=u.pathname;
   if(req.method==='GET'){
    if(p==='/fixture/customer')return await show(res,'customer');
    if(p==='/fixture/studio')return await show(res,'studio');
    if(p==='/fixture/support')return send(res,200,'<h2>Local support handoff fixture</h2><p>No real case submitted.</p>');
    if(p==='/fixture/studio/prepare'){
      const current=await ui.readHandoverReview(db,context('studio'));
      if(!current.actions?.revise)return redirect(res,'/fixture/studio');
      return send(res,200,'<section class="handover-review"><h2>Prepare revised fictional candidate</h2><p>Fixture only: the revised candidate content is already prepared as version '+e(current.version+1)+'.</p><form action="/fixture/studio/revise" method="post"><input type="hidden" name="expectedVersion" value="'+e(current.version)+'"><input type="hidden" name="expectedDigest" value="'+e(current.digest)+'"><button type="submit">Submit revised invitation for review</button></form></section>');
    }
   }
   if(req.method==='POST'){
    let body='';for await(const x of req){body+=x;if(body.length>10000)break;}
    const params=new URLSearchParams(body),pins={deliverableId:submitted.id,expectedVersion:Number(params.get('expectedVersion')),expectedDigest:params.get('expectedDigest')};
    let result,audience,reason='';
    if(p==='/fixture/customer/changes'){
      audience='customer';reason=params.get('note')??'';
      result=await api.requestCustomerChanges(db,{...customer,...pins,note:reason===''?null:reason},++clock);
    }else if(p==='/fixture/customer/approve'){
      audience='customer';result=await api.recordCustomerApproval(db,{...customer,...pins},++clock);
    }else if(p==='/fixture/studio/revise'){
      audience='studio';result=await api.submitStudioReviewResponse(db,{...studio,...pins,contentDigest:v2,note:'Studio-only revised candidate evidence'},++clock);
    }else if(p==='/fixture/studio/deliver'){
      audience='studio';result=await api.deliverApprovedWork(db,{...studio,...pins},++clock);
    }
    if(result)return result.ok?redirect(res,'/fixture/'+audience):await show(res,audience,result.status,result.error,reason);
   }
   send(res,404,'<h2>Fixture page not found</h2>');
  }catch(err){console.error(err);send(res,500,'<h2>Fixture unavailable</h2>');}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox']});
 t.after(()=>browser.close());
 const browserContext=await browser.newContext({viewport:{width:390,height:840},reducedMotion:'reduce'});
 const page=await browserContext.newPage();page.setDefaultTimeout(15000);
 const shots=process.env.HANDOVER_SCREENSHOT_DIR;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const capture=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png'),fullPage:true});};
 const status=()=>page.getByRole('status').innerText();
 await page.goto(origin+'/fixture/customer');
 assert.match(await status(),/Awaiting customer review/);
 assert.equal(await page.getByText('Studio internal preparation note',{exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Approve version 1'}).count(),1);
 for(const width of [320,360,390,768,1440]){
   await page.setViewportSize({width,height:840});
   const geometry=await page.evaluate(()=>{
    const b=document.querySelector('button');
    return {viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,button:b.getBoundingClientRect().height};
   });
   assert.ok(geometry.scroll<=geometry.viewport,'no horizontal overflow at '+width);
   assert.ok(geometry.button>=44,'primary touch target at '+width);
   await page.getByRole('button',{name:'Approve version 1'}).focus();
   assert.ok(await page.getByRole('button',{name:'Approve version 1'}).evaluate(b=>parseFloat(getComputedStyle(b).outlineWidth)>=3));
   await capture('initial-'+width);
 }
 await page.setViewportSize({width:390,height:840});
 const a11y=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
 assert.deepEqual(a11y.violations.map(v=>v.id),[]);

 const reason=page.getByLabel('What should the Studio change? (optional)');
 await reason.fill('   ');
 await page.getByRole('button',{name:'Request changes'}).click();
 assert.equal(await reason.getAttribute('aria-invalid'),'true');
 assert.equal(await reason.inputValue(),'   ');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'handover-review-reason');
 assert.match(await page.getByText('Enter a correction reason or leave it empty. Spaces alone are not a reason.').textContent(),/Spaces alone/);
 await capture('invalid-reason-390');
 const correction='Please adjust the event date · ಕನ್ನಡ · हिन्दी';
 await reason.fill(correction);
 await page.keyboard.press('Tab');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Request changes');
 await page.keyboard.press('Enter');
 await page.waitForURL('**/fixture/customer');
 assert.match(await status(),/Changes requested/);
 assert.equal(await page.getByText(correction,{exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Request changes'}).count(),0);
 await capture('changes-requested-390');

 await page.goto(origin+'/fixture/studio');
 assert.match(await status(),/Changes requested/);
 assert.equal(await page.getByText('Studio internal preparation note',{exact:true}).count(),1);
 assert.equal(await page.getByText(correction,{exact:true}).count(),1);
 await page.getByRole('link',{name:'Prepare revised invitation'}).click();
 await page.getByRole('button',{name:'Submit revised invitation for review'}).click();
 await page.waitForURL('**/fixture/studio');
 assert.match(await status(),/Awaiting customer review/);
 await page.goto(origin+'/fixture/customer');
 assert.equal(await page.getByRole('button',{name:'Approve version 2'}).count(),1);
 assert.equal(await page.getByText(correction,{exact:true}).count(),1);
 assert.equal(await page.getByText('Studio-only revised candidate evidence',{exact:true}).count(),0);
 await capture('revised-review-390');
 await page.getByRole('button',{name:'Approve version 2'}).click();
 assert.match(await status(),/Current version approved/);
 assert.equal(await page.getByRole('button',{name:'Approve version 2'}).count(),0);

 await page.goto(origin+'/fixture/studio');
 await page.getByRole('button',{name:'Record handover of version 2'}).click();
 assert.match(await status(),/Handover recorded/);
 await page.goto(origin+'/fixture/customer');
 assert.match(await status(),/Handover recorded/);
 assert.equal(await page.getByText('Customer approved version 2',{exact:true}).count(),1);
 assert.equal(await page.getByText('Studio recorded handover of version 2',{exact:true}).count(),1);
 assert.equal(await page.getByRole('button').count(),0);
 await capture('handover-recorded-390');
 await page.getByRole('link',{name:'Request additional changes or help'}).click();
 assert.equal(await page.getByText('No real case submitted.').count(),1);

 // Missing current resolved context is a UI state, not a tested real revocation.
 currentContextAvailable=false;
 await page.goto(origin+'/fixture/customer');
 assert.equal(await page.getByRole('heading',{name:'Review unavailable'}).count(),1);
 assert.equal(await page.getByText('Asha Fictional Reviewer With a Long Family Name',{exact:false}).count(),0);
 assert.equal(await page.getByRole('button').count(),0);
});
