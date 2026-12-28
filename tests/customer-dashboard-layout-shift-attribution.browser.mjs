import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Scoped layout-shift attribution diagnostic. Actual compiled /app/ bytes over HTTP,
// fictional read-only DTOs (not actual identity, auth, data, or Worker).
const id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-lab-owner',email:'lab@example.invalid',emailVerified:true};
const record={id,version:3,draft:{templateId:'naadu',title:'Fictional family celebration',celebrants:'Fictional family',description:'Please join us.',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[]}};
const api='/api/invitations/'+id;
const profiles=[
 {name:'mobile-provisional-custom',viewport:{width:390,height:844},cpu:4,latency:150,download:200000,upload:93750},
 {name:'desktop-unthrottled-control',viewport:{width:1440,height:900},cpu:1,latency:0,download:-1,upload:-1},
];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const dist=resolve(process.env.CUSTOMER_DASHBOARD_LAB_DIST||'dist');
const dto=new Map([
 ['/api/auth/capabilities',[200,{password:true,google:false}]],
 ['/api/auth/get-session',[200,{user:owner}]],
 ['/api/auth/operator-capabilities',[404,{}]],
 ['/api/save-date/capabilities',[404,{}]],
 ['/api/templates',[200,{invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false}]],
 ['/api/invitations',[200,{ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null}]],
 [api,[200,record]],
 [api+'/orders',[200,{order:null}]],
 [api+'/publication',[200,{state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null}]],
 [api+'/previews',[200,{previews:[]}]],
]);
for(const profile of profiles)test('Customer dashboard layout-shift attribution '+profile.name,{timeout:120000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const before=JSON.stringify(record),outside=[],writes=[],blocked=[],unexpected=[],errors=[],served=[];
 let browser,ctx,origin;
 const server=createServer(async(req,res)=>{
  const p=new URL(req.url,origin).pathname;
  const respond=(status,type,bytes)=>{served.push({p,status,bytes:bytes.length});res.writeHead(status,{'content-type':type,'content-length':bytes.length,'cache-control':'no-store'});res.end(bytes);};
  if(req.method!=='GET'){writes.push(req.method+' '+p);respond(405,'text/plain',Buffer.alloc(0));return;}
  if(dto.has(p)){const [status,body]=dto.get(p);respond(status,'application/json',Buffer.from(JSON.stringify(body)));return;}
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
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:profile.viewport,serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
  // No route.fulfill: all allowed requests travel through Chromium HTTP.
  return route.continue();
 });
 await ctx.addInitScript(()=>{
  // Allowlisted static structure only. Never record DOM text, dynamic IDs,
  // invitation references, attribute payloads or user-entered content.
  const ids=new Set(['studio-main','studio-boot','workspace','show-account','sign-out','auth','account','invite-list','invite-list-title','invite-list-feedback','invite-open-feedback','invite-list-refresh','invite-list-retry','invite-list-more','invite-reopen','invite-open-retry','templates','template-title','customer-designs','template-select','create-submit','empty-editor','editor']);
  const classes=new Set(['studio-header','studio-header-row','studio-nav','studio-intro','studio-layout','studio-side','customer-saved','collection-heading','studio-card','studio-invite-list','draft-title','draft-action','studio-small','studio-actions','design-filters','customer-options','design-tile-label','design-art-fallback','studio-footer']);
  const signature=node=>{
   let e=node instanceof Element?node:node?.parentElement;
   if(!e)return {tag:null,anchors:[]};
   const tag=e.tagName,anchors=[];
   for(let depth=0;e&&depth<12;depth++,e=e.parentElement){
    if(ids.has(e.id))anchors.push('#'+e.id);
    for(const c of e.classList)if(classes.has(c))anchors.push('.'+c);
   }
   return {tag,anchors:[...new Set(anchors)].slice(0,12)};
  };
  const relevant=e=>e instanceof Element&&(ids.has(e.id)||[...e.classList].some(c=>classes.has(c)));
  const rect=r=>r?{x:r.x,y:r.y,width:r.width,height:r.height}:null;
  const raw={lcp:[],shifts:[],mutations:[],fonts:[],supported:PerformanceObserver.supportedEntryTypes};window.layoutAttribution=raw;
  const observe=(type,receive)=>{if(raw.supported.includes(type))new PerformanceObserver(list=>list.getEntries().forEach(receive)).observe({type,buffered:true});};
  observe('layout-shift',e=>raw.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput,
   sources:Array.isArray(e.sources)?e.sources.map(s=>({node:signature(s.node),previous:rect(s.previousRect),current:rect(s.currentRect)})):null}));
  observe('largest-contentful-paint',e=>raw.lcp.push({startTime:e.startTime,renderTime:e.renderTime,size:e.size,node:signature(e.element)}));
  // Mutation timing only: no getBoundingClientRect, computed styles or text.
  // Record direct known shell/list targets or directly inserted known nodes.
  const recordMutation=(e,kind,added=0,removed=0)=>{if(!relevant(e))return;raw.mutations.push({at:performance.now(),kind,node:signature(e),hidden:e.hidden===true,children:e.childElementCount,added,removed});};
  new MutationObserver(records=>{
   for(const m of records){
    if(m.type==='attributes')recordMutation(m.target,'hidden');
    else {
     recordMutation(m.target,'children',m.addedNodes.length,m.removedNodes.length);
     for(const n of m.addedNodes)recordMutation(n,'insert');
    }
   }
  }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
  for(const name of ['loading','loadingdone','loadingerror'])document.fonts?.addEventListener(name,e=>raw.fonts.push({at:performance.now(),event:name,status:document.fonts.status,count:e.fontfaces?.length??null}));
  document.addEventListener('DOMContentLoaded',()=>raw.fonts.push({at:performance.now(),event:'DOMContentLoaded',status:document.fonts?.status??null,count:null}),{once:true});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const cdp=await ctx.newCDPSession(page);
 await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:profile.cpu});
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:profile.latency,downloadThroughput:profile.download,uploadThroughput:profile.upload});
 const card=page.locator('#invite-list button[data-id="'+id+'"]'),form=page.locator('#draft-form');
 const response=await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal(response.status(),200);
 await expect(page.locator('#workspace')).toBeVisible({timeout:45000});await expect(card).toBeVisible({timeout:45000});await expect(form).toBeHidden();
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 const result=await page.evaluate(()=>{
  const apiPaths=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations']);
  const raw=window.layoutAttribution;
  return {at:performance.now(),...raw,resources:performance.getEntriesByType('resource').flatMap(e=>{
   const p=new URL(e.name).pathname;
   return apiPaths.has(p)||/^\/(?:app|_astro)\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)?[{path:p,start:e.startTime,responseEnd:e.responseEnd}]:[];
  })};
 });
 t.diagnostic('CUSTOMER_DASHBOARD_LAYOUT_ATTRIBUTION '+JSON.stringify({profile,chromium:browser.version(),result}));
 assert.ok(result.supported.includes('layout-shift'),'Chromium must expose layout-shift entries');
 assert.ok(result.resources.some(r=>r.path==='/api/invitations'),'Actual list response completed');
 assert.ok(served.some(e=>e.p==='/app/'&&e.status===200&&e.bytes>0));
 assert.ok(served.some(e=>e.p==='/api/invitations'&&e.status===200));
 assert.equal(JSON.stringify(record),before);
 // No numerical acceptance/attribution guarantee. Missing/capped sources
 // remain observable limitations; timing associations are not causation.
});
