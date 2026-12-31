import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

async function execSqlFile(db, filePath) {
  const sql = await fs.readFile(filePath, 'utf8');
  const statements = [];
  let buf = '';
  let inTrigger = false;
  for (const line of sql.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line + '\n';
    if (/\bBEGIN\b/i.test(trimmed)) inTrigger = true;
    if (inTrigger && /\bEND\s*;$/i.test(trimmed)) {
      statements.push(buf.trim());
      buf = '';
      inTrigger = false;
    } else if (!inTrigger && trimmed.endsWith(';')) {
      statements.push(buf.trim());
      buf = '';
    }
  }
  if (buf.trim()) statements.push(buf.trim());
  for (const stmt of statements) await db.prepare(stmt).run();
}
import {CUSTOMER_PLANNING_SETTING_KEYS as keys} from '../workers/application/customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS as flags} from '../src/studio/assisted-suggestion-review.mjs';
import {submitCustomerPolicy} from '../workers/operator-access/settings/customer-submission.mjs';

test('private submission through operator D1 and restricted Customer binding',async t=>{
  const dir='workers/operator-access/settings/';
  const shared=['workers/application/customer-planning.mjs','workers/application/customer-policy-readers.mjs',
    'src/studio/assisted-suggestion-review.mjs'];
  const modules=paths=>Promise.all(paths.map(async path=>({
    type:'ESModule',path,contents:await fs.readFile(path,'utf8')
  })));
  const bindings={APP_ENV:'development',CUSTOMER_POLICY_PUBLICATION:'enabled'};
  const owner={...bindings,OPERATOR_NATIVE_OWNER_ID:'fiction',APP_ENV:'production',
    NATIVE_POLICY_SAVE:'enabled',OPERATOR_TOTP_OWNER_ID:'fiction',OPERATOR_MFA_MODE:'native-owner',
    APP_ORIGIN:'https://shubhavele.life'};
  const base={compatibilityDate:'2026-12-10'};
  const operator=async name=>({...base,name,d1Databases:{DB:'fixture'},
    bindings:{...(name==='customer-admin'?owner:bindings),OPERATOR_BUSINESS_SETTINGS_ENABLED:'true'},
    modules:await modules([dir+name+'.mjs',dir+'index.mjs',dir+'customer-store.mjs',
      dir+'customer-publication.mjs',...shared])});
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {...base,name:'admin',bindings:owner,serviceBindings:{CUSTOMER_POLICY_ADMIN:'customer-admin'},
      modules:[{type:'ESModule',path:'fixture.mjs',contents:`
        import {customerSettingsPage} from './workers/application/admin-customer-settings.mjs';
        import {handlePolicySave} from './workers/application/admin-policy-save.mjs';
        export default {async fetch(req,env){
          const now=Date.now();
          if(req.method==='GET')return customerSettingsPage(req,env,
            ()=>({id:'fiction',emailVerified:true}),
            ()=>({subject:'fiction',sessionId:'fake',issuedAt:now-100,expiresAt:now+10000}));
          return handlePolicySave(new Request(env.APP_ORIGIN+'/api/super-admin/customer-policy',{
            method:'POST',headers:{origin:env.APP_ORIGIN,'content-type':'application/json',
              'sec-fetch-site':'same-origin','x-policy-action':'save'},body:await req.text()}),env,
            ()=>({id:'fiction',emailVerified:true}),
            ()=>({subject:'fiction',sessionId:'fake',issuedAt:now-100,expiresAt:now+10000}));
        }};`},...await modules([dir+'customer-submission.mjs','workers/application/admin-policy-save.mjs',
          'workers/application/admin-customer-settings.mjs','workers/application/admin-settings-group-unavailable-view.mjs','src/lib/admin-setting-form-state.mjs','src/lib/admin-registration-presentation.mjs',...shared])]},
    {...base,name:'customer',d1Databases:{DB:'fictional-customer'},bindings:{...bindings,AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost'},
      serviceBindings:{CUSTOMER_POLICY_SERVICE:'customer-service'},
      modules:[{type:'ESModule',path:'read.mjs',contents:`
        import {readSuggestionStatus} from './workers/application/customer-settings-local.mjs';
        import {boundCustomerSettings} from './workers/application/customer-settings-binding.mjs';
        export default {async fetch(req,env){
          const {appOptions,reviewSuggestion}=boundCustomerSettings(env);
          if(new URL(req.url).pathname==='/status')return Response.json(await readSuggestionStatus(env,req,{
            ownerId:'fiction',invitationId:'card',sessionId:'sid',draftVersion:1},appOptions.suggestionStatusPolicy));
          const query={requestReceivedAt:Date.now()};
          return Response.json([await appOptions.customerPlanningReadPolicy(query),
            await appOptions.eventRegistrationDraftReadPolicy(query),
            await reviewSuggestion({purpose:'wording'})]);
        }};`},...await modules([...shared,'workers/application/customer-settings-binding.mjs',
          'workers/application/customer-settings-local.mjs'])]},
    await operator('customer-admin'),await operator('customer-service')
  ]}));
  t.after(()=>mf.dispose());
  const DB=await mf.getD1Database('DB','customer-admin');
  const OWNER='fiction';
  for (const name of (await fs.readdir('workers/operator-access/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await execSqlFile(DB, 'workers/operator-access/migrations/' + name);
  }
  const now = Date.now();
  await DB.prepare("INSERT INTO operator_subjects (subject, role, active, mfa_enrolled_at, enrolled_by, created_at) VALUES (?, 'super_admin', 1, ?, 'cli', ?)")
    .bind(OWNER, now - 60_000, now - 60_000).run();
  await DB.prepare("INSERT INTO operator_settings_scopes (subject, action, granted_by, granted_at) VALUES (?, 'settings.read', 'cli', ?), (?, 'settings.edit', 'cli', ?)")
    .bind(OWNER, now - 60_000, OWNER, now - 60_000).run();
  await execSqlFile(DB,'workers/operator-access/optional-migrations/customer-publication/0001.sql');
  const customerDB=await mf.getD1Database('DB','customer');
  await customerDB.exec(`CREATE TABLE invitations(id,owner_id,draft_version);
CREATE TABLE session(id,userId,expiresAt);
CREATE TABLE user(id,emailVerified);
INSERT INTO invitations VALUES('card','fiction',1);
INSERT INTO session VALUES('sid','fiction',4102444800000);
INSERT INTO user VALUES('fiction',1);`);
  const customer=await mf.getWorker('customer');
  const status=async()=> (await customer.fetch('https://localhost/status')).json();
  assert.equal((await status()).purposes.wording.reason,'settings-unavailable');
  const read=async()=> (await customer.fetch('https://localhost/')).json();
  const write=async(group,value,expectedRevision=0,extra={})=>
    (await mf.dispatchFetch('https://localhost/',{method:'POST',body:JSON.stringify({
      group,value,expectedRevision,operation:crypto.randomUUID(),...extra})})).json();
  assert.deepEqual(await read(),[null,null,{available:false,reason:'settings-unavailable'}]);
  const plan=Object.fromEntries(keys.map(k=>[k,k.endsWith('_enabled')?false:k.endsWith('_currency')?'INR':2]));
  plan['planning.tasks_enabled']=true;
  assert.equal((await write('planning',plan,0,{subject:'fiction'})).reason,'invalid');
  assert.deepEqual(await write('planning',plan),{ok:true,group:'planning',revision:1});
  assert.equal((await write('planning',plan)).reason,'conflict');
  assert.equal((await write('suggestions',Object.fromEntries(flags.map(k=>[k,false])))).ok,true);
 const value={enabled:true,currency:'INR',precision:2,minTicketMinor:1,maxTicketMinor:20,maxCapacity:10,
  quantityLimit:2,feeMinor:0,feePayer:'organizer',feeBasis:'per_ticket',reservationTtlMs:1000,
  maxDeadlineHorizonMs:1000,nameLimit:30,maxEvents:2,allowDuplicateNames:false};
  assert.equal((await write('registrationDraft',value)).ok,true);
  const [planning,draft,ai]=await read();
  assert.equal(planning.rows.find(r=>r.key==='planning.tasks_enabled').value,true);
  assert.equal(draft.maxCapacity,10);
  assert.equal(ai.reason,'disabled');
  assert.deepEqual((await status()).purposes.wording,{available:false,reason:'disabled'});
  assert.equal((await write('registrationDraft',{enabled:false},1)).revision,2);
  assert.equal((await read())[1],null);
  const pageResponse=await mf.dispatchFetch('https://localhost/admin/customer-settings/');
  assert.equal(pageResponse.status,200);
  assert.match(await pageResponse.text(),/data-policy="planning" data-revision="1"/);
  if(process.env.POLICY_BROWSER_TEST==='1'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
    t.after(()=>browser.close());
    const page=await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(5000);
    const origin='https://fiction.invalid';
    let browserWrites=0,holdNextSave=false,releaseHeldSave,notifyHeldSave;
    const waitForHeldSave=()=>new Promise(resolve=>{notifyHeldSave=resolve;holdNextSave=true;});
    await page.route('**/*',async route=>{
      const req=route.request();
      const url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      if(['/admin-policy-save.mjs','/admin-policy-dirty-status.mjs'].includes(url.pathname))return route.fulfill({
        contentType:'text/javascript',body:await fs.readFile('public'+url.pathname,'utf8')});
      if(url.pathname==='/admin/'&&req.method()==='GET')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fictional dashboard</title><h1>Fictional dashboard</h1>'});
      if(!['/admin/customer-settings/','/api/super-admin/customer-policy'].includes(url.pathname))return route.abort();
      if(url.pathname==='/api/super-admin/customer-policy'&&req.method()==='POST')browserWrites++;
      const res=await mf.dispatchFetch('https://localhost'+url.pathname,
        {method:req.method(),body:req.postData()??undefined});
      if(holdNextSave&&url.pathname==='/api/super-admin/customer-policy'&&req.method()==='POST'){
        holdNextSave=false;
        await new Promise(resolve=>{releaseHeldSave=resolve;notifyHeldSave();});
      }
      await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
    });
    await page.goto(origin+'/admin/customer-settings/');
    const tasks=page.locator('[name="planning.tasks_enabled"]');
    assert.equal(await tasks.inputValue(),'true');
    await tasks.selectOption('false');
    const planningSave=page.getByRole('button',{name:'Save planning modules'});
    await planningSave.focus();
    await planningSave.press('Enter');
    await page.getByText('Saved revision 2.',{exact:true}).waitFor();
    assert.equal(await planningSave.evaluate(el=>document.activeElement===el),true,'keyboard Save retains position after native acknowledgement');
    assert.equal(await page.locator('[data-policy=planning] legend + p').innerText(),'Current revision 2.');
    assert.equal((await read())[0].rows.find(r=>r.key==='planning.tasks_enabled').value,false);
    const writesAfterSave=browserWrites;
    // Clean navigation after a confirmed Save must never warn.
    let cleanPrompts=0;
    const cleanDialog=async dialog=>{cleanPrompts++;await dialog.accept();};
    page.on('dialog',cleanDialog);
    try{
      await page.getByRole('link',{name:'Back to dashboard'}).click();
      await page.getByRole('heading',{name:'Fictional dashboard'}).waitFor();
      assert.equal(cleanPrompts,0);assert.equal(browserWrites,writesAfterSave);
    }finally{page.off('dialog',cleanDialog);}
    await page.goto(origin+'/admin/customer-settings/');
    await tasks.click();
    await tasks.selectOption('true');
    await page.getByText('Unsaved changes.',{exact:true}).waitFor();
    assert.equal(await page.locator('[data-policy=planning] output').innerText(),'Unsaved changes.');
    assert.equal(await page.locator('[data-policy=planning] legend + p').innerText(),'Loaded revision 2');
    assert.equal(await tasks.inputValue(),'true');
    assert.equal(browserWrites,writesAfterSave);
    assert.equal((await read())[0].rows.find(r=>r.key==='planning.tasks_enabled').value,false);
    // Actual trusted link activation. On the baseline the navigation
    // silently discards the unsaved selection; corrected browser asks.
    let observedDialog=null,resolveDialog;
    const prompted=new Promise(resolve=>{resolveDialog=resolve;});
    const cancelNavigation=async dialog=>{
      observedDialog=dialog.type();await dialog.dismiss();resolveDialog('prompt-cancelled');
    };
    page.on('dialog',cancelNavigation);
    const left=page.waitForURL(origin+'/admin/',{timeout:5000}).then(()=> 'navigated').catch(()=> 'not-observed');
    try{
      await page.getByRole('link',{name:'Back to dashboard'}).click({noWaitAfter:true});
      const outcome=await Promise.race([prompted,left]);
      console.log('Actual dirty settings navigation '+JSON.stringify({outcome,observedDialog,url:page.url(),writes:browserWrites-writesAfterSave}));
      assert.equal(outcome,'prompt-cancelled','unsaved administrator form must not silently navigate');
      assert.equal(observedDialog,'beforeunload');
      assert.equal(page.url(),origin+'/admin/customer-settings/');
      assert.equal(await tasks.inputValue(),'true');assert.equal(browserWrites,writesAfterSave);
      assert.equal((await read())[0].rows.find(r=>r.key==='planning.tasks_enabled').value,false);
    }finally{page.off('dialog',cancelNavigation);}
    // Existing reload tests deliberately discard; accept native prompt.
    const reloadDiscard=async()=>{
      const accept=dialog=>dialog.accept();page.on('dialog',accept);
      try{await page.reload();}finally{page.off('dialog',accept);}
    };
    await reloadDiscard();
    assert.equal(await tasks.inputValue(),'false');
    assert.equal(await page.locator('[data-policy=planning] output').innerText(),'');
    assert.equal(await page.locator('[data-policy=planning] legend + p').innerText(),'Loaded revision 2');
    await tasks.selectOption('true');
    await page.getByText('Unsaved changes.',{exact:true}).waitFor();
    assert.equal(await page.locator('[data-policy=planning] legend + p').innerText(),'Loaded revision 2');
    assert.equal(await tasks.inputValue(),'true');
    assert.equal(browserWrites,writesAfterSave);
    assert.equal((await read())[0].rows.find(r=>r.key==='planning.tasks_enabled').value,false);
    await reloadDiscard();
    assert.equal(await tasks.inputValue(),'false');
    assert.equal(browserWrites,writesAfterSave);
    const suggestions=page.locator('[data-policy="suggestions"]');
    await suggestions.locator('[name="ai.wording_enabled"]').selectOption('true');
    const held=waitForHeldSave(),suggestionsSave=suggestions.getByRole('button');
    await suggestionsSave.focus();
    await suggestionsSave.press('Enter');
    await held;
    assert.equal(await suggestionsSave.isDisabled(),true);
    await tasks.focus();
    assert.equal(await tasks.evaluate(el=>document.activeElement===el),true);
    releaseHeldSave();
    await suggestions.getByText('Saved revision 2.',{exact:true}).waitFor();
    assert.equal(await tasks.evaluate(el=>document.activeElement===el),true,'a deliberate sibling focus during Save is preserved');
    assert.equal((await read())[2].reason,'policy-unavailable');
    const published=await status();
    assert.deepEqual(published.purposes.wording,{available:false,reason:'policy-unavailable'});
    assert.equal(published.purposes.translation.reason,'disabled');
    const registration=page.locator('[data-policy="registrationDraft"]');
    for(const width of [320,390]){
      await page.setViewportSize({width,height:850});
      await page.evaluate(()=>document.documentElement.style.fontSize='200%');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      assert.equal(await registration.locator('legend').evaluate(el=>getComputedStyle(el).overflowWrap),'normal');
    }
    await registration.getByText('Reservation time limit (milliseconds)',{exact:false}).first().waitFor();
    await registration.locator('[name=enabled]').selectOption('true');
    await registration.getByRole('button').click();
    await registration.getByText('Currency: Choose an option.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement.name),'currency');
    assert.equal(await registration.locator('[name=enabled]').inputValue(),'true');
    for(const [key,v] of Object.entries(value)){
      const field=registration.locator('[name="'+key+'"]');
      if(typeof v==='number')await field.fill(String(v));
      else await field.selectOption(String(v));
    }
    await registration.getByRole('button').click();
    await registration.getByText('Saved revision 3.',{exact:true}).waitFor();
    assert.equal(await registration.locator('[aria-invalid=true]').count(),0);
    assert.equal(await registration.locator('#registration-correction').count(),0);
    assert.equal(await registration.locator('[name=feeBasis] option:checked').innerText(),'Per ticket');
    assert.equal((await read())[1].feeBasis,'per_ticket');
    assert.equal((await read())[1].maxCapacity,10);
    // Actual enabled revision retained in this open form; disabled write
    // records only the existing disabled contract, without saving old terms.
    const otherBeforeDisabled=(await DB.prepare("SELECT * FROM customer_policy_publications WHERE kind<>? ORDER BY kind,revision").bind('registrationDraft').all()).results;
    const writesBeforeDisabled=browserWrites;
    await registration.locator('[name=enabled]').selectOption('false');
    await registration.getByRole('button').click();
    await registration.getByText('Saved revision 4.',{exact:true}).waitFor();
    assert.equal(browserWrites,writesBeforeDisabled+1);
    const disabledRow=await DB.prepare("SELECT revision,payload,recorded_at FROM customer_policy_publications WHERE kind=? ORDER BY revision DESC LIMIT 1").bind('registrationDraft').first();
    assert.equal(disabledRow.revision,4);
    assert.deepEqual(JSON.parse(disabledRow.payload),{enabled:false,revision:4,recordedAt:disabledRow.recorded_at});
    assert.equal((await read())[1],null);
    assert.equal(await registration.locator('[name=enabled]').inputValue(),'false');
    assert.equal(await registration.locator('[name=maxCapacity]').inputValue(),'10','same open form retains previously typed value');
    assert.equal(await registration.locator('[name=feeBasis]').inputValue(),'per_ticket');
    const notice='Saving with Disabled selected stores only that setting. Other values shown in this form are not saved and are cleared when you reload.';
    const beforeReloadNotice=await registration.getByText(notice,{exact:true}).count();
    await page.reload();
    assert.equal(await registration.locator('[name=enabled]').inputValue(),'false');
    assert.equal(await registration.locator('[name=maxCapacity]').inputValue(),'','fresh exact disabled revision clears unstored terms');
    assert.equal(await registration.locator('[name=feeBasis]').inputValue(),'');
    assert.equal(browserWrites,writesBeforeDisabled+1);
    assert.deepEqual((await DB.prepare("SELECT * FROM customer_policy_publications WHERE kind<>? ORDER BY kind,revision").bind('registrationDraft').all()).results,otherBeforeDisabled);
    console.log('Native disabled revision4 only enabled=false; old open-form values retained, reload clears; unrelated groups and write count unchanged.');
    assert.equal(beforeReloadNotice,1,'disabled Save must explain retained values are not stored');
    assert.equal(await registration.getByText(notice,{exact:true}).isVisible(),true,'disabled terms guidance remains on fresh revision');
    assert.equal(await page.locator('form[data-policy="planning"]').getByText(notice,{exact:true}).count(),0);
    assert.equal(await suggestions.getByText(notice,{exact:true}).count(),0);
    await tasks.selectOption('true');
    assert.equal((await write('planning',plan,2)).ok,true);
    await page.getByRole('button',{name:'Save planning modules'}).click();
    await page.getByText(/Settings changed/).waitFor();
    assert.equal(await tasks.inputValue(),'true');
    const writesAfterConflict=browserWrites;
    await tasks.selectOption('false');
    assert.match(await page.locator('[data-policy=planning] output').innerText(),/Settings changed/);
    assert.equal(await page.getByRole('button',{name:'Save planning modules'}).isDisabled(),true);
    assert.equal(browserWrites,writesAfterConflict);
    assert.equal((await read())[0].rows.find(r=>r.key==='planning.tasks_enabled').value,true);
    // Revocation is strictly confined to this disposable native fixture. The
    // separate read still works, but the genuine scoped Save denies the edit.
    await DB.prepare("UPDATE operator_settings_scopes SET revoked_at=? WHERE subject=? AND action='settings.edit'").bind(Date.now(),OWNER).run();
    await suggestions.locator('[name="ai.wording_enabled"]').selectOption('false');
    const writesBeforeDenied=browserWrites;
    await suggestionsSave.focus();
    await suggestionsSave.press('Enter');
    await suggestions.getByText('Save denied. Check your verification and permissions.',{exact:true}).waitFor();
    assert.equal(await suggestionsSave.isEnabled(),true);
    assert.equal(await suggestionsSave.evaluate(el=>document.activeElement===el),true,'keyboard Save retains position after retryable denial');
    assert.equal(await suggestions.locator('[name="ai.wording_enabled"]').inputValue(),'false');
    assert.equal(browserWrites,writesBeforeDenied+1);
    assert.deepEqual((await status()).purposes.wording,{available:false,reason:'policy-unavailable'});
  }
});

test('no dispatch without current assurance, no false acknowledgement',async()=>{
  let calls=0;
  const env={APP_ENV:'development',CUSTOMER_POLICY_PUBLICATION:'enabled',OPERATOR_NATIVE_OWNER_ID:'fiction',
    CUSTOMER_POLICY_ADMIN:{fetch:()=>{calls++;return Response.json({group:'planning',revision:9},{status:201});}}};
  const now=Date.now();
  const form={group:'planning',operation:crypto.randomUUID(),expectedRevision:0,value:{}};
  const proof={subject:'fiction',issuedAt:now-100,expiresAt:now+10000};
  assert.equal((await submitCustomerPolicy(env,{...proof,expiresAt:now},form)).reason,'denied');
  assert.equal((await submitCustomerPolicy({...env,APP_ENV:'production'},proof,form)).reason,'unavailable');
  assert.equal(calls,0);
  assert.equal((await submitCustomerPolicy(env,proof,form)).reason,'unavailable');
  assert.equal(calls,1);
});

import {handlePolicySave} from '../workers/application/admin-policy-save.mjs';
import {saveCustomerPolicy} from '../src/lib/admin-policy-save.mjs';

test('Save client through native handler with fictional identity and simulated private acknowledgement',async t=>{
  const origin='https://shubhavele.life';
  const env={APP_ENV:'production',APP_ORIGIN:origin,OPERATOR_MFA_MODE:'native-owner',
    OPERATOR_TOTP_OWNER_ID:'fiction',OPERATOR_NATIVE_OWNER_ID:'fiction',
    CUSTOMER_POLICY_PUBLICATION:'enabled',NATIVE_POLICY_SAVE:'enabled'};
  let calls=0;
  env.CUSTOMER_POLICY_ADMIN={async fetch(req){
    calls++;
    const body=await req.json();
    assert.equal(body.subject,'fiction');
    assert.equal(body.sessionId,undefined);
    assert.equal(body.action,'publishCustomerPolicy');
    return Response.json({group:body.group,revision:1},{status:201});
  }};
  const user=()=>({emailVerified:true,id:'fiction'});
  const proof=()=>({sessionId:'fake',subject:'fiction',issuedAt:Date.now()-50,expiresAt:Date.now()+5000});
  let site='same-origin',verify=proof;
  t.mock.method(globalThis,'fetch',(path,init)=>{
    assert.equal(path,'/api/super-admin/customer-policy');
    return handlePolicySave(new Request(origin+path,{...init,headers:{...init.headers,
      origin,'sec-fetch-site':site}}),env,user,verify);
  });
  const save=()=>saveCustomerPolicy({group:'registrationDraft',expectedRevision:0,
    operation:crypto.randomUUID(),value:{enabled:false}});
  assert.deepEqual(await save(),{ok:true,group:'registrationDraft',revision:1});
  site='cross-site';
  assert.equal((await save()).reason,'denied');
  site='same-origin';
  verify=()=>null;
  assert.equal((await save()).reason,'denied');
  verify=()=>({...proof(),subject:'other'});
  assert.equal((await save()).reason,'denied');
  verify=proof;
  const malformed=()=>new Request(origin+'/api/super-admin/customer-policy',{
    method:'POST',headers:{origin,'sec-fetch-site':'same-origin','x-policy-action':'save',
      'content-type':'application/json'},body:'{'});
  const anonymous=malformed();
  assert.equal((await handlePolicySave(anonymous,env,()=>null,proof)).status,403);
  assert.equal(anonymous.bodyUsed,false);
  const unverified=malformed();
  assert.equal((await handlePolicySave(unverified,env,user,()=>null)).status,403);
  assert.equal(unverified.bodyUsed,false);
  assert.equal((await handlePolicySave(malformed(),env,user,proof)).status,400);
  delete env.NATIVE_POLICY_SAVE;
  assert.equal((await save()).reason,'denied');
  assert.equal(calls,1);
});
