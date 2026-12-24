import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {renderInvitationHtml,INVITATION_TEMPLATES,NAVIGATION_TEMPLATE_VERSION,NAVIGATION_RENDERER_VERSION} from '../workers/shared/invitations.mjs';
const v4={schema:1,template:NAVIGATION_TEMPLATE_VERSION,renderer:NAVIGATION_RENDERER_VERSION};
const sample=id=>({templateId:id,title:'Nav fixture · ಸಂಭ್ರಮ',celebrants:'Fictional hosts',eventDate:'2028-02-29',eventTime:'17:30',venue:'Community hall',sections:[{id:'custom-a',type:'text',title:'Story',text:'Visible content'},{id:'hidden',type:'text',title:'Private duplicate',text:'Private',enabled:false},{id:'untitled',type:'text',text:'Untitled visible note'},{id:'empty',type:'gallery'}],...(id==='naadu'?{ceremonies:[{id:'ceremony-one',title:'Mehendi',date:'2028-02-28',time:'18:00',venue:'Hall',timeZone:'Asia/Kolkata',enabled:true}]}:{})});
const output=(id,override={})=>renderInvitationHtml({...sample(id),...override,_versions:v4});
test('actual Chromium keyboard/reduced-motion and responsive navigation in all 29 v4 layouts',{timeout:120000},async t=>{
 const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{});t.after(()=>browser.close());
 const context=await browser.newContext({reducedMotion:'reduce',javaScriptEnabled:false}),requests=[];await context.route('**/*',r=>{requests.push(r.request().url());return r.abort()});const p=await context.newPage();
 for(const id of Object.keys(INVITATION_TEMPLATES)){await p.setContent(output(id));for(const w of [320,360,390,768,1440]){await p.setViewportSize({width:w,height:844});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+' overflow '+w);assert.ok(await p.locator('.guest-nav a').evaluateAll(xs=>xs.every(x=>{const r=x.getBoundingClientRect();return r.height>=44&&r.left>=0&&r.right<=innerWidth+1})),id+' touch '+w)}}
 await p.setContent(output('naadu'));const link=p.locator('.guest-nav a[href="#guest-ceremonies"]');await link.focus();await link.press('Enter');assert.equal(await p.evaluate(()=>location.hash),'#guest-ceremonies');assert.equal(await p.evaluate(()=>document.activeElement.id),'guest-ceremonies');assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior),'auto');assert.deepEqual(requests,[]);
});
