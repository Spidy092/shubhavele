import assert from 'node:assert/strict';
import {isDeepStrictEqual} from "node:util";
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
const origin='http://127.0.0.1:4322',id='00000000-0000-4000-8000-000000000071',api='/api/invitations/'+id;
const owner={id:'fictional-section-font-owner',email:'section-font@example.invalid',emailVerified:true};
const section=(id,title)=>({id,type:'text',enabled:true,title,text:'Fictional section wording '+title,imageAssetId:'',imageAlt:'',images:[]});
const original={templateId:'classic-ivory',title:'Fictional section movement',celebrants:'Fictional names',description:'Fictional wording',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAssetId:'',coverImageAlt:'',ceremonies:[],sections:[section('first','Fictional first'),section('middle','Fictional middle'),section('last','Fictional last')]};
const dist=resolve(process.env.CUSTOMER_SECTION_STATIC_DIST||'dist');
for(const width of [320,390])test('Native default32 section move alternatives and focus at '+width,{timeout:90_000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});t.after(()=>ctx.close());
 const page=await ctx.newPage(),unexpected=[],errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
 let record={id,version:1,draft:structuredClone(original)},want=null;
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||p.startsWith(api+'/uploads')){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(req.method()==='PUT'&&p===api){const body=req.postDataJSON();writes.push(body);if(!want||writes.length!==record.version||!isDeepStrictEqual(body,want)){unexpected.push('unexpected fictional CAS');return json({},409);}record={id,version:record.version+1,draft:structuredClone(body.draft)};return json({invitation:record});}
  if(!['GET','HEAD'].includes(req.method())){unexpected.push(req.method()+' '+p);return route.abort();}
  if(p==='/api/auth/capabilities')return json({password:true,google:false});if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null});if(p===api)return json(record);
  if(p===api+'/orders')return json({order:null});if(p===api+'/publication')return json({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});if(p===api+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[\w.-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[\w.-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
 await page.goto(origin+'/app/?invitation='+id);await expect(page.locator('#draft-form [name="title"]')).toHaveValue(original.title);await expect(page.locator('#save-state')).toHaveText('Saved');
 const cards=page.locator('#section-list > [data-section]'),button=(i,d)=>cards.filter({has:page.locator('[data-action="section-'+d+'"][data-id="'+i+'"]')}).locator('[data-action="section-'+d+'"]');
 const order=async ids=>assert.deepEqual(await cards.evaluateAll(x=>x.map(e=>e.dataset.section)),ids);
 const geometry=async()=>{await page.evaluate(()=>document.fonts.ready);const g=await page.evaluate(()=>{const elements=[...document.querySelectorAll('#section-list button[data-action="section-up"],#section-list button[data-action="section-down"]')];return {root:getComputedStyle(document.documentElement).fontSize,document:document.documentElement.scrollWidth,viewport:innerWidth,controls:elements.map(e=>{const r=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);return {name:e.getAttribute('aria-label'),disabled:e.disabled,w:r.width,h:r.height,left:r.left,right:r.right,scroll:e.scrollWidth,client:e.clientWidth,clipped:[...range.getClientRects()].some(x=>x.width&&(x.left<r.left-1||x.right>r.right+1))};})};});assert.equal(g.root,'32px');assert.equal(g.viewport,width);assert.equal(g.controls.length,6);assert.ok(g.document<=width,JSON.stringify(g));for(const x of g.controls){assert.ok(x.left>=-1&&x.right<=width+1&&x.scroll<=x.client+1&&!x.clipped,JSON.stringify(x));if(!x.disabled)assert.ok(x.w>=44&&x.h>=44,JSON.stringify(x));}return g;};
 await order(['first','middle','last']);await expect(button('first','up')).toBeDisabled();await expect(button('last','down')).toBeDisabled();await expect(button('middle','down')).toHaveAccessibleName('Move down section 2');
 const initialGeo=await geometry();
 const move=async(direction,ids,focused,status)=>{want={version:record.version,draft:{...record.draft,sections:ids.map(i=>record.draft.sections.find(s=>s.id===i))}};const trigger=button('middle',direction);await trigger.focus();await page.keyboard.press('Enter');await order(ids);await expect(button('middle',focused)).toBeFocused();await expect(page.locator('#section-move-status')).toHaveText(status);await expect.poll(()=>writes.length).toBe(want.version);await expect(page.locator('#save-state')).toHaveText('Saved');assert.deepEqual(record.draft,want.draft);};
 await move('down',['first','last','middle'],'up','Section moved to position 3 of 3.');await expect(button('middle','down')).toBeDisabled();await expect(button('middle','up')).toHaveAccessibleName('Move up section 3');await geometry();
 await move('up',['first','middle','last'],'up','Section moved to position 2 of 3.');await expect(button('middle','up')).toHaveAccessibleName('Move up section 2');await geometry();assert.equal(writes.length,2);assert.deepEqual(record.draft,original);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({width,initialGeometry:initialGeo,acks:writes.length,stableIDs:record.draft.sections.map(s=>s.id)}));
});
