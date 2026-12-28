import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Current auxiliary wording preview only. All owner/record data is fictional;
// no actual Worker, sign-in, private renderer, guest, save, or locale service.
const origin='http://127.0.0.1:4322',id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-wording',email:'wording@example.invalid',emailVerified:true};
const mixed='ಕನ್ನಡ ಸಂಭ್ರಮ Cafe\u0301';
const initial={title:('ಸ್ವಾಗತ '+mixed+' ').repeat(5).trim(),celebrants:('ಮೀರಾ ಮತ್ತು ಕಿರಣ್ Zoe\u0308 '+mixed+' ').repeat(4).trim(),description:('ಕನ್ನಡ English Cafe\u0301 ನಿಮ್ಮ ಸ್ವಾಗತ ').repeat(22).trim()};
const updated=('ಕನ್ನಡ ಆಹ್ವಾನ Zoe\u0308 '+mixed+' ').repeat(4).trim();
assert.ok(initial.title.length<=160&&initial.celebrants.length<=180&&initial.description.length<=1400&&updated.length<=180);
assert.ok(initial.title.includes('e\u0301')&&initial.title!==initial.title.normalize('NFC')&&updated!==updated.normalize('NFC'));
const record={id,version:3,draft:{templateId:'naadu',...initial,eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[]}};
const before=JSON.stringify(record),api='/api/invitations/'+id,dist=resolve(process.env.CUSTOMER_WORDING_DIST||'dist');
for(const width of [320,390])test('Owned mixed-script auxiliary wording reflows at native default32 width '+width,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 t.after(async()=>{try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null});
  if(p===api){reads.push(p);return json(record);}
  if(p===api+'/orders')return json({order:null});
  if(p===api+'/publication')return json({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
  if(p===api+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
 await page.goto(origin+'/app/?invitation='+id);
 const form=page.locator('#draft-form'),panel=page.locator('.customer-proof'),paper=panel.locator('#customer-paper');
 await expect(form).toBeVisible();await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 await expect(page.locator('#chosen-template')).toHaveText('Naadu');
 for(const [field,value] of Object.entries(initial))await expect(form.locator('[name='+field+']')).toHaveValue(value);
 const toggle=panel.getByRole('button',{name:'View draft wording',exact:true});await expect(toggle).toBeVisible();
 await expect(paper).toBeHidden();await toggle.focus();await expect(toggle).toBeFocused();await toggle.press('Enter');
 await expect(paper).toBeVisible();await expect(panel.getByRole('button',{name:'Hide draft wording',exact:true})).toBeFocused();
 await expect(paper.getByText('Draft wording · Not the full invitation',{exact:true})).toBeVisible();
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 const observe=()=>paper.evaluate(p=>{
  const proof=p.querySelector('.proof-sheet'),copy=p.querySelector('.proof-copy'),rect=proof.getBoundingClientRect(),cr=copy.getBoundingClientRect(),bad=[],fields={};
  for(const k of ['title','celebrants','description']){
   const e=copy.querySelector('[data-field='+k+']'),b=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);
   const ranges=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
   fields[k]={text:e.textContent,width:b.width,height:b.height,rangeCount:ranges.length,left:b.left,right:b.right,font:getComputedStyle(e).fontFamily};
   if(b.width<=0||b.height<=0||!ranges.length||b.left<rect.left-1||b.right>rect.right+1||b.left<cr.left-1||b.right>cr.right+1||e.scrollWidth>e.clientWidth+1)bad.push({field:k,box:[b.left,b.right],proof:[rect.left,rect.right],scroll:e.scrollWidth,client:e.clientWidth});
   for(const r of ranges)if(r.left<b.left-1||r.right>b.right+1||r.left<rect.left-1||r.right>rect.right+1||r.left< -1||r.right>innerWidth+1)bad.push({field:k,range:[r.left,r.right],box:[b.left,b.right]});
  }
  return {root:getComputedStyle(document.documentElement).fontSize,viewport:innerWidth,document:document.documentElement.scrollWidth,proof:[rect.left,rect.right],fields,bad};
 });
 const verify=(g,expected)=>{
  assert.equal(g.root,'32px');assert.equal(g.viewport,width);assert.ok(g.document<=width,JSON.stringify(g));assert.ok(g.proof[0]>=-1&&g.proof[1]<=width+1,JSON.stringify(g));
  for(const [k,v] of Object.entries(expected))assert.equal(g.fields[k].text,v,k+' exact code units in auxiliary wording');
  assert.deepEqual(g.bad,[],JSON.stringify(g));
 };
 const first=await observe();t.diagnostic(JSON.stringify({width,phase:'initial',...first}));verify(first,initial);
 // Exercise actual ordinary input/change projection without expecting a save.
 // Observe the updated DOM synchronously on input, then close before debounce.
 const names=form.locator('[name=celebrants]');await names.fill(updated);
 const live=await observe();const fieldValue=await names.inputValue();await page.close();
 t.diagnostic(JSON.stringify({width,phase:'live',...live}));verify(live,{...initial,celebrants:updated});assert.equal(fieldValue,updated);
 assert.equal(JSON.stringify(record),before);assert.deepEqual(reads,[api]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});
