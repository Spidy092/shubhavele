import {expect,test,type Page} from '@playwright/test';
import {getInvitationAssetIds,normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';

const asset='e47f3807-a423-44a2-91e8-499b731d1b3a',hiddenAsset='875155f3-f1a8-4dfd-93cb-5878c6077b25';
type Section=ReturnType<typeof normalizeInvitation>['sections'][number];
const inviteId='duplicate-private-draft';
const baseSections=[
  {id:'text-one',type:'text',enabled:true,title:'Welcome note',text:'Original welcome copy'},
  {id:'image-one',type:'image',enabled:true,title:'Image section',imageAssetId:asset,imageAlt:'Original picture caption'},
  {id:'mixed-one',type:'text-image',enabled:true,title:'Image with text',text:'Original article',imageAssetId:asset,imageAlt:'Original mixed caption'},
  {id:'gallery-one',type:'gallery',enabled:false,title:'Studio-only sample gallery',text:'Private gallery note',images:[{assetId:hiddenAsset,alt:'Original private gallery caption'}]},
  {id:'schedule-one',type:'schedule',enabled:true,title:'Schedule',text:'An existing schedule'}
];
const saveState=(page:Page)=>page.locator('#save-state');

async function fixture(page:Page,sections:unknown[]=baseSections){
  const actor={id:'draft-copy-fixture-owner',email:'owner@example.invalid',emailVerified:true};
  let version=1,writes=0;
  let draft=normalizeInvitation({templateId:'classic-ivory',title:'An invitation fixture',sections});
  await page.context().route('**/preview/**',route=>route.fulfill({
    status:200,contentType:'text/html',
    body:renderInvitationHtml(draft,{preview:true,mediaUrl:(id:string)=>'/private-fixture-media/'+id})
  }));
  await page.context().route('**/private-fixture-media/**',route=>route.fulfill({status:204,body:''}));
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    const reply=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(path==='/api/auth/capabilities')return reply({password:true,google:false});
    if(path==='/api/auth/get-session')return reply({user:actor,session:{}});
    if(path==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(path==='/api/invitations')return reply({invitations:[{id:inviteId,templateId:draft.templateId,title:draft.title,version}]});
    if(path.endsWith('/previews'))return reply({previews:[]});
    if(path.endsWith('/publication'))return reply({state:'not-published',entitled:false});
    if(path.endsWith('/orders'))return reply({order:null});
    if(path!=='/api/invitations/'+inviteId)return reply({error:'not_found'},404);
    if(request.method()==='PUT'){
      const data=request.postDataJSON();
      if(data.version!==version)return reply({error:'version_conflict',version,draft},409);
      try{draft=normalizeInvitation(data.draft,{templateId:'classic-ivory'});}
      catch{return reply({error:'invalid_invitation_content'},400);}
      version++;writes++;
    }
    return reply({id:inviteId,version,draft});
  });
  await page.goto('/app/?invitation='+inviteId);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
  return {
    read:()=>structuredClone(draft),writes:()=>writes,
    save:async()=>{await page.getByRole('button',{name:'Save changes',exact:true}).click();
      await expect(saveState(page)).toHaveText('Saved');}
  };
}
const section=(page:Page,id:string)=>page.locator('#section-list').locator('[data-section="'+id+'"]');
const duplicate=(page:Page,id:string)=>section(page,id).getByRole('button',{name:/^Duplicate section/});
const ids=(page:Page)=>page.locator('#section-list > [data-section]').evaluateAll(rows=>rows.map(row=>(row as HTMLElement).dataset.section!));

test('keyboard duplicates a supported section beside its original and the copy starts hidden',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  const api=await fixture(page);
  const copy=duplicate(page,'text-one');
  await expect(copy).toBeVisible();
  await copy.focus();
  await copy.press('Enter');
  const [originalId,copyId,nextId]=await ids(page);
  expect([originalId,nextId]).toEqual(['text-one','image-one']);
  expect(copyId).not.toBe(originalId);
  const newCard=section(page,copyId);
  await expect(newCard.getByRole('textbox',{name:'Section 2 title'})).toBeFocused();
  await expect(newCard.getByLabel('Show this section')).not.toBeChecked();
  await expect(page.locator('#section-move-status')).toContainText('The copy is hidden');
  await newCard.getByRole('textbox',{name:'Section 2 title'}).fill('My hidden new text');
  await newCard.getByRole('textbox',{name:'Section 2 text'}).fill('My independent content');
  await api.save();
  expect(api.read().sections[0]).toMatchObject(baseSections[0]);
  expect(api.read().sections[1]).toMatchObject({id:copyId,title:'My hidden new text',text:'My independent content',enabled:false});

  const previewPromise=page.context().waitForEvent('page');
  await page.getByRole('link',{name:'Open private preview'}).click();
  const preview=await previewPromise;
  await expect(preview.getByText('Original welcome copy')).toBeVisible();
  await expect(preview.getByText('My independent content')).toHaveCount(0);
  await preview.close();

  await page.reload();
  await expect(section(page,copyId).getByLabel('Show this section')).not.toBeChecked();
  await section(page,copyId).getByLabel('Show this section').check();
  await api.save();
  expect(api.read().sections[1].enabled).toBe(true);
  await expect(section(page,copyId).locator('[data-section-visibility]')).toBeHidden();
  expect(renderInvitationHtml(api.read(),{preview:true})).toContain('My independent content');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('image, text-image and gallery copies share only current media references with independent captions',async({page})=>{
  const api=await fixture(page);
  await expect(duplicate(page,'schedule-one')).toHaveCount(0);
  const copied=new Map<string,string>();
  for(const from of ['image-one','mixed-one','gallery-one']){
    await duplicate(page,from).click();
    const order=await ids(page),copyId=order[order.indexOf(from)+1];
    copied.set(from,copyId);
    await expect(section(page,copyId).getByLabel('Show this section')).not.toBeChecked();
  }
  await api.save();
  const lookup=(draft:ReturnType<typeof api.read>,id:string)=>draft.sections.find(s=>s.id===id)!;
  const original=api.read();
  const byId=(id:string)=>lookup(original,id);
  const imageId=copied.get('image-one')!,mixedId=copied.get('mixed-one')!,galleryId=copied.get('gallery-one')!;
  expect(byId(imageId)).toMatchObject({type:'image',imageAssetId:asset,imageAlt:'Original picture caption'});
  expect(byId(mixedId)).toMatchObject({type:'text-image',text:'Original article',imageAssetId:asset,imageAlt:'Original mixed caption'});
  expect(byId(galleryId)).toMatchObject({type:'gallery',images:[{assetId:hiddenAsset,alt:'Original private gallery caption'}]});
  expect(getInvitationAssetIds(original).sort()).toEqual([asset,hiddenAsset].sort());
  expect(getInvitationAssetIds(original,{enabledOnly:true})).toEqual([asset]);

  await section(page,imageId).getByLabel('Image description').fill('My new picture caption');
  await section(page,galleryId).getByLabel('Photo 1 description').fill('My new gallery caption');
  await api.save();
  expect(lookup(api.read(),imageId).imageAlt).toBe('My new picture caption');
  expect(lookup(api.read(),'image-one').imageAlt).toBe('Original picture caption');
  expect(lookup(api.read(),galleryId).images[0].alt).toBe('My new gallery caption');
  expect(lookup(api.read(),'gallery-one').images[0].alt).toBe('Original private gallery caption');

  const remove=section(page,galleryId).getByRole('button',{name:'Delete section',exact:true});
  page.once('dialog',dialog=>dialog.dismiss());
  await remove.click();
  await expect(section(page,galleryId)).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await remove.click();
  await api.save();
  expect(api.read().sections.find(s=>s.id===galleryId)).toBeUndefined();
  expect(lookup(api.read(),'gallery-one').images).toEqual([{assetId:hiddenAsset,alt:'Original private gallery caption'}]);
});

test('the existing 32-section cap removes copy capacity without touching supported or singleton rows',async({page})=>{
  const rows=Array.from({length:31},(_,i)=>({id:'content-'+i,type:i===30?'schedule':'text',title:'Content '+i,text:''}));
  const api=await fixture(page,rows);
  expect((await ids(page)).length).toBe(31);
  await duplicate(page,'content-0').click();
  await api.save();
  const stored=api.read().sections;
  expect(stored.length).toBe(32);
  expect(new Set(stored.map((s:Section)=>s.id)).size).toBe(32);
  expect(stored[1].enabled).toBe(false);
  await expect(duplicate(page,'content-0')).toBeDisabled();
  await expect(page.locator('#section-copy-limit')).toContainText('32 sections');
  await expect(duplicate(page,'content-30')).toHaveCount(0);
  expect(api.writes()).toBe(1);
});

test('undo restores only the deleted hidden duplicate with its own identity and media',async({page})=>{
  const api=await fixture(page);
  const sourceId='gallery-one';
  await duplicate(page,sourceId).press('Enter');
  const order=await ids(page), copyId=order[order.indexOf(sourceId)+1];
  expect(copyId).not.toBe(sourceId);
  const source=section(page,sourceId),copied=section(page,copyId);
  await copied.getByLabel('Photo 1 description').fill('New caption on the hidden copy only');
  await api.save();

  page.once('dialog',dialog=>dialog.accept());
  await copied.getByRole('button',{name:'Delete section',exact:true}).press('Enter');
  await expect(copied).toHaveCount(0);
  await api.save();
  expect(api.read().sections.map(section=>section.id)).not.toContain(copyId);
  await source.getByLabel('Photo 1 description').fill('Source edit during undo window');
  const undo=page.getByRole('button',{name:'Undo section deletion'});
  await undo.press('Enter');
  await expect(copied.getByRole('textbox',{name:/^Section [0-9]+ title$/})).toBeFocused();
  await expect(copied.getByLabel('Show this section')).not.toBeChecked();
  await api.save();
  expect(api.read().sections.map(section=>section.id)).toEqual(order);
  const restored=api.read().sections.find(section=>section.id===copyId);
  expect(restored).toMatchObject({id:copyId,enabled:false,images:[{assetId:hiddenAsset,alt:'New caption on the hidden copy only'}]});
  expect(api.read().sections.find(section=>section.id===sourceId)).toMatchObject({id:sourceId,enabled:false,images:[{assetId:hiddenAsset,alt:'Source edit during undo window'}]});
  expect(getInvitationAssetIds(api.read(),{enabledOnly:true})).not.toContain(hiddenAsset);
});
