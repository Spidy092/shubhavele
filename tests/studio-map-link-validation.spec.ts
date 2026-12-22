import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';
const original='https://maps.example.invalid/old';
const ownerId='fixture-map-owner';

async function editor(page:Page){
  const id='fixture-private-map-draft';
  const actor={id:ownerId,email:'owner@example.invalid',emailVerified:true};
  let draft=normalizeInvitation({templateId:'classic-ivory',title:'A private invitation',venue:'Keep this venue',mapUrl:original});
  let version=1,attempts=0,writes=0;
  await page.route('**/api/**',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/api/auth/capabilities')return out({password:true,google:false});
    if(p==='/api/auth/get-session')return out({user:actor,session:{}});
    if(p==='/api/templates')return out({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(p==='/api/invitations')return out({invitations:[{id,title:draft.title,templateId:draft.templateId,version}]});
    if(p.endsWith('/previews'))return out({previews:[]});
    if(p.endsWith('/publication'))return out({state:'not-published',entitled:false});
    if(p.endsWith('/orders'))return out({order:null});
    if(p!=='/api/invitations/'+id)return out({error:'not_found'},404);
    if(req.method()==='PUT'){
      attempts++;
      const data=req.postDataJSON();
      if(data.version!==version)return out({error:'version_conflict',version,draft},409);
      try{draft=normalizeInvitation(data.draft,{templateId:'classic-ivory'});}
      catch{return out({error:'invalid_invitation_content'},400);}
      version++;writes++;
    }
    return out({id,version,draft});
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
  return {attempts:()=>attempts,writes:()=>writes,read:()=>structuredClone(draft)};
}

const map=(page:Page)=>page.locator('input[name="mapUrl"]');
const save=(page:Page)=>page.getByRole('button',{name:'Save changes',exact:true});
const status=(page:Page)=>page.locator('#save-state');

test('the current Map URL block gives an actionable HTTPS hint without submitting unrelated changes',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await editor(page);
  const input=map(page);
  await input.fill('http://maps.example.invalid/unchecked');
  await expect(status(page)).toHaveText('Not saved');
  expect(api.attempts()).toBe(0);
  expect(api.read().mapUrl).toBe(original);
  await expect(input).toHaveAttribute('aria-invalid','true');
  await expect(input).toHaveAccessibleDescription(/HTTPS.*without a username or password/i);
  await page.locator('#draft-form').getByLabel('Venue',{exact:true}).fill('Restored after fixing the map');
  await save(page).click();
  await expect(input).toBeFocused();
  expect(api.attempts()).toBe(0);
  expect(api.read().venue).toBe('Keep this venue');
  await input.fill('https://maps.example.invalid/new?q=Banashankari');
  await expect(status(page)).toHaveText('Saved');
  expect(api.writes()).toBe(1);
  expect(api.read()).toMatchObject({mapUrl:'https://maps.example.invalid/new?q=Banashankari',venue:'Restored after fixing the map'});
  await expect(input).not.toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#map-link-error')).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('the optional Map URL rejects credentials and malformed locations but can be removed',async({page})=>{
  const api=await editor(page);
  for(const invalid of ['https://fixture-user:fixture-pass@maps.example.invalid/','https://maps.example.invalid/a b','https://']){
    expect(()=>normalizeInvitation({...api.read(),mapUrl:invalid})).toThrow(/mapUrl.*absolute HTTPS URL/);
    await map(page).fill(invalid);
    await expect(status(page)).toHaveText('Not saved');
    await expect(map(page)).toHaveAccessibleDescription(/HTTPS/i);
    expect(api.attempts()).toBe(0);
  }
  await map(page).fill('');
  await expect(status(page)).toHaveText('Saved');
  expect(api.writes()).toBe(1);
  expect(api.read()).toMatchObject({mapUrl:'',venue:'Keep this venue'});
  expect(renderInvitationHtml(api.read(),{preview:true})).not.toContain(original);
  await page.reload();
  await expect(map(page)).toHaveValue('');
  await expect(page.locator('#draft-form').getByLabel('Venue',{exact:true})).toHaveValue('Keep this venue');
});
