import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
import { chromium,expect } from '@playwright/test';
import {createApp} from '../workers/application/index.mjs';
import {apply,subscription,checkoutEnvironment} from '../workers/application/commerce.mjs';

const origin='https://localhost:8788';
const path='/api/admin/commerce';
async function fixture(t){
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'commerce',modules:true,
    compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
  t.after(()=>mf.dispose());
  const DB=await mf.getD1Database('DB','commerce');
  for(const name of (await fs.readdir('workers/application/migrations')).sort()){
    const sql=(await fs.readFile('workers/application/migrations/'+name,'utf8')).replace(/^\s*--.*$/gm,'');
    await DB.batch(sql.split(';').filter(s=>s.trim()).map(s=>DB.prepare(s)));
  }
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,0,0)')
    .bind('customer','Customer','test@example.test').run();
  const env={DB,APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',TEST_COMMERCE:'enabled',
    OPERATOR_ACCESS:{async fetch(request){
      const {subject,action}=await request.json();
      const allowed={author:['draft','submit','activate','retire'],reviewer:['approve'],support:['subscribe','cancel','suspend','restore','renew']};
      if(!(subject in allowed) || (action!=='read'&&!allowed[subject].includes(action)))return new Response('',{status:403});
      return Response.json({subject,action,mfaVerified:true,expiresAt:Date.now()+60000});
    }}};
  const app=createApp({getIdentity:async req=>({id:req.headers.get('cookie'),emailVerified:true})});
  const call=(actor,body,url=path)=>app.fetch(new Request(origin+url,{method:body?'POST':'GET',
    headers:{Origin:origin,Cookie:actor,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);
  return {call,env,DB};
}
const draft={action:'draft',target:'test-flowers',expected:0,amountPaisa:14000,days:8,subscriptionDays:20,reason:'Fixture terms'};
test('DEV-07: scoped access, concurrent edits, pinned subscriptions, expiry and cancellation',async t=>{
  const {call,env,DB}=await fixture(t);
  assert.equal((await call('customer')).status,403);
  assert.equal((await call('customer',draft)).status,403);
  env.APP_ENV='production';
  assert.equal((await call('author')).status,404);
  env.APP_ENV='development';
  const access=env.OPERATOR_ACCESS;
  for(const patch of [{mfaVerified:false},{expiresAt:1},{subject:'another'},{action:'retire'}]){
    env.OPERATOR_ACCESS={fetch:()=>Response.json({mfaVerified:true,expiresAt:Date.now()+5000,subject:'author',action:'read',...patch})};
    assert.equal((await call('author')).status,403);
  }
  env.OPERATOR_ACCESS=access;
  assert.equal((await call('author',{...draft,amountPaisa:0})).status,400);
  const concurrent=await Promise.all([call('author',draft),call('author',draft)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  const mutate=(actor,action,expected,extra={})=>call(actor,{action,expected,reason:'Test adjustment',target:draft.target,...extra});
  assert.equal((await mutate('author','submit',1)).status,200);
  const counts=async()=> (await (await call('author')).json()).counts;
  assert.deepEqual(await counts(),{review:1,subscriptions:0,expiredSites:0});
  assert.equal((await mutate('author','activate',2)).status,409);
  assert.equal((await mutate('author','approve',2)).status,403);
  assert.equal((await mutate('reviewer','approve',2)).status,200);
  assert.equal((await mutate('author','activate',3)).status,200);
  assert.equal((await checkoutEnvironment(env)).PAYMENT_PRICE_PAISA,'14000');
  const grant={target:'customer',reference:'test-receipt',offer:draft.target};
  const first=await (await mutate('support','subscribe',4,grant)).json();
  assert.equal(first.terms.until-first.terms.from,20*86400000);
  assert.equal((await subscription(DB,'customer',first.terms.until)).state,'expired');
  assert.equal((await mutate('support','subscribe',5,grant)).status,409);
  const next=await (await mutate('support','subscribe',5,{...grant,reference:'test-next'})).json();
  assert.equal(next.terms.from,first.terms.until);
  assert.equal((await subscription(DB,'customer',first.terms.until-1)).periodEndsAt,first.terms.until);
  assert.equal((await subscription(DB,'customer',first.terms.until)).from,next.terms.from);
  assert.equal((await subscription(DB,'customer',next.terms.until)).state,'expired');
  assert.deepEqual(await counts(),{review:0,subscriptions:1,expiredSites:0});
  assert.equal((await mutate('author','retire',6)).status,200);
  assert.equal((await checkoutEnvironment(env)).PAYMENT_PRICE_PAISA,undefined);
  assert.equal((await (await call('customer',null,'/api/subscription')).json()).state,'active');
  const account={target:'customer'};
  assert.equal((await mutate('author','suspend',7,account)).status,403);
  assert.equal((await mutate('support','suspend',7,account)).status,200);
  assert.equal((await subscription(DB,'customer')).state,'suspended');
  assert.equal((await counts()).subscriptions,0);
  await assert.rejects(apply(DB,'support',{...account,action:'restore',expected:8,reason:'Late restoration'},next.terms.until),{status:409});
  assert.equal((await mutate('support','restore',8,account)).status,200);
  const restored=await subscription(DB,'customer');
  assert.equal(restored.state,'active');
  assert.equal(restored.from,first.terms.from);
  assert.equal(restored.until,next.terms.until);
  assert.equal((await mutate('support','cancel',9,{target:'customer'})).status,200);
  assert.equal((await subscription(DB,'customer')).state,'cancelled');
  assert.equal((await counts()).subscriptions,0);
  const copy=await mutate('author','draft',10,{source:draft.target,target:'test-restored',amountPaisa:1});
  assert.equal((await copy.json()).terms.amountPaisa,14000);
  assert.equal((await mutate('author','activate',11,{target:'test-restored'})).status,409);
  assert.equal((await subscription(DB,'other')).state,'unconfigured');
  assert.equal((await DB.prepare('SELECT count(*) AS n FROM entitlements').first()).n,0);
});

test('DEV-07: dashboard author and reviewer use separate sessions on five widths',async t=>{
  const {call,DB}=await fixture(t);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  async function open(actor){
    const context=await browser.newContext({viewport:{width:320,height:850}});
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      if(['/app/studio.css','/app/commerce.js'].includes(url.pathname))return route.fulfill({path:'public'+url.pathname});
      if(!url.pathname.startsWith(path))return route.abort();
      const response=await call(actor,req.postDataJSON(),url.pathname+url.search);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    const page=await context.newPage();
    await page.goto(origin+path+'/dashboard');
    await expect(page.locator('#notice')).toHaveText('Records refreshed.');
    return page;
  }
  const author=await open('author');
  const send=async(page,action)=>{
    await page.locator('[name=action]').selectOption(action);
    await page.locator('[name=target]').fill(draft.target);
    await page.locator('[name=reason]').fill('Synthetic review');
    await page.getByRole('button',{name:'Confirm change'}).click();
    await expect(page.locator('#history li').first()).toContainText(' · '+action+' · ');
  };
  for(const key of ['amountPaisa','days','subscriptionDays'])await author.locator('[name='+key+']').fill(String(draft[key]));
  const source=author.locator('[name=source]');
  await source.fill('   ');
  await expect(author.locator('[name=amountPaisa]')).toBeEnabled();
  await source.fill('test-earlier');
  await expect(author.locator('[name=amountPaisa]')).toBeDisabled();
  await source.fill('   ');
  await author.locator('[name=validUntil]').fill('2099-06-01T12:30');
  await send(author,'draft');
  await expect(author.locator('#history')).toContainText('2099-06-01T12:30:00.000Z');
  await send(author,'submit');
  const reviewer=await open('reviewer');
  await send(reviewer,'approve');
  await author.locator('#refresh').click();
  await expect(author.locator('#history li')).toHaveCount(3);
  await send(author,'activate');
  await expect(author.locator('#current')).toContainText('INR 140.00');
  const grant=await call('support',{action:'subscribe',target:'customer',expected:4,
    reason:'Synthetic grant',offer:draft.target,reference:'test-ui-grant'});
  assert.equal(grant.status,200);
  await DB.prepare('INSERT INTO commerce_events VALUES (6,?,?,?,?,?,?,?)')
    .bind('renew','support','Fixture summary','site:fixture-site','test-ui-renewal',
      JSON.stringify({until:Date.UTC(2027,0,15)}),Date.now()).run();
  const support=await open('support');
  await support.locator('#view').selectOption('subscriptions');
  await expect(support.locator('#records')).toContainText('customer · active');
  await support.getByRole('button',{name:'Prepare subscribe'}).click();
  await expect(support.locator('[name=offer]')).toHaveValue(draft.target);
  const action=support.locator('[name=action]');
  const target=support.locator('[name=target]');
  for (const operation of ['subscribe','cancel','suspend','restore']) {
    await action.selectOption(operation);
    await target.fill('  customer  ');
    await expect(support.locator('#summary')).toContainText('subscribe · Term ends');
  }
  await action.selectOption('renew');
  await target.fill('fixture-site');
  await expect(support.locator('#summary')).toContainText('renew · Term ends 2027-01-15');
  await expect(support.locator('#summary')).toContainText('Expired links will become public again');
  for (const saved of [false,true]) {
    await author.route('**/api/admin/commerce',route =>
      saved && route.request().method()==='POST' ? route.fulfill({json:{sequence:7}}) : route.abort());
    await author.locator('[name=action]').selectOption('retire');
    await author.locator('[name=target]').fill(draft.target);
    await author.locator('[name=reason]').fill('Test network failure');
    const confirm=author.getByRole('button',{name:'Confirm change'});
    await confirm.click();
    await expect(author.locator('#notice')).toContainText(saved?'Change recorded. Refresh failed':'Save status unknown');
    await expect(confirm).toBeDisabled();
    await author.unroute('**/api/admin/commerce');
    await author.locator('#refresh').click();
    await expect(confirm).toBeEnabled();
  }
  for(const width of [320,360,390,768,1440]){
    await author.setViewportSize({width,height:850});
    assert.ok(await author.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await author.screenshot({path:'/tmp/commerce-'+width+'.png',fullPage:true});
  }
});

test('DEV-07: current records survive audit window rollover and enforce operator scope',async t=>{
  const {DB,call}=await fixture(t);
  const list=(query,actor='support')=>call(actor,null,path+'?view='+query);
  assert.equal((await list('offers','customer')).status,403);
  for(const query of ['invalid','hosting&page=-1','offers&page=1.5'])
    assert.equal((await list(query)).status,400);
  await DB.batch(Array.from({length:52},(_,i)=>DB.prepare(
    "INSERT INTO commerce_events VALUES (?,'subscribe','support','fixture',?,NULL,?,?)")
    .bind(i+1,'account:user_'+i,JSON.stringify({until:i?Date.now()+86400000+i:1}),i)));
  const pages=await Promise.all([0,1,2].map(async page=>(await list('subscriptions&page='+page)).json()));
  assert.deepEqual(pages.map(p=>p.more),[true,true,false]);
  assert.equal(new Set(pages.flatMap(p=>p.records.map(r=>r.target))).size,52);
  assert.deepEqual((await (await list('subscriptions&q=user_0')).json()).records,
    [{target:'user_0',deadline:1,status:'expired'}]);
  assert.deepEqual((await (await list('hosting')).json()).records,[]);
});

test('REQ-060: design review counts frozen versions and flags missing and incompatible revisions',async t=>{
  const {DB,call}=await fixture(t);
  for(let n=1;n<=4;n++){
    const id='invite'+n;
    await DB.prepare("INSERT INTO invitations VALUES (?,'owner',?,'other','{}',1,0,0)").bind(id,id).run();
    if(n!==4) await DB.prepare('INSERT INTO revisions VALUES (?,?,1,?,0)').bind(id,id,
      JSON.stringify({templateId:'naadu',privateText:'secret',_versions:{schema:1,template:1,renderer:n===3?9:1}})).run();
    await DB.prepare("INSERT INTO publication_live VALUES (?,?,1,?,'live',?,0)").bind(id,id,id,n===1?1:Date.now()+86400000).run();
  }
  const url=path+'?view=designs';
  assert.equal((await call('customer',null,url)).status,403);
  const {records}=await (await call('reviewer',null,url)).json();
  assert.equal(records.length,3);
  assert.equal(records.filter(row=>row.status==='Review required').length,2);
  assert.deepEqual(records.find(row=>row.status==='Pinned'),
    {target:'naadu',template:1,schema:1,renderer:1,sites:2,expired:1,status:'Pinned'});
  assert.ok(!JSON.stringify(records).includes('secret'));
});

test('REQ-040: reviewed UTC sale window gates activation and grants without cutting existing terms',async t=>{
  const {DB,env,call}=await fixture(t);
  const now=Date.now(),validFrom=now+60000,validUntil=validFrom+60000;
  for(const dates of [{validFrom,validUntil:validFrom},{validFrom:'future'},{validUntil:now},{validUntil:null}]){
    await assert.rejects(apply(DB,'author',{...draft,...dates},now),{status:400});
  }
  await apply(DB,'author',{...draft,validFrom,validUntil},now);
  await apply(DB,'author',{...draft,action:'submit',expected:1},now);
  await apply(DB,'reviewer',{...draft,action:'approve',expected:2},now);
  const activate={...draft,action:'activate',expected:3};
  await assert.rejects(apply(DB,'author',activate,validFrom-1),{status:409});
  await assert.rejects(apply(DB,'author',activate,validUntil),{status:409});
  await apply(DB,'author',activate,validFrom);
  assert.equal((await checkoutEnvironment(env,validFrom)).PAYMENT_PRICE_PAISA,'14000');
  const grant={action:'subscribe',expected:4,target:'customer',reason:'Synthetic grant',offer:draft.target,reference:'test-window'};
  await apply(DB,'support',grant,validUntil-1);
  const expired=await checkoutEnvironment(env,validUntil);
  assert.equal(expired.PAYMENT_PRICE_PAISA,undefined);
  assert.equal(expired.retiredPrice,'14000');
  await assert.rejects(apply(DB,'support',{...grant,expected:5,reference:'test-late'},validUntil),{status:409});
  assert.equal((await subscription(DB,'customer',validUntil)).state,'active');
  const copy=await apply(DB,'author',{...draft,source:draft.target,target:'test-replacement',expected:5},validUntil);
  assert.equal(copy.terms.validUntil,undefined);
  assert.equal((await call('customer',null,path+'?view=orders')).status,403);
});

test('REQ-042: customer history paginates only own purchases and never returns provider secrets',async t=>{
  const {DB,call,env}=await fixture(t);
  await DB.prepare("INSERT INTO invitations VALUES ('site','customer','public','naadu','{}',1,0,0)").run();
  await DB.prepare("INSERT INTO revisions VALUES ('rev','site',1,'{}',0)").run();
  await DB.batch(Array.from({length:11},(_,i)=>DB.prepare(`INSERT INTO payment_orders
    (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,payment_session_id,created_at,expires_at)
    VALUES (?,'site','rev',100,'INR','cashfree_sandbox',?,'expired','sensitive',?,999)`).bind('order'+i,'key'+i,i)));
  const url='/api/account/orders';
  const read=async(actor,suffix='')=>(await call(actor,null,url+suffix)).json();
  assert.deepEqual(await read('other','?owner=customer'),{orders:[],more:false});
  const page=await read('customer');
  assert.equal(page.more,true);
  assert.equal(page.orders.length,10);
  assert.equal(page.orders[0].orderId,'order10');
  assert.ok(!JSON.stringify(page).includes('sensitive'));
  assert.equal((await read('customer','?page=1')).orders[0].orderId,'order0');
  assert.equal((await call('customer',null,url+'?page=-1')).status,400);
  env.TEST_COMMERCE='disabled';
  assert.equal((await call('customer',null,url)).status,404);
});

test('REQ-055: QR download requires a verified invitation owner and a local environment',async t=>{
  const {DB,call,env}=await fixture(t);
  const id=crypto.randomUUID(),url='/api/invitations/'+id+'/qr';
  await DB.prepare("INSERT INTO invitations VALUES (?,'customer',?,'naadu','{}',1,0,0)").bind(id,crypto.randomUUID()).run();
  assert.equal((await call('other',null,url)).status,404);
  const unverified=createApp({getIdentity:async()=>({id:'customer',emailVerified:false})});
  assert.equal((await unverified.fetch(new Request(origin+url),env)).status,403);
  env.AUTH_LOCAL_DEV='false';
  assert.equal((await call('customer',null,url)).status,404);
});
