import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {freezeNaaduSceneV5,renderNaaduSceneV5,manifest,exactNaaduAsset,naaduSceneCsp,NAADU_SCENE_PINS} from '../workers/shared/naadu-scene-v5.mjs';
import {NAADU_ART, ORIGINAL_CSS, SOURCE_BLOBS} from '../workers/shared/naadu-scene-v5-data.mjs';
import {renderInvitationHtml,emptyInvitation} from '../workers/shared/invitations.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),assetRoot=process.env.NAADU_SOURCE_ROOT||root,capture=process.env.NAADU_CAPTURE_DIR;
const all={ticket:true,journey:true,bus:true,chai:true,scratch:true},none=Object.fromEntries(Object.keys(all).map(k=>[k,false]));
const draft={...emptyInvitation('naadu'),title:'Fictional wedding <2028>',celebrants:'ಆಶಾ & ಕಿರಣ್ — Long Name With Many Family Names and a Second Long Name',eventDate:'2028-06-19',eventTime:'16:30',venue:'Fictional Mysuru hall',address:'Sample road',description:'Together with the fictional family. Welcome to our day.',coverImageAssetId:'photo-owner-a',coverImageAlt:'Synthetic cover',mapUrl:'https://example.invalid/maps',
 ceremonies:[{id:'mehendi',enabled:false,title:'PRIVATE CEREMONY',date:'2028-06-17',time:'11:15',timeZone:'Asia/Kolkata',venue:'Never public'},{id:'wedding',enabled:true,title:'Wedding',date:'2028-06-19',time:'16:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'}, {id:'reception',enabled:true,title:'Reception',date:'2028-06-19',time:'19:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'}],
 sections:[{id:'gallery',type:'gallery',enabled:true,title:'Photographs',text:'Only approved guest photos',images:[{assetId:'photo-owner-a',alt:'Synthetic photograph'}]},{id:'copy',type:'gallery',enabled:false,title:'Hidden duplicate private label',text:'Private duplicate',images:[{assetId:'photo-secret',alt:'Secret asset'}]},{id:'story',type:'story',enabled:true,title:'Our story',text:'A fictional story\nSecond line'},{id:'schedule',type:'schedule',enabled:true,title:'Programme',text:'Entry\nDinner'},{id:'empty',type:'note',enabled:true}]};
const sceneUrl=a=>'/scene/'+a.sha256,userUrl=id=>'/photo/'+id;
const assetBytes=a=>readFileSync(resolve(assetRoot,a.path));
const csp=await naaduSceneCsp();
const candidate=freezeNaaduSceneV5(draft,all),html=renderNaaduSceneV5(candidate,{sceneUrl,mediaUrl:userUrl});
const short=renderNaaduSceneV5(freezeNaaduSceneV5({...draft,celebrants:'ಆಶಾ & ಕಿರಣ್'},all),{sceneUrl,mediaUrl:userUrl});
const noScene=renderNaaduSceneV5(freezeNaaduSceneV5(draft,none),{sceneUrl,mediaUrl:userUrl});
const old=renderInvitationHtml(draft,{mediaUrl:id=>userUrl(id)});
const v4Draft={...draft,_versions:{schema:1,template:4,renderer:4}},oldV4=renderInvitationHtml(v4Draft,{mediaUrl:id=>userUrl(id)});
test('explicit source pin, existing invitation renderer, safe data and hidden scene exclusions',()=>{
 const css=Buffer.from(ORIGINAL_CSS);assert.equal(createHash('sha1').update('blob '+css.length+'\0').update(css).digest('hex'),SOURCE_BLOBS.stylesheet);assert.deepEqual(candidate.pins,NAADU_SCENE_PINS);assert.equal(manifest(candidate).length,4);
 assert.equal(manifest(freezeNaaduSceneV5(draft,none)).length,2);
 assert.throws(()=>freezeNaaduSceneV5(draft,{ticket:true}),/Explicit/);
 assert.throws(()=>renderNaaduSceneV5({...candidate,pins:{...candidate.pins,renderer:1}},{sceneUrl,mediaUrl:userUrl}),/identity/);
 assert.throws(()=>renderNaaduSceneV5(candidate,{sceneUrl:()=>'/art/naadu.webp',mediaUrl:userUrl}),/pinned/);
 assert.throws(()=>renderNaaduSceneV5(candidate,{sceneUrl,mediaUrl:()=>'/../secret'}),/owner asset/);
 for(const hidden of ['PRIVATE CEREMONY','Never public','Hidden duplicate private label','Private duplicate','photo-secret','Secret asset','23 JAN 2027','Anand','Divya','Vellavoor','studio-chimes','<audio','data-track']){
   assert.ok(!html.includes(hidden),hidden);assert.ok(!noScene.includes(hidden),hidden);
 }
 assert.match(html,/Fictional wedding &lt;2028&gt;/);assert.match(html,/16:30/);assert.match(html,/Asia\/Kolkata/);
 assert.match(html,/nv-section-gallery/);assert.match(html,/nv-section-story/);
 assert.ok(html.indexOf('id="nv-event-wedding"')<html.indexOf('id="nv-event-reception"'));assert.ok(!html.includes('nv-section-empty'));
 const changed=freezeNaaduSceneV5({...draft,sections:[draft.sections[1],draft.sections[2],draft.sections[0],...draft.sections.slice(3)],ceremonies:[draft.ceremonies[2],draft.ceremonies[0],draft.ceremonies[1]]},all);
 const next=renderNaaduSceneV5(changed,{sceneUrl,mediaUrl:userUrl});
 assert.ok(next.indexOf('id="nv-section-story"')<next.indexOf('id="nv-section-gallery"'));assert.ok(next.indexOf('id="nv-event-reception"')<next.indexOf('id="nv-event-wedding"'));
 assert.equal(renderNaaduSceneV5(candidate,{sceneUrl,mediaUrl:userUrl}),html);
 assert.equal(renderInvitationHtml(draft,{mediaUrl:id=>userUrl(id)}),old);assert.equal(renderInvitationHtml(v4Draft,{mediaUrl:id=>userUrl(id)}),oldV4);assert.ok(!oldV4.includes('data-ticket-open'));
 assert.ok(!old.includes('data-ticket-open'));assert.ok(!old.includes('data-chai'));assert.ok(!old.includes('data-bus-toggle'));
 const visibleTokens=['data-ticket-open','data-bus-toggle','data-sip-button','data-scratch-canvas','data-train aria-hidden'];
 for(const token of visibleTokens){assert.ok(html.includes(token)); // script shares selectors; compare actual elements in browser below.
 }
});
test('native R2 retained asset bytes are exact, corrupted or unknown assets fail closed',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'retained-art',modules:true,script:'export default {fetch(){return new Response()}}',r2Buckets:['ART']}]}));t.after(()=>mf.dispose());
 const bucket=await mf.getR2Bucket('ART','retained-art');for(const a of Object.values(NAADU_ART)){const bytes=assetBytes(a);assert.equal(createHash('sha256').update(bytes).digest('hex'),a.sha256);await bucket.put('naadu-scene-v5/'+a.sha256,bytes);const found=await exactNaaduAsset(bucket,a.sha256);assert.deepEqual(Buffer.from(found.bytes),bytes);}
 const h=NAADU_ART.hero.sha256;await bucket.put('naadu-scene-v5/'+h,Buffer.alloc(NAADU_ART.hero.bytes));await assert.rejects(exactNaaduAsset(bucket,h),/unavailable/i);await assert.rejects(exactNaaduAsset(bucket,'a'.repeat(64)),/unavailable/i);
});
test('five-width guest preview uses actual art, finite interactions, editable events/sections, JS-off and reduced motion', {timeout:90000},async t=>{
 if(capture)mkdirSync(capture,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});t.after(()=>browser.close());
 const map=new Map(Object.values(NAADU_ART).map(a=>[sceneUrl(a),assetBytes(a)]));const external=[],errors=[];
 const context=async(opts={})=>{const ctx=await browser.newContext(opts);await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!=='https://fixture.invalid'){external.push(u.href);return r.abort()}if(u.pathname==='/full'||u.pathname==='/short'||u.pathname==='/off'||u.pathname==='/legacy')return r.fulfill({status:200,headers:{'content-type':'text/html','content-security-policy':u.pathname==='/legacy'?'default-src self data:; style-src unsafe-inline':csp},body:u.pathname==='/full'?html:u.pathname==='/short'?short:u.pathname==='/off'?noScene:old});if(map.has(u.pathname)||u.pathname==='/photo/photo-owner-a')return r.fulfill({status:200,contentType:'image/webp',body:map.get(u.pathname)||map.get(sceneUrl(NAADU_ART.sunset))});return r.fulfill({status:404,body:''});});return ctx};
 const ctx=await context();const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));const get=s=>p.locator(s);
 for(const width of [320,360,390,768,1440]){await p.setViewportSize({width,height:844});await p.goto('https://fixture.invalid/full');await get('[data-ticket-open]').waitFor();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await get('h1').innerText(),draft.celebrants);let skip=await get('.nv-skip').boundingBox();assert.ok(skip.y+skip.height<=844,'early long-name skip in viewport '+width);assert.ok(await get('[data-ticket-open]').isVisible());assert.equal(await get('nav a').count(),5);const anchors=await get('nav a').evaluateAll(nodes=>nodes.map(a=>a.hash.slice(1)));for(const id of anchors)assert.equal(await get('#'+id).count(),1);for(const x of await get('nav a,[data-ticket-open],[data-bus-toggle],[data-sip-button],[data-scratch-show]').all()){const b=await x.boundingBox();if(b)assert.ok(b.height>=43.9,'touch height at '+width)}
 for(const x of await get('img').all()){await x.scrollIntoViewIfNeeded();await x.evaluate(el=>el.decode());assert.ok(await x.evaluate(el=>el.naturalWidth>0))}
 if(capture){await get('[data-bus-figure]').scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.querySelector('[data-bus-figure]').dataset.arriving==='false');await p.waitForTimeout(850);await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:resolve(capture,'full-'+width+'.png'),fullPage:true});}
 await p.goto('https://fixture.invalid/short');await get('[data-ticket-open]').waitFor();assert.equal(await get('h1').innerText(),'ಆಶಾ & ಕಿರಣ್');skip=await get('.nv-skip').boundingBox();assert.ok(skip.y+skip.height<=844,'early short-name skip '+width);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(capture)await p.screenshot({path:resolve(capture,'short-'+width+'.png')}); }
 await p.setViewportSize({width:390,height:844});await p.goto('https://fixture.invalid/full');await get('[data-ticket-open]').focus();await get('[data-ticket-open]').press('Enter');assert.equal(await get('[data-ticket-stage]').evaluate(el=>el.classList.contains('na-punching')),true);await get('[data-ticket-replay]').waitFor();assert.equal(await get('[data-ticket-replay]').evaluate(x=>x===document.activeElement),true);assert.equal(await get('[data-ticket-status]').innerText(),'Ticket opened. Continue to your invitation.');await get('[data-ticket-replay]').click();assert.equal(await get('[data-ticket-open]').isVisible(),true);
 await get('[data-train]').last().scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.querySelectorAll('[data-train]')[1].dataset.moving==='true');const moving=get('[data-train]').last().locator('.na-train-runner');const before=await moving.evaluate(e=>getComputedStyle(e).transform);await p.waitForTimeout(180);assert.notEqual(await moving.evaluate(e=>getComputedStyle(e).transform),before);
 await get('[data-bus-toggle]').click();assert.equal(await get('[data-bus-toggle]').getAttribute('aria-expanded'),'true');assert.match(await get('[data-bus-date]').innerText(),/19 June 2028/);await get('[data-bus-toggle]').click();assert.equal(await get('[data-bus-date]').isVisible(),false);
 await get('[data-sip-button]').click();assert.equal(await get('[data-chai]').getAttribute('data-sip'),'1');await get('[data-sip-button]').click();await get('[data-sip-button]').click();assert.equal(await get('[data-sip-button]').innerText(),'Pour another cup');await get('[data-sip-button]').click();assert.equal(await get('[data-chai]').getAttribute('data-sip'),'0');
 const scratch=get('[data-scratch-canvas]');await scratch.scrollIntoViewIfNeeded();const contrast=(a,b)=>{const l=x=>{const v=x.match(/.{2}/g).map(s=>parseInt(s,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};return (Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05)};for(const gold of ['c9a83e','ebd38a','b88d2d'])assert.ok(contrast('24180a',gold)>=4.5);const box=await scratch.boundingBox();await p.mouse.move(box.x+25,box.y+20);await p.mouse.down();await p.mouse.move(box.x+65,box.y+20,{steps:10});await p.mouse.up();assert.equal(await scratch.evaluate(c=>c.getContext('2d').getImageData(25,20,1,1).data[3]),0);await get('[data-scratch-show]').focus();await get('[data-scratch-show]').press('Enter');assert.equal(await get('[data-scratch-date]').evaluate(x=>x===document.activeElement),true);assert.equal(await scratch.isVisible(),false);assert.match(await get('[data-scratch-status]').innerText(),/Date revealed/);
 await p.goto('https://fixture.invalid/off');for(const token of ['[data-ticket-open]','[data-bus-toggle]','[data-sip-button]','[data-scratch-canvas]','[data-train]'])assert.equal(await get(token).count(),0);
 await p.goto('https://fixture.invalid/legacy');assert.equal(await get('[data-ticket-open]').count(),0);await ctx.close();
 const red=await context({reducedMotion:'reduce'}),rp=await red.newPage();await rp.goto('https://fixture.invalid/full');assert.equal(await rp.locator('[data-scratch-canvas]').isVisible(),false);await rp.locator('[data-ticket-open]').focus();await rp.locator('[data-ticket-open]').press('Enter');assert.equal(await rp.locator('[data-ticket-replay]').isVisible(),true);assert.equal(await rp.locator('[data-ticket-replay]').evaluate(e=>e===document.activeElement),true);await red.close();
 const disabled=await context({javaScriptEnabled:false}),np=await disabled.newPage();await np.goto('https://fixture.invalid/full');assert.equal(await np.locator('[data-ticket-open]').isVisible(),false);assert.equal(await np.locator('[data-bus-date]').isVisible(),true);assert.match(await np.locator('#nv-details').innerText(),/Fictional Mysuru hall/);assert.equal(await np.locator('.nv-skip').getAttribute('href'),'#nv-details');await disabled.close();assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
});
