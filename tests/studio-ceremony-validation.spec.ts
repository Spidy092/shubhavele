import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

type CeremonyFixtureDraft=ReturnType<typeof normalizeInvitation>&{
  ceremonies:{id:string;enabled:boolean;title:string;date:string;time:string;timeZone:string;venue:string}[];
};

async function editor(page:Page){
  const id='ceremony-validation-fixture';
  const actor={id:'ceremony-fixture-owner',email:'studio@example.invalid',emailVerified:true};
  let version=1;
  let writes=0;
  let draft=normalizeInvitation({templateId:'naadu',title:'A synthetic wedding',ceremonies:[
    {id:'mehendi',enabled:true,title:'Mehendi ಕನ್ನಡ',date:'2028-02-14',time:'17:00',timeZone:'Asia/Kolkata',venue:'Courtyard'},
    {id:'reception',enabled:false,title:'Later reception',date:'2028-02-15',time:'',timeZone:'',venue:'Hall'}
  ]}) as CeremonyFixtureDraft;
  await page.route('**/api/**', async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/api/auth/capabilities')return out({password:true,google:false});
    if(p==='/api/auth/get-session')return out({user:actor,session:{}});
    if(p==='/api/templates')return out({templates:[{id:'naadu',name:'Naadu'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(p==='/api/invitations')return out({invitations:[{id,title:draft.title,templateId:draft.templateId,version}]});
    if(p.endsWith('/previews'))return out({previews:[]});
    if(p.endsWith('/publication'))return out({state:'not-published',entitled:false});
    if(p.endsWith('/orders'))return out({order:null});
    if(p!=='/api/invitations/'+id)return out({error:'not_found'},404);
    if(req.method()==='PUT'){
      writes++;
      const data=req.postDataJSON();
      if(data.version!==version)return out({error:'version_conflict',version,draft},409);
      try { draft=normalizeInvitation(data.draft,{templateId:'naadu'}) as CeremonyFixtureDraft; } catch {
        return out({error:'invalid_invitation_content'},400);
      }
      version++;
    }
    return out({id,version,draft});
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.getByRole('heading',{name:'Ceremonies',exact:true})).toBeVisible();
  return {writes:()=>writes,read:()=>structuredClone(draft)};
}

test('unknown named zone stays private, guides correction and saves the exact ceremony at 320px',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await editor(page);
  const zone=page.getByRole('textbox',{name:'Ceremony 1 time zone',exact:true});
  const saved=page.locator('#save-state');
  const save=page.getByRole('button',{name:'Save ceremony changes',exact:true});
  await zone.fill('Asia/Not_A_Zone');
  await expect(saved).toHaveText('Not saved');
  expect(api.writes(),'an invalid timezone must not submit the otherwise unrelated private draft fields').toBe(0);
  expect(api.read().ceremonies[0].timeZone).toBe('Asia/Kolkata');
  await save.click();
  await expect(zone).toBeFocused();
  await expect(zone).toHaveAttribute('aria-invalid','true');
  await expect(zone).toHaveAccessibleDescription(/named time zone.*Asia\/Kolkata/);
  await expect(page.locator('#studio-error')).toBeHidden();
  await expect(page.getByLabel('Ceremony 1 venue')).toHaveValue('Courtyard');

  for(const rejected of ['+05:30','IST']){
    const fixture=api.read();
    fixture.ceremonies[0].timeZone=rejected;
    expect(()=>normalizeInvitation(fixture)).toThrow(/named ceremony time zone/);
    await zone.fill(rejected);
    await expect(saved).toHaveText('Not saved');
    await expect(zone).toHaveAccessibleDescription(/named time zone/);
    expect(api.writes()).toBe(0);
  }
  await zone.fill('UTC');
  await expect(saved).toHaveText('Saved');
  await expect(zone).not.toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#owner-ceremony-error')).toBeHidden();
  expect(api.writes()).toBe(1);
  expect(api.read().ceremonies).toEqual([
    {id:'mehendi',enabled:true,title:'Mehendi ಕನ್ನಡ',date:'2028-02-14',time:'17:00',timeZone:'UTC',venue:'Courtyard'},
    {id:'reception',enabled:false,title:'Later reception',date:'2028-02-15',time:'',timeZone:'',venue:'Hall'}
  ]);
  await page.reload();
  await expect(zone).toHaveValue('UTC');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('a ceremony time guides the owner to its missing date without erasing hidden ceremony data',async({page})=>{
  const api=await editor(page);
  const date=page.getByLabel('Ceremony 1 date',{exact:true});
  const zone=page.getByRole('textbox',{name:'Ceremony 1 time zone',exact:true});
  const save=page.getByRole('button',{name:'Save ceremony changes',exact:true});
  await date.fill('');
  await page.getByLabel('Show ceremony 1',{exact:true}).uncheck();
  await save.click();
  await expect(date).toBeFocused();
  await expect(date).toHaveAccessibleDescription(/date before saving this time/);
  expect(api.writes()).toBe(0);
  expect(api.read().ceremonies[0].enabled).toBe(true);
  await date.fill('2028-02-15');
  await zone.fill('');
  await save.click();
  await expect(zone).toBeFocused();
  await expect(zone).toHaveAccessibleDescription(/choose a time zone for this time/i);
  expect(api.writes()).toBe(0);

  await page.getByLabel('Ceremony 1 time',{exact:true}).fill('');
  await save.click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  expect(api.writes()).toBe(1);
  expect(api.read().ceremonies[0]).toEqual({id:'mehendi',enabled:false,title:'Mehendi ಕನ್ನಡ',date:'2028-02-15',time:'',timeZone:'',venue:'Courtyard'});
  await expect(page.locator('#owner-ceremony-error')).toBeHidden();
});
