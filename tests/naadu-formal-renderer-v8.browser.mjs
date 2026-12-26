import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {renderInvitationHtml} from '../workers/shared/invitations.mjs';
import {emptyNaaduFormalV8Draft,formalNaaduV8Review} from '../workers/shared/naadu-formal-v8.mjs';
import {renderNaaduFormalV8Html} from '../workers/shared/naadu-formal-renderer-v8.mjs';

const projectId='fictional-browser-project';
const captureDir=process.env.FORMAL_V8_CAPTURE_DIR;
const longName='Fictional extraordinarily-long-entered-person-name-without-a-break';
const kannada='ಕನ್ನಡ ನಮೂನೆ';
const hindi='हिन्दी नमूना';
const formalTitle='Entered invitation wording';
const wording='Fictional host wording only.\n'+kannada+' · '+hindi+' · العربية';
const draft={...emptyNaaduFormalV8Draft(),title:'Fictional invitation',celebrants:'Fictional hosts',eventDate:'2028-02-29',eventTime:'17:30',venue:'Fictional hall',
 sections:[
  {id:'before',type:'text',enabled:true,title:'Existing introduction',text:'Existing wording'},
  {id:'formal-slot',type:'text',enabled:true,title:formalTitle,text:wording},
  {id:'after',type:'text',enabled:true,title:'Existing final note',text:'Existing ending'},
  {id:'hidden-slot',type:'text',enabled:false,title:'Hidden title',text:'Hidden copy'}],
 ceremonies:[{id:'function-a',enabled:true,title:'Fictional function',date:'2028-02-28',time:'00:30',timeZone:'Asia/Kolkata',venue:'Fictional function venue'}],
 formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-slot',parties:[
  {name:longName,honorific:'Host-entered honorific',role:'Host-entered role'}, {name:kannada+' · '+hindi+' · العربية'}],functionIds:['function-a']},
  {kind:'formal-invitation',version:1,sectionId:'hidden-slot',parties:[{name:'Hidden person'}],functionIds:[]}]
};
const widths=[320,360,390,768,1440];
// Apply the same root-font enlargement directly to static HTML, preserving
// no-JavaScript mode even when Playwright cannot inject a style tag.
const atZoom=(html,zoom)=>zoom===200?html.replace('</style>','html{font-size:200%}</style>'):html;
async function geometry(page){
 return page.evaluate(()=>{
  const root=document.documentElement,box=document.querySelector('#guest-section-formal-slot');
  const bounds=box.getBoundingClientRect(),children=[...box.querySelectorAll('h2,li,p,time,bdi')];
  return {width:root.clientWidth,scrollWidth:root.scrollWidth,section:{left:bounds.left,right:bounds.right},
   overflow:children.some(e=>{const r=e.getBoundingClientRect();return r.left<bounds.left-1||r.right>bounds.right+1}),
   overflowsText:children.some(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline'),
   nav:[...document.querySelectorAll('.guest-nav a')].map(e=>{const r=e.getBoundingClientRect();return {height:r.height,width:r.width,href:e.getAttribute('href'),unique:document.querySelectorAll(e.getAttribute('href')).length};})};
 });
}
test('actual scriptless formal V8 HTML retains readable text, same V4 guest navigation and keyboard targets at five widths and 200%',{timeout:240000},async()=>{
 const rendered=await renderNaaduFormalV8Html(draft,{projectId});
 assert.equal(rendered.status,'ready');
 const {markers}=await formalNaaduV8Review(draft,{projectId});
 const reviewed=await renderNaaduFormalV8Html(draft,{projectId,mode:'reviewed-proof',trustedMarkers:markers});
 const {formalBindings,_versions,...base}=draft;
 const baseline=renderInvitationHtml({...base,_versions:{schema:1,template:4,renderer:4}},{preview:true,requireTitle:false});
 assert.equal(reviewed.status,'ready');assert.ok(!reviewed.html.includes('Formal review not established'));
 const browser=await chromium.launch(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']}:{args:['--mute-audio']});
 const requests=[];
 if(captureDir)await mkdir(resolve(captureDir),{recursive:true});
 try{
  for(const width of widths){
   for(const zoom of [100,200]){
    const ctx=await browser.newContext({javaScriptEnabled:false,reducedMotion:'reduce',viewport:{width,height:900}});
    try{
     await ctx.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
     const page=await ctx.newPage();
     if(captureDir){
      await page.setContent(atZoom(baseline,zoom));
      await page.screenshot({path:resolve(captureDir,'baseline-'+width+'-'+zoom+'.png'),fullPage:true});
     }
     await page.setContent(atZoom(rendered.html,zoom));
     assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),zoom===200?'32px':'16px');
     await expect(page.locator('#formal-formal-slot h2')).toHaveText(formalTitle);
     await expect(page.locator('#formal-formal-slot .formal-wording')).toContainText(kannada);
     await expect(page.locator('#formal-formal-slot .formal-wording')).toContainText(hindi);
     await expect(page.locator('#formal-formal-slot .inviting-parties')).toContainText(longName);
     await expect(page.locator('#formal-formal-slot time')).toHaveAttribute('datetime','2028-02-28T00:30');
     await expect(page.locator('#formal-formal-slot .formal-functions')).toContainText('Asia/Kolkata');
     await expect(page.getByText('Hidden person')).toHaveCount(0);
     await expect(page.getByText('Formal review not established',{exact:false})).toBeVisible();
     const g=await geometry(page);
     assert.ok(g.scrollWidth<=g.width+1,JSON.stringify({width,zoom,g}));assert.ok(!g.overflow&&!g.overflowsText,JSON.stringify({width,zoom,g}));
     assert.ok(g.section.left>=-1&&g.section.right<=width+1,JSON.stringify(g));
     assert.ok(g.nav.length>=4&&g.nav.every(n=>n.height>=43.9&&n.unique===1),JSON.stringify(g.nav));
     const nav=page.getByRole('navigation',{name:'Invitation sections'}).getByRole('link',{name:formalTitle});
     await expect(nav).toHaveAttribute('href','#guest-section-formal-slot');
     // Scriptless real user keyboard traversal; no locator.focus().
     await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Skip to invitation'})).toBeFocused();
     await page.keyboard.press('Enter');
     let reached=false;
     for(let n=0;n<12;n++){await page.keyboard.press('Tab');if(await nav.evaluate(e=>e===document.activeElement)){reached=true;break;}}
     assert.ok(reached,'formal nav link reachable from Skip by Tab');
     await expect(nav).toBeFocused();
     const outline=await nav.evaluate(e=>{const s=getComputedStyle(e);return {style:s.outlineStyle,width:parseFloat(s.outlineWidth)};});
     assert.ok(outline.style!=='none'&&outline.width>=3,JSON.stringify(outline));
     await page.keyboard.press('Enter');await expect(page.locator('#guest-section-formal-slot')).toBeFocused();
     if(captureDir){
      await page.screenshot({path:resolve(captureDir,'formal-focus-'+width+'-'+zoom+'.png'),fullPage:false});
      await page.screenshot({path:resolve(captureDir,'formal-'+width+'-'+zoom+'.png'),fullPage:true});
     }
    }finally{await ctx.close();}
   }
  }
 }finally{await browser.close();}
 assert.deepEqual(requests,[]);
});
