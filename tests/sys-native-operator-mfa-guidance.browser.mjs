import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Actual literal guidance markup and its stylesheet only, mounted in blank
// static visible fixtures. No setup script, hosted route, account, QR/key/code
// value, form submission, auth state or verification operation.
const source=readFileSync(new URL('../src/pages/app/operator-mfa/index.astro',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/app/operator-mfa.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style|<script/i);
function block(tag,id){
 const a=source.indexOf('<'+tag+' id="'+id+'"'),b=source.indexOf('</'+tag+'>',a);
 assert.ok(a>=0&&b>a,id);return source.slice(a,b+tag.length+3);
}
// Reveal a literal panel only in the inert presentation fixture.
function visible(markup){assert.match(markup,/<[^>]+\shidden(?:\s|>)/);return markup.replace(/(<[^>]+)\shidden(?=\s|>)/,'$1')}
const intro=source.match(/<p class="intro">[^<]+<\/p>/)?.[0];
assert.ok(intro);
const enroll=visible(block('form','operator-enroll'));
const qr=visible(block('section','operator-qr'));
const confirm=visible(block('form','operator-confirm'));
const hide=visible(source.match(/<div class="actions" id="operator-confirm-actions" hidden>[\s\S]*?<\/div>/)?.[0]??'');
assert.doesNotMatch(enroll+qr+confirm+hide,/<(?:script|img|iframe|link|style)\b|\b(?:src|action)=/i);
const enrollmentHelp='Use the one-time setup key provided privately by an authorized operator and your account password. This key starts enrollment; it is not the authenticator setup secret or the six-digit code. Do not share it or your password in chat.';
const codeHelp='After adding Shubhavele to your authenticator, enter the current six-digit code from the app. Do not enter the setup secret here.';
function html(panel){return '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main id="operator-main" tabindex="-1"><h1>Protect your account.</h1>'+intro+'<section class="card" aria-labelledby="operator-heading"><h2 id="operator-heading" tabindex="-1">Static guidance fixture</h2>'+panel+'</section></main></body></html>'}
async function accessibilityDescription(page,field,expectedLabel,expectedHelp){
 const input=page.locator('input[name="'+field+'"]');
 const native=await input.evaluate(el=>({labels:Array.from(el.labels||[]).map(label=>({controlMatches:label.control===el,text:Array.from(label.childNodes).filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent).join('').trim()})),
  describedBy:el.getAttribute('aria-describedby'),
  descriptions:el.getAttribute('aria-describedby').split(/\s+/).map(id=>{const matches=[...document.querySelectorAll('[id]')].filter(node=>node.id===id);return {count:matches.length,text:matches[0]?.textContent,visible:!!matches[0]?.getClientRects().length}})}));
 assert.deepEqual(native.labels,[{controlMatches:true,text:expectedLabel}]);
 assert.deepEqual(native.descriptions,[{count:1,text:expectedHelp,visible:true}]);
 // Native Chromium AX tree reads only the empty, inert field. This checks the
 // actual computed accessible description, not merely the aria attribute.
 const cdp=await page.context().newCDPSession(page);
 try{
  await cdp.send('Accessibility.enable');
  const {root}=await cdp.send('DOM.getDocument');
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'input[name="'+field+'"]'});
  assert.ok(nodeId);
  const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
  assert.equal(nodes.length,1);assert.equal(nodes[0].ignored,false);
  assert.equal(nodes[0].name?.value,expectedLabel);
  assert.equal(nodes[0].description?.value,expectedHelp);
 }finally{await cdp.detach()}
}
async function constraints(page){
 return page.locator('input').evaluateAll(fields=>fields.map(el=>({
  name:el.name,type:el.type,required:el.required,minLength:el.minLength,maxLength:el.maxLength,
  autocomplete:el.autocomplete,pattern:el.pattern,inputMode:el.inputMode,empty:el.value===''
 })));
}
async function tabs(page,expected){
 for(const entry of expected){
  await page.keyboard.press('Tab');
  const actual=await page.evaluate(()=>{const el=document.activeElement;return el.tagName==='INPUT'?el.name:el.textContent.trim()});
  assert.equal(actual,entry);
 }
}
async function layout(page,width,scale,fixtureName){
 const diagnostic=await page.evaluate(()=>{
  const panel=document.querySelector('.card'),panelRect=panel.getBoundingClientRect();
  const rect=r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height});
  const metric=el=>({tag:el.tagName,id:el.id||'',className:typeof el.className==='string'?el.className:'',bounds:rect(el.getBoundingClientRect()),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,display:getComputedStyle(el).display,fontSize:getComputedStyle(el).fontSize,overflowWrap:getComputedStyle(el).overflowWrap,wordBreak:getComputedStyle(el).wordBreak});
  const elements=[...document.querySelectorAll('body *')].filter(el=>{
   const r=el.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+1);
  }).map(metric);
  const text=[];
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
   const node=walker.currentNode,el=node.parentElement;if(!node.textContent.trim()||!el||!el.matches('h1,h2,h3,p,label,button'))continue;
   const range=document.createRange();range.selectNodeContents(node);
   const over=[...range.getClientRects()].filter(r=>r.left< -1||r.right>innerWidth+1||(panel.contains(el)&&(r.left<panelRect.left-1||r.right>panelRect.right+1)));
   // Only literal visible guidance strings from these specific non-secret
   // text elements. Empty input/output/canvas values are never inspected/logged.
   if(over.length)text.push({tag:el.tagName,id:el.id||'',text:node.textContent.trim(),bounds:over.map(rect)});
  }
  return {innerWidth,rootFont:getComputedStyle(document.documentElement).fontSize,root:metric(document.documentElement),body:metric(document.body),panel:metric(panel),elements,text};
 });
 console.log('MFA literal panel layout diagnostic '+JSON.stringify({width,scale,fixtureName,...diagnostic}));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`${width}px / ${scale}% / ${fixtureName}`);
 const result=await page.locator('.card').evaluate(el=>{
  const panel=el.getBoundingClientRect();
  return {fits:panel.left>=-1&&panel.right<=innerWidth+1,unclipped:el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1,
   content:[...el.querySelectorAll('h2,h3,p,label,button,input,canvas,output')].map(node=>{
    const r=node.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(node);
    return {fits:r.width>0&&r.height>0&&r.left>=panel.left-1&&r.right<=panel.right+1,
     linesFit:[...range.getClientRects()].every(line=>line.left>=panel.left-1&&line.right<=panel.right+1)};
   })};
 });
 assert.equal(result.fits,true);assert.equal(result.unclipped,true);
 assert.ok(result.content.every(x=>x.fits&&x.linesFit),JSON.stringify(result));
}
for(const width of [320])test('native empty compatibility guidance at '+width+'px, normal and enlarged text',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const scale of [100,200]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   async function blank(panel){
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html(panel));
    if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
    assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),16*scale/100);
    await page.evaluate(()=>{window.fixtureSubmitAttempts=0;document.addEventListener('submit',event=>{window.fixtureSubmitAttempts++;event.preventDefault()},true)});
    return page;
   }
   try{
    const start=await blank(enroll);
    try{
     await accessibilityDescription(start,'enrollmentKey','One-time setup key',enrollmentHelp);
     assert.deepEqual(await constraints(start),[
      {name:'enrollmentKey',type:'password',required:true,minLength:32,maxLength:128,autocomplete:'off',pattern:'',inputMode:'',empty:true},
      {name:'password',type:'password',required:true,minLength:-1,maxLength:128,autocomplete:'current-password',pattern:'',inputMode:'',empty:true}
     ]);
     assert.equal(await start.locator('form').count(),1);assert.equal(await start.getByRole('button').count(),1);
     assert.equal(await start.locator('form').getAttribute('method'),'post');
     assert.equal(await start.locator('form').getAttribute('autocomplete'),'off');
     await layout(start,width,scale,'enrollment');await tabs(start,['enrollmentKey','password','Start authenticator setup']);
     assert.equal(await start.evaluate(()=>window.fixtureSubmitAttempts),0);
    }finally{await start.close()}
    const verify=await blank(qr+confirm+hide);
    try{
     assert.equal(await verify.getByText(/Use any authenticator app that supports time-based six-digit codes \(TOTP\)/).count(),1);
     assert.equal(await verify.getByText(/add an account and scan this QR code/).count(),1);
     assert.equal(await verify.getByText(/If you cannot scan, use the manual setup secret below/).count(),1);
     assert.equal(await verify.getByRole('img',{name:'Private authenticator setup QR code',exact:true}).count(),1);
     assert.equal(await verify.locator('#operator-manual-key').textContent(),''); // no setup value
     await accessibilityDescription(verify,'code','Six-digit authenticator code',codeHelp);
     assert.deepEqual(await constraints(verify),[
      {name:'code',type:'text',required:true,minLength:-1,maxLength:6,autocomplete:'one-time-code',pattern:'[0-9]{6}',inputMode:'numeric',empty:true}
     ]);
     assert.equal(await verify.locator('form').count(),1);assert.equal(await verify.getByRole('button').count(),2);
     assert.equal(await verify.locator('form').getAttribute('method'),'post');
     assert.equal(await verify.locator('form').getAttribute('autocomplete'),'off');
     await layout(verify,width,scale,'QR and confirmation');await tabs(verify,['code','Confirm authenticator','Hide setup details']);
     assert.equal(await verify.evaluate(()=>window.fixtureSubmitAttempts),0);
    }finally{await verify.close()}
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});
