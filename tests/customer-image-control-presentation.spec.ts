import {expect,test} from '@playwright/test';

// Original compiled Customer UI with intercepted same-owner fictional records.
// No upload, file selection, removal, mutation, asset access or provider call.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-image-owner',email:'images@example.invalid',emailVerified:true};
const attachedId='00000000-0000-4000-8000-000000000001',emptyId='00000000-0000-4000-8000-000000000002';
const guidance='Describe the image for guests who use a screen reader.';
const titleA='Fictional attached images',titleB='Fictional empty images';
const draft=(attached:boolean)=>({templateId:'classic-ivory',title:attached?titleA:titleB,celebrants:'Fictional names',description:'Fictional text only',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',
  coverImageAssetId:attached?'fictional-cover-asset':'',coverImageAlt:attached?'Fictional cover description A':'Fictional retained empty cover description B',ceremonies:[],
  sections:[
    {id:'image-one',type:'image',enabled:true,title:'Image section',text:'',imageAssetId:attached?'fictional-section-image-one':'',imageAlt:attached?'Fictional image description A':'Fictional retained image description B',images:[]},
    {id:'image-text',type:'text-image',enabled:true,title:'Text and image section',text:'Fictional note',imageAssetId:attached?'fictional-section-image-text':'',imageAlt:attached?'Fictional text-image description A':'Fictional retained text-image description B',images:[]},
    {id:'gallery-one',type:'gallery',enabled:true,title:'Gallery section',text:'',imageAssetId:'',imageAlt:'',images:attached?[
      {assetId:'fictional-photo-first',alt:'Fictional photo one description'},
      {assetId:'fictional-photo-second',alt:'Fictional photo two description'},
    ]:[]},
  ]});
const attached={id:attachedId,version:2,draft:draft(true)},empty={id:emptyId,version:3,draft:draft(false)};
const acceptedTypes='image/jpeg,image/png,image/webp';

test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata',viewport:{width:390,height:844}});
test('Existing image controls describe Add or Replace and alt text for the current owned invitation only',async({page})=>{
 const requests:string[]=[],unexpected:string[]=[],errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const reply=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(req.method()!=='GET'){unexpected.push(req.method()+' '+p);return route.abort();}
  // Block any private asset, editor/preview and commercial action, rather than
  // supply a fictional image or fetch any artwork/actual user media.
  if(p.startsWith('/preview/')||p.startsWith('/i/')||/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p)&&p.startsWith('/api/')){unexpected.push('GET '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/brand/')||p.startsWith('/art/')||p.startsWith('/audio/')||p.startsWith('/music/'))return route.abort();
  if(!p.startsWith('/api/'))return route.continue();
  requests.push(p);
  if(p==='/api/auth/get-session')return reply({user:owner});
  if(p==='/api/auth/capabilities')return reply({password:true,google:false});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return reply({},404);
  if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return reply({ownerId:owner.id,invitations:[attached,empty],pageCursor:null,nextCursor:null});
  for(const record of [attached,empty]){
   const base='/api/invitations/'+record.id;
   if(p===base)return reply(record);
   if(p===base+'/orders')return reply({order:null});
   if(p===base+'/publication')return reply({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
   if(p===base+'/previews')return reply({previews:[]});
  }
  unexpected.push('GET '+p);return reply({},404);
 });
 const cover=page.locator('#cover-file'),coverAlt=page.locator('#draft-form [name="coverImageAlt"]');
 const section=(id:string)=>page.locator('#section-list > [data-section="'+id+'"]');
 const read=async(record:typeof attached,hasImage:boolean)=>{
  await expect(page.locator('#draft-form [name="title"]')).toHaveValue(record.draft.title);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(cover).toHaveAccessibleName(hasImage?'Replace cover image':'Add cover image');
  await expect(cover).toHaveAttribute('accept',acceptedTypes);
  await expect(cover).toBeEnabled();
  await expect(page.locator('#cover-status')).toHaveText(hasImage?'Cover image attached.':'No cover image attached.');
  if(hasImage)await expect(page.locator('#cover-remove')).toBeVisible();else await expect(page.locator('#cover-remove')).toBeHidden();
  await expect(coverAlt).toHaveAccessibleName('Image description');
  await expect(coverAlt).toHaveAccessibleDescription(guidance);
  await expect(coverAlt).toHaveAttribute('maxlength','240');
  await expect(coverAlt).toHaveValue(record.draft.coverImageAlt);
  for(const item of record.draft.sections.slice(0,2)){
   const row=section(item.id),file=row.locator('[data-field="file"]'),alt=row.locator('[data-field="imageAlt"]');
   await expect(file).toHaveAccessibleName(hasImage?'Replace image':'Add an image');
   await expect(file).toHaveAttribute('accept',acceptedTypes);await expect(file).toBeEnabled();
   await expect(row).toContainText(hasImage?'Image attached.':'No image attached.');
   const remover=row.locator('[data-action="section-image-remove"]');
   if(hasImage)await expect(remover).toBeVisible();else await expect(remover).toHaveCount(0);
   await expect(alt).toHaveAccessibleName('Image description');await expect(alt).toHaveAccessibleDescription(guidance);
   await expect(alt).toHaveAttribute('maxlength','240');await expect(alt).toHaveValue(item.imageAlt);
  }
  const gallery=section('gallery-one');
  await expect(gallery.locator('[data-field="file"]')).toHaveAccessibleName('Add photo');
  await expect(gallery.locator('[data-field="file"]')).toHaveAttribute('accept',acceptedTypes);
  const photos=gallery.locator('[data-field="gallery-alt"]');await expect(photos).toHaveCount(record.draft.sections[2].images.length);
  for(const [i,photo] of record.draft.sections[2].images.entries()){
   const alt=photos.nth(i);await expect(alt).toHaveAccessibleName('Photo '+(i+1)+' description');
   await expect(alt).toHaveAccessibleDescription(guidance);await expect(alt).toHaveValue(photo.alt);
   await expect(alt).toHaveAttribute('maxlength','240');
  }
  await expect(gallery.locator('[data-action="gallery-remove"]')).toHaveCount(record.draft.sections[2].images.length);
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);
 };
 await page.goto('/app/?invitation='+attachedId);await read(attached,true);
 await page.getByRole('button',{name:titleB,exact:true}).press('Enter');await read(empty,false);
 await page.getByRole('button',{name:titleA,exact:true}).press('Enter');await read(attached,true);
 expect(requests.filter(p=>p==='/api/invitations/'+attachedId).length).toBeGreaterThanOrEqual(2);
 expect(requests).toContain('/api/invitations/'+emptyId);
 expect(unexpected).toEqual([]);expect(errors).toEqual([]);
});
