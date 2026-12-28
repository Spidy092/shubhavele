import {expect,test,type Page} from '@playwright/test';
import {renderInvitationHtml} from '../workers/shared/invitations.mjs';

const galleryImage='51111111-1111-4111-8111-111111111111';
const gallery={id:'kept-photo-block',type:'gallery',enabled:true,title:'Photo gallery fixture',text:'Keep this gallery note',
  images:[{assetId:galleryImage,alt:'An original handwritten caption'}]};
const first={id:'first-neighbor',type:'text',enabled:true,title:'First detail',text:'Original first detail'};
const last={id:'last-neighbor',type:'text',enabled:true,title:'Last detail',text:'Original last detail'};
const primary={id:'private-invite-a',version:1,draft:{templateId:'classic-ivory',title:'Four synthetic details',sections:[first,gallery,last]}};
const secondary={id:'private-invite-b',version:1,draft:{templateId:'classic-ivory',title:'Different private draft',sections:[]}};
const actor={id:'private-fixture-owner',email:'editor@example.invalid',emailVerified:true};

async function fixture(page:Page){
 const invites=new Map([primary,secondary].map(x=>[x.id,structuredClone(x)]));
 await page.route('**/api/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,m=req.method();
  const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p==='/api/auth/capabilities')return out({password:true,google:false});
  if(p==='/api/auth/get-session')return out({user:actor,session:{}});
  if(p==='/api/templates')return out({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
  if(p==='/api/invitations')return out({invitations:[...invites.values()]});
  const id=p.split('/')[3],row=invites.get(id);
  if(!row)return out({error:'not_found'},404);
  if(p.endsWith('/previews'))return out({previews:[]});
  if(p.endsWith('/publication'))return out({state:'not-published',entitled:false});
  if(p.endsWith('/orders'))return out({order:null});
  if(m==='PUT'){
   const data=req.postDataJSON();
   if(data.version!==row.version)return out({error:'version_conflict',...row},409);
   row.draft=structuredClone(data.draft);row.version++;return out(row);
  }
  if(m==='GET')return out(row);
  return out({error:'not_found'},404);
 });
 await page.goto('/app/?invitation='+primary.id);
 await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
 return {
  save:async()=>{await page.getByRole('button',{name:'Save changes',exact:true}).click();
    await expect(page.locator('#save-state')).toHaveText('Saved');},
  read:()=>structuredClone(invites.get(primary.id)!.draft),
  concurrentChange:()=>{const row=invites.get(primary.id)!;row.version++;row.draft.title='Authoritative newer draft';},
 };
}
const block=(page:Page)=>page.locator('[data-section="'+gallery.id+'"]');
const undo=(page:Page)=>page.getByRole('button',{name:'Undo section deletion'});
const deleteGallery=async(page:Page)=>{page.once('dialog',d=>d.accept());
 await block(page).getByRole('button',{name:/^(Remove|Delete section \d+)$/}).click();};

test('private section undo restores exact gallery identity, order, hidden state and keeps newer edits',async({page})=>{
 await page.setViewportSize({width:320,height:800});
 const api=await fixture(page);
 const render=()=>renderInvitationHtml(api.read(),{mediaUrl:(id:string)=>'/asset/'+id,preview:true});
 expect(render()).toContain('/asset/'+galleryImage);
 page.once('dialog',d=>d.dismiss());
 await block(page).getByRole('button',{name:/^(Remove|Delete section \d+)$/}).click();
 await expect(block(page)).toBeVisible();
 await deleteGallery(page);
 await expect(block(page)).toHaveCount(0);
 await expect(undo(page)).toBeVisible();
 await expect(undo(page)).toBeFocused();
 await api.save();
 expect(render()).not.toContain('/asset/'+galleryImage);
 expect(render()).not.toContain(gallery.title);

 await page.locator('[data-section="'+last.id+'"] textarea').fill('An unrelated edit after deleting the gallery');
 await undo(page).click();
 await expect(block(page).getByRole('textbox',{name:'Section 2 title'})).toBeFocused();
 await api.save();
 const restored=api.read().sections;
 expect(restored.map(s=>s.id)).toEqual([first.id,gallery.id,last.id]);
 expect(restored[1]).toMatchObject(gallery);
 expect(restored[2].text).toBe('An unrelated edit after deleting the gallery');
 expect(render()).toContain('/asset/'+galleryImage);

 await block(page).getByLabel('Show this section').uncheck();
 await deleteGallery(page);
 await undo(page).click();
 await api.save();
 expect(api.read().sections[1]).toMatchObject({...gallery,enabled:false});
 expect(render()).not.toContain('/asset/'+galleryImage);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

 await deleteGallery(page);
 await page.getByRole('button',{name:'Different private draft'}).click();
 await expect(page.getByLabel('Invitation title')).toHaveValue('Different private draft');
 await expect(undo(page)).toBeHidden();
 await page.getByRole('button',{name:'Four synthetic details'}).click();
 await expect(page.getByLabel('Invitation title')).toHaveValue('Four synthetic details');
 await expect(block(page)).toHaveCount(0);
 await expect(undo(page)).toBeHidden();
});

test('accepting a newer saved draft discards the previous section-undo invitation context',async({page})=>{
 const api=await fixture(page);
 api.concurrentChange();
 await deleteGallery(page);
 await expect(undo(page)).toBeVisible();
 await expect(page.locator('#conflict')).toBeVisible();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Use saved version'}).click();
 await expect(page.getByLabel('Invitation title')).toHaveValue('Authoritative newer draft');
 await expect(block(page)).toBeVisible();
 await expect(undo(page)).toBeHidden();
});
