import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

type CeremonyFixtureDraft=ReturnType<typeof normalizeInvitation>&{
  ceremonies:{id:string;enabled:boolean;title:string;date:string;time:string;timeZone:string;venue:string}[];
};

async function editor(page:Page){
  const id='draft-reload-fixture',actor={id:'draft-fixture-owner',email:'draft@example.invalid',emailVerified:true};
  const draft=normalizeInvitation({templateId:'naadu',title:'Original invitation',ceremonies:[
    {id:'muhurtham',enabled:true,title:'ಮುಹೂರ್ತ',date:'2028-02-14',time:'07:00',timeZone:'Asia/Kolkata',venue:'Courtyard'}
  ]}) as CeremonyFixtureDraft;
  const first={id,version:1,draft};
  let current={id,version:2,draft:{...draft,title:'Server version from another tab'}};
  let reads=0;
  let acceptedWrites=0;
  let release=()=>{};
  const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/**', async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/api/auth/capabilities')return out({password:true,google:false});
    if(p==='/api/auth/get-session')return out({user:actor,session:{}});
    if(p==='/api/templates')return out({templates:[{id:'naadu',name:'Naadu'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(p==='/api/invitations')return out({invitations:[{id,title:draft.title,templateId:draft.templateId,version:1}]});
    if(p.endsWith('/previews'))return out({previews:[]});
    if(p.endsWith('/publication'))return out({state:'not-published',entitled:false});
    if(p.endsWith('/orders'))return out({order:null});
    if(p!=='/api/invitations/'+id)return out({error:'not_found'},404);
    if(req.method()==='GET'){
      reads++;
      if(reads===1)return out(first);
      const snapshot=structuredClone(current);
      if(reads===2)await held;
      return out(snapshot);
    }
    if(req.method()==='PUT'){
      const data=req.postDataJSON();
      if(data.version!==current.version)return out({error:'version_conflict',version:current.version,draft:current.draft},409);
      current={...current,version:current.version+1,draft:normalizeInvitation(data.draft,{templateId:'naadu'}) as CeremonyFixtureDraft};
      acceptedWrites++;
      return out(current);
    }
    return out({error:'not_found'},404);
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.getByRole('heading',{name:'Ceremonies',exact:true})).toBeVisible();
  return {release,reads:()=>reads,writes:()=>acceptedWrites,read:()=>structuredClone(current)};
}

async function beginReload(page:Page){
  await page.getByRole('textbox',{name:'Invitation title',exact:true}).fill('Edits from before reload');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(page.locator('#conflict')).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Use saved version',exact:true}).click();
}

test('a delayed saved-version reload cannot silently discard a ceremony edit made after confirmation',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await editor(page);
  await beginReload(page);
  await expect.poll(api.reads).toBe(2);
  const time=page.getByLabel('Ceremony 1 time',{exact:true});
  await time.fill('08:45');
  const reload=page.locator('[data-action="conflict-reload"]');
  api.release();
  await expect(reload).toBeEnabled();
  await expect(time).toHaveValue('08:45');
  await expect(page.getByRole('textbox',{name:'Invitation title',exact:true})).toHaveValue('Edits from before reload');
  await expect(page.locator('#conflict')).toBeVisible();
  await expect(page.locator('#studio-error')).toContainText('Your edits are still here');
  expect(api.writes()).toBe(0);
  expect(api.read().draft.ceremonies[0].time).toBe('07:00');

  page.once('dialog',dialog=>dialog.dismiss());
  await reload.click();
  await expect(time).toHaveValue('08:45');
  expect(api.reads()).toBe(2);

  page.once('dialog',dialog=>dialog.accept());
  await reload.click();
  await expect(page.locator('#conflict')).toBeHidden();
  await expect(page.getByRole('textbox',{name:'Invitation title',exact:true})).toHaveValue('Server version from another tab');
  await expect(time).toHaveValue('07:00');
  expect(api.writes()).toBe(0);
});

test('an earlier delayed reload cannot roll back a later explicit overwrite',async({page})=>{
  const api=await editor(page);
  await beginReload(page);
  await expect.poll(api.reads).toBe(2);
  const time=page.getByLabel('Ceremony 1 time',{exact:true});
  await time.fill('09:30');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Save my edits over it',exact:true}).click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  expect(api.read().version).toBe(3);
  expect(api.read().draft.ceremonies[0].time).toBe('09:30');

  const reload=page.locator('[data-action="conflict-reload"]');
  api.release();
  await expect(reload).toBeEnabled();
  await expect(time).toHaveValue('09:30');
  await time.fill('09:45');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  expect(api.read().version).toBe(4);
  expect(api.read().draft.ceremonies[0].time).toBe('09:45');
  expect(api.writes()).toBe(2);
});
