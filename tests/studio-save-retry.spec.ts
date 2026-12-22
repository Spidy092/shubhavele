import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

type CeremonyFixtureDraft=ReturnType<typeof normalizeInvitation>&{
  ceremonies:{id:string;enabled:boolean;title:string;date:string;time:string;timeZone:string;venue:string}[];
};

async function editor(page:Page,{holdRetry=false}={}){
  const id='draft-save-retry-fixture';
  const actor={id:'retry-fixture-owner',email:'draft@example.invalid',emailVerified:true};
  let draft=normalizeInvitation({templateId:'naadu',title:'Last confirmed title',ceremonies:[
    {id:'mehendi',enabled:true,title:'ಮೆಹೆಂದಿ',date:'2028-02-14',time:'17:00',timeZone:'Asia/Kolkata',venue:'Courtyard'}
  ]}) as CeremonyFixtureDraft;
  let version=1,attempts=0,writes=0,failNext=true;
  let release=()=>{};
  const waitForRetry=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/**', async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/api/auth/capabilities')return out({password:true,google:true});
    if(p==='/api/auth/link-social')return out({error:'too_many_requests'},429);
    if(p==='/api/auth/get-session')return out({user:actor,session:{}});
    if(p==='/api/templates')return out({templates:[{id:'naadu',name:'Naadu'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(p==='/api/invitations')return out({invitations:[{id,title:draft.title,templateId:draft.templateId,version}]});
    if(p.endsWith('/previews'))return out({previews:[]});
    if(p.endsWith('/publication'))return out({state:'not-published',entitled:false});
    if(p.endsWith('/orders'))return out({order:null});
    if(p!=='/api/invitations/'+id)return out({error:'not_found'},404);
    if(req.method()==='PUT'){
      attempts++;
      const data=req.postDataJSON();
      if(data.version!==version)return out({error:'version_conflict',version,draft},409);
      if(failNext){failNext=false;return route.abort('failed');}
      if(holdRetry&&attempts===2)await waitForRetry;
      draft=normalizeInvitation(data.draft,{templateId:'naadu'}) as CeremonyFixtureDraft;version++;writes++;
    }
    return out({id,version,draft});
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.getByRole('heading',{name:'Ceremonies',exact:true})).toBeVisible();
  return {release,attempts:()=>attempts,writes:()=>writes,read:()=>structuredClone(draft)};
}

const failure=(page:Page)=>page.getByText('Changes couldn’t be saved.',{exact:false});

test('the draft failure message clears only after the retry is acknowledged',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await editor(page,{holdRetry:true});
  const title=page.getByRole('textbox',{name:'Invitation title',exact:true});
  await title.fill('Unsaved local title');
  await expect(page.locator('#save-state')).toHaveText('Not saved');
  await expect(failure(page)).toBeVisible();
  expect(api.writes()).toBe(0);
  expect(api.read().title).toBe('Last confirmed title');
  await expect(title).toHaveValue('Unsaved local title');

  await title.fill('Local title after retry');
  await expect(page.locator('#save-state')).toHaveText('Saving…');
  await expect(failure(page)).toBeVisible();
  await expect(page.getByRole('button',{name:'Retry saving'})).toBeDisabled();
  expect(api.writes()).toBe(0);
  api.release();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(failure(page)).toBeHidden();
  expect(api.attempts()).toBe(2);
  expect(api.writes()).toBe(1);
  expect(api.read().title).toBe('Local title after retry');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('retry saving keeps the unsaved ceremony values without asking for a repeat edit',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await editor(page);
  const time=page.getByLabel('Ceremony 1 time',{exact:true});
  await time.fill('18:20');
  await expect(page.locator('#save-state')).toHaveText('Not saved');
  expect(api.read().ceremonies[0].time).toBe('17:00');
  await expect(time).toHaveValue('18:20');
  const retry=page.getByRole('button',{name:'Retry saving',exact:true});
  await expect(retry).toBeVisible();
  await page.getByRole('button',{name:'Account',exact:true}).click();
  await page.getByRole('button',{name:'Link Google',exact:true}).click();
  const unrelatedAlert=page.locator('#studio-error');
  await expect(unrelatedAlert).toContainText('Too many requests');
  await retry.click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(unrelatedAlert).toContainText('Too many requests');
  await expect(retry).toBeHidden();
  await expect(page.locator('#save-state')).toBeFocused();
  expect(api.attempts()).toBe(2);
  expect(api.writes()).toBe(1);
  expect(api.read().ceremonies[0]).toMatchObject({id:'mehendi',title:'ಮೆಹೆಂದಿ',time:'18:20',timeZone:'Asia/Kolkata'});
  await page.reload();
  await expect(time).toHaveValue('18:20');
});
