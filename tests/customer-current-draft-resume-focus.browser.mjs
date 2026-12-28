import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Scoped same-current-draft resume keyboard regression. Actual compiled /app/ bytes over HTTP,
// fictional read-only DTOs (not actual identity, auth, data, or Worker).
const id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-lab-owner',email:'lab@example.invalid',emailVerified:true};
const record={id,version:3,draft:{templateId:'naadu',title:'Fictional family celebration',celebrants:'Fictional family',description:'Please join us.',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[]}};
const api='/api/invitations/'+id;
const records=[record,...Array.from({length:5},(_,i)=>({...record,id:(i+2).toString().repeat(8)+'-2222-4222-8222-222222222222',draft:{...record.draft,title:'Fictional saved celebration '+(i+2)}}))];
const profiles=[
 {name:'mobile320-native32',viewport:{width:320,height:844},font:32},
 {name:'mobile390-native32',viewport:{width:390,height:844},font:32},
 {name:'desktop1440',viewport:{width:1440,height:900},font:16},
];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
assert.ok(process.env.CUSTOMER_RESUME_DIST,'Exact current compiled fixture required');
const dist=resolve(process.env.CUSTOMER_RESUME_DIST);
const blobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const dto=new Map([
 ['/api/auth/capabilities',[200,{password:true,google:false}]],
 ['/api/auth/get-session',[200,{user:owner}]],
 ['/api/auth/operator-capabilities',[404,{}]],
 ['/api/save-date/capabilities',[404,{}]],
 ['/api/templates',[200,{invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false}]],
 ['/api/invitations',[200,{ownerId:owner.id,invitations:records,pageCursor:null,nextCursor:null}]],
 [api,[200,record]],
 [api+'/orders',[200,{order:null}]],
 [api+'/publication',[200,{state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null}]],
 [api+'/previews',[200,{previews:[]}]],
]);
for(const profile of profiles)test('Current saved draft keyboard resumes existing editor '+profile.name,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),'aa1492125361cfaa058f71ec14d016091170c57a');
 assert.equal(blobHash(await readFile(resolve(dist,'app/index.html'))),'f9f4b22da2ab2a3ced07d229161a935adcd92d8c');
 const before=JSON.stringify(records),outside=[],writes=[],blocked=[],unexpected=[],errors=[],served=[],reads=[];
 let browser,ctx,origin;
 const server=createServer(async(req,res)=>{
  const p=new URL(req.url,origin).pathname;
  const respond=(status,type,bytes)=>{served.push({p,status,bytes:bytes.length});res.writeHead(status,{'content-type':type,'content-length':bytes.length,'cache-control':'no-store'});res.end(bytes);};
  if(req.method!=='GET'){writes.push(req.method+' '+p);respond(405,'text/plain',Buffer.alloc(0));return;}
  if(dto.has(p)){reads.push(p);const [status,body]=dto.get(p);respond(status,'application/json',Buffer.from(JSON.stringify(body)));return;}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));return;}
  try{const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));respond(200,mime[extname(file)],await readFile(file));}
  catch{unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));}
 });
 t.after(async()=>{
  const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  await close(()=>assert.deepEqual(outside,[]));await close(()=>assert.deepEqual(writes,[]));await close(()=>assert.deepEqual(unexpected,[]));await close(()=>assert.deepEqual(errors,[]));
  if(failures.length)throw new AggregateError(failures,'Lab fixture cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize='+profile.font]});
 ctx=await browser.newContext({viewport:profile.viewport,serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
  // No route.fulfill: all allowed requests travel through Chromium HTTP.
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),profile.font);
 const card=page.locator('#invite-list button[data-id="'+id+'"]'),form=page.locator('#draft-form');
 const title=form.locator('[name=title]'),editorHeading=page.locator('#editor-title'),listHeading=page.locator('#invite-list-title');
 const back=page.locator('#editor a[href="#invite-list-title"]');
 const settle=()=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 const snapshot=()=>page.evaluate(()=>{
  const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,inViewport:r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.left>=0&&r.right<=innerWidth};};
  const active=document.activeElement;
  return {focus:active?.id||active?.tagName,editor:rect(document.querySelector('#editor-title')),list:rect(document.querySelector('#invite-list-title')),font:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,scrollY:scrollY};
 });
 const response=await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal(response.status(),200);
 await expect(page.locator('#workspace')).toBeVisible();await expect(page.locator('#invite-list button[data-id]')).toHaveCount(records.length);
 await expect(form).toBeHidden();await settle();
 // Establish the ordinary selected draft using the actual saved-card keyboard
 // action and real read-only fictional detail response. No draft modification.
 await card.focus();const detail=page.waitForResponse(r=>new URL(r.url()).pathname===api);
 const order=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/orders');
 const publication=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/publication');
 await page.keyboard.press('Enter');const receipt=await detail;assert.equal(receipt.status(),200);assert.deepEqual(await receipt.json(),record);
 for(const response of await Promise.all([order,publication])){assert.equal(response.status(),200);assert.equal(await response.finished(),null);}
 await expect(form).toBeVisible();await expect(title).toHaveValue(record.draft.title);
 await expect(card).toHaveAttribute('aria-current','true');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page.locator('#share-preview')).toBeHidden();await expect(page.locator('#checkout')).toBeHidden();
 await expect(editorHeading).toBeFocused();await settle();
 const selected=await snapshot();assert.equal(selected.editor.inViewport,true);
 // Use the existing return link, then actual sequential keyboard navigation
 // from the heading to the very same selected card (no programmatic card focus
 // on the second activation).
 await back.focus();await page.keyboard.press('Enter');await expect(listHeading).toBeFocused();await settle();
 const returned=await snapshot();assert.equal(returned.list.inViewport,true);
 for(let i=0;i<25&&!(await card.evaluate(el=>document.activeElement===el));i++)await page.keyboard.press('Tab');
 await expect(card).toBeFocused();await settle();
 const beforeResume=await snapshot();assert.equal(beforeResume.editor.inViewport,false,'Existing editor must be offscreen before current-card reactivation');
 const beforeReads=[...reads];assert.equal(beforeReads.filter(p=>p===api).length,1);
 assert.equal(beforeReads.filter(p=>p==='/api/invitations').length,1);
 // Focus and scroll to the already selected editor only. No detail reload,
 // write, draft change, permission inference or automatic save on resume.
 await page.keyboard.press('Enter');let resumeFailure;
 try{await expect(editorHeading).toBeFocused({timeout:3000});}catch(error){resumeFailure=error;}
 await settle();const after=await snapshot();
 t.diagnostic('CURRENT_DRAFT_RESUME '+JSON.stringify({profile,selected,returned,beforeResume,after,readDelta:reads.slice(beforeReads.length),version:await page.locator('#editor-draft-version').textContent(),saved:await page.locator('#save-state').textContent(),titleUnchanged:(await title.inputValue())===record.draft.title,recordUnchanged:JSON.stringify(records)===before}));
 assert.deepEqual(reads,beforeReads);assert.equal(JSON.stringify(records),before);
 await expect(title).toHaveValue(record.draft.title);await expect(card).toHaveAttribute('aria-current','true');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');await expect(page.locator('#save-state')).toHaveText('Saved');
 assert.equal(after.font,profile.font);assert.ok(after.scrollWidth<=after.viewport+1);
 if(resumeFailure)throw resumeFailure;
 assert.equal(after.editor.inViewport,true,'Existing editor visible on resume');

});
