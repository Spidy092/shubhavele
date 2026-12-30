import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Exact current compiled ordinary Customer editor, fictional read-only fixture.
assert.ok(process.env.CUSTOMER_EDITOR_STATIC_DIST);
const dist=resolve(process.env.CUSTOMER_EDITOR_STATIC_DIST),origin='https://editor.fixture.invalid';
const baseline=process.env.EDITOR_CAPACITY_MEDIA_BASELINE==='1';
const owner={id:'fictional-editor-owner',email:'editor@example.invalid',emailVerified:true};
const cap=32,accept='image/jpeg,image/png,image/webp',guidance='Describe the image for guests who use a screen reader.';
const section=(i,type)=>({id:'section-'+(i+1),type,enabled:true,title:'Fictional section '+(i+1),text:'Fictional wording '+(i+1),imageAssetId:'',imageAlt:'',images:[]});
const record=(i,title,sections,coverImageAssetId='',coverImageAlt='')=>({id:'00000000-0000-4000-8000-00000000000'+i,version:2,draft:{templateId:'classic-ivory',title,celebrants:'Fictional names',description:'Fictional text',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAssetId,coverImageAlt,ceremonies:[],sections}});
const noncopy=record(1,'Fictional full schedule',Array.from({length:cap},(_,i)=>section(i,'schedule')));
const copy=record(2,'Fictional full text',Array.from({length:cap},(_,i)=>section(i,'text')));
const smaller=record(3,'Fictional smaller draft',Array.from({length:cap-1},(_,i)=>section(i,'text')));
const images=attached=>[
 {...section(0,'image'),imageAssetId:attached?'fictional-image-one':'',imageAlt:attached?'Fictional image A':'Retained image B'},
 {...section(1,'text-image'),imageAssetId:attached?'fictional-image-two':'',imageAlt:attached?'Fictional image text A':'Retained image text B'},
 {...section(2,'gallery'),images:attached?[{assetId:'fictional-photo-one',alt:'Photo A'},{assetId:'fictional-photo-two',alt:'Photo B'}]:[]},
];
const attached=record(4,'Fictional attached images',images(true),'fictional-cover','Cover A');
const empty=record(5,'Fictional empty images',images(false),'','Retained cover B');
const all=[noncopy,copy,smaller,attached,empty];
async function fixture(t,initial){
 const browser=await chromium.launch({headless:true,args:['--mute-audio']});let ctx;
 t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',timezoneId:'Asia/Kolkata',serviceWorkers:'block'});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],details=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||p.startsWith('/api/')&&/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p)){unexpected.push(p);return route.abort();}
  if(['image','media','font'].includes(req.resourceType())||/^\/(?:art|brand|audio|music)\//.test(p))return route.abort();
  if(p.startsWith('/api/')){
   const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/api/auth/get-session')return reply({user:owner,session:{}});
   if(p==='/api/auth/capabilities')return reply({password:true,google:false});
   if(['/api/auth/operator-capabilities','/api/save-date/capabilities'].includes(p))return reply({},404);
   if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
   if(p==='/api/invitations'){assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(owner.id));return reply({ownerId:owner.id,invitations:all,pageCursor:null,nextCursor:null});}
   for(const r of all){
    const base='/api/invitations/'+r.id;
    if(p===base){details.push(r.id);return reply(r);}
    if(p===base+'/orders')return reply({order:null});
    if(p===base+'/previews')return reply({previews:[]});
    if(p===base+'/publication')return reply({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
   }
   unexpected.push(p);return reply({},404);
  }
  if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
  const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
  try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}
  catch{unexpected.push(p);return route.abort();}
 });
 const ready=async r=>{await expect(page.locator('#draft-form [name="title"]')).toHaveValue(r.draft.title);await expect(page.locator('#save-state')).toHaveText('Saved');};
 const select=async r=>{await page.getByRole('button',{name:r.draft.title,exact:true}).press('Enter');await ready(r);};
 const audit=()=>{assert.deepEqual(outside,[]);assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);};
 await page.goto(origin+'/app/?invitation='+initial.id);await ready(initial);
 return {page,ready,select,audit,details};
}
test('current editor capacity: full noncopyable + full copyable + below capacity state isolation',{timeout:90000},async t=>{
 const f=await fixture(t,noncopy),p=f.page,add=p.locator('#add-section button[type="submit"]'),note=p.locator('#section-copy-limit'),chooser=p.locator('#add-section select'),cards=p.locator('#section-list > [data-section]'),duplicate=p.locator('#section-list [data-action="section-duplicate"]');
 const check=async(r,full,copyable)=>{
  await f.ready(r);await expect(cards).toHaveCount(r.draft.sections.length);
  assert.deepEqual(await cards.evaluateAll(rows=>rows.map(row=>({id:row.dataset.section,title:row.querySelector('[data-field="title"]').value,text:row.querySelector('[data-field="text"]').value}))),r.draft.sections.map(x=>({id:x.id,title:x.title,text:x.text})));
  await expect(chooser.locator('option')).toHaveCount(9);
  await expect(duplicate).toHaveCount(copyable?r.draft.sections.length:0);
  if(baseline){
   await expect(add).toBeEnabled();
   if(full&&copyable)await expect(note).toBeVisible();else await expect(note).toBeHidden();
   await expect(add).toHaveAccessibleDescription('');
  }else if(full){
   await expect(note).toBeVisible();await expect(note).toHaveText('This draft has 32 sections. Delete a section before adding or duplicating another.');
   await expect(add).toBeDisabled();await expect(add).toHaveAccessibleDescription(await note.innerText());
  }else{await expect(note).toBeHidden();await expect(add).toBeEnabled();await expect(add).toHaveAccessibleDescription('');}
  for(const button of await duplicate.all()){
   if(full){await expect(button).toBeDisabled();await expect(button).toHaveAccessibleDescription(await note.innerText());}
   else await expect(button).toBeEnabled();
  }
  t.diagnostic(JSON.stringify({baseline,record:r.draft.title,count:await cards.count(),addDisabled:await add.isDisabled(),noteVisible:await note.isVisible(),duplicates:await duplicate.count()}));f.audit();
 };
 await check(noncopy,true,false);await f.select(smaller);await check(smaller,false,true);await f.select(copy);await check(copy,true,true);await f.select(smaller);await check(smaller,false,true);await f.select(noncopy);await check(noncopy,true,false);
 assert.deepEqual(f.details,[noncopy.id,smaller.id,copy.id,smaller.id,noncopy.id]);f.audit();
});
test('current editor image controls: add/replace names and retained alt guidance follow selected draft',{timeout:90000},async t=>{
 const f=await fixture(t,attached),p=f.page,cover=p.locator('#cover-file'),coverAlt=p.locator('#draft-form [name="coverImageAlt"]');
 const row=id=>p.locator('#section-list > [data-section="'+id+'"]');
 const check=async(r,has)=>{
  await f.ready(r);
  await expect(cover).toHaveAccessibleName(baseline?'Upload a cover image':has?'Replace cover image':'Add cover image');
  await expect(cover).toHaveAttribute('accept',accept);await expect(cover).toBeEnabled();
  await expect(p.locator('#cover-status')).toHaveText(has?'Cover image attached.':'No cover image attached.');
  if(has)await expect(p.locator('#cover-remove')).toBeVisible();else await expect(p.locator('#cover-remove')).toBeHidden();
  await expect(coverAlt).toHaveAccessibleName('Image description');await expect(coverAlt).toHaveAccessibleDescription(baseline?'':guidance);
  await expect(coverAlt).toHaveAttribute('maxlength','240');await expect(coverAlt).toHaveValue(r.draft.coverImageAlt);
  for(const [index,item] of r.draft.sections.slice(0,2).entries()){
   const box=row(item.id),file=box.locator('[data-field="file"]'),alt=box.locator('[data-field="imageAlt"]');
   await expect(file).toHaveAccessibleName(baseline?'Upload an image':(has?'Replace image':'Add an image')+' — Section '+(index+1));
   await expect(file).toHaveAttribute('accept',accept);await expect(file).toBeEnabled();await expect(box).toContainText(has?'Image attached.':'No image attached.');
   if(has)await expect(box.locator('[data-action="section-image-remove"]')).toBeVisible();else await expect(box.locator('[data-action="section-image-remove"]')).toHaveCount(0);
   await expect(alt).toHaveAccessibleName('Image description'+(baseline?'':' — Section '+(index+1)));await expect(alt).toHaveAccessibleDescription(baseline?'':guidance);await expect(alt).toHaveAttribute('maxlength','240');await expect(alt).toHaveValue(item.imageAlt);
  }
  const gallery=row(r.draft.sections[2].id);await expect(gallery.locator('[data-field="file"]')).toHaveAccessibleName('Add photo'+(baseline?'':' — Section 3'));await expect(gallery.locator('[data-field="file"]')).toHaveAttribute('accept',accept);
  const photos=gallery.locator('[data-field="gallery-alt"]');await expect(photos).toHaveCount(r.draft.sections[2].images.length);
  for(const [i,photo] of r.draft.sections[2].images.entries()){const alt=photos.nth(i);await expect(alt).toHaveAccessibleName('Photo '+(i+1)+' description'+(baseline?'':' — Section 3'));await expect(alt).toHaveAccessibleDescription(baseline?'':guidance);await expect(alt).toHaveValue(photo.alt);await expect(alt).toHaveAttribute('maxlength','240');}
  await expect(gallery.locator('[data-action="gallery-remove"]')).toHaveCount(r.draft.sections[2].images.length);
  t.diagnostic(JSON.stringify({baseline,record:r.draft.title,has,coverLabel:await cover.evaluate(x=>x.labels[0].textContent.trim()),coverDescription:await coverAlt.getAttribute('aria-describedby'),photoCount:await photos.count()}));f.audit();
 };
 await check(attached,true);await f.select(empty);await check(empty,false);await f.select(attached);await check(attached,true);assert.deepEqual(f.details,[attached.id,empty.id,attached.id]);f.audit();
});
