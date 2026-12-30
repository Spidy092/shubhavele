import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

const coverId='2ba8ed38-fb60-4b94-94c3-be8a502942de';
const oldGalleryId='e47f3807-a423-44a2-91e8-499b731d1b3a';
const newGalleryId='6b58154b-f79c-42a6-a433-ac9b0541b16f';
const validPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');

async function setup(page:Page,{hold=false}={}){
  const id='owned-private-image-draft';
  const actor={id:'fixture-owner',email:'editor@example.invalid',emailVerified:true};
  let draft=normalizeInvitation({templateId:'classic-ivory',title:'Private image story',coverImageAssetId:coverId,
    sections:[{id:'gallery',type:'gallery',title:'Private gallery',enabled:false,images:[{assetId:oldGalleryId,alt:'Keep this original caption'}]}]});
  let version=1,writes=0,uploads=0;
  let release=()=>{};
  const wait=new Promise<void>(resolve=>{release=resolve;});
  const response={status:200,code:''};
  await page.route('**/api/**',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    const reply=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/api/auth/capabilities')return reply({password:true,google:false});
    if(p==='/api/auth/get-session')return reply({user:actor,session:{}});
    if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(p==='/api/invitations')return reply({invitations:[{id,title:draft.title,templateId:draft.templateId,version}]});
    if(p.endsWith('/previews'))return reply({previews:[]});
    if(p.endsWith('/publication'))return reply({state:'not-published',entitled:false});
    if(p.endsWith('/orders'))return reply({order:null});
    if(p==='/api/invitations/'+id+'/uploads'&&req.method()==='POST'){
      uploads++;
      if(hold)await wait;
      return response.status===200 ? reply({id:newGalleryId},201) : reply({error:response.code},response.status);
    }
    if(p!=='/api/invitations/'+id)return reply({error:'not_found'},404);
    if(req.method()==='PUT'){
      const data=req.postDataJSON();
      if(data.version!==version)return reply({error:'version_conflict',version,draft},409);
      draft=normalizeInvitation(data.draft,{templateId:'classic-ivory'});version++;writes++;
    }
    return reply({id,version,draft});
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
  return {release,uploads:()=>uploads,writes:()=>writes,read:()=>structuredClone(draft),setError:(status:number,code:string)=>{
    response.status=status;response.code=code;
  }};
}

const filename={name:'sample.png',mimeType:'image/png',buffer:validPng};
const cover=(page:Page)=>page.getByLabel('Upload a cover image',{exact:true});
const gallery=(page:Page)=>page.getByLabel('Add photo — Section 1',{exact:true});

test('a rejected upload gives an actionable error on the same input and keeps the previous photo',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await setup(page);
  api.setError(415,'invalid_image');
  await cover(page).setInputFiles({...filename,buffer:Buffer.from('synthetic-invalid-image')});
  await expect(cover(page)).toHaveAccessibleDescription(/couldn’t read this image or its dimensions are not supported/i);
  await expect(cover(page)).toBeEnabled();
  expect(api.read().coverImageAssetId).toBe(coverId);
  expect(api.writes()).toBe(0);

  api.setError(413,'image_too_large');
  await gallery(page).setInputFiles(filename);
  await expect(gallery(page)).toHaveAccessibleDescription(/too large.*smaller file/i);
  await expect(cover(page)).not.toHaveAccessibleDescription(/couldn’t read/i);
  api.setError(409,'image_limit');
  await gallery(page).setInputFiles(filename);
  await expect(gallery(page)).toHaveAccessibleDescription(/stored image limit/i);
  expect(api.uploads()).toBe(3);
  expect(api.writes()).toBe(0);
  expect(api.read().sections[0].images).toEqual([{assetId:oldGalleryId,alt:'Keep this original caption'}]);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('one pending upload keeps other pickers unavailable, then saves only the selected hidden gallery',async({page})=>{
  const api=await setup(page,{hold:true});
  await gallery(page).setInputFiles(filename);
  await expect.poll(api.uploads).toBe(1);
  await expect(gallery(page)).toHaveAccessibleDescription(/uploading/i);
  await expect(cover(page)).toBeDisabled();
  await expect(gallery(page)).toBeDisabled();
  expect(api.writes()).toBe(0);
  api.release();
  await expect(gallery(page)).toBeEnabled();
  await expect(cover(page)).toBeEnabled();
  await expect(gallery(page)).toHaveAccessibleDescription(/added to the draft/i);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  expect(api.uploads()).toBe(1);
  expect(api.writes()).toBe(1);
  expect(api.read().coverImageAssetId).toBe(coverId);
  expect(api.read().sections[0]).toMatchObject({enabled:false,images:[{assetId:oldGalleryId,alt:'Keep this original caption'},{assetId:newGalleryId,alt:''}]});
});
