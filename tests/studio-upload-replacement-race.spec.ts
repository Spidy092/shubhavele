import {expect,test} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

const oldCover='7472c547-36cc-4f34-829d-bd07ad38f58e', oldPhoto='c99f3e9e-a724-49a4-a857-73a654858bb8';
const uploaded='db677e6c-1989-4b0e-af93-674559689133';
const image={name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')};

for(const target of ['cover','section'] as const) test(target+': removing an image while a retried replacement is uploading wins over the late response',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const id='local-replacement-fixture',path='/api/invitations/'+id;
  let draft=normalizeInvitation({templateId:'classic-ivory',title:'Two private images',coverImageAssetId:oldCover,
    sections:[{id:'portrait',type:'image',title:'Portrait',enabled:false,imageAssetId:oldPhoto,imageAlt:'Original description'}]});
  let revision=1,posts=0;
  const writes:string[]=[];
  const asset=(d:typeof draft)=>target==='cover'?d.coverImageAssetId:d.sections[0].imageAssetId;
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/**',async route=>{
    const r=route.request(), p=new URL(r.url()).pathname;
    const out=(v:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
    if(p==='/api/templates')return out({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
    if(p==='/api/auth/capabilities')return out({google:false,password:true});
    if(p==='/api/auth/get-session')return out({user:{id:'owner',email:'test@example.invalid',emailVerified:true}});
    if(p==='/api/invitations')return out({invitations:[{id,version:revision,draft}]});
    if(p===path+'/previews')return out({previews:[]});
    if(p===path+'/orders')return out({order:null});
    if(p===path+'/publication')return out({state:'not-published',entitled:false});
    if(p===path+'/uploads'&&r.method()==='POST'){
      if(++posts===1)return route.abort('internetdisconnected');
      if(posts===2)await hold;
      return out({id:uploaded},201);
    }
    if(p!==path)return out({error:'not_found'},404);
    if(r.method()==='PUT'){
      const sent=r.postDataJSON();
      expect(sent.version).toBe(revision);
      draft=normalizeInvitation(sent.draft,{templateId:'classic-ivory'}); revision++; writes.push(asset(draft));
    }
    return out({id,version:revision,draft});
  });
  await page.goto('/app/?invitation='+id);
  const card=page.locator('[data-section="portrait"]');
  await expect(card).toBeVisible(); // Authenticated draft has mounted; file setters can act on hidden static HTML.
  const input=target==='cover'?page.locator('#cover-file'):card.getByLabel('Upload an image');
  const remove=target==='cover'?page.getByRole('button',{name:'Remove cover image'}):card.getByRole('button',{name:'Remove section image'});
  await input.setInputFiles(image);
  await expect(input).toHaveAccessibleDescription(/choose the file again to retry/i);
  expect(asset(draft)).toBe(target==='cover'?oldCover:oldPhoto);
  expect(posts).toBe(1); expect(writes).toEqual([]);
  await input.setInputFiles(image);
  try {
    await expect(input).toHaveAccessibleDescription(/uploading/i);
    await remove.click();
    await expect.poll(()=>writes).toEqual(['']);
    await expect(remove).toBeHidden();
  } finally {release();}
  await expect(input).toBeEnabled();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  expect(posts).toBe(2); expect(writes).toEqual(['']);
  await expect(input).toHaveAccessibleDescription(/not attached/i);
  await page.reload();
  await expect(card).toBeVisible();
  await expect(input).toBeEnabled();
  await expect(remove).toBeHidden();
  expect(asset(draft)).toBe('');
  expect(target==='cover'?draft.sections[0].imageAssetId:draft.coverImageAssetId).toBe(target==='cover'?oldPhoto:oldCover);
  expect(draft.sections[0]).toMatchObject({enabled:false,imageAlt:'Original description'});

  // A later, explicit file choice must still work. Reload alone never retries it.
  await input.setInputFiles(image);
  await expect(input).toHaveAccessibleDescription(/added to the draft/i);
  await expect.poll(()=>writes).toEqual(['',uploaded]);
  expect(posts).toBe(3);
  await page.reload();
  await expect(card).toBeVisible();
  await expect(remove).toBeVisible();
  expect(asset(draft)).toBe(uploaded);
});
