// Playwright runs entirely on an in-memory document with fictional responses.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');

const first='CASE-A72QL5',second='CASE-B82TY1';
const denied='Case unavailable. Check the reference or request authorized access.';
const dir=path.join(__dirname,'fixtures','operator-case-desk');
const data=Object.freeze({
 first:Object.freeze({reference:first,category:'publishing',status:'open',updatedAt:'2026-12-22T08:16:00Z'}),
 second:Object.freeze({reference:second,category:'refund',status:'review',updatedAt:'2026-12-22T09:20:00Z'}),
});

test('synthetic support case desk shows only scoped status and discards stale results on switch', {timeout:90000},async()=>{
 const [html,source]=await Promise.all(['index.html','case-desk.js'].map(file=>fs.readFile(path.join(dir,file),'utf8')));
 const browser=await chromium.launch({executablePath:process.env.CHROME_BINARY||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
 try{
  for(const width of [320,360,390,768,1440]){
   const ctx=await browser.newContext({viewport:{width,height:800},reducedMotion:'reduce'});
   const page=await ctx.newPage(),requests=[],errors=[];
   await ctx.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   page.on('pageerror',error=>errors.push(error.message));
   try{
    await page.setContent(html);
    await page.addScriptTag({content:source+'\nglobalThis.mountFixture=mountOperatorCaseDesk;'});
    await page.evaluate(cases=>{
     const original=Object.freeze(Object.fromEntries(Object.entries(cases).map(([id,row])=>[id,Object.freeze(row)])));
     const state={calls:[],hold:false,resolve:null,pendingSignal:null,profile:'first'};
     function reader(profile){
      return async (ref,{signal})=>{
       state.calls.push({profile,ref});
       if(state.hold){
        state.pendingSignal=signal;state.hold=false;
        return new Promise(resolve=>{state.resolve=resolve;});
       }
       if(profile==='failure')throw Error('fictional unredacted error must not appear');
       if(!Object.hasOwn(original,profile)||original[profile].reference!==ref)return null;
       return original[profile];
      };
     }
     const desk=window.mountFixture(document,reader('first'));
     window.exercise={
      state,original,change(profile){state.profile=profile;desk.replaceSource(reader(profile));},
      rejectUnexpected(ref){desk.replaceSource(async()=>({...original.first,reference:ref,privateNote:'fictional private note'}));},
      finishHeld(value){const resolve=state.resolve;state.resolve=null;resolve(value);},
      dispose:()=>desk.dispose(),
     };
    },data);
    const input=page.getByRole('textbox',{name:'Case reference'});
    const info=page.getByRole('region',{name:'Case summary'});
    const button=page.getByRole('button',{name:'Find case'});
    const status=()=>page.locator('#status').textContent();
    const wait=phrase=>page.waitForFunction(text=>document.getElementById('status').textContent===text,phrase);
    const lookup=async value=>{await input.fill(value);await input.press('Enter');};
    const change=profile=>page.evaluate(name=>window.exercise.change(name),profile);

    assert.equal(await info.isVisible(),false);
    await lookup('a person name');await wait('Enter a valid case reference, for example CASE-A72QL5.');
    assert.equal(await input.getAttribute('aria-invalid'),'true');
    assert.equal(await page.evaluate(()=>window.exercise.state.calls.length),0);
    await lookup(first);await wait('Case summary shown.');
    assert.equal(await input.getAttribute('aria-invalid'),null);
    assert.deepEqual(await info.locator('dt').allTextContents(),['Case reference','Category','Status','Last updated']);
    assert.deepEqual(await info.locator('dd').allTextContents(),[first,'Publishing','Open','2026-12-22 08:16:00 UTC']);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'case-ref');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);

    await lookup(second);await wait(denied);
    assert.equal(await info.isVisible(),false);
    assert.deepEqual(await page.locator('#case-result dd').allTextContents(),['','','','']);
    await lookup('CASE-Q19T32');await wait(denied);
    assert.equal(await status(),denied);
    await change('failure');await lookup(first);await wait(denied);
    assert.doesNotMatch(await page.locator('body').textContent(),/unredacted error/);
    await page.evaluate(ref=>window.exercise.rejectUnexpected(ref),first);await lookup(first);await wait(denied);
    assert.doesNotMatch(await page.locator('body').textContent(),/fictional private note/);

    // Switch away and back while a prior same-scope response remains outstanding.
    // The test provider deliberately ignores abort and responds late.
    await change('first');await page.evaluate(()=>{window.exercise.state.hold=true;});
    await lookup(first);await wait('Checking case access…');
    assert.equal(await info.isVisible(),false);
    const callCount=await page.evaluate(()=>window.exercise.state.calls.length);
    await input.press('Enter');await button.click();
    assert.equal(await page.evaluate(()=>window.exercise.state.calls.length),callCount);
    assert.equal(await page.evaluate(()=>window.exercise.state.pendingSignal.aborted),false);
    await change('second');
    assert.equal(await input.inputValue(),'');
    assert.equal(await page.locator('form').getAttribute('aria-busy'),null);
    assert.equal(await page.evaluate(()=>window.exercise.state.pendingSignal.aborted),true);
    await lookup(second);await wait('Case summary shown.');
    assert.deepEqual(await info.locator('dd').allTextContents(),[second,'Refund','Under review','2026-12-22 09:20:00 UTC']);
    await change('first');await lookup(first);await wait('Case summary shown.');
    await page.evaluate(row=>window.exercise.finishHeld({...row,status:'closed'}),data.first);
    assert.deepEqual(await info.locator('dd').allTextContents(),[first,'Publishing','Open','2026-12-22 08:16:00 UTC']);

    // Simulate a revoked case authority received from the fixture host, not an
    // end-to-end authentication, MFA or revocation test.
    await change('unassigned');assert.equal(await info.isVisible(),false);
    await lookup(first);await wait(denied);
    await page.evaluate(()=>window.exercise.dispose());
    assert.equal(await input.isDisabled(),true);assert.equal(await button.isDisabled(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(await page.evaluate(()=>window.exercise.original),data);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
});
